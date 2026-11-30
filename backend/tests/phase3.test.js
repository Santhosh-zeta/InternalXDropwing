jest.mock('../src/services/email.service', () => new Proxy({}, { get: () => async () => ({ success: true }) }));
const { setup } = require('./helpers/app');

let t;
const A = {};
let fxProjectId;
let fxClientProjectId;

beforeAll(async () => {
  t = await setup();
  for (const k of ['l1', 'dd.l5', 'fx.l5', 'fx.l7', 'fx.client', 'client.other']) {
    A[k] = await t.as(k);
  }
  const fxProj = await A['fx.l7'].get('/api/projects');
  fxProjectId = fxProj.body.data[0].id;
  const clientProj = await A['fx.client'].get('/api/projects');
  fxClientProjectId = clientProj.body.data[0].id;
});

afterAll(async () => {
  if (t) await t.close();
});

describe('Phase 3 — Quality Traceability & DevSecOps Gates', () => {
  test('Dropwing and clients are blocked from /api/quality', async () => {
    expect((await A['dd.l5'].get(`/api/quality/test-cases?project_id=${fxProjectId}`)).status).toBe(403);
    expect((await A['fx.client'].get(`/api/quality/test-cases?project_id=${fxProjectId}`)).status).toBe(403);
  });

  test('creates test case linked to requirement, records execution, and renders traceability matrix', async () => {
    const reqIssue = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectId,
      title: 'Requirement: MFA Login',
      issue_type: 'requirement',
    });
    expect(reqIssue.status).toBe(201);

    const tc = await A['fx.l7'].post('/api/quality/test-cases').send({
      project_id: fxProjectId,
      requirement_task_id: reqIssue.body.data.id,
      title: 'Verify OTP lockout after 5 attempts',
    });
    expect(tc.status).toBe(201);

    const exec = await A['fx.l7'].post(`/api/quality/test-cases/${tc.body.data.id}/executions`).send({
      status: 'passed',
      environment: 'staging',
    });
    expect(exec.status).toBe(201);

    const matrix = await A['fx.l7'].get(`/api/quality/projects/${fxProjectId}/traceability`);
    expect(matrix.status).toBe(200);
    const row = matrix.body.data.find((r) => r.id === reqIssue.body.data.id);
    expect(row).toBeTruthy();
    expect(row.test_cases.length).toBe(1);
    expect(row.test_cases[0].last_status).toBe('passed');
  });

  test('only L<=5 can verify DevSecOps security checks', async () => {
    const sc = await A['fx.l7'].post('/api/quality/security-checks').send({
      project_id: fxProjectId,
      check_type: 'sast',
    });
    expect(sc.status).toBe(201);

    expect((await A['fx.l7'].patch(`/api/quality/security-checks/${sc.body.data.id}`).send({ status: 'passed' })).status).toBe(403);
    expect((await A['fx.l5'].patch(`/api/quality/security-checks/${sc.body.data.id}`).send({ status: 'passed' })).status).toBe(200);
  });
});

describe('Phase 3 — ITSM Service Desk & SLA Isolation', () => {
  test('clients can raise tickets only for assigned projects and cannot triage or see other ventures', async () => {
    const tk = await A['fx.client'].post('/api/itsm/tickets').send({
      project_id: fxClientProjectId,
      title: 'Portal invoice download error',
      category: 'incident',
      severity: 'sev1',
    });
    expect(tk.status).toBe(201);
    expect(tk.body.data.sla_due_at).toBeTruthy();

    // Client cannot triage/update tickets
    expect((await A['fx.client'].patch(`/api/itsm/tickets/${tk.body.data.id}`).send({ status: 'resolved' })).status).toBe(403);

    // Other client and Dropwing manager cannot see Fenixa ticket
    const otherClientList = await A['client.other'].get('/api/itsm/tickets');
    expect(otherClientList.body.data.some((x) => x.id === tk.body.data.id)).toBe(false);

    expect((await A['dd.l5'].patch(`/api/itsm/tickets/${tk.body.data.id}`).send({ status: 'resolved' })).status).toBe(403);

    // Fenixa manager resolves it
    expect((await A['fx.l5'].patch(`/api/itsm/tickets/${tk.body.data.id}`).send({ status: 'resolved' })).status).toBe(200);
  });
});
