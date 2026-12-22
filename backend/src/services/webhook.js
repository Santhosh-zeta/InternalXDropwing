/**
 * Outgoing alert webhooks, one optional URL per venture (Slack incoming
 * webhooks, or any endpoint that accepts JSON).
 *
 * The URL is stored server-side (table venture_webhooks) and never sent back
 * to the browser: the settings API only reports the host and the last result.
 *
 * SSRF protection, because an admin-supplied URL makes the server open a
 * connection on their behalf:
 *   - https only, default port 443 or an explicit port, no user:pass@ part
 *   - every address the host resolves to must be public: loopback, private,
 *     link-local (incl. cloud metadata 169.254.169.254), CGNAT, multicast,
 *     reserved and IPv4-mapped forms of those are refused
 *   - the connection is made to the exact address that passed the check
 *     (custom `lookup`), so DNS rebinding between check and connect is closed
 *   - no redirects are followed (a 3xx counts as a failure)
 *   - short timeout, small response read
 */
const dns = require('dns').promises;
const https = require('https');
const net = require('net');

const TIMEOUT_MS = 5000;
const MAX_URL_LENGTH = 500;

class WebhookError extends Error {
  constructor(message, code = 'WEBHOOK_INVALID') {
    super(message);
    this.code = code;
  }
}

const v4ToInt = (ip) => ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
const inV4 = (ip, cidr) => {
  const [base, bits] = cidr.split('/');
  const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
};

const BLOCKED_V4 = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4',
];

/** True when an IP literal is not a public unicast address. */
const isBlockedAddress = (ip) => {
  const kind = net.isIP(ip);
  if (kind === 4) return BLOCKED_V4.some((c) => inV4(ip, c));
  if (kind !== 6) return true;
  const a = ip.toLowerCase();
  // IPv4-mapped / -compatible forms (::ffff:10.0.0.1) are judged as IPv4.
  const mapped = a.match(/^(?:0*:)*(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedAddress(mapped[1]);
  // The URL parser rewrites [::ffff:127.0.0.1] as [::ffff:7f00:1]; decode that form too.
  const hexMapped = a.match(/^(?:0*:)*ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return isBlockedAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  if (a === '::' || a === '::1') return true;
  const first = parseInt(a.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (a.startsWith('2001:db8') || a.startsWith('2001:0db8')) return true; // documentation
  if (a.startsWith('64:ff9b:')) return true; // NAT64 can reach IPv4 private space
  return false;
};

/** Parse and check the shape of a webhook URL. Throws WebhookError; returns a URL. */
const parseWebhookUrl = (raw) => {
  if (typeof raw !== 'string' || !raw.trim()) throw new WebhookError('Webhook URL is required');
  const value = raw.trim();
  if (value.length > MAX_URL_LENGTH) throw new WebhookError('Webhook URL is too long');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new WebhookError('Webhook URL is not a valid URL');
  }
  if (url.protocol !== 'https:') throw new WebhookError('Webhook URL must use https://');
  if (url.username || url.password) throw new WebhookError('Webhook URL must not contain a user name or password');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new WebhookError('Webhook URL must point to a public host');
  }
  if (net.isIP(host) && isBlockedAddress(host)) throw new WebhookError('Webhook URL must point to a public address');
  return url;
};

/** Resolve the URL's host and return one public address, or throw. */
const resolvePublicAddress = async (url, lookup = dns.lookup) => {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return { address: host, family: net.isIP(host) };
  let results;
  try {
    results = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new WebhookError('Webhook host could not be resolved', 'WEBHOOK_DNS');
  }
  if (!results.length) throw new WebhookError('Webhook host could not be resolved', 'WEBHOOK_DNS');
  // Refuse the host if ANY address is internal: a name that mixes public and
  // private records is a classic way around a "first record" check.
  if (results.some((r) => isBlockedAddress(r.address))) {
    throw new WebhookError('Webhook host resolves to a non-public address', 'WEBHOOK_BLOCKED');
  }
  return results[0];
};

/** POST a JSON body to the webhook. Resolves { ok, status }; never throws for HTTP errors. */
const postJson = async (rawUrl, body, { lookup = dns.lookup, timeoutMs = TIMEOUT_MS, request = https.request } = {}) => {
  const url = parseWebhookUrl(rawUrl);
  const target = await resolvePublicAddress(url, lookup);
  const payload = Buffer.from(JSON.stringify(body));
  return new Promise((resolve) => {
    const req = request({
      protocol: 'https:',
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port || 443,
      path: `${url.pathname}${url.search}`,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': payload.length, 'user-agent': 'InternalX-Alerts/1.0' },
      // Connect only to the address that passed the check (TLS still verifies the host name).
      lookup: (_host, _opts, cb) => cb(null, target.address, target.family),
      timeout: timeoutMs,
    }, (res) => {
      res.resume(); // the body is not needed; drain so the socket closes
      const status = res.statusCode || 0;
      resolve({ ok: status >= 200 && status < 300, status });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => resolve({ ok: false, status: 0, error: err.message }));
    req.end(payload);
  });
};

/** Slack-compatible body: `text` for Slack, plus structured fields for anything else. */
const buildAlertPayload = ({ venture, alerts, generatedAt = new Date().toISOString() }) => {
  const lines = alerts.map((a) => `• ${a.text}`);
  const title = `${alerts.length} ${alerts.length === 1 ? 'thing needs' : 'things need'} attention in ${venture.name}`;
  return {
    text: [`*${title}*`, ...lines].join('\n'),
    source: 'internalx',
    type: 'daily_alerts',
    generated_at: generatedAt,
    venture: { id: venture.id, name: venture.name },
    alerts: alerts.map((a) => ({ rule: a.rule, text: a.text })),
  };
};

module.exports = { WebhookError, isBlockedAddress, parseWebhookUrl, resolvePublicAddress, postJson, buildAlertPayload };
