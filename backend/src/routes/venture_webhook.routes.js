/**
 * Per-venture alert webhook settings (Slack incoming webhook or any JSON endpoint).
 *
 *   GET    /api/ventures/:id/webhook        status: configured, enabled, host, last result
 *   PUT    /api/ventures/:id/webhook        { url, enabled? } set or replace the URL
 *   PATCH  /api/ventures/:id/webhook        { enabled } turn it on or off
 *   DELETE /api/ventures/:id/webhook        remove it
 *   POST   /api/ventures/:id/webhook/test   send a test message now
 *
 * Who: L1/L2 for any venture; a venture admin at L3 for their own venture only.
 * The stored URL is never returned (it is a credential for the Slack channel).
 */
const express = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const { withScope, atLeast, toId } = require('../utils/scope');
const { pool } = require('../config/database');
const { logAudit } = require('../services/audit.service');
const webhook = require('../services/webhook');

const router = express.Router();

const canManage = (scope, ventureId) => scope.global || (scope.isVentureAdmin && scope.ventureId === ventureId);

const loadVenture = async (req, res) => {
  const id = toId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: 'Invalid venture id' }); return null; }
  if (!canManage(req.scope, id)) { res.status(404).json({ success: false, message: 'Venture not found' }); return null; }
  const [rows] = await pool.query('SELECT id, name FROM ventures WHERE id = $1', [id]);
  if (!rows[0]) { res.status(404).json({ success: false, message: 'Venture not found' }); return null; }
  return rows[0];
};

const publicView = (row) => {
  if (!row) return { configured: false };
  let host = null;
  try { host = new URL(row.url).host; } catch { /* stored URLs are validated; ignore */ }
  return {
    configured: true,
    enabled: row.enabled,
    host,
    updated_at: row.updated_at,
    last_status: row.last_status,
    last_error: row.last_error,
    last_sent_at: row.last_sent_at,
  };
};

const getHook = async (ventureId) => {
  const [rows] = await pool.query('SELECT * FROM venture_webhooks WHERE venture_id = $1', [ventureId]);
  return rows[0] || null;
};

const guard = [authenticate, withScope, atLeast(3)];
const fail = (req, res, err) => {
  if (err instanceof webhook.WebhookError) return res.status(400).json({ success: false, message: err.message, code: err.code });
  console.error('[webhook] request failed:', err.message);
  return res.status(500).json({ success: false, message: 'Server error' });
};

router.get('/:id/webhook', ...guard, async (req, res) => {
  try {
    const v = await loadVenture(req, res);
    if (!v) return;
    res.json({ success: true, data: publicView(await getHook(v.id)) });
  } catch (err) { fail(req, res, err); }
});

router.put('/:id/webhook', ...guard, async (req, res) => {
  try {
    const v = await loadVenture(req, res);
    if (!v) return;
    const url = webhook.parseWebhookUrl(req.body && req.body.url);
    await webhook.resolvePublicAddress(url); // refuse hosts that resolve to internal addresses now, not at 9 AM
    const enabled = req.body.enabled === undefined ? true : req.body.enabled === true;
    await pool.query(
      `INSERT INTO venture_webhooks (venture_id, url, enabled, updated_by, updated_at, last_status, last_error, last_sent_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, NULL, NULL, NULL)
       ON CONFLICT (venture_id) DO UPDATE SET url = EXCLUDED.url, enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP, last_status = NULL, last_error = NULL, last_sent_at = NULL`,
      [v.id, url.toString(), enabled, req.scope.userId]
    );
    await logAudit(req.scope.userId, 'SET_VENTURE_WEBHOOK', 'venture', v.id, { host: url.host, enabled }, req.ip);
    res.json({ success: true, data: publicView(await getHook(v.id)) });
  } catch (err) { fail(req, res, err); }
});

router.patch('/:id/webhook', ...guard, async (req, res) => {
  try {
    const v = await loadVenture(req, res);
    if (!v) return;
    if (typeof (req.body && req.body.enabled) !== 'boolean') return res.status(400).json({ success: false, message: 'enabled must be true or false' });
    const [r] = await pool.query('UPDATE venture_webhooks SET enabled = $2, updated_by = $3, updated_at = CURRENT_TIMESTAMP WHERE venture_id = $1', [v.id, req.body.enabled, req.scope.userId]);
    if (!r.affectedRows) return res.status(404).json({ success: false, message: 'No webhook is set for this venture' });
    await logAudit(req.scope.userId, 'TOGGLE_VENTURE_WEBHOOK', 'venture', v.id, { enabled: req.body.enabled }, req.ip);
    res.json({ success: true, data: publicView(await getHook(v.id)) });
  } catch (err) { fail(req, res, err); }
});

router.delete('/:id/webhook', ...guard, async (req, res) => {
  try {
    const v = await loadVenture(req, res);
    if (!v) return;
    await pool.query('DELETE FROM venture_webhooks WHERE venture_id = $1', [v.id]);
    await pool.query('DELETE FROM venture_webhook_alerts WHERE venture_id = $1', [v.id]);
    await logAudit(req.scope.userId, 'DELETE_VENTURE_WEBHOOK', 'venture', v.id, {}, req.ip);
    res.json({ success: true, data: { configured: false } });
  } catch (err) { fail(req, res, err); }
});

router.post('/:id/webhook/test', ...guard, async (req, res) => {
  try {
    const v = await loadVenture(req, res);
    if (!v) return;
    const hook = await getHook(v.id);
    if (!hook) return res.status(404).json({ success: false, message: 'No webhook is set for this venture' });
    const body = webhook.buildAlertPayload({
      venture: { id: v.id, name: v.name },
      alerts: [{ rule: 'test', text: 'Test message from InternalX: alerts for this venture will arrive here.' }],
    });
    const result = await webhook.postJson(hook.url, body);
    await pool.query(
      'UPDATE venture_webhooks SET last_status = $2, last_error = $3, last_sent_at = CURRENT_TIMESTAMP WHERE venture_id = $1',
      [v.id, result.status || null, result.ok ? null : String(result.error || `HTTP ${result.status}`).slice(0, 200)]
    );
    res.json({ success: true, data: { delivered: result.ok, status: result.status } });
  } catch (err) { fail(req, res, err); }
});

module.exports = router;
