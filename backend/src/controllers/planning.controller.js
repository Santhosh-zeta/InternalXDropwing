const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { toId, getAccessibleProject, getAccessibleTask, projectWhere, canAccessVenture } = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const VALID_DEP_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);

function durationDays(task) {
  if (task.planned_start && task.planned_end) {
    const s = new Date(task.planned_start).getTime();
    const e = new Date(task.planned_end).getTime();
    const d = Math.round((e - s) / 86_400_000) + 1;
    if (d > 0) return d;
  }
  if (task.estimate_hours && Number(task.estimate_hours) > 0) {
    return Math.max(1, Math.ceil(Number(task.estimate_hours) / 8));
  }
  return 1;
}

/**
 * Critical Path Method (CPM) over tasks & directed dependency links (blocks/depends_on).
 * Returns { criticalTaskIds, projectDurationDays, schedule }.
 */
function computeCriticalPath(tasks, links) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const adj = new Map(tasks.map((t) => [t.id, []]));
  const preds = new Map(tasks.map((t) => [t.id, []]));
  const inDeg = new Map(tasks.map((t) => [t.id, 0]));

  for (const l of links) {
    if (!byId.has(l.source_task_id) || !byId.has(l.target_task_id)) continue;
    if (l.link_type === 'blocks' || l.link_type === 'parent_of') {
      adj.get(l.source_task_id).push(l.target_task_id);
      preds.get(l.target_task_id).push(l.source_task_id);
      inDeg.set(l.target_task_id, (inDeg.get(l.target_task_id) || 0) + 1);
    } else if (l.link_type === 'depends_on' || l.link_type === 'is_blocked_by') {
      adj.get(l.target_task_id).push(l.source_task_id);
      preds.get(l.source_task_id).push(l.target_task_id);
      inDeg.set(l.source_task_id, (inDeg.get(l.source_task_id) || 0) + 1);
    }
  }

  const queue = [];
  for (const [id, deg] of inDeg.entries()) {
    if (deg === 0) queue.push(id);
  }
  const topo = [];
  while (queue.length > 0) {
    const u = queue.shift();
    topo.push(u);
    for (const v of adj.get(u) || []) {
      inDeg.set(v, inDeg.get(v) - 1);
      if (inDeg.get(v) === 0) queue.push(v);
    }
  }

  const es = new Map();
  const ef = new Map();
  for (const id of topo) {
    const t = byId.get(id);
    const dur = durationDays(t);
    const pList = preds.get(id) || [];
    const start = pList.length ? Math.max(...pList.map((p) => ef.get(p) || 0)) : 0;
    es.set(id, start);
    ef.set(id, start + dur);
  }

  const projectDurationDays = topo.length ? Math.max(...topo.map((id) => ef.get(id) || 0)) : 0;
  const ls = new Map();
  const lf = new Map();
  for (let i = topo.length - 1; i >= 0; i -= 1) {
    const id = topo[i];
    const t = byId.get(id);
    const dur = durationDays(t);
    const succs = adj.get(id) || [];
    const finish = succs.length ? Math.min(...succs.map((s) => ls.get(s) ?? projectDurationDays)) : projectDurationDays;
    lf.set(id, finish);
    ls.set(id, finish - dur);
  }

  const criticalTaskIds = [];
  const schedule = {};
  for (const id of topo) {
    const slack = (ls.get(id) ?? 0) - (es.get(id) ?? 0);
    const isCritical = projectDurationDays > 0 && slack === 0;
    if (isCritical) criticalTaskIds.push(id);
    schedule[id] = {
      es: es.get(id) ?? 0,
      ef: ef.get(id) ?? 0,
      ls: ls.get(id) ?? 0,
      lf: lf.get(id) ?? 0,
      slack,
      isCritical,
      durationDays: durationDays(byId.get(id)),
    };
  }

  return { criticalTaskIds, projectDurationDays, schedule };
}

const getProjectWbs = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.id);
    const proj = await getAccessibleProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [tasks] = await pool.query(
      `SELECT t.id, t.title, t.status, t.priority, t.issue_key, t.issue_type, t.parent_task_id,
              t.wbs_code, t.planned_start, t.planned_end, t.baseline_start, t.baseline_end,
              t.baseline_hours, t.estimate_hours, t.time_spent_hours, t.dependency_type, t.lag_days,
              t.assigned_to, u.full_name AS assigned_to_name
       FROM tasks t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.project_id = $1
       ORDER BY COALESCE(t.wbs_code, ''), t.id ASC`,
      [projectId]
    );

    const taskIds = tasks.map((t) => t.id);
    let links = [];
    if (taskIds.length > 0) {
      const [linkRows] = await pool.query(
        `SELECT id, source_task_id, target_task_id, link_type
         FROM task_links
         WHERE source_task_id = ANY($1::int[]) AND target_task_id = ANY($1::int[])`,
        [taskIds]
      );
      links = linkRows;
    }

    const cpm = computeCriticalPath(tasks, links);

    let totalBaselineHours = 0;
    let totalActualHours = 0;
    let scheduleVarianceDays = 0;
    const items = tasks.map((t, idx) => {
      const baseH = Number(t.baseline_hours || t.estimate_hours || 0);
      const actH = Number(t.time_spent_hours || 0);
      totalBaselineHours += baseH;
      totalActualHours += actH;

      let itemSvDays = 0;
      if (t.baseline_end && t.planned_end) {
        itemSvDays = Math.round((new Date(t.baseline_end).getTime() - new Date(t.planned_end).getTime()) / 86_400_000);
        scheduleVarianceDays += itemSvDays;
      }

      const cpmInfo = cpm.schedule[t.id] || { es: 0, ef: 1, slack: 0, isCritical: false, durationDays: 1 };
      return {
        ...t,
        wbs_code: t.wbs_code || `${idx + 1}`,
        ...cpmInfo,
        scheduleVarianceDays: itemSvDays,
      };
    });

    const [milestones] = await pool.query(
      `SELECT * FROM project_milestones WHERE project_id = $1 ORDER BY due_date ASC NULLS LAST`,
      [projectId]
    );

    return res.json({
      success: true,
      data: {
        project: { id: proj.id, name: proj.name, health_status: proj.health_status, lifecycle_state: proj.lifecycle_state },
        items,
        links,
        milestones,
        summary: {
          totalTasks: items.length,
          completedTasks: items.filter((i) => i.status === 'completed').length,
          projectDurationDays: cpm.projectDurationDays,
          criticalTaskCount: cpm.criticalTaskIds.length,
          scheduleVarianceDays,
          effortVarianceHours: Number((totalBaselineHours - totalActualHours).toFixed(2)),
        },
      },
    });
  } catch (err) {
    console.error('getProjectWbs error:', err);
    return fail(res, 500, 'Failed to fetch project WBS');
  }
};

const updateTaskSchedule = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.id);
    const task = await getAccessibleTask(scope, taskId);
    if (!task) return fail(res, 404, 'Task not found');

    const { wbs_code, planned_start, planned_end, dependency_type, lag_days, estimate_hours } = req.body;
    if (planned_start && planned_end && new Date(planned_start) > new Date(planned_end)) {
      return fail(res, 400, 'Planned start date cannot be after planned end date');
    }
    if (dependency_type && !VALID_DEP_TYPES.has(dependency_type)) {
      return fail(res, 400, 'Invalid dependency type (use FS, SS, FF, or SF)');
    }

    await pool.query(
      `UPDATE tasks SET
        wbs_code = COALESCE($1, wbs_code),
        planned_start = COALESCE($2, planned_start),
        planned_end = COALESCE($3, planned_end),
        dependency_type = COALESCE($4, dependency_type),
        lag_days = COALESCE($5, lag_days),
        estimate_hours = COALESCE($6, estimate_hours),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $7`,
      [
        wbs_code !== undefined ? wbs_code : null,
        planned_start || null,
        planned_end || null,
        dependency_type || null,
        lag_days !== undefined ? parseInt(lag_days, 10) || 0 : null,
        estimate_hours !== undefined && estimate_hours !== '' ? Number(estimate_hours) : null,
        taskId,
      ]
    );
    return res.json({ success: true, message: 'Task schedule updated' });
  } catch (err) {
    console.error('updateTaskSchedule error:', err);
    return fail(res, 500, 'Failed to update task schedule');
  }
};

const listBaselines = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.id);
    const proj = await getAccessibleProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [rows] = await pool.query(
      `SELECT pb.*, u.full_name AS created_by_name
       FROM project_baselines pb LEFT JOIN users u ON pb.created_by = u.id
       WHERE pb.project_id = $1 ORDER BY pb.created_at DESC`,
      [projectId]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listBaselines error:', err);
    return fail(res, 500, 'Failed to fetch baselines');
  }
};

const createBaseline = async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { scope } = req;
    const projectId = toId(req.params.id);
    const proj = await getAccessibleProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const name = req.body.name ? String(req.body.name).trim() : `Baseline ${new Date().toISOString().slice(0, 10)}`;
    await client.query('BEGIN');
    const tasksRes = await client.query(
      `SELECT id, title, wbs_code, planned_start, planned_end, estimate_hours FROM tasks WHERE project_id = $1`,
      [projectId]
    );
    const blRes = await client.query(
      `INSERT INTO project_baselines (project_id, name, snapshot, created_by)
       VALUES ($1, $2, $3::jsonb, $4) RETURNING *`,
      [projectId, name, JSON.stringify(tasksRes.rows), scope.userId]
    );
    await client.query(
      `UPDATE tasks SET
        baseline_start = COALESCE(planned_start, baseline_start),
        baseline_end = COALESCE(planned_end, baseline_end),
        baseline_hours = COALESCE(estimate_hours, baseline_hours)
       WHERE project_id = $1`,
      [projectId]
    );
    await client.query('COMMIT');
    await logAudit(scope.userId, 'CREATE_BASELINE', 'project', projectId, { baseline_id: blRes.rows[0].id, name });
    return res.status(201).json({ success: true, data: blRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createBaseline error:', err);
    return fail(res, 500, 'Failed to create baseline');
  } finally {
    client.release();
  }
};

const listCalendars = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    let where = 'TRUE';
    if (!scope.global) {
      params.push(scope.ventureId);
      where = `(wc.venture_id IS NULL OR wc.venture_id = $1)`;
    }
    const [cals] = await pool.query(`SELECT * FROM work_calendars wc WHERE ${where} ORDER BY wc.id ASC`, params);
    const [holidays] = await pool.query(`SELECT * FROM calendar_holidays ORDER BY holiday_date ASC`);
    return res.json({
      success: true,
      data: cals.map((c) => ({ ...c, holidays: holidays.filter((h) => h.calendar_id === c.id) })),
    });
  } catch (err) {
    console.error('listCalendars error:', err);
    return fail(res, 500, 'Failed to fetch calendars');
  }
};

const createCalendar = async (req, res) => {
  try {
    const { scope } = req;
    const { name, working_days = [1, 2, 3, 4, 5], hours_per_day = 8, venture_id } = req.body;
    if (!name || !String(name).trim()) return fail(res, 400, 'Calendar name is required');
    const vId = scope.global ? (toId(venture_id) || null) : scope.ventureId;
    const [rows] = await pool.query(
      `INSERT INTO work_calendars (venture_id, name, working_days, hours_per_day)
       VALUES ($1, $2, $3::jsonb, $4) RETURNING *`,
      [vId, String(name).trim(), JSON.stringify(working_days), Number(hours_per_day) || 8]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('createCalendar error:', err);
    return fail(res, 500, 'Failed to create calendar');
  }
};

const addHoliday = async (req, res) => {
  try {
    const { scope } = req;
    const calId = toId(req.params.id);
    const { holiday_date, name } = req.body;
    if (!calId || !holiday_date || !name) return fail(res, 400, 'Holiday date and name are required');
    const [cals] = await pool.query(`SELECT * FROM work_calendars WHERE id = $1`, [calId]);
    if (!cals[0]) return fail(res, 404, 'Calendar not found');
    if (cals[0].venture_id != null && !canAccessVenture(scope, cals[0].venture_id)) return fail(res, 403, 'Access denied');

    await pool.query(
      `INSERT INTO calendar_holidays (calendar_id, holiday_date, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [calId, holiday_date, String(name).trim()]
    );
    return res.status(201).json({ success: true, message: 'Holiday added' });
  } catch (err) {
    console.error('addHoliday error:', err);
    return fail(res, 500, 'Failed to add holiday');
  }
};

const getProjectCapacity = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.id);
    const proj = await getAccessibleProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const weekStart = req.query.week_start || new Date().toISOString().slice(0, 10);
    // Strictly scoped to the project's venture (plus global oversight), never exposing other ventures' staff.
    const [users] = await pool.query(
      `SELECT u.id, u.full_name, u.department, u.designation, u.access_level,
              COALESCE(SUM(ra.allocated_hours), 0)::numeric AS allocated_hours
       FROM users u
       LEFT JOIN resource_allocations ra ON ra.user_id = u.id AND ra.week_start = $2
       WHERE u.is_active = TRUE AND u.access_level BETWEEN 3 AND 8
         AND (u.venture_id = $1 OR u.access_level <= 2)
       GROUP BY u.id, u.full_name, u.department, u.designation, u.access_level
       ORDER BY allocated_hours ASC, u.full_name ASC`,
      [proj.venture_id, weekStart]
    );

    const members = users.map((u) => {
      const allocated = Number(u.allocated_hours || 0);
      const weeklyCapacity = 40;
      const available = Math.max(0, weeklyCapacity - allocated);
      return {
        ...u,
        allocated_hours: allocated,
        weekly_capacity: weeklyCapacity,
        available_hours: available,
        utilization_pct: Math.round((allocated / weeklyCapacity) * 100),
      };
    });

    return res.json({ success: true, data: { week_start: weekStart, members } });
  } catch (err) {
    console.error('getProjectCapacity error:', err);
    return fail(res, 500, 'Failed to compute resource capacity');
  }
};

const upsertAllocation = async (req, res) => {
  try {
    const { scope } = req;
    const { user_id, project_id, week_start, allocated_hours, notes } = req.body;
    const uId = toId(user_id);
    const pId = toId(project_id);
    const hrs = Number(allocated_hours);
    if (!uId || !pId || !week_start || Number.isNaN(hrs) || hrs < 0 || hrs > 168) {
      return fail(res, 400, 'Valid user, project, week_start, and allocated_hours (0–168) are required');
    }

    const proj = await getAccessibleProject(scope, pId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [uRows] = await pool.query(`SELECT id, venture_id, access_level FROM users WHERE id = $1 AND is_active = TRUE`, [uId]);
    const targetUser = uRows[0];
    if (!targetUser || (targetUser.access_level > 2 && Number(targetUser.venture_id) !== Number(proj.venture_id))) {
      return fail(res, 403, 'Resource must belong to the project venture');
    }

    const [rows] = await pool.query(
      `INSERT INTO resource_allocations (user_id, project_id, venture_id, week_start, allocated_hours, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, project_id, week_start) DO UPDATE SET
         allocated_hours = EXCLUDED.allocated_hours,
         notes = EXCLUDED.notes
       RETURNING *`,
      [uId, pId, proj.venture_id, week_start, hrs, notes || null]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('upsertAllocation error:', err);
    return fail(res, 500, 'Failed to save allocation');
  }
};

const getPortfolioRoadmap = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    const pred = projectWhere(scope, 'p', params);
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.status, p.health_status, p.lifecycle_state, p.start_date, p.end_date,
              v.name AS venture_name,
              COUNT(t.id)::int AS total_tasks,
              COUNT(CASE WHEN t.status = 'completed' THEN 1 END)::int AS completed_tasks
       FROM projects p
       LEFT JOIN ventures v ON p.venture_id = v.id
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE ${pred}
       GROUP BY p.id, v.name
       ORDER BY p.start_date ASC NULLS LAST, p.id ASC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('getPortfolioRoadmap error:', err);
    return fail(res, 500, 'Failed to fetch portfolio roadmap');
  }
};

module.exports = {
  getProjectWbs,
  updateTaskSchedule,
  listBaselines,
  createBaseline,
  listCalendars,
  createCalendar,
  addHoliday,
  getProjectCapacity,
  upsertAllocation,
  getPortfolioRoadmap,
};
