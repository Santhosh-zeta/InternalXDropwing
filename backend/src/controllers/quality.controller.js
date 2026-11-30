const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { toId, getAccessibleProject } = require('../utils/scope');
const { verifySameProject } = require('../utils/issueKey');

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const VALID_EXEC_STATUS = new Set(['passed', 'failed', 'blocked', 'skipped']);
const VALID_CHECK_TYPES = new Set(['threat_model', 'sast', 'dast', 'dependency_audit', 'pen_test']);
const VALID_CHECK_STATUS = new Set(['pending', 'passed', 'failed', 'waived']);

async function resolveFenixaProject(scope, projectId) {
  const pId = toId(projectId);
  if (!pId) return null;
  const proj = await getAccessibleProject(scope, pId);
  if (!proj) return null;
  const [vRows] = await pool.query(`SELECT id FROM ventures WHERE slug = 'fenixa' LIMIT 1`);
  if (!vRows[0] || Number(proj.venture_id) !== Number(vRows[0].id)) return null;
  return { proj, ventureId: vRows[0].id };
}

const listTestCases = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);
    const resolved = await resolveFenixaProject(scope, projectId);
    if (!resolved) return fail(res, 404, 'Project not found');

    const [rows] = await pool.query(
      `SELECT tc.*, t.title AS requirement_title, t.issue_key AS requirement_key,
              (SELECT te.status FROM test_executions te WHERE te.test_case_id = tc.id ORDER BY te.executed_at DESC LIMIT 1) AS last_status,
              (SELECT COUNT(*)::int FROM test_executions te WHERE te.test_case_id = tc.id) AS execution_count
       FROM test_cases tc
       LEFT JOIN tasks t ON tc.requirement_task_id = t.id
       WHERE tc.project_id = $1
       ORDER BY tc.created_at DESC`,
      [projectId]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listTestCases error:', err);
    return fail(res, 500, 'Failed to fetch test cases');
  }
};

const createTestCase = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, requirement_task_id, title, preconditions, steps = [], expected_result, priority = 'medium' } = req.body;
    const resolved = await resolveFenixaProject(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found');
    if (!title || !String(title).trim()) return fail(res, 400, 'Test case title is required');

    const reqTaskId = toId(requirement_task_id);
    const reqCheck = await verifySameProject('tasks', reqTaskId, project_id, 'Requirement task');
    if (!reqCheck.ok) return fail(res, 400, reqCheck.message);

    const { rows } = await pgPool.query(
      `INSERT INTO test_cases (project_id, venture_id, requirement_task_id, title, preconditions, steps, expected_result, priority, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) RETURNING *`,
      [
        project_id, resolved.ventureId, reqTaskId, String(title).trim(),
        preconditions || null, JSON.stringify(Array.isArray(steps) ? steps : []),
        expected_result || null, priority, scope.userId,
      ]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('createTestCase error:', err);
    return fail(res, 500, 'Failed to create test case');
  }
};

const recordTestExecution = async (req, res) => {
  try {
    const { scope } = req;
    const tcId = toId(req.params.id);
    const [tcRows] = await pool.query(`SELECT * FROM test_cases WHERE id = $1`, [tcId]);
    const tc = tcRows[0];
    if (!tc) return fail(res, 404, 'Test case not found');
    const resolved = await resolveFenixaProject(scope, tc.project_id);
    if (!resolved) return fail(res, 403, 'Access denied');

    const { status = 'passed', release_id, environment = 'qa', defect_task_id, notes } = req.body;
    if (!VALID_EXEC_STATUS.has(status)) return fail(res, 400, 'Invalid execution status');

    const relId = toId(release_id);
    const defId = toId(defect_task_id);
    const relCheck = await verifySameProject('software_releases', relId, tc.project_id, 'Release');
    if (!relCheck.ok) return fail(res, 400, relCheck.message);
    const defCheck = await verifySameProject('tasks', defId, tc.project_id, 'Defect task');
    if (!defCheck.ok) return fail(res, 400, defCheck.message);

    const { rows } = await pgPool.query(
      `INSERT INTO test_executions (test_case_id, release_id, executed_by, status, environment, defect_task_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [tcId, relId, scope.userId, status, environment, defId, notes || null]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('recordTestExecution error:', err);
    return fail(res, 500, 'Failed to record test execution');
  }
};

const getTraceabilityMatrix = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.id);
    const resolved = await resolveFenixaProject(scope, projectId);
    if (!resolved) return fail(res, 404, 'Project not found');

    const [reqs] = await pool.query(
      `SELECT t.id, t.issue_key, t.title, t.issue_type, t.status,
              COALESCE(json_agg(json_build_object(
                'test_case_id', tc.id,
                'title', tc.title,
                'last_status', (SELECT te.status FROM test_executions te WHERE te.test_case_id = tc.id ORDER BY te.executed_at DESC LIMIT 1)
              )) FILTER (WHERE tc.id IS NOT NULL), '[]') AS test_cases
       FROM tasks t
       LEFT JOIN test_cases tc ON tc.requirement_task_id = t.id
       WHERE t.project_id = $1 AND t.issue_type IN ('requirement', 'story', 'epic', 'feature')
       GROUP BY t.id
       ORDER BY t.id ASC`,
      [projectId]
    );
    return res.json({ success: true, data: reqs });
  } catch (err) {
    console.error('getTraceabilityMatrix error:', err);
    return fail(res, 500, 'Failed to fetch traceability matrix');
  }
};

const listSecurityChecks = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.query.project_id);
    const resolved = await resolveFenixaProject(scope, projectId);
    if (!resolved) return fail(res, 404, 'Project not found');

    const [rows] = await pool.query(
      `SELECT sc.*, r.version_name AS release_version, u.full_name AS verified_by_name
       FROM security_checks sc
       LEFT JOIN software_releases r ON sc.release_id = r.id
       LEFT JOIN users u ON sc.verified_by = u.id
       WHERE sc.project_id = $1
       ORDER BY sc.created_at DESC`,
      [projectId]
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listSecurityChecks error:', err);
    return fail(res, 500, 'Failed to fetch security checks');
  }
};

const createSecurityCheck = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, release_id, check_type, findings_summary } = req.body;
    const resolved = await resolveFenixaProject(scope, project_id);
    if (!resolved) return fail(res, 404, 'Project not found');
    if (!VALID_CHECK_TYPES.has(check_type)) return fail(res, 400, 'Invalid security check type');

    const relId = toId(release_id);
    const relCheck = await verifySameProject('software_releases', relId, project_id, 'Release');
    if (!relCheck.ok) return fail(res, 400, relCheck.message);

    const { rows } = await pgPool.query(
      `INSERT INTO security_checks (project_id, release_id, check_type, status, findings_summary)
       VALUES ($1, $2, $3, 'pending', $4) RETURNING *`,
      [project_id, relId, check_type, findings_summary || null]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('createSecurityCheck error:', err);
    return fail(res, 500, 'Failed to create security check');
  }
};

const updateSecurityCheck = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const [existing] = await pool.query(`SELECT * FROM security_checks WHERE id = $1`, [id]);
    const check = existing[0];
    if (!check) return fail(res, 404, 'Security check not found');
    const resolved = await resolveFenixaProject(scope, check.project_id);
    if (!resolved) return fail(res, 403, 'Access denied');

    const { status, findings_summary } = req.body;
    if (status && !VALID_CHECK_STATUS.has(status)) return fail(res, 400, 'Invalid security check status');

    const verifiedBy = status === 'passed' || status === 'waived' ? scope.userId : check.verified_by;
    const verifiedAt = status === 'passed' || status === 'waived' ? new Date() : check.verified_at;
    await pool.query(
      `UPDATE security_checks SET
        status = COALESCE($1, status),
        findings_summary = COALESCE($2, findings_summary),
        verified_by = $3,
        verified_at = $4
       WHERE id = $5`,
      [status || null, findings_summary !== undefined ? findings_summary : null, verifiedBy, verifiedAt, id]
    );
    await logAudit(scope.userId, 'UPDATE_SECURITY_CHECK', 'security_check', id, { status, project_id: check.project_id });
    return res.json({ success: true, message: 'Security check updated' });
  } catch (err) {
    console.error('updateSecurityCheck error:', err);
    return fail(res, 500, 'Failed to update security check');
  }
};

module.exports = {
  listTestCases,
  createTestCase,
  recordTestExecution,
  getTraceabilityMatrix,
  listSecurityChecks,
  createSecurityCheck,
  updateSecurityCheck,
};
