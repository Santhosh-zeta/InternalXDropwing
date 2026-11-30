const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { toId, getAccessibleProject, canAccessVenture } = require('../utils/scope');
const { VALID_TRIGGERS, VALID_ACTIONS } = require('../services/automation.service');

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const listFeatureFlags = async (req, res) => {
  try {
    const { scope } = req;
    const { rows } = await pgPool.query(
      `SELECT ff.*, v.name AS venture_name
       FROM feature_flags ff
       LEFT JOIN ventures v ON ff.venture_id = v.id
       WHERE ($1::boolean = TRUE OR ff.venture_id IS NULL OR ff.venture_id = $2)
         AND $3::int BETWEEN ff.min_level AND ff.max_level
       ORDER BY ff.id ASC`,
      [scope.global, scope.ventureId, scope.level]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listFeatureFlags error:', err);
    return fail(res, 500, 'Failed to fetch feature flags');
  }
};

const updateFeatureFlag = async (req, res) => {
  try {
    const { scope } = req;
    const { key } = req.params;
    const { enabled } = req.body;
    if (typeof enabled !== 'boolean') return fail(res, 400, 'Boolean enabled flag is required');

    const { rows } = await pgPool.query(
      `UPDATE feature_flags SET enabled = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP
       WHERE key = $3 RETURNING *`,
      [enabled, scope.userId, key]
    );
    if (!rows[0]) return fail(res, 404, 'Feature flag not found');

    await logAudit(scope.userId, 'UPDATE_FEATURE_FLAG', 'feature_flag', rows[0].id, { key, enabled });
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('updateFeatureFlag error:', err);
    return fail(res, 500, 'Failed to update feature flag');
  }
};

const listAutomationRules = async (req, res) => {
  try {
    const { scope } = req;
    const { rows } = await pgPool.query(
      `SELECT ar.*, p.name AS project_name, v.name AS venture_name,
              (SELECT COUNT(*)::int FROM automation_runs run WHERE run.rule_id = ar.id) AS run_count
       FROM automation_rules ar
       LEFT JOIN projects p ON ar.project_id = p.id
       LEFT JOIN ventures v ON ar.venture_id = v.id
       WHERE ($1::boolean = TRUE OR ar.venture_id = $2)
       ORDER BY ar.created_at DESC`,
      [scope.global, scope.ventureId]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listAutomationRules error:', err);
    return fail(res, 500, 'Failed to fetch automation rules');
  }
};

const createAutomationRule = async (req, res) => {
  try {
    const { scope } = req;
    const { name, trigger_event, conditions = {}, action_type, action_config = {}, project_id, venture_id } = req.body;
    if (!name || !String(name).trim()) return fail(res, 400, 'Rule name is required');
    if (!VALID_TRIGGERS.has(trigger_event)) return fail(res, 400, 'Invalid trigger event');
    if (!VALID_ACTIONS.has(action_type)) return fail(res, 400, 'Invalid action type');

    let targetVentureId = scope.global ? (toId(venture_id) || null) : scope.ventureId;
    const projId = toId(project_id);
    if (projId) {
      const proj = await getAccessibleProject(scope, projId);
      if (!proj) return fail(res, 404, 'Project not found');
      targetVentureId = proj.venture_id;
    }

    const { rows } = await pgPool.query(
      `INSERT INTO automation_rules (venture_id, project_id, name, trigger_event, conditions, action_type, action_config, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8) RETURNING *`,
      [
        targetVentureId, projId, String(name).trim(), trigger_event,
        JSON.stringify(conditions), action_type, JSON.stringify(action_config), scope.userId,
      ]
    );
    await logAudit(scope.userId, 'CREATE_AUTOMATION_RULE', 'automation_rule', rows[0].id, { name, trigger_event, action_type });
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('createAutomationRule error:', err);
    return fail(res, 500, 'Failed to create automation rule');
  }
};

const toggleAutomationRule = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const { is_active } = req.body;
    const { rows: existing } = await pgPool.query(`SELECT * FROM automation_rules WHERE id = $1`, [id]);
    if (!existing[0]) return fail(res, 404, 'Automation rule not found');
    if (existing[0].venture_id != null && !canAccessVenture(scope, existing[0].venture_id)) {
      return fail(res, 403, 'Access denied');
    }
    await pgPool.query(`UPDATE automation_rules SET is_active = $1 WHERE id = $2`, [Boolean(is_active), id]);
    return res.json({ success: true, message: 'Automation rule updated' });
  } catch (err) {
    console.error('toggleAutomationRule error:', err);
    return fail(res, 500, 'Failed to update automation rule');
  }
};

const listAutomationRuns = async (req, res) => {
  try {
    const { scope } = req;
    const { rows } = await pgPool.query(
      `SELECT run.*, ar.name AS rule_name, ar.trigger_event
       FROM automation_runs run
       JOIN automation_rules ar ON run.rule_id = ar.id
       WHERE ($1::boolean = TRUE OR ar.venture_id = $2)
       ORDER BY run.executed_at DESC LIMIT 100`,
      [scope.global, scope.ventureId]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listAutomationRuns error:', err);
    return fail(res, 500, 'Failed to fetch automation runs');
  }
};

module.exports = {
  listFeatureFlags,
  updateFeatureFlag,
  listAutomationRules,
  createAutomationRule,
  toggleAutomationRule,
  listAutomationRuns,
};
