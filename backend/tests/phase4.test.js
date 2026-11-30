jest.mock('../src/services/email.service', () => new Proxy({}, { get: () => async () => ({ success: true }) }));
const { setup } = require('./helpers/app');

let t;
const A = {};
let fxProjectId;

beforeAll(async () => {
  t = await setup();
  for (const k of ['l1', 'dd.l5', 'fx.l5', 'fx.l7', 'fx.client']) {
    A[k] = await t.as(k);
  }
  const fxProj = await A['fx.l7'].get('/api/projects');
  fxProjectId = fxProj.body.data[0].id;
});

afterAll(async () => {
  if (t) await t.close();
});

describe('Phase 4 — Feature Flags & Event-Driven Automation', () => {
  test('only L1/L2 can toggle feature flags; L5/L7 are rejected', async () => {
    const listRes = await A['fx.l7'].get('/api/automation/flags');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(5);

    expect((await A['fx.l5'].put('/api/automation/flags/work_reports').send({ enabled: false })).status).toBe(403);
    expect((await A['fx.l7'].put('/api/automation/flags/work_reports').send({ enabled: false })).status).toBe(403);

    const ok = await A.l1.put('/api/automation/flags/work_reports').send({ enabled: false });
    expect(ok.status).toBe(200);
    expect(ok.body.data.enabled).toBe(false);

    // Restore
    expect((await A.l1.put('/api/automation/flags/work_reports').send({ enabled: true })).status).toBe(200);
  });

  test('executes declarative automation rule on ticket_created and isolates runs by venture', async () => {
    // L7 cannot create rules
    expect((await A['fx.l7'].post('/api/automation/rules').send({
      name: 'Unauthorized rule',
      trigger_event: 'ticket_created',
      action_type: 'notify_managers',
    })).status).toBe(403);

    const ruleRes = await A['fx.l5'].post('/api/automation/rules').send({
      name: 'Notify Fenixa managers on SEV-1',
      trigger_event: 'ticket_created',
      conditions: { severity: 'sev1' },
      action_type: 'notify_managers',
      action_config: { title: 'SEV-1 Alert', message: 'Urgent incident raised' },
    });
    expect(ruleRes.status).toBe(201);
    const ruleId = ruleRes.body.data.id;

    // Trigger via ticket creation
    const tk = await A['fx.l7'].post('/api/itsm/tickets').send({
      project_id: fxProjectId,
      title: 'Critical DB outage',
      severity: 'sev1',
    });
    expect(tk.status).toBe(201);

    // Fenixa manager sees the run; Dropwing manager does not
    const fxRuns = await A['fx.l5'].get('/api/automation/runs');
    expect(fxRuns.status).toBe(200);
    expect(fxRuns.body.data.some((r) => r.rule_id === ruleId && r.status === 'success')).toBe(true);

    const ddRuns = await A['dd.l5'].get('/api/automation/runs');
    expect(ddRuns.body.data.some((r) => r.rule_id === ruleId)).toBe(false);

    // Cross-venture manager cannot toggle Fenixa rule
    expect((await A['dd.l5'].patch(`/api/automation/rules/${ruleId}`).send({ is_active: false })).status).toBe(403);
  });
});
