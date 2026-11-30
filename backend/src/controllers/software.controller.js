const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { allocateIssueKey, verifySameProject } = require('../utils/issueKey');
const {
  toId,
  getAccessibleProject,
  getAccessibleTask,
  projectWhere,
  taskWhere,
} = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const VALID_STATUSES = new Set(['pending', 'in-progress', 'completed']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);
const VALID_ISSUE_TYPES = new Set([
  'initiative', 'epic', 'feature', 'requirement', 'story', 'task', 'subtask',
  'bug', 'defect', 'technical_debt', 'spike', 'improvement', 'change_request',
  'risk', 'test_activity', 'incident', 'support_ticket', 'custom',
]);
const VALID_LINK_TYPES = new Set([
  'blocks', 'is_blocked_by', 'depends_on', 'relates_to', 'duplicates',
  'parent_of', 'child_of', 'implements', 'tests', 'caused_by', 'fixed_in',
]);
const DIRECTED_CYCLE_TYPES = new Set(['blocks', 'depends_on', 'parent_of', 'is_blocked_by', 'child_of']);

/**
 * Prevent circular parent-child and dependency relationships via BFS over task_links.
 * Returns true if adding (sourceId -> targetId) of `linkType` would create a cycle.
 */
async function wouldCreateCycle(sourceId, targetId, linkType) {
  if (!DIRECTED_CYCLE_TYPES.has(linkType)) return false;
  const visited = new Set([sourceId]);
  const queue = [targetId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === sourceId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const [rows] = await pool.query(
      `SELECT target_task_id FROM task_links WHERE source_task_id = ? AND link_type = ANY($2::text[])`,
      [current, Array.from(DIRECTED_CYCLE_TYPES)]
    );
    for (const row of rows) {
      if (Number(row.target_task_id) === Number(sourceId)) return true;
      if (!visited.has(Number(row.target_task_id))) queue.push(Number(row.target_task_id));
    }
  }
  return false;
}

async function getFenixaVentureId() {
  const [rows] = await pool.query(`SELECT id FROM ventures WHERE slug = 'fenixa' LIMIT 1`);
  return rows[0] ? rows[0].id : null;
}

// Helper to determine venture and project scope (strictly Fenixa Solutions)
async function resolveProjectAndVenture(scope, projectId) {
  const pId = toId(projectId);
  if (!pId) return null;
  const project = await getAccessibleProject(scope, pId);
  if (!project) return null;
  const fenixaId = await getFenixaVentureId();
  if (!fenixaId || Number(project.venture_id) !== Number(fenixaId)) return null;
  return { project, ventureId: fenixaId };
}

// Generate a unique monotonic issue key like FEN-42 atomically per project
async function generateNextKey(projectId, prefix = 'FEN', client = pgPool) {
  return allocateIssueKey(projectId, prefix, client);
}

// ==========================================
// 1. EPICS & PRODUCT REQUIREMENTS (PRD)
// ==========================================

const getEpics = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);
    const params = [];
    const whereParts = [`v.slug = 'fenixa'`, projectWhere(scope, 'p', params)];

    if (projectId) {
      const resolved = await resolveProjectAndVenture(scope, projectId);
      if (!resolved) return fail(res, 404, 'Project not found');
      params.push(projectId);
      whereParts.push(`e.project_id = $${params.length}`);
    }

    const sql = `
      SELECT e.*,
        p.name as project_name, v.name as venture_name,
        u.full_name as owner_name, u.avatar_url as owner_avatar,
        COUNT(t.id)::int as total_issues,
        COUNT(CASE WHEN t.status = 'completed' THEN 1 END)::int as completed_issues,
        COALESCE(SUM(t.story_points), 0)::int as total_points,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.story_points ELSE 0 END), 0)::int as completed_points
      FROM software_epics e
      JOIN projects p ON e.project_id = p.id
      JOIN ventures v ON e.venture_id = v.id
      LEFT JOIN users u ON e.owner_id = u.id
      LEFT JOIN tasks t ON t.epic_id = e.id
      WHERE ${whereParts.join(' AND ')}
      GROUP BY e.id, p.name, v.name, u.full_name, u.avatar_url
      ORDER BY e.created_at DESC
    `;
    const [epics] = await pool.query(sql, params);
    return res.json({ success: true, data: epics });
  } catch (error) {
    console.error('getEpics error:', error);
    return fail(res, 500, 'Failed to fetch epics');
  }
};

const createEpic = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, title, summary, prd_content, priority = 'medium', key } = req.body;
    if (!project_id || !title) return fail(res, 400, 'Project ID and Title are required');

    const resolved = await resolveProjectAndVenture(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found or accessible');

    const epicKey = key || `FEN-E${Date.now().toString().slice(-4)}`;
    const [result] = await pool.query(
      `INSERT INTO software_epics (project_id, venture_id, key, title, summary, prd_content, priority, owner_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [project_id, resolved.ventureId, epicKey, title, summary || null, prd_content || null, priority, scope.userId]
    );

    const id = result.insertId;
    await logAudit(scope.userId, 'CREATE_EPIC', 'software_epic', id, { title, key: epicKey, project_id });
    return res.status(201).json({ success: true, data: { id, key: epicKey, title } });
  } catch (error) {
    console.error('createEpic error:', error);
    return fail(res, 500, 'Failed to create epic');
  }
};

const updateEpic = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Epic not found');

    const [existing] = await pool.query(`SELECT * FROM software_epics WHERE id = ?`, [id]);
    if (!existing.length) return fail(res, 404, 'Epic not found');
    const epic = existing[0];

    const resolved = await resolveProjectAndVenture(scope, epic.project_id);
    if (!resolved) return fail(res, 403, 'Permission denied');

    const { title, summary, prd_content, status, priority } = req.body;
    const updates = [];
    const params = [];

    if (title) { updates.push('title = ?'); params.push(title); }
    if (summary !== undefined) { updates.push('summary = ?'); params.push(summary); }
    if (prd_content !== undefined) { updates.push('prd_content = ?'); params.push(prd_content); }
    if (status) { updates.push('status = ?'); params.push(status); }
    if (priority) { updates.push('priority = ?'); params.push(priority); }

    if (updates.length > 0) {
      params.push(id);
      await pool.query(`UPDATE software_epics SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);
    }

    return res.json({ success: true, message: 'Epic updated' });
  } catch (error) {
    console.error('updateEpic error:', error);
    return fail(res, 500, 'Failed to update epic');
  }
};

const deleteEpic = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Epic not found');

    const [existing] = await pool.query(`SELECT * FROM software_epics WHERE id = ?`, [id]);
    if (!existing.length) return fail(res, 404, 'Epic not found');
    const epic = existing[0];

    const resolved = await resolveProjectAndVenture(scope, epic.project_id);
    if (!resolved || scope.level > 5) return fail(res, 403, 'Permission denied');

    await pool.query(`DELETE FROM software_epics WHERE id = ?`, [id]);
    return res.json({ success: true, message: 'Epic deleted' });
  } catch (error) {
    console.error('deleteEpic error:', error);
    return fail(res, 500, 'Failed to delete epic');
  }
};

// ==========================================
// 2. SPRINTS & RETROSPECTIVES
// ==========================================

const getSprints = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);
    const params = [];
    const whereParts = [`v.slug = 'fenixa'`, projectWhere(scope, 'p', params)];

    if (projectId) {
      const resolved = await resolveProjectAndVenture(scope, projectId);
      if (!resolved) return fail(res, 404, 'Project not found');
      params.push(projectId);
      whereParts.push(`s.project_id = $${params.length}`);
    }

    const sql = `
      SELECT s.*,
        p.name as project_name,
        COUNT(t.id)::int as total_issues,
        COUNT(CASE WHEN t.status = 'completed' THEN 1 END)::int as completed_issues,
        COALESCE(SUM(t.story_points), 0)::int as total_points,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.story_points ELSE 0 END), 0)::int as completed_points
      FROM sprints s
      JOIN projects p ON s.project_id = p.id
      JOIN ventures v ON s.venture_id = v.id
      LEFT JOIN tasks t ON t.sprint_id = s.id
      WHERE ${whereParts.join(' AND ')}
      GROUP BY s.id, p.name
      ORDER BY s.created_at DESC
    `;
    const [sprints] = await pool.query(sql, params);
    return res.json({ success: true, data: sprints });
  } catch (error) {
    console.error('getSprints error:', error);
    return fail(res, 500, 'Failed to fetch sprints');
  }
};

const createSprint = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, name, goal, start_date, end_date } = req.body;
    if (!project_id || !name) return fail(res, 400, 'Project ID and Sprint Name are required');

    const resolved = await resolveProjectAndVenture(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found or accessible');

    const [result] = await pool.query(
      `INSERT INTO sprints (project_id, venture_id, name, goal, start_date, end_date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'planned') RETURNING id`,
      [project_id, resolved.ventureId, name, goal || null, start_date || null, end_date || null]
    );

    const id = result.insertId;
    await logAudit(scope.userId, 'CREATE_SPRINT', 'sprint', id, { name, project_id });
    return res.status(201).json({ success: true, data: { id, name } });
  } catch (error) {
    console.error('createSprint error:', error);
    return fail(res, 500, 'Failed to create sprint');
  }
};

const updateSprint = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Sprint not found');

    const [existing] = await pool.query(`SELECT * FROM sprints WHERE id = ?`, [id]);
    if (!existing.length) return fail(res, 404, 'Sprint not found');
    const sprint = existing[0];

    const resolved = await resolveProjectAndVenture(scope, sprint.project_id);
    if (!resolved) return fail(res, 403, 'Permission denied');

    const { name, goal, status, start_date, end_date } = req.body;
    const updates = [];
    const params = [];

    if (name) { updates.push('name = ?'); params.push(name); }
    if (goal !== undefined) { updates.push('goal = ?'); params.push(goal); }
    if (status) { updates.push('status = ?'); params.push(status); }
    if (start_date !== undefined) { updates.push('start_date = ?'); params.push(start_date || null); }
    if (end_date !== undefined) { updates.push('end_date = ?'); params.push(end_date || null); }

    if (updates.length > 0) {
      params.push(id);
      await pool.query(`UPDATE sprints SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);
    }

    return res.json({ success: true, message: 'Sprint updated' });
  } catch (error) {
    console.error('updateSprint error:', error);
    return fail(res, 500, 'Failed to update sprint');
  }
};

const getSprintRetros = async (req, res) => {
  try {
    const { scope } = req;
    const sprintId = toId(req.params.id);
    if (!sprintId) return fail(res, 404, 'Sprint not found');

    const [sprintRows] = await pool.query(`SELECT project_id FROM sprints WHERE id = ?`, [sprintId]);
    if (!sprintRows.length) return fail(res, 404, 'Sprint not found');
    const resolved = await resolveProjectAndVenture(scope, sprintRows[0].project_id);
    if (!resolved) return fail(res, 403, 'Permission denied');

    const [notes] = await pool.query(
      `SELECT n.*, u.full_name as author_name, u.avatar_url as author_avatar
       FROM sprint_notes n
       JOIN users u ON n.author_id = u.id
       WHERE n.sprint_id = ?
       ORDER BY n.created_at ASC`,
      [sprintId]
    );
    return res.json({ success: true, data: notes });
  } catch (error) {
    console.error('getSprintRetros error:', error);
    return fail(res, 500, 'Failed to fetch retrospective notes');
  }
};

const createSprintRetro = async (req, res) => {
  try {
    const { scope } = req;
    const sprintId = toId(req.params.id);
    if (!sprintId) return fail(res, 404, 'Sprint not found');

    const [sprintRows] = await pool.query(`SELECT project_id FROM sprints WHERE id = ?`, [sprintId]);
    if (!sprintRows.length) return fail(res, 404, 'Sprint not found');
    const resolved = await resolveProjectAndVenture(scope, sprintRows[0].project_id);
    if (!resolved) return fail(res, 403, 'Permission denied');

    const { category, content } = req.body;
    if (!content) return fail(res, 400, 'Content is required');

    const [result] = await pool.query(
      `INSERT INTO sprint_notes (sprint_id, author_id, category, content)
       VALUES (?, ?, ?, ?) RETURNING id`,
      [sprintId, scope.userId, category || 'went_well', content]
    );

    return res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (error) {
    console.error('createSprintRetro error:', error);
    return fail(res, 500, 'Failed to create retrospective note');
  }
};

// ==========================================
// 3. SOFTWARE RELEASES / VERSIONS
// ==========================================

const getReleases = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);
    const params = [];
    const whereParts = [`v.slug = 'fenixa'`, projectWhere(scope, 'p', params)];

    if (projectId) {
      const resolved = await resolveProjectAndVenture(scope, projectId);
      if (!resolved) return fail(res, 404, 'Project not found');
      params.push(projectId);
      whereParts.push(`r.project_id = $${params.length}`);
    }

    const sql = `
      SELECT r.*,
        p.name as project_name,
        COUNT(t.id)::int as total_issues,
        COUNT(CASE WHEN t.status = 'completed' THEN 1 END)::int as completed_issues
      FROM software_releases r
      JOIN projects p ON r.project_id = p.id
      JOIN ventures v ON r.venture_id = v.id
      LEFT JOIN tasks t ON t.release_id = r.id
      WHERE ${whereParts.join(' AND ')}
      GROUP BY r.id, p.name
      ORDER BY r.release_date DESC NULLS LAST, r.created_at DESC
    `;
    const [releases] = await pool.query(sql, params);
    return res.json({ success: true, data: releases });
  } catch (error) {
    console.error('getReleases error:', error);
    return fail(res, 500, 'Failed to fetch releases');
  }
};

const createRelease = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, version_name, description, release_date, release_notes } = req.body;
    if (!project_id || !version_name) return fail(res, 400, 'Project ID and Version Name are required');

    const resolved = await resolveProjectAndVenture(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found');

    const [result] = await pool.query(
      `INSERT INTO software_releases (project_id, venture_id, version_name, description, release_date, release_notes, status)
       VALUES (?, ?, ?, ?, ?, ?, 'unreleased') RETURNING id`,
      [project_id, resolved.ventureId, version_name, description || null, release_date || null, release_notes || null]
    );

    return res.status(201).json({ success: true, data: { id: result.insertId, version_name } });
  } catch (error) {
    console.error('createRelease error:', error);
    return fail(res, 500, 'Failed to create release');
  }
};

const updateRelease = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Release not found');

    const [existing] = await pool.query(`SELECT * FROM software_releases WHERE id = ?`, [id]);
    if (!existing.length) return fail(res, 404, 'Release not found');
    const rel = existing[0];

    const resolved = await resolveProjectAndVenture(scope, rel.project_id);
    if (!resolved) return fail(res, 403, 'Permission denied');

    const { version_name, description, status, release_date, release_notes } = req.body;
    const updates = [];
    const params = [];

    if (version_name) { updates.push('version_name = ?'); params.push(version_name); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (status) { updates.push('status = ?'); params.push(status); }
    if (release_date !== undefined) { updates.push('release_date = ?'); params.push(release_date || null); }
    if (release_notes !== undefined) { updates.push('release_notes = ?'); params.push(release_notes || null); }

    if (updates.length > 0) {
      params.push(id);
      await pool.query(`UPDATE software_releases SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    return res.json({ success: true, message: 'Release updated' });
  } catch (error) {
    console.error('updateRelease error:', error);
    return fail(res, 500, 'Failed to update release');
  }
};

// ==========================================
// 4. SOFTWARE ISSUES / USER STORIES / BUGS
// ==========================================

const getSoftwareIssues = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, sprint_id, epic_id, issue_type, status, release_id } = req.query;

    const params = [];
    const whereParts = [`v.slug = 'fenixa'`, taskWhere(scope, 't', params)];

    if (project_id) {
      const resolved = await resolveProjectAndVenture(scope, project_id);
      if (!resolved) return fail(res, 404, 'Project not found');
      params.push(toId(project_id));
      whereParts.push(`t.project_id = $${params.length}`);
    }

    if (sprint_id !== undefined) {
      if (sprint_id === 'backlog') {
        whereParts.push(`t.sprint_id IS NULL`);
      } else if (toId(sprint_id)) {
        params.push(toId(sprint_id));
        whereParts.push(`t.sprint_id = $${params.length}`);
      }
    }

    if (epic_id && toId(epic_id)) {
      params.push(toId(epic_id));
      whereParts.push(`t.epic_id = $${params.length}`);
    }

    if (release_id && toId(release_id)) {
      params.push(toId(release_id));
      whereParts.push(`t.release_id = $${params.length}`);
    }

    if (issue_type) {
      params.push(issue_type);
      whereParts.push(`t.issue_type = $${params.length}`);
    }

    if (status) {
      params.push(status);
      whereParts.push(`t.status = $${params.length}`);
    }

    const sql = `
      SELECT t.*,
        u.full_name as assigned_to_name, u.avatar_url as assigned_to_avatar,
        s.name as sprint_name, s.status as sprint_status,
        e.title as epic_title, e.key as epic_key,
        r.version_name as release_version,
        p.name as project_name,
        (
          SELECT json_agg(json_build_object('id', u2.id, 'name', u2.full_name, 'avatar', u2.avatar_url))
          FROM task_assignees ta
          JOIN users u2 ON ta.user_id = u2.id
          WHERE ta.task_id = t.id
        ) as assignees,
        (SELECT COUNT(*)::int FROM task_comments tc WHERE tc.task_id = t.id) as comment_count,
        (SELECT COUNT(*)::int FROM tasks sub WHERE sub.parent_task_id = t.id) as subtask_count
      FROM tasks t
      JOIN ventures v ON t.venture_id = v.id
      LEFT JOIN users u ON t.assigned_to = u.id
      LEFT JOIN sprints s ON t.sprint_id = s.id
      LEFT JOIN software_epics e ON t.epic_id = e.id
      LEFT JOIN software_releases r ON t.release_id = r.id
      LEFT JOIN projects p ON t.project_id = p.id
      WHERE ${whereParts.join(' AND ')}
      ORDER BY t.board_order ASC, t.created_at DESC
    `;
    const [issues] = await pool.query(sql, params);
    return res.json({ success: true, data: issues.map((i) => ({ ...i, assignees: i.assignees || [] })) });
  } catch (error) {
    console.error('getSoftwareIssues error:', error);
    return fail(res, 500, 'Failed to fetch software issues');
  }
};

const createSoftwareIssue = async (req, res) => {
  try {
    const { scope } = req;
    const {
      project_id, title, description, issue_type = 'story', priority = 'medium',
      story_points, sprint_id, epic_id, release_id, estimate_hours, environment,
      steps_to_reproduce, acceptance_criteria, assigned_to
    } = req.body;

    if (!project_id || !title) return fail(res, 400, 'Project ID and Title are required');

    const resolved = await resolveProjectAndVenture(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found');

    const sprintId = toId(sprint_id);
    const epicId = toId(epic_id);
    const releaseId = toId(release_id);
    for (const [tbl, val, lbl] of [
      ['sprints', sprintId, 'Sprint'],
      ['software_epics', epicId, 'Epic'],
      ['software_releases', releaseId, 'Release'],
    ]) {
      const check = await verifySameProject(tbl, val, project_id, lbl);
      if (!check.ok) return fail(res, 400, check.message);
    }

    const assigneeId = toId(assigned_to) || scope.userId;
    const client = await pgPool.connect();
    let taskId;
    let issueKey;
    try {
      await client.query('BEGIN');
      issueKey = await generateNextKey(project_id, 'FEN', client);
      const { rows: inserted } = await client.query(
        `INSERT INTO tasks (
          title, description, status, priority, assigned_to, assigned_by,
          venture_id, project_id, issue_key, issue_type, story_points, sprint_id,
          epic_id, release_id, estimate_hours, environment, steps_to_reproduce, acceptance_criteria, board_order
        ) VALUES ($1, $2, 'pending', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING id`,
        [
          title, description || null, priority, assigneeId, scope.userId,
          resolved.ventureId, project_id, issueKey, issue_type, story_points || null,
          sprintId, epicId, releaseId, estimate_hours || null,
          environment || null, steps_to_reproduce || null, acceptance_criteria || null, 0
        ]
      );
      taskId = inserted[0]?.id;
      if (taskId) {
        await client.query('INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [taskId, assigneeId]);
      }
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    return res.status(201).json({ success: true, data: { id: taskId, issue_key: issueKey, title } });
  } catch (error) {
    console.error('createSoftwareIssue error:', error);
    return fail(res, 500, 'Failed to create software issue');
  }
};

const updateSoftwareIssue = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const task = await getAccessibleTask(scope, id);
    if (!task) return fail(res, 404, 'Issue not found');

    const fenixaId = await getFenixaVentureId();
    if (!fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    const {
      title, description, status, priority, issue_type, story_points, sprint_id,
      epic_id, release_id, estimate_hours, time_spent_hours, resolution, environment,
      steps_to_reproduce, acceptance_criteria, board_order, assigned_to
    } = req.body;

    if (status && !VALID_STATUSES.has(status)) return fail(res, 400, 'Invalid status');
    if (priority && !VALID_PRIORITIES.has(priority)) return fail(res, 400, 'Invalid priority');
    if (issue_type && !VALID_ISSUE_TYPES.has(issue_type)) return fail(res, 400, 'Invalid issue type');

    for (const [tbl, val, lbl] of [
      ['sprints', sprint_id !== undefined ? toId(sprint_id) : null, 'Sprint'],
      ['software_epics', epic_id !== undefined ? toId(epic_id) : null, 'Epic'],
      ['software_releases', release_id !== undefined ? toId(release_id) : null, 'Release'],
    ]) {
      if (val !== null) {
        const check = await verifySameProject(tbl, val, task.project_id, lbl);
        if (!check.ok) return fail(res, 400, check.message);
      }
    }

    const updates = [];
    const params = [];

    if (title) { updates.push('title = ?'); params.push(title); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (status) { updates.push('status = ?'); params.push(status); }
    if (priority) { updates.push('priority = ?'); params.push(priority); }
    if (issue_type) { updates.push('issue_type = ?'); params.push(issue_type); }
    if (story_points !== undefined) { updates.push('story_points = ?'); params.push(story_points === null ? null : Math.max(0, Number(story_points))); }
    if (sprint_id !== undefined) { updates.push('sprint_id = ?'); params.push(toId(sprint_id)); }
    if (epic_id !== undefined) { updates.push('epic_id = ?'); params.push(toId(epic_id)); }
    if (release_id !== undefined) { updates.push('release_id = ?'); params.push(toId(release_id)); }
    if (estimate_hours !== undefined) { updates.push('estimate_hours = ?'); params.push(estimate_hours); }
    if (time_spent_hours !== undefined) { updates.push('time_spent_hours = ?'); params.push(time_spent_hours); }
    if (resolution !== undefined) { updates.push('resolution = ?'); params.push(resolution); }
    if (environment !== undefined) { updates.push('environment = ?'); params.push(environment); }
    if (steps_to_reproduce !== undefined) { updates.push('steps_to_reproduce = ?'); params.push(steps_to_reproduce); }
    if (acceptance_criteria !== undefined) { updates.push('acceptance_criteria = ?'); params.push(acceptance_criteria); }
    if (board_order !== undefined) { updates.push('board_order = ?'); params.push(board_order); }
    if (assigned_to !== undefined) {
      const assigneeId = toId(assigned_to);
      updates.push('assigned_to = ?');
      params.push(assigneeId);
    }

    if (updates.length > 0) {
      params.push(id);
      await pool.query(`UPDATE tasks SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);
    }

    if (assigned_to !== undefined) {
      const assigneeId = toId(assigned_to);
      if (assigneeId) {
        await pool.query('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [id, assigneeId]);
      }
    }

    return res.json({ success: true, message: 'Issue updated' });
  } catch (error) {
    console.error('updateSoftwareIssue error:', error);
    return fail(res, 500, 'Failed to update software issue');
  }
};

const deleteSoftwareIssue = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const task = await getAccessibleTask(scope, id);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }
    if (scope.level > 5) return fail(res, 403, 'Permission denied');

    await pool.query(`DELETE FROM tasks WHERE id = ?`, [id]);
    await logAudit(scope.userId, 'DELETE_ISSUE', 'task', id, { issue_key: task.issue_key, title: task.title });
    return res.json({ success: true, message: 'Issue deleted' });
  } catch (error) {
    console.error('deleteSoftwareIssue error:', error);
    return fail(res, 500, 'Failed to delete software issue');
  }
};

// Comments
const getIssueComments = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    const [comments] = await pool.query(
      `SELECT c.*, u.full_name as author_name, u.avatar_url as author_avatar
       FROM task_comments c
       JOIN users u ON c.author_id = u.id
       WHERE c.task_id = ?
       ORDER BY c.created_at ASC`,
      [taskId]
    );
    return res.json({ success: true, data: comments });
  } catch (error) {
    console.error('getIssueComments error:', error);
    return fail(res, 500, 'Failed to fetch comments');
  }
};

const addIssueComment = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    const { content } = req.body;
    if (!content) return fail(res, 400, 'Comment content is required');

    const [result] = await pool.query(
      `INSERT INTO task_comments (task_id, author_id, content) VALUES (?, ?, ?) RETURNING id`,
      [taskId, scope.userId, content]
    );

    return res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (error) {
    console.error('addIssueComment error:', error);
    return fail(res, 500, 'Failed to add comment');
  }
};

// Issue Dependency Links
const getIssueLinks = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    const [links] = await pool.query(
      `SELECT l.id, l.link_type, l.source_task_id, l.target_task_id,
              t.issue_key as target_key, t.title as target_title, t.status as target_status, t.issue_type as target_type
       FROM task_links l
       JOIN tasks t ON l.target_task_id = t.id
       WHERE l.source_task_id = ?
       ORDER BY l.created_at DESC`,
      [taskId]
    );
    return res.json({ success: true, data: links });
  } catch (error) {
    console.error('getIssueLinks error:', error);
    return fail(res, 500, 'Failed to fetch issue links');
  }
};

const addIssueLink = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const targetId = toId(req.body.target_task_id);
    const linkType = req.body.link_type || 'relates_to';
    if (!targetId || targetId === taskId) return fail(res, 400, 'Valid target issue is required');
    if (!VALID_LINK_TYPES.has(linkType)) return fail(res, 400, 'Invalid link type');

    const fenixaId = await getFenixaVentureId();
    const [sourceTask, targetTask] = await Promise.all([
      getAccessibleTask(scope, taskId),
      getAccessibleTask(scope, targetId),
    ]);
    if (
      !sourceTask || !targetTask || !fenixaId ||
      Number(sourceTask.venture_id) !== Number(fenixaId) ||
      Number(targetTask.venture_id) !== Number(fenixaId)
    ) {
      return fail(res, 404, 'Issue not found');
    }
    if (Number(sourceTask.project_id) !== Number(targetTask.project_id)) {
      return fail(res, 400, 'Cannot link issues across different projects');
    }

    if (await wouldCreateCycle(taskId, targetId, linkType)) {
      return fail(res, 400, 'Circular dependency or parent-child cycle is not allowed');
    }

    const [result] = await pool.query(
      `INSERT INTO task_links (source_task_id, target_task_id, link_type)
       VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
      [taskId, targetId, linkType]
    );
    return res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (error) {
    console.error('addIssueLink error:', error);
    return fail(res, 500, 'Failed to add issue link');
  }
};

const deleteIssueLink = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const linkId = toId(req.params.linkId);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    await pool.query(`DELETE FROM task_links WHERE id = ? AND source_task_id = ?`, [linkId, taskId]);
    return res.json({ success: true, message: 'Link removed' });
  } catch (error) {
    console.error('deleteIssueLink error:', error);
    return fail(res, 500, 'Failed to remove issue link');
  }
};

// Subtasks
const getIssueSubtasks = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }

    const [subtasks] = await pool.query(
      `SELECT t.id, t.issue_key, t.title, t.status, t.priority, t.assigned_to, u.full_name as assigned_to_name
       FROM tasks t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.parent_task_id = ?
       ORDER BY t.created_at ASC`,
      [taskId]
    );
    return res.json({ success: true, data: subtasks });
  } catch (error) {
    console.error('getIssueSubtasks error:', error);
    return fail(res, 500, 'Failed to fetch subtasks');
  }
};

const createIssueSubtask = async (req, res) => {
  try {
    const { scope } = req;
    const parentId = toId(req.params.id);
    const parent = await getAccessibleTask(scope, parentId);
    const fenixaId = await getFenixaVentureId();
    if (!parent || !fenixaId || Number(parent.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Parent issue not found');
    }

    const { title } = req.body;
    if (!title || !String(title).trim()) return fail(res, 400, 'Subtask title is required');

    const client = await pgPool.connect();
    let subtaskId;
    let issueKey;
    try {
      await client.query('BEGIN');
      issueKey = await generateNextKey(parent.project_id, 'FEN', client);
      const { rows: inserted } = await client.query(
        `INSERT INTO tasks (
          title, status, priority, assigned_to, assigned_by, venture_id, project_id,
          parent_task_id, issue_key, issue_type, sprint_id, epic_id
        ) VALUES ($1, 'pending', $2, $3, $4, $5, $6, $7, $8, 'subtask', $9, $10) RETURNING id`,
        [
          String(title).trim(), parent.priority || 'medium', parent.assigned_to || scope.userId,
          scope.userId, fenixaId, parent.project_id, parentId, issueKey,
          parent.sprint_id || null, parent.epic_id || null
        ]
      );
      subtaskId = inserted[0]?.id;
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    return res.status(201).json({ success: true, data: { id: subtaskId, issue_key: issueKey, title: String(title).trim() } });
  } catch (error) {
    console.error('createIssueSubtask error:', error);
    return fail(res, 500, 'Failed to create subtask');
  }
};

// Watchers & Activity
const getIssueWatchers = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }
    const [rows] = await pool.query(
      `SELECT u.id, u.full_name, u.avatar_url, w.created_at
       FROM task_watchers w JOIN users u ON w.user_id = u.id
       WHERE w.task_id = ? ORDER BY w.created_at ASC`,
      [taskId]
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('getIssueWatchers error:', error);
    return fail(res, 500, 'Failed to fetch watchers');
  }
};

const addIssueWatcher = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const userId = toId(req.body.user_id) || scope.userId;
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }
    await pool.query(
      `INSERT INTO task_watchers (task_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING`,
      [taskId, userId]
    );
    return res.status(201).json({ success: true, message: 'Watcher added' });
  } catch (error) {
    console.error('addIssueWatcher error:', error);
    return fail(res, 500, 'Failed to add watcher');
  }
};

const removeIssueWatcher = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const targetUserId = toId(req.params.userId) || scope.userId;
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }
    await pool.query(`DELETE FROM task_watchers WHERE task_id = ? AND user_id = ?`, [taskId, targetUserId]);
    return res.json({ success: true, message: 'Watcher removed' });
  } catch (error) {
    console.error('removeIssueWatcher error:', error);
    return fail(res, 500, 'Failed to remove watcher');
  }
};

const getIssueActivity = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    const fenixaId = await getFenixaVentureId();
    if (!task || !fenixaId || Number(task.venture_id) !== Number(fenixaId)) {
      return fail(res, 404, 'Issue not found');
    }
    const [rows] = await pool.query(
      `SELECT a.*, u.full_name as actor_name
       FROM task_activity a LEFT JOIN users u ON a.actor_id = u.id
       WHERE a.task_id = ? ORDER BY a.created_at DESC LIMIT 100`,
      [taskId]
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('getIssueActivity error:', error);
    return fail(res, 500, 'Failed to fetch activity');
  }
};

// Analytics & Velocity
const getSoftwareMetrics = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);

    const taskParams = [];
    const taskWhereParts = [`v.slug = 'fenixa'`, taskWhere(scope, 't', taskParams)];

    const sprintParams = [];
    const sprintWhereParts = [`v.slug = 'fenixa'`, projectWhere(scope, 'p', sprintParams)];

    if (projectId) {
      const resolved = await resolveProjectAndVenture(scope, projectId);
      if (!resolved) return fail(res, 404, 'Project not found');
      taskParams.push(projectId);
      taskWhereParts.push(`t.project_id = $${taskParams.length}`);
      sprintParams.push(projectId);
      sprintWhereParts.push(`s.project_id = $${sprintParams.length}`);
    }

    const [types] = await pool.query(
      `SELECT COALESCE(t.issue_type, 'task') as type, COUNT(*)::int as count
       FROM tasks t
       JOIN ventures v ON t.venture_id = v.id
       WHERE ${taskWhereParts.join(' AND ')}
       GROUP BY t.issue_type`,
      taskParams
    );

    const [statuses] = await pool.query(
      `SELECT t.status, COUNT(*)::int as count
       FROM tasks t
       JOIN ventures v ON t.venture_id = v.id
       WHERE ${taskWhereParts.join(' AND ')}
       GROUP BY t.status`,
      taskParams
    );

    const [sprintVelocity] = await pool.query(
      `SELECT s.id, s.name,
        COALESCE(SUM(t.story_points), 0)::int as committed_points,
        COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.story_points ELSE 0 END), 0)::int as completed_points
       FROM sprints s
       JOIN projects p ON s.project_id = p.id
       JOIN ventures v ON s.venture_id = v.id
       LEFT JOIN tasks t ON t.sprint_id = s.id
       WHERE ${sprintWhereParts.join(' AND ')}
       GROUP BY s.id, s.name, s.created_at
       ORDER BY s.created_at ASC LIMIT 6`,
      sprintParams
    );

    return res.json({
      success: true,
      data: {
        types,
        statuses,
        velocity: sprintVelocity
      }
    });
  } catch (error) {
    console.error('getSoftwareMetrics error:', error);
    return fail(res, 500, 'Failed to fetch software metrics');
  }
};

module.exports = {
  getEpics, createEpic, updateEpic, deleteEpic,
  getSprints, createSprint, updateSprint, getSprintRetros, createSprintRetro,
  getReleases, createRelease, updateRelease,
  getSoftwareIssues, createSoftwareIssue, updateSoftwareIssue, deleteSoftwareIssue,
  getIssueComments, addIssueComment,
  getIssueLinks, addIssueLink, deleteIssueLink,
  getIssueSubtasks, createIssueSubtask,
  getIssueWatchers, addIssueWatcher, removeIssueWatcher,
  getIssueActivity,
  getSoftwareMetrics
};
