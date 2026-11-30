const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { toId, getAccessibleProject } = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });

async function resolveFenixaProject(scope, projectId) {
  const pId = toId(projectId);
  if (!pId) return null;
  const proj = await getAccessibleProject(scope, pId);
  if (!proj) return null;
  const [vRows] = await pool.query(`SELECT id FROM ventures WHERE slug = 'fenixa' LIMIT 1`);
  if (!vRows[0] || Number(proj.venture_id) !== Number(vRows[0].id)) return null;
  return proj;
}

const listMethodologies = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM sdlc_methodologies ORDER BY category ASC, id ASC`);
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listMethodologies error:', err);
    return fail(res, 500, 'Failed to fetch SDLC methodologies');
  }
};

const getProjectMethodology = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.projectId);
    const proj = await resolveFenixaProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [history] = await pool.query(
      `SELECT pm.*, m.name AS methodology_name, m.category
       FROM project_methodologies pm
       LEFT JOIN sdlc_methodologies m ON pm.methodology_slug = m.slug
       WHERE pm.project_id = $1
       ORDER BY pm.version DESC`,
      [projectId]
    );
    const [phases] = await pool.query(
      `SELECT pp.*, u.full_name AS owner_name, au.full_name AS approver_name
       FROM project_phases pp
       LEFT JOIN users u ON pp.owner_id = u.id
       LEFT JOIN users au ON pp.approved_by = au.id
       WHERE pp.project_id = $1
       ORDER BY pp.sort_order ASC, pp.id ASC`,
      [projectId]
    );

    return res.json({
      success: true,
      data: {
        current: history[0] || null,
        history,
        phases,
      },
    });
  } catch (err) {
    console.error('getProjectMethodology error:', err);
    return fail(res, 500, 'Failed to fetch project methodology');
  }
};

const configureProjectMethodology = async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { scope } = req;
    const projectId = toId(req.params.projectId);
    const proj = await resolveFenixaProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const { methodology_slug, custom_phases } = req.body;
    if (!methodology_slug) return fail(res, 400, 'Methodology slug is required');

    const [tmplRows] = await pool.query(`SELECT * FROM sdlc_methodologies WHERE slug = $1`, [methodology_slug]);
    const template = tmplRows[0];
    if (!template) return fail(res, 400, 'Unknown SDLC methodology template');

    const phasesInput = Array.isArray(custom_phases) && custom_phases.length > 0
      ? custom_phases
      : (Array.isArray(template.default_phases) ? template.default_phases : []);

    await client.query('BEGIN');
    const verRes = await client.query(
      `SELECT COALESCE(MAX(version), 0)::int AS max_v FROM project_methodologies WHERE project_id = $1`,
      [projectId]
    );
    const nextVersion = (verRes.rows[0]?.max_v || 0) + 1;

    const firstKey = phasesInput[0]
      ? String(typeof phasesInput[0] === 'string' ? phasesInput[0] : phasesInput[0].name || 'phase_1')
          .toLowerCase().replace(/[^a-z0-9]+/g, '_')
      : null;

    const pmRes = await client.query(
      `INSERT INTO project_methodologies (project_id, methodology_slug, version, custom_phases, active_phase_key, configured_by)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING *`,
      [projectId, methodology_slug, nextVersion, JSON.stringify(phasesInput), firstKey, scope.userId]
    );

    await client.query(`DELETE FROM project_phases WHERE project_id = $1`, [projectId]);
    for (let i = 0; i < phasesInput.length; i += 1) {
      const raw = phasesInput[i];
      const name = typeof raw === 'string' ? raw : String(raw.name || `Phase ${i + 1}`);
      const phaseKey = (typeof raw === 'object' && raw.phase_key)
        ? String(raw.phase_key)
        : name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      await client.query(
        `INSERT INTO project_phases (project_id, phase_key, name, sort_order, status, approval_required, entry_criteria, exit_criteria)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          projectId,
          phaseKey,
          name,
          i,
          i === 0 ? 'in_progress' : 'pending',
          Boolean(typeof raw === 'object' && raw.approval_required),
          typeof raw === 'object' ? (raw.entry_criteria || null) : null,
          typeof raw === 'object' ? (raw.exit_criteria || null) : null,
        ]
      );
    }

    await client.query('COMMIT');
    await logAudit(scope.userId, 'CONFIGURE_SDLC', 'project', projectId, { methodology_slug, version: nextVersion });
    return res.json({ success: true, data: pmRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('configureProjectMethodology error:', err);
    return fail(res, 500, 'Failed to configure SDLC methodology');
  } finally {
    client.release();
  }
};

const updateProjectPhase = async (req, res) => {
  try {
    const { scope } = req;
    const projectId = toId(req.params.projectId);
    const phaseId = toId(req.params.phaseId);
    const proj = await resolveFenixaProject(scope, projectId);
    if (!proj) return fail(res, 404, 'Project not found');

    const [pRows] = await pool.query(
      `SELECT * FROM project_phases WHERE id = $1 AND project_id = $2`,
      [phaseId, projectId]
    );
    const phase = pRows[0];
    if (!phase) return fail(res, 404, 'Phase not found');

    const { status, owner_id, entry_criteria, exit_criteria, completion_pct, approve } = req.body;
    if (status && !['pending', 'in_progress', 'completed', 'blocked'].includes(status)) {
      return fail(res, 400, 'Invalid phase status');
    }
    if (phase.approval_required && status === 'completed' && !phase.approved_by && !approve) {
      return fail(res, 403, 'Phase requires gate approval before completion');
    }

    const approvedBy = approve ? scope.userId : phase.approved_by;
    const approvedAt = approve ? new Date() : phase.approved_at;
    const pct = completion_pct !== undefined
      ? Math.max(0, Math.min(100, Number(completion_pct)))
      : (status === 'completed' ? 100 : phase.completion_pct);

    await pool.query(
      `UPDATE project_phases SET
        status = COALESCE($1, status),
        owner_id = COALESCE($2, owner_id),
        entry_criteria = COALESCE($3, entry_criteria),
        exit_criteria = COALESCE($4, exit_criteria),
        completion_pct = $5,
        approved_by = $6,
        approved_at = $7
       WHERE id = $8`,
      [
        status || null,
        owner_id !== undefined ? toId(owner_id) : null,
        entry_criteria !== undefined ? entry_criteria : null,
        exit_criteria !== undefined ? exit_criteria : null,
        pct,
        approvedBy,
        approvedAt,
        phaseId,
      ]
    );

    return res.json({ success: true, message: 'Phase updated' });
  } catch (err) {
    console.error('updateProjectPhase error:', err);
    return fail(res, 500, 'Failed to update phase');
  }
};

module.exports = {
  listMethodologies,
  getProjectMethodology,
  configureProjectMethodology,
  updateProjectPhase,
};
