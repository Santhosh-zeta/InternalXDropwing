/**
 * Venture alert webhooks (issue #40): SSRF protections in services/webhook.js,
 * per-venture isolation in services/ventureAlerts.js, and the settings API.
 */
const { setup } = require('./helpers/app');
const webhook = require('../src/services/webhook');
const { runVentureWebhooks, ventureScope } = require('../src/services/ventureAlerts');
const { findAlerts } = require('../src/services/alerts');

let t;
let c;
const A = {};
const q = (sql, p) => t.pool.query(sql, p);
const TODAY = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  t = await setup();
  c = t.ctx;
  for (const k of ['l1', 'l2', 'dd.l3', 'dd.l5', 'dd.l7']) A[k] = await t.as(k);
  // Overdue cluster in dd.p1 and one overdue task in fx, as in digest.test.js.
  await q('UPDATE tasks SET due_date = $2::date - 5 WHERE id = ANY($1)', [[c.tasks['dd.t_l7'], c.tasks['dd.t_l8'], c.tasks['dd.t_client'], c.tasks['fx.t_l7']], TODAY]);
  await q('UPDATE tasks SET due_date = $2::date - 4 WHERE id = $1', [c.tasks['fx.t_l8'], TODAY]);
  await q('UPDATE users SET is_active = FALSE WHERE id = $1', [c.users['fx.l8']]);
});
afterAll(() => t.close());
beforeEach(async () => {
  await q('DELETE FROM venture_webhook_alerts');
  await q('DELETE FROM venture_webhooks');
});

describe('address checks', () => {
  test.each([
    ['127.0.0.1'], ['10.2.3.4'], ['172.20.1.1'], ['192.168.1.10'], ['169.254.169.254'], ['100.64.0.1'],
    ['0.0.0.0'], ['224.0.0.1'], ['::1'], ['::'], ['fd12::1'], ['fe80::1'], ['::ffff:127.0.0.1'],
    ['::ffff:a9fe:a9fe'], ['64:ff9b::a00:1'], ['not-an-ip'],
  ])('%s is refused', (ip) => {
    expect(webhook.isBlockedAddress(ip)).toBe(true);
  });

  test.each([['8.8.8.8'], ['1.1.1.1'], ['2606:4700:4700::1111'], ['::ffff:8.8.8.8']])('%s is allowed', (ip) => {
    expect(webhook.isBlockedAddress(ip)).toBe(false);
  });

  test.each([
    'http://hooks.slack.com/services/x',
    'ftp://example.com/x',
    'https://user:pass@example.com/x',
    'https://localhost/x',
    'https://intranet.local/x',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://[::ffff:127.0.0.1]/x',
    'https://169.254.169.254/latest/meta-data',
    'not a url',
    '',
    `https://example.com/${'a'.repeat(600)}`,
  ])('URL %s is refused', (u) => {
    expect(() => webhook.parseWebhookUrl(u)).toThrow(webhook.WebhookError);
  });

  test('a host that resolves to any private address is refused', async () => {
    const url = webhook.parseWebhookUrl('https://rebind.example.com/hook');
    const mixed = async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }];
    await expect(webhook.resolvePublicAddress(url, mixed)).rejects.toMatchObject({ code: 'WEBHOOK_BLOCKED' });
    const ok = async () => [{ address: '93.184.216.34', family: 4 }];
    await expect(webhook.resolvePublicAddress(url, ok)).resolves.toMatchObject({ address: '93.184.216.34' });
  });

  test('postJson connects to the checked address, sends JSON and does not follow redirects', async () => {
    const seen = {};
    const request = (opts, onResponse) => {
      seen.opts = opts;
      opts.lookup('ignored', {}, (err, address) => { seen.address = address; });
      const { EventEmitter } = require('events');
      const req = new EventEmitter();
      req.end = (buf) => {
        seen.body = JSON.parse(buf.toString());
        const res = new EventEmitter();
        res.statusCode = 302;
        res.resume = () => {};
        onResponse(res);
      };
      req.destroy = () => {};
      return req;
    };
    const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
    const r = await webhook.postJson('https://hooks.example.com/abc?x=1', { text: 'hi' }, { lookup, request });
    expect(r).toEqual({ ok: false, status: 302 });
    expect(seen.address).toBe('93.184.216.34');
    expect(seen.opts).toMatchObject({ method: 'POST', hostname: 'hooks.example.com', path: '/abc?x=1' });
    expect(seen.opts.headers['content-type']).toBe('application/json');
    expect(seen.body).toEqual({ text: 'hi' });
  });

  test('postJson refuses an internal target before opening any connection', async () => {
    const request = jest.fn();
    const lookup = async () => [{ address: '127.0.0.1', family: 4 }];
    await expect(webhook.postJson('https://evil.example.com/x', {}, { lookup, request })).rejects.toBeInstanceOf(webhook.WebhookError);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('daily alerts to venture webhooks', () => {
  const addHook = (venture, url, enabled = true) => q('INSERT INTO venture_webhooks (venture_id, url, enabled) VALUES ($1, $2, $3)', [venture, url, enabled]);

  test('without a configured webhook nothing is sent', async () => {
    const post = jest.fn();
    expect(await runVentureWebhooks({ today: TODAY, post })).toEqual({ ventures: 0, posted: 0, failed: 0 });
    expect(post).not.toHaveBeenCalled();
  });

  test('each venture receives only its own findings, once a week', async () => {
    await addHook(c.ventureId.dd, 'https://hooks.example.com/dd');
    await addHook(c.ventureId.fx, 'https://hooks.example.com/fx');
    const sent = [];
    const post = async (url, body) => { sent.push({ url, body }); return { ok: true, status: 200 }; };

    const r = await runVentureWebhooks({ today: TODAY, post });
    expect(r.posted).toBe(2);
    const dd = sent.find((s) => s.url.endsWith('/dd')).body;
    const fx = sent.find((s) => s.url.endsWith('/fx')).body;
    expect(dd.venture.id).toBe(c.ventureId.dd);
    expect(fx.venture.id).toBe(c.ventureId.fx);

    // Exactly what a dd venture admin's scope finds, and nothing of fx.
    const ddKeys = (await findAlerts(ventureScope(c.ventureId.dd), { today: TODAY })).map((f) => f.text).sort();
    expect(dd.alerts.map((a) => a.text).sort()).toEqual(ddKeys);
    const { rows: fxProjects } = await q('SELECT name FROM projects WHERE venture_id = $1', [c.ventureId.fx]);
    expect(fxProjects.length).toBeGreaterThan(0);
    for (const { name } of fxProjects) {
      expect(JSON.stringify(dd)).not.toContain(name);
    }
    expect(dd.text).toMatch(/needs? attention in /);

    // A second run the same week posts nothing new.
    sent.length = 0;
    expect((await runVentureWebhooks({ today: TODAY, post })).posted).toBe(0);
    expect(sent).toEqual([]);
  });

  test('a disabled webhook is skipped and a failed post is recorded, not marked as sent', async () => {
    await addHook(c.ventureId.dd, 'https://hooks.example.com/dd', false);
    await addHook(c.ventureId.fx, 'https://hooks.example.com/fx');
    const post = jest.fn(async () => ({ ok: false, status: 500 }));
    const r = await runVentureWebhooks({ today: TODAY, post });
    expect(post).toHaveBeenCalledTimes(1);
    expect(r.failed).toBe(1);
    const row = (await q('SELECT last_status, last_error FROM venture_webhooks WHERE venture_id = $1', [c.ventureId.fx])).rows[0];
    expect(row).toMatchObject({ last_status: 500, last_error: 'HTTP 500' });
    expect((await q('SELECT count(*)::int AS n FROM venture_webhook_alerts')).rows[0].n).toBe(0);
  });
});

describe('settings API', () => {
  const url = (v) => `/api/ventures/${v}/webhook`;

  test('a venture admin (L3) manages their own venture and cannot see another', async () => {
    const put = await A['dd.l3'].put(url(c.ventureId.dd)).send({ url: 'https://8.8.8.8/services/T000/B000/secret' });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({ configured: true, enabled: true, host: '8.8.8.8' });
    expect(JSON.stringify(put.body)).not.toContain('secret');

    const got = await A['dd.l3'].get(url(c.ventureId.dd));
    expect(got.body.data.host).toBe('8.8.8.8');
    expect(JSON.stringify(got.body)).not.toContain('secret');

    expect((await A['dd.l3'].get(url(c.ventureId.fx))).status).toBe(404);
    expect((await A['dd.l3'].put(url(c.ventureId.fx)).send({ url: 'https://8.8.8.8/x' })).status).toBe(404);
  });

  test('below L3 is refused; L1/L2 can manage any venture', async () => {
    expect((await A['dd.l5'].get(url(c.ventureId.dd))).status).toBe(403);
    expect((await A['dd.l7'].put(url(c.ventureId.dd)).send({ url: 'https://8.8.8.8/x' })).status).toBe(403);
    expect((await A.l2.put(url(c.ventureId.fx)).send({ url: 'https://1.1.1.1/x' })).status).toBe(200);
  });

  test('unsafe URLs are refused with a clear message', async () => {
    for (const bad of ['http://8.8.8.8/x', 'https://127.0.0.1/x', 'https://10.0.0.1/x', 'https://localhost/x']) {
      const r = await A.l1.put(url(c.ventureId.dd)).send({ url: bad });
      expect(r.status).toBe(400);
      expect(r.body.success).toBe(false);
    }
    expect((await A.l1.get(url(c.ventureId.dd))).body.data).toEqual({ configured: false });
  });

  test('disable, then delete', async () => {
    await A.l1.put(url(c.ventureId.dd)).send({ url: 'https://8.8.8.8/x' });
    const off = await A.l1.patch(url(c.ventureId.dd)).send({ enabled: false });
    expect(off.body.data.enabled).toBe(false);
    expect((await A.l1.patch(url(c.ventureId.dd)).send({ enabled: 'no' })).status).toBe(400);
    expect((await A.l1.delete(url(c.ventureId.dd))).body.data).toEqual({ configured: false });
    expect((await A.l1.patch(url(c.ventureId.dd)).send({ enabled: true })).status).toBe(404);
  });
});
