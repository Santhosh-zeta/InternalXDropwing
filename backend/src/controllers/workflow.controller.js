const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { emitAutomationEvent } = require('../services/automation.service');
const { toId, getAccessibleProject, getAccessibleTask, canAccessVenture } = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const listWorkflows = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    let where = 'TRUE';
    if (!scope.global) {
      params.push(scope.ventureId);
      where = `(w.venture_id IS NULL OR w.venture_id = $1)`;
    }
    const [rows] = await pool.query(
      `SELECT w.*, v.name AS venture_name, p.name AS project_name,
        (SELECT COUNT(*)::int FROM workflow_statuses ws WHERE ws.workflow_id = w.id) AS status_count,
        (SELECT COUNT(*)::int FROM workflow_transitions wt WHERE wt.workflow_id = w.id) AS transition_count
       FROM workflows w
       LEFT JOIN ventures v ON w.venture_id = v.id
       LEFT JOIN projects p ON w.project_id = p.id
       WHERE ${where}
       ORDER BY w.updated_at DESC, w.id DESC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listWorkflows error:', err);
    return fail(res, 500, 'Failed to fetch workflows');
  }
};

const getWorkflow = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Workflow not found');

    const [wfRows] = await pool.query(`SELECT * FROM workflows WHERE id = $1`, [id]);
    const wf = wfRows[0];
    if (!wf) return fail(res, 404, 'Workflow not found');
    if (wf.venture_id != null && !canAccessVenture(scope, wf.venture_id)) {
      return fail(res, 403, 'Access denied');
    }

    const [statuses] = await pool.query(
      `SELECT * FROM workflow_statuses WHERE workflow_id = $1 ORDER BY sort_order ASC, id ASC`,
      [id]
    );
    const [transitions] = await pool.query(
      `SELECT * FROM workflow_transitions WHERE workflow_id = $1 ORDER BY id ASC`,
      [id]
    );
    return res.json({ success: true, data: { ...wf, statuses, transitions } });
  } catch (err) {
    console.error('getWorkflow error:', err);
    return fail(res, 500, 'Failed to fetch workflow');
  }
};

const createWorkflow = async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { scope } = req;
    const { name, description, venture_id, project_id, work_item_type, statuses = [], transitions = [] } = req.body;
    if (!name || !String(name).trim()) return fail(res, 400, 'Workflow name is required');

    let targetVentureId = scope.global ? (toId(venture_id) || null) : scope.ventureId;
    if (project_id) {
      const proj = await getAccessibleProject(scope, project_id);
      if (!proj) return fail(res, 404, 'Project not found');
      targetVentureId = proj.venture_id;
    }

    await client.query('BEGIN');
    const wfRes = await client.query(
      `INSERT INTO workflows (venture_id, project_id, name, description, work_item_type, status, created_by)
       VALUES ($1, $2, $3, $4, $5, 'draft', $6) RETURNING *`,
      [targetVentureId, toId(project_id), String(name).trim(), description || null, work_item_type || null, scope.userId]
    );
    const wf = wfRes.rows[0];

    const keyToId = new Map();
    const defaultStatuses = statuses.length > 0 ? statuses : [
      { key: 'pending', name: 'To Do', category: 'todo', color: '#8b5cf6', sort_order: 0, is_initial: true, pos_x: 60, pos_y: 100 },
      { key: 'in-progress', name: 'In Progress', category: 'in_progress', color: '#0ea5e9', sort_order: 1, pos_x: 300, pos_y: 100 },
      { key: 'completed', name: 'Done', category: 'done', color: '#10b981', sort_order: 2, is_terminal: true, pos_x: 540, pos_y: 100 },
    ];

    for (let i = 0; i < defaultStatuses.length; i += 1) {
      const s = defaultStatuses[i];
      const stRes = await client.query(
        `INSERT INTO workflow_statuses
          (workflow_id, key, name, description, category, color, sort_order, is_initial, is_terminal, allow_reopen, pos_x, pos_y)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id, key`,
        [
          wf.id, s.key, s.name, s.description || null, s.category || 'todo', s.color || '#64748b',
          s.sort_order ?? i, Boolean(s.is_initial), Boolean(s.is_terminal), s.allow_reopen !== false,
          s.pos_x ?? i * 220 + 60, s.pos_y ?? 100,
        ]
      );
      keyToId.set(stRes.rows[0].key, stRes.rows[0].id);
    }

    const defaultTransitions = transitions.length > 0 ? transitions : (
      statuses.length === 0
        ? [
            { from_key: 'pending', to_key: 'in-progress', name: 'Start Work' },
            { from_key: 'in-progress', to_key: 'completed', name: 'Complete' },
            { from_key: 'completed', to_key: 'in-progress', name: 'Reopen' },
          ]
        : []
    );

    for (const t of defaultTransitions) {
      const fromId = t.from_status_id || (t.from_key ? keyToId.get(t.from_key) : null) || null;
      const toIdVal = t.to_status_id || (t.to_key ? keyToId.get(t.to_key) : null);
      if (!toIdVal) continue;
      await client.query(
        `INSERT INTO workflow_transitions
          (workflow_id, from_status_id, to_status_id, name, allowed_levels, required_fields, require_comment, require_attachment, require_approval, approval_mode, min_approvals)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11)`,
        [
          wf.id, fromId, toIdVal, t.name || 'Transition',
          JSON.stringify(t.allowed_levels || [1, 2, 3, 4, 5, 6, 7]),
          JSON.stringify(t.required_fields || []),
          Boolean(t.require_comment), Boolean(t.require_attachment),
          Boolean(t.require_approval), t.approval_mode || 'single', t.min_approvals || 1,
        ]
      );
    }

    await client.query('COMMIT');
    await logAudit(scope.userId, 'CREATE_WORKFLOW', 'workflow', wf.id, { name: wf.name });
    return res.status(201).json({ success: true, data: wf });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('createWorkflow error:', err);
    return fail(res, 500, 'Failed to create workflow');
  } finally {
    client.release();
  }
};

const updateWorkflow = async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    if (!id) return fail(res, 404, 'Workflow not found');

    const [wfRows] = await pool.query(`SELECT * FROM workflows WHERE id = $1`, [id]);
    const wf = wfRows[0];
    if (!wf) return fail(res, 404, 'Workflow not found');
    if (wf.venture_id != null && !canAccessVenture(scope, wf.venture_id)) {
      return fail(res, 403, 'Access denied');
    }

    const { name, description, status, statuses, transitions } = req.body;
    await client.query('BEGIN');

    await client.query(
      `UPDATE workflows SET
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        status = COALESCE($3, status),
        version = CASE WHEN $3 = 'published' THEN version + 1 ELSE version END,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [name || null, description !== undefined ? description : null, status || null, id]
    );

    if (Array.isArray(statuses)) {
      await client.query(`DELETE FROM workflow_transitions WHERE workflow_id = $1`, [id]);
      await client.query(`DELETE FROM workflow_statuses WHERE workflow_id = $1`, [id]);
      const keyToId = new Map();
      for (let i = 0; i < statuses.length; i += 1) {
        const s = statuses[i];
        const stRes = await client.query(
          `INSERT INTO workflow_statuses
            (workflow_id, key, name, description, category, color, sort_order, is_initial, is_terminal, allow_reopen, pos_x, pos_y)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id, key`,
          [
            id, s.key, s.name, s.description || null, s.category || 'todo', s.color || '#64748b',
            s.sort_order ?? i, Boolean(s.is_initial), Boolean(s.is_terminal), s.allow_reopen !== false,
            s.pos_x ?? i * 220 + 60, s.pos_y ?? 100,
          ]
        );
        keyToId.set(stRes.rows[0].key, stRes.rows[0].id);
      }
      if (Array.isArray(transitions)) {
        for (const t of transitions) {
          const fromId = t.from_key ? keyToId.get(t.from_key) || null : null;
          const toIdVal = t.to_key ? keyToId.get(t.to_key) : null;
          if (!toIdVal) continue;
          await client.query(
            `INSERT INTO workflow_transitions
              (workflow_id, from_status_id, to_status_id, name, allowed_levels, required_fields, require_comment, require_attachment, require_approval, approval_mode, min_approvals)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11)`,
            [
              id, fromId, toIdVal, t.name || 'Transition',
              JSON.stringify(t.allowed_levels || [1, 2, 3, 4, 5, 6, 7]),
              JSON.stringify(t.required_fields || []),
              Boolean(t.require_comment), Boolean(t.require_attachment),
              Boolean(t.require_approval), t.approval_mode || 'single', t.min_approvals || 1,
            ]
          );
        }
      }
    }

    await client.query('COMMIT');
    await logAudit(scope.userId, 'UPDATE_WORKFLOW', 'workflow', id, { status });
    return res.json({ success: true, message: 'Workflow updated' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('updateWorkflow error:', err);
    return fail(res, 500, 'Failed to update workflow');
  } finally {
    client.release();
  }
};

const assignWorkflowToProject = async (req, res) => {
  try {
    const { scope } = req;
    const workflowId = toId(req.params.id);
    const projectId = toId(req.body.project_id);
    if (!workflowId || !projectId) return fail(res, 400, 'Workflow and project IDs are required');

    const proj = await getAccessibleProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [wfRows] = await pool.query(`SELECT * FROM workflows WHERE id = $1`, [workflowId]);
    if (!wfRows[0]) return fail(res, 404, 'Workflow not found');

    await pool.query(`UPDATE projects SET workflow_id = $1 WHERE id = $2`, [workflowId, projectId]);
    await logAudit(scope.userId, 'ASSIGN_WORKFLOW', 'project', projectId, { workflow_id: workflowId });
    return res.json({ success: true, message: 'Workflow assigned to project' });
  } catch (err) {
    console.error('assignWorkflowToProject error:', err);
    return fail(res, 500, 'Failed to assign workflow');
  }
};

const transitionTask = async (req, res) => {
  try {
    const { scope } = req;
    const taskId = toId(req.params.taskId);
    const { to_status, comment, approver_ids = [] } = req.body;
    if (!taskId || !to_status) return fail(res, 400, 'Task ID and target status are required');

    const task = await getAccessibleTask(scope, taskId);
    if (!task) return fail(res, 404, 'Task not found');

    // Look up project workflow if configured
    let wfId = null;
    if (task.project_id) {
      const [pRows] = await pool.query(`SELECT workflow_id FROM projects WHERE id = $1`, [task.project_id]);
      wfId = pRows[0]?.workflow_id || null;
    }

    if (wfId) {
      const [wfRows] = await pool.query(`SELECT status FROM workflows WHERE id = $1`, [wfId]);
      if (wfRows[0]?.status === 'published') {
        const [statuses] = await pool.query(`SELECT * FROM workflow_statuses WHERE workflow_id = $1`, [wfId]);
        const fromSt = statuses.find((s) => s.key === task.status);
        const toSt = statuses.find((s) => s.key === to_status);
        if (!toSt) return fail(res, 400, `Status "${to_status}" is not defined in the project workflow`);
        if (fromSt && fromSt.is_terminal && !fromSt.allow_reopen) {
          return fail(res, 400, 'Completed items in this workflow cannot be reopened');
        }

        const [transitions] = await pool.query(
          `SELECT * FROM workflow_transitions
           WHERE workflow_id = $1 AND to_status_id = $2
             AND (from_status_id IS NULL OR from_status_id = $3)`,
          [wfId, toSt.id, fromSt ? fromSt.id : null]
        );
        const transition = transitions[0];
        if (!transition) {
          return fail(res, 400, `Transition from "${task.status}" to "${to_status}" is not allowed by workflow`);
        }

        const allowedLevels = Array.isArray(transition.allowed_levels) ? transition.allowed_levels : [];
        if (allowedLevels.length > 0 && !allowedLevels.includes(scope.level)) {
          return fail(res, 403, 'Your access level is not permitted to perform this transition');
        }

        if (transition.require_comment && (!comment || !String(comment).trim())) {
          return fail(res, 400, 'A comment is required for this transition');
        }

        const reqFields = Array.isArray(transition.required_fields) ? transition.required_fields : [];
        for (const f of reqFields) {
          if (task[f] == null || String(task[f]).trim() === '') {
            return fail(res, 400, `Field "${f}" must be populated before this transition`);
          }
        }

        if (transition.require_approval) {
          const [approvedRows] = await pool.query(
            `SELECT COUNT(*)::int AS cnt FROM workflow_approvals
             WHERE task_id = $1 AND transition_id = $2 AND status = 'approved'`,
            [taskId, transition.id]
          );
          if ((approvedRows[0]?.cnt || 0) < (transition.min_approvals || 1)) {
            if (Array.isArray(approver_ids) && approver_ids.length > 0) {
              for (let i = 0; i < approver_ids.length; i += 1) {
                const aId = toId(approver_ids[i]);
                if (aId) {
                  await pool.query(
                    `INSERT INTO workflow_approvals (task_id, transition_id, requested_by, approver_id, step_order, status)
                     VALUES ($1, $2, $3, $4, $5, 'pending')`,
                    [taskId, transition.id, scope.userId, aId, i + 1]
                  );
                }
              }
              return res.status(202).json({ success: true, pendingApproval: true, message: 'Approval requested' });
            }
            return fail(res, 403, 'Required workflow approval has not been granted yet');
          }
        }
      }
    }

    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE tasks SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`, [to_status, taskId]);
      await client.query(
        `INSERT INTO workflow_transition_history (task_id, workflow_id, from_status, to_status, actor_id, comment)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [taskId, wfId, task.status, to_status, scope.userId, comment || null]
      );
      await client.query(
        `INSERT INTO task_activity (task_id, actor_id, action, field_name, old_value, new_value)
         VALUES ($1, $2, 'STATUS_TRANSITION', 'status', $3, $4)`,
        [taskId, scope.userId, task.status, to_status]
      );
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    await emitAutomationEvent('task_status_changed', {
      ventureId: task.venture_id,
      projectId: task.project_id,
      entityType: 'task',
      entityId: taskId,
      payload: { from_status: task.status, to_status, assignee_id: task.assigned_to },
    });
    return res.json({ success: true, message: `Transitioned to ${to_status}` });
  } catch (err) {
    console.error('transitionTask error:', err);
    return fail(res, 500, 'Failed to transition task');
  }
};

const listPendingApprovals = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    let where = `wa.status = 'pending'`;
    if (!scope.global) {
      params.push(scope.userId);
      where += ` AND wa.approver_id = $1`;
    }
    const [rows] = await pool.query(
      `SELECT wa.*, t.title AS task_title, t.issue_key, wt.name AS transition_name, u.full_name AS requester_name
       FROM workflow_approvals wa
       JOIN tasks t ON wa.task_id = t.id
       JOIN workflow_transitions wt ON wa.transition_id = wt.id
       JOIN users u ON wa.requested_by = u.id
       WHERE ${where}
       ORDER BY wa.created_at DESC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listPendingApprovals error:', err);
    return fail(res, 500, 'Failed to fetch approvals');
  }
};

const decideApproval = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const { decision, comment } = req.body;
    if (!id || !['approved', 'rejected'].includes(decision)) {
      return fail(res, 400, 'Valid approval decision (approved/rejected) is required');
    }

    const [rows] = await pool.query(`SELECT * FROM workflow_approvals WHERE id = $1`, [id]);
    const approval = rows[0];
    if (!approval) return fail(res, 404, 'Approval request not found');
    if (!scope.global && Number(approval.approver_id) !== Number(scope.userId)) {
      return fail(res, 403, 'Only the assigned approver can decide this request');
    }

    await pool.query(
      `UPDATE workflow_approvals SET status = $1, comment = $2, decided_at = CURRENT_TIMESTAMP WHERE id = $3`,
      [decision, comment || null, id]
    );
    await logAudit(scope.userId, 'WORKFLOW_APPROVAL_DECISION', 'workflow_approval', id, { decision, task_id: approval.task_id });
    return res.json({ success: true, message: `Approval ${decision}` });
  } catch (err) {
    console.error('decideApproval error:', err);
    return fail(res, 500, 'Failed to record approval decision');
  }
};

module.exports = {
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  assignWorkflowToProject,
  transitionTask,
  listPendingApprovals,
  decideApproval,
};
