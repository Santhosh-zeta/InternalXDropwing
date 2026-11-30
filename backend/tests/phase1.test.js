jest.mock('../src/services/email.service', () => new Proxy({}, { get: () => async () => ({ success: true }) }));
const { setup } = require('./helpers/app');

let t;
const A = {};
let fxProjectId;
let ddProjectId;

beforeAll(async () => {
  t = await setup();
  for (const k of ['l1', 'dd.l5', 'fx.l5', 'fx.l7', 'fx.client']) {
    A[k] = await t.as(k);
  }
  const ddProj = await A['dd.l5'].get('/api/projects');
  ddProjectId = ddProj.body.data[0].id;
  const fxProj = await A['fx.l7'].get('/api/projects');
  fxProjectId = fxProj.body.data[0].id;
});

afterAll(async () => {
  if (t) await t.close();
});

describe('Phase 1 — Fenixa Isolation & Work-Item Cycle Guard', () => {
  test('Dropwing staff and clients are blocked from /api/software and /api/sdlc', async () => {
    expect((await A['dd.l5'].get('/api/software/epics')).status).toBe(403);
    expect((await A['fx.client'].get('/api/software/epics')).status).toBe(403);
    expect((await A['dd.l5'].get('/api/sdlc/templates')).status).toBe(403);
    expect((await A['fx.l7'].get('/api/software/epics')).status).toBe(200);
    expect((await A.l1.get('/api/software/epics')).status).toBe(200);
  });

  test('L1 cannot create Fenixa Software Studio issues in a Dropwing project', async () => {
    const res = await A.l1.post('/api/software/issues').send({
      project_id: ddProjectId,
      title: 'Cross-venture attempt',
    });
    expect(res.status).toBe(404);
  });

  test('prevents circular dependency links (A -> B -> A)', async () => {
    const a = await A['fx.l5'].post('/api/software/issues').send({ project_id: fxProjectId, title: 'Issue A' });
    const b = await A['fx.l5'].post('/api/software/issues').send({ project_id: fxProjectId, title: 'Issue B' });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const link1 = await A['fx.l5'].post(`/api/software/issues/${a.body.data.id}/links`).send({
      target_task_id: b.body.data.id,
      link_type: 'blocks',
    });
    expect(link1.status).toBe(201);

    const cycle = await A['fx.l5'].post(`/api/software/issues/${b.body.data.id}/links`).send({
      target_task_id: a.body.data.id,
      link_type: 'blocks',
    });
    expect(cycle.status).toBe(400);
  });
});

describe('Phase 1 — Configurable Workflow & Approval Engine', () => {
  test('enforces workflow transitions, required comments, and approval gates on the backend', async () => {
    const wfRes = await A['fx.l5'].post('/api/workflows').send({
      name: 'Strict QA Workflow',
      statuses: [
        { key: 'pending', name: 'Pending', category: 'todo', is_initial: true },
        { key: 'in-progress', name: 'In Progress', category: 'in_progress' },
        { key: 'completed', name: 'Completed', category: 'done', is_terminal: true, allow_reopen: false },
      ],
      transitions: [
        { from_key: 'pending', to_key: 'in-progress', name: 'Start', require_comment: true },
        { from_key: 'in-progress', to_key: 'completed', name: 'Approve & Done', require_approval: true, min_approvals: 1 },
      ],
    });
    expect(wfRes.status).toBe(201);
    const wfId = wfRes.body.data.id;

    expect((await A['fx.l5'].put(`/api/workflows/${wfId}`).send({ status: 'published' })).status).toBe(200);
    expect((await A['fx.l5'].post(`/api/workflows/${wfId}/assign`).send({ project_id: fxProjectId })).status).toBe(200);

    const issueRes = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectId,
      title: 'Workflow guarded task',
    });
    const taskId = issueRes.body.data.id;

    // Invalid jump pending -> completed
    expect((await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({ to_status: 'completed' })).status).toBe(400);

    // Missing required comment on pending -> in-progress
    expect((await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({ to_status: 'in-progress' })).status).toBe(400);

    // Valid pending -> in-progress with comment
    expect((await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({
      to_status: 'in-progress',
      comment: 'Starting work',
    })).status).toBe(200);

    // Request approval for in-progress -> completed
    const fx5Me = (await A['fx.l5'].get('/api/auth/me')).body.data.id;
    const reqApp = await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({
      to_status: 'completed',
      approver_ids: [fx5Me],
    });
    expect(reqApp.status).toBe(202);
    expect(reqApp.body.pendingApproval).toBe(true);

    // Direct transition blocked until approved
    expect((await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({ to_status: 'completed' })).status).toBe(403);

    // Manager approves
    const pendingApps = await A['fx.l5'].get('/api/workflows/approvals/pending');
    const approval = pendingApps.body.data.find((x) => x.task_id === taskId);
    expect(approval).toBeTruthy();
    expect((await A['fx.l5'].post(`/api/workflows/approvals/${approval.id}/decide`).send({ decision: 'approved' })).status).toBe(200);

    // Now transition succeeds
    expect((await A['fx.l7'].post(`/api/workflows/tasks/${taskId}/transition`).send({ to_status: 'completed' })).status).toBe(200);
  });
});

describe('Phase 1 — Universal SDLC Methodology Engine', () => {
  test('lists all 17 templates and preserves version history when switching templates', async () => {
    const tmplRes = await A['fx.l7'].get('/api/sdlc/templates');
    expect(tmplRes.status).toBe(200);
    expect(tmplRes.body.data.length).toBeGreaterThanOrEqual(17);

    expect((await A['fx.l5'].put(`/api/sdlc/projects/${fxProjectId}`).send({ methodology_slug: 'waterfall' })).status).toBe(200);
    expect((await A['fx.l5'].put(`/api/sdlc/projects/${fxProjectId}`).send({ methodology_slug: 'scrum' })).status).toBe(200);

    const state = await A['fx.l7'].get(`/api/sdlc/projects/${fxProjectId}`);
    expect(state.status).toBe(200);
    expect(state.body.data.current.methodology_slug).toBe('scrum');
    expect(state.body.data.history.length).toBeGreaterThanOrEqual(2);
    expect(state.body.data.phases.length).toBeGreaterThan(0);
  });
});

describe('Phase 1 — Daily Work Reports & Project Health', () => {
  test('employees submit reports, managers review within venture, and clients are blocked', async () => {
    expect((await A['fx.client'].get('/api/work-reports')).status).toBe(403);

    const rep = await A['fx.l7'].post('/api/work-reports').send({
      project_id: fxProjectId,
      report_date: '2026-11-30',
      work_completed: 'Implemented workflow transition API',
      actual_hours: 6.5,
      submit: true,
    });
    expect(rep.status).toBe(201);
    const reportId = rep.body.data.id;

    // Cross-venture manager cannot review Fenixa report
    expect((await A['dd.l5'].post(`/api/work-reports/${reportId}/review`).send({ status: 'approved' })).status).toBe(403);

    // Fenixa manager approves
    expect((await A['fx.l5'].post(`/api/work-reports/${reportId}/review`).send({ status: 'approved', feedback: 'Great' })).status).toBe(200);

    // CSV export works
    const csv = await A['fx.l7'].get('/api/work-reports/export.csv');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Implemented workflow transition API');
  });

  test('project health status requires a reason when changed', async () => {
    const noReason = await A['fx.l5'].patch(`/api/projects/${fxProjectId}/health`).send({ health_status: 'at_risk' });
    expect(noReason.status).toBe(400);

    const ok = await A['fx.l5'].patch(`/api/projects/${fxProjectId}/health`).send({
      health_status: 'at_risk',
      health_reason: 'Waiting on external API keys',
    });
    expect(ok.status).toBe(200);
  });
});
