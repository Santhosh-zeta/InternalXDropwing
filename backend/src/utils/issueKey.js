const { pgPool } = require('../config/database.pg');

const ALLOWED_TABLES = new Set([
  'tasks',
  'sprints',
  'software_epics',
  'software_releases',
  'project_phases',
  'test_cases',
]);

/**
 * Atomically allocate the next monotonic issue key (e.g. FEN-42) for a project.
 * Uses PostgreSQL row-level locking on `project_issue_counters` so concurrent
 * requests never produce duplicate identifiers.
 */
async function allocateIssueKey(projectId, defaultPrefix = 'FEN', client = pgPool) {
  const pid = Number(projectId);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error('Valid projectId is required to allocate an issue key');
  }

  const { rows } = await client.query(
    `INSERT INTO project_issue_counters (project_id, prefix, last_seq)
     VALUES (
       $1,
       $2,
       COALESCE((
         SELECT MAX(NULLIF(regexp_replace(t.issue_key, '[^0-9]', '', 'g'), '')::int)
         FROM tasks t
         WHERE t.project_id = $1 AND t.issue_key IS NOT NULL
       ), 0) + 1
     )
     ON CONFLICT (project_id) DO UPDATE
     SET last_seq = project_issue_counters.last_seq + 1,
         updated_at = CURRENT_TIMESTAMP
     RETURNING prefix, last_seq`,
    [pid, defaultPrefix],
  );

  const row = rows[0];
  return `${row.prefix || defaultPrefix}-${row.last_seq}`;
}

/**
 * Verify that a referenced entity (`sprint_id`, `epic_id`, `release_id`, etc.)
 * exists and belongs to the expected `projectId`, preventing cross-project and
 * cross-venture relationships.
 */
async function verifySameProject(table, entityId, projectId, label, client = pgPool) {
  if (entityId === null || entityId === undefined) return { ok: true };
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unsupported relation table: ${table}`);
  }
  const eid = Number(entityId);
  const pid = Number(projectId);
  if (!Number.isInteger(eid) || eid <= 0) {
    return { ok: false, message: `Invalid ${label}` };
  }
  const { rows } = await client.query(`SELECT id, project_id FROM ${table} WHERE id = $1`, [eid]);
  if (!rows[0]) {
    return { ok: false, message: `${label} not found` };
  }
  if (Number(rows[0].project_id) !== pid) {
    return { ok: false, message: `${label} belongs to another project` };
  }
  return { ok: true, row: rows[0] };
}

module.exports = {
  allocateIssueKey,
  verifySameProject,
};
