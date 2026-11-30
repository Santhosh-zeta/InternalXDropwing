jest.mock('../src/services/email.service', () => new Proxy({}, { get: () => async () => ({ success: true }) }));
const { setup } = require('./helpers/app');
const { pgPool } = require('../src/config/database.pg');

let t;
const A = {};
let fxProjectA;
let fxProjectB;

beforeAll(async () => {
  t = await setup();
  for (const k of ['l1', 'fx.l5', 'fx.l7']) {
    A[k] = await t.as(k);
  }
  const res = await A['fx.l5'].get('/api/projects');
  const fxProjects = res.body.data || [];
  fxProjectA = fxProjects[0]?.id;
  fxProjectB = fxProjects[1]?.id;
});

afterAll(async () => {
  if (t) await t.close();
});

describe('Stage 2 — Engineering Data Integrity', () => {
  test('uq_tasks_project_issue_key unique index and project_issue_counters table exist', async () => {
    const { rows: idx } = await pgPool.query(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'tasks' AND indexname = 'uq_tasks_project_issue_key'`,
    );
    expect(idx).toHaveLength(1);

    const { rows: tbl } = await pgPool.query(
      `SELECT to_regclass('public.project_issue_counters') AS tbl`,
    );
    expect(tbl[0].tbl).toBe('project_issue_counters');
  });

  test('concurrent software issue creation generates strictly unique issue_keys', async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        A['fx.l5'].post('/api/software/issues').send({
          project_id: fxProjectA,
          title: `Concurrent Issue ${idx}`,
          issue_type: 'story',
        }),
      ),
    );

    const keys = responses.map((r) => {
      expect(r.status).toBe(201);
      return r.body.data.issue_key;
    });
    expect(new Set(keys).size).toBe(10);
  });

  test('general POST /api/tasks on a Fenixa project allocates an issue_key without arbitrary story_points', async () => {
    const me = await A['fx.l7'].get('/api/auth/me');
    const userId = me.body.data.id;

    const created = await A['fx.l5'].post('/api/tasks').send({
      title: 'General Task in Fenixa',
      project_id: fxProjectA,
      assigned_to: userId,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.issue_key).toMatch(/^FEN-\d+$/);

    const fetched = await A['fx.l5'].get(`/api/tasks/${created.body.data.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.story_points).toBeNull();
  });

  test('prevents cross-project relationships across epics, sprints, releases, links, test cases, executions, and security checks', async () => {
    expect(fxProjectA).toBeTruthy();
    expect(fxProjectB).toBeTruthy();
    expect(fxProjectA).not.toBe(fxProjectB);

    const epicB = await A['fx.l5'].post('/api/software/epics').send({
      project_id: fxProjectB,
      title: 'Project B Epic',
    });
    expect(epicB.status).toBe(201);

    const releaseB = await A['fx.l5'].post('/api/software/releases').send({
      project_id: fxProjectB,
      version_name: 'v9.9.9-B',
    });
    expect(releaseB.status).toBe(201);

    // Cross-project epic on issue create -> 400
    const badIssue = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectA,
      title: 'Cross-project epic attempt',
      epic_id: epicB.body.data.id,
    });
    expect(badIssue.status).toBe(400);

    // Create valid issues in A and B
    const issueA = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectA,
      title: 'Valid Issue A',
      issue_type: 'requirement',
    });
    const issueB = await A['fx.l5'].post('/api/software/issues').send({
      project_id: fxProjectB,
      title: 'Valid Issue B',
      issue_type: 'bug',
    });
    expect(issueA.status).toBe(201);
    expect(issueB.status).toBe(201);

    // Cross-project epic on issue update -> 400
    const badUpdate = await A['fx.l5'].put(`/api/software/issues/${issueA.body.data.id}`).send({
      epic_id: epicB.body.data.id,
    });
    expect(badUpdate.status).toBe(400);

    // Cross-project issue link -> 400
    const badLink = await A['fx.l5'].post(`/api/software/issues/${issueA.body.data.id}/links`).send({
      target_task_id: issueB.body.data.id,
      link_type: 'relates_to',
    });
    expect(badLink.status).toBe(400);

    // Cross-project requirement on test case -> 400
    const badTc = await A['fx.l5'].post('/api/quality/test-cases').send({
      project_id: fxProjectA,
      requirement_task_id: issueB.body.data.id,
      title: 'Cross-project TC',
    });
    expect(badTc.status).toBe(400);

    // Valid test case in A, then cross-project release/defect on execution -> 400
    const tcA = await A['fx.l5'].post('/api/quality/test-cases').send({
      project_id: fxProjectA,
      requirement_task_id: issueA.body.data.id,
      title: 'Valid TC A',
    });
    expect(tcA.status).toBe(201);

    const badExec = await A['fx.l5'].post(`/api/quality/test-cases/${tcA.body.data.id}/executions`).send({
      status: 'failed',
      release_id: releaseB.body.data.id,
      defect_task_id: issueB.body.data.id,
    });
    expect(badExec.status).toBe(400);

    // Cross-project release on security check -> 400
    const badSec = await A['fx.l5'].post('/api/quality/security-checks').send({
      project_id: fxProjectA,
      release_id: releaseB.body.data.id,
      check_type: 'sast',
    });
    expect(badSec.status).toBe(400);
  });
});
