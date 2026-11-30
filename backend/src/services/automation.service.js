const { pgPool } = require('../config/database.pg');

const VALID_TRIGGERS = new Set(['task_status_changed', 'ticket_created', 'work_report_submitted', 'security_check_failed']);
const VALID_ACTIONS = new Set(['notify_managers', 'notify_assignees', 'set_priority', 'assign_user']);

function matchesConditions(conditions, payload) {
  if (!conditions || typeof conditions !== 'object') return true;
  for (const [k, expected] of Object.entries(conditions)) {
    if (expected == null || expected === '') continue;
    if (String(payload[k] ?? '') !== String(expected)) return false;
  }
  return true;
}

/**
 * Evaluate and execute declarative automation rules for a domain event.
 * Never re-emits events (loop-safe) and strictly restricts actions to the entity's venture.
 */
async function emitAutomationEvent(triggerEvent, context) {
  if (!VALID_TRIGGERS.has(triggerEvent)) return [];
  const { ventureId = null, projectId = null, entityType, entityId, payload = {} } = context;

  try {
    const { rows: rules } = await pgPool.query(
      `SELECT * FROM automation_rules
       WHERE is_active = TRUE AND trigger_event = $1
         AND ($2::int IS NULL OR venture_id IS NULL OR venture_id = $2)
         AND ($3::int IS NULL OR project_id IS NULL OR project_id = $3)
       ORDER BY id ASC`,
      [triggerEvent, ventureId, projectId]
    );

    const results = [];
    for (const rule of rules) {
      if (!matchesConditions(rule.conditions, payload)) {
        await pgPool.query(
          `INSERT INTO automation_runs (rule_id, entity_type, entity_id, status, details)
           VALUES ($1, $2, $3, 'skipped', $4::jsonb)`,
          [rule.id, entityType, entityId, JSON.stringify({ reason: 'conditions_not_met' })]
        );
        continue;
      }

      try {
        const cfg = rule.action_config || {};
        if (rule.action_type === 'notify_managers' && ventureId) {
          const { rows: mgrs } = await pgPool.query(
            `SELECT id FROM users WHERE is_active = TRUE AND access_level BETWEEN 3 AND 5 AND venture_id = $1`,
            [ventureId]
          );
          for (const m of mgrs) {
            await pgPool.query(
              `INSERT INTO notifications (user_id, title, message, type)
               VALUES ($1, $2, $3, 'system')`,
              [m.id, cfg.title || `Automation: ${rule.name}`, cfg.message || `Triggered by ${triggerEvent} on ${entityType} #${entityId}`]
            );
          }
        } else if (rule.action_type === 'notify_assignees' && payload.assignee_id) {
          await pgPool.query(
            `INSERT INTO notifications (user_id, title, message, type)
             VALUES ($1, $2, $3, 'system')`,
            [payload.assignee_id, cfg.title || `Automation: ${rule.name}`, cfg.message || `Update on ${entityType} #${entityId}`]
          );
        } else if (rule.action_type === 'set_priority' && entityType === 'task' && cfg.priority) {
          if (['low', 'medium', 'high', 'urgent'].includes(cfg.priority)) {
            await pgPool.query(`UPDATE tasks SET priority = $1 WHERE id = $2`, [cfg.priority, entityId]);
          }
        } else if (rule.action_type === 'assign_user' && cfg.user_id && ventureId) {
          const { rows: uRows } = await pgPool.query(
            `SELECT id FROM users WHERE id = $1 AND is_active = TRUE AND (venture_id = $2 OR access_level <= 2)`,
            [cfg.user_id, ventureId]
          );
          if (uRows[0]) {
            if (entityType === 'task') {
              await pgPool.query(`UPDATE tasks SET assigned_to = $1 WHERE id = $2`, [uRows[0].id, entityId]);
            } else if (entityType === 'service_ticket') {
              await pgPool.query(`UPDATE service_tickets SET assignee_id = $1 WHERE id = $2`, [uRows[0].id, entityId]);
            }
          }
        }

        await pgPool.query(
          `INSERT INTO automation_runs (rule_id, entity_type, entity_id, status, details)
           VALUES ($1, $2, $3, 'success', $4::jsonb)`,
          [rule.id, entityType, entityId, JSON.stringify({ action: rule.action_type })]
        );
        results.push({ ruleId: rule.id, status: 'success' });
      } catch (execErr) {
        await pgPool.query(
          `INSERT INTO automation_runs (rule_id, entity_type, entity_id, status, details)
           VALUES ($1, $2, $3, 'failed', $4::jsonb)`,
          [rule.id, entityType, entityId, JSON.stringify({ error: execErr.message })]
        );
        results.push({ ruleId: rule.id, status: 'failed' });
      }
    }
    return results;
  } catch (err) {
    console.error('emitAutomationEvent error:', err.message);
    return [];
  }
}

module.exports = { emitAutomationEvent, VALID_TRIGGERS, VALID_ACTIONS };
