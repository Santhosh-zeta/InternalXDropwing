/**
 * Posts the daily alert findings to each venture's webhook (if one is set).
 *
 * Findings are evaluated with a venture-admin scope for that venture alone, so
 * a webhook only ever receives what that venture's admins could already see.
 * Without a configured, enabled webhook this does nothing.
 */
const { pool } = require('../config/database');
const { buildScope } = require('../utils/scope');
const Q = require('./assistant/queries');
const webhook = require('./webhook');

const REALERT_DAYS = 7;
const MAX_ALERTS = 20;

/** A scope that sees one venture the way its admins do, and no person's own items. */
const ventureScope = (ventureId) => buildScope({ userId: 0, level: 5, ventureId });

const unsentForVenture = async (ventureId, findings) => {
  if (!findings.length) return [];
  const [rows] = await pool.query(
    `SELECT finding_key FROM venture_webhook_alerts
     WHERE venture_id = $1 AND finding_key = ANY($2::text[]) AND sent_at > CURRENT_TIMESTAMP - INTERVAL '${REALERT_DAYS} days'`,
    [ventureId, findings.map((f) => f.key)]
  );
  const seen = new Set(rows.map((r) => r.finding_key));
  return findings.filter((f) => !seen.has(f.key));
};

const recordResult = (ventureId, result) => pool.query(
  `UPDATE venture_webhooks SET last_status = $2, last_error = $3, last_sent_at = CURRENT_TIMESTAMP WHERE venture_id = $1`,
  [ventureId, result.status || null, result.ok ? null : String(result.error || `HTTP ${result.status}`).slice(0, 200)]
);

/**
 * For every venture with an enabled webhook: find alerts, drop those posted in
 * the last week, post the rest. Returns { ventures, posted, failed }.
 * `findAlerts` and `post` are injectable for tests.
 */
const runVentureWebhooks = async ({ today = Q.todayIn(), findAlerts, post = webhook.postJson } = {}) => {
  const find = findAlerts || require('./alerts').findAlerts;
  const [hooks] = await pool.query(
    `SELECT w.venture_id, w.url, v.name FROM venture_webhooks w JOIN ventures v ON v.id = w.venture_id
     WHERE w.enabled = TRUE AND v.is_active IS NOT FALSE ORDER BY w.venture_id`
  );
  const result = { ventures: hooks.length, posted: 0, failed: 0 };
  for (const h of hooks) {
    try {
      const fresh = await unsentForVenture(h.venture_id, await find(ventureScope(h.venture_id), { today }));
      if (!fresh.length) continue;
      const body = webhook.buildAlertPayload({ venture: { id: h.venture_id, name: h.name }, alerts: fresh.slice(0, MAX_ALERTS) });
      const res = await post(h.url, body);
      await recordResult(h.venture_id, res);
      if (!res.ok) { result.failed += 1; continue; }
      for (const f of fresh) {
        await pool.query(
          `INSERT INTO venture_webhook_alerts (venture_id, finding_key) VALUES ($1, $2)
           ON CONFLICT (venture_id, finding_key) DO UPDATE SET sent_at = CURRENT_TIMESTAMP`,
          [h.venture_id, f.key]
        );
      }
      result.posted += 1;
    } catch (err) {
      result.failed += 1;
      await recordResult(h.venture_id, { ok: false, error: err.message }).catch(() => {});
      console.error(`[alerts] venture ${h.venture_id} webhook failed:`, err.message);
    }
  }
  return result;
};

module.exports = { runVentureWebhooks, ventureScope };
