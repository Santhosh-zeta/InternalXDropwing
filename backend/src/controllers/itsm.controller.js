const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { emitAutomationEvent } = require('../services/automation.service');
const { toId, getAccessibleProject, canAccessVenture } = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const VALID_CATEGORIES = new Set(['incident', 'service_request', 'change', 'problem']);
const VALID_SEVERITIES = new Set(['sev1', 'sev2', 'sev3', 'sev4']);
const VALID_STATUSES = new Set(['open', 'triaged', 'in_progress', 'resolved', 'closed']);
const SLA_HOURS = { sev1: 4, sev2: 8, sev3: 24, sev4: 72 };

const listTickets = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    let where = '1=1';
    if (scope.isClient) {
      params.push(scope.userId, scope.projectIds);
      where = `(st.requester_id = $1 AND st.project_id = ANY($2::int[]))`;
    } else if (!scope.global) {
      params.push(scope.ventureId);
      where = `st.venture_id = $1`;
    }
    const [rows] = await pool.query(
      `SELECT st.*, req.full_name AS requester_name, asg.full_name AS assignee_name,
              p.name AS project_name, v.name AS venture_name,
              (st.sla_due_at IS NOT NULL AND st.resolved_at IS NULL AND st.sla_due_at < CURRENT_TIMESTAMP) AS sla_breached
       FROM service_tickets st
       JOIN users req ON st.requester_id = req.id
       LEFT JOIN users asg ON st.assignee_id = asg.id
       LEFT JOIN projects p ON st.project_id = p.id
       LEFT JOIN ventures v ON st.venture_id = v.id
       WHERE ${where}
       ORDER BY st.created_at DESC LIMIT 200`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listTickets error:', err);
    return fail(res, 500, 'Failed to fetch service tickets');
  }
};

const createTicket = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, title, description, category = 'incident', severity = 'sev3' } = req.body;
    if (!title || !String(title).trim()) return fail(res, 400, 'Ticket title is required');
    if (!VALID_CATEGORIES.has(category)) return fail(res, 400, 'Invalid ticket category');
    if (!VALID_SEVERITIES.has(severity)) return fail(res, 400, 'Invalid severity');

    let ventureId = scope.ventureId;
    const projId = toId(project_id);
    if (scope.isClient && !projId) {
      return fail(res, 400, 'Clients must specify an assigned project');
    }
    if (projId) {
      const proj = await getAccessibleProject(scope, projId);
      if (!proj) return fail(res, 404, 'Project not found');
      ventureId = proj.venture_id;
    }

    const slaHours = SLA_HOURS[severity] || 24;
    const slaDue = new Date(Date.now() + slaHours * 3600 * 1000);
    const ticketKey = `INC-${Date.now().toString().slice(-6)}`;

    const { rows } = await pgPool.query(
      `INSERT INTO service_tickets (venture_id, project_id, requester_id, ticket_key, title, description, category, severity, status, sla_due_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open', $9) RETURNING *`,
      [ventureId, projId, scope.userId, ticketKey, String(title).trim(), description || null, category, severity, slaDue]
    );
    await emitAutomationEvent('ticket_created', {
      ventureId,
      projectId: projId,
      entityType: 'service_ticket',
      entityId: rows[0].id,
      payload: { category, severity, status: 'open' },
    });
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('createTicket error:', err);
    return fail(res, 500, 'Failed to create ticket');
  }
};

const updateTicket = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const [existing] = await pool.query(`SELECT * FROM service_tickets WHERE id = $1`, [id]);
    const ticket = existing[0];
    if (!ticket) return fail(res, 404, 'Ticket not found');
    if (ticket.venture_id != null && !canAccessVenture(scope, ticket.venture_id)) {
      return fail(res, 403, 'Access denied');
    }

    const { status, assignee_id, severity } = req.body;
    if (status && !VALID_STATUSES.has(status)) return fail(res, 400, 'Invalid ticket status');
    if (severity && !VALID_SEVERITIES.has(severity)) return fail(res, 400, 'Invalid severity');

    const resolvedAt = status === 'resolved' || status === 'closed' ? (ticket.resolved_at || new Date()) : ticket.resolved_at;
    await pool.query(
      `UPDATE service_tickets SET
        status = COALESCE($1, status),
        assignee_id = COALESCE($2, assignee_id),
        severity = COALESCE($3, severity),
        resolved_at = $4
       WHERE id = $5`,
      [status || null, toId(assignee_id), severity || null, resolvedAt, id]
    );
    await logAudit(scope.userId, 'UPDATE_ITSM_TICKET', 'service_ticket', id, { status, assignee_id });
    return res.json({ success: true, message: 'Ticket updated' });
  } catch (err) {
    console.error('updateTicket error:', err);
    return fail(res, 500, 'Failed to update ticket');
  }
};

module.exports = { listTickets, createTicket, updateTicket };
