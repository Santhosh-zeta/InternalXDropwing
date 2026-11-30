jest.mock('../src/services/email.service', () => new Proxy({}, { get: () => async () => ({ success: true }) }));
const { setup } = require('./helpers/app');

let t;
const A = {};
let fxProjectId;
let ddUserId;
let fxUserId;

beforeAll(async () => {
  t = await setup();
  for (const k of ['l1', 'dd.l5', 'fx.l5', 'fx.l7', 'fx.client']) {
    A[k] = await t.as(k);
  }
  const fxProj = await A['fx.l7'].get('/api/projects');
  fxProjectId = fxProj.body.data[0].id;
  ddUserId = (await A['dd.l5'].get('/api/auth/me')).body.data.id;
  fxUserId = (await A['fx.l7'].get('/api/auth/me')).body.data.id;
});

afterAll(async () => {
  if (t) await t.close();
});

describe('Phase 2 — Advanced Project Planning (WBS, CPM, Baselines & Capacity)', () => {
  test('clients and cross-venture managers are blocked from project planning', async () => {
    expect((await A['fx.client'].get(`/api/planning/projects/${fxProjectId}/wbs`)).status).toBe(403);
    expect((await A['dd.l5'].get(`/api/planning/projects/${fxProjectId}/wbs`)).status).toBe(404);
    expect((await A['dd.l5'].get(`/api/planning/projects/${fxProjectId}/capacity`)).status).toBe(404);
  });

  test('computes WBS and Critical Path across linked tasks and rejects invalid dates', async () => {
    const t1 = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectId,
      title: 'Architecture Spec',
      estimate_hours: 16,
    });
    const t2 = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectId,
      title: 'Core Implementation',
      estimate_hours: 24,
    });
    expect(t1.status).toBe(201);
    expect(t2.status).toBe(201);

    expect((await A['fx.l5'].post(`/api/software/issues/${t1.body.data.id}/links`).send({
      target_task_id: t2.body.data.id,
      link_type: 'blocks',
    })).status).toBe(201);

    const badDates = await A['fx.l5'].patch(`/api/planning/tasks/${t1.body.data.id}/schedule`).send({
      planned_start: '2026-12-10',
      planned_end: '2026-12-01',
    });
    expect(badDates.status).toBe(400);

    expect((await A['fx.l5'].patch(`/api/planning/tasks/${t1.body.data.id}/schedule`).send({
      wbs_code: '1.1',
      planned_start: '2026-12-01',
      planned_end: '2026-12-02',
      dependency_type: 'FS',
    })).status).toBe(200);

    const wbs = await A['fx.l7'].get(`/api/planning/projects/${fxProjectId}/wbs`);
    expect(wbs.status).toBe(200);
    expect(wbs.body.data.summary.projectDurationDays).toBeGreaterThanOrEqual(5);
    expect(wbs.body.data.summary.criticalTaskCount).toBeGreaterThan(0);
  });

  test('captures project baselines and enforces venture isolation on resource allocations', async () => {
    const bl = await A['fx.l5'].post(`/api/planning/projects/${fxProjectId}/baselines`).send({ name: 'Initial Baseline' });
    expect(bl.status).toBe(201);

    const blList = await A['fx.l7'].get(`/api/planning/projects/${fxProjectId}/baselines`);
    expect(blList.status).toBe(200);
    expect(blList.body.data.some((b) => b.name === 'Initial Baseline')).toBe(true);

    // Cross-venture user cannot be allocated to a Fenixa project
    const crossAlloc = await A['fx.l5'].post('/api/planning/allocations').send({
      user_id: ddUserId,
      project_id: fxProjectId,
      week_start: '2026-12-07',
      allocated_hours: 16,
    });
    expect(crossAlloc.status).toBe(403);

    // Same-venture allocation succeeds and shows in capacity
    const okAlloc = await A['fx.l5'].post('/api/planning/allocations').send({
      user_id: fxUserId,
      project_id: fxProjectId,
      week_start: '2026-12-07',
      allocated_hours: 20,
    });
    expect(okAlloc.status).toBe(201);

    const cap = await A['fx.l5'].get(`/api/planning/projects/${fxProjectId}/capacity?week_start=2026-12-07`);
    expect(cap.status).toBe(200);
    const member = cap.body.data.members.find((m) => m.id === fxUserId);
    expect(member.allocated_hours).toBe(20);
    expect(member.available_hours).toBe(20);
  });

  test('portfolio roadmap returns only scoped projects', async () => {
    const port = await A['fx.l5'].get('/api/planning/portfolio');
    expect(port.status).toBe(200);
    expect(port.body.data.every((p) => p.venture_name === 'Fenixa Solutions')).toBe(true);
  });
});
