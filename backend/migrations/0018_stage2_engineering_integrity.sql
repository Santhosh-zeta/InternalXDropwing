-- Migration 0018: Stage 2 Engineering Data Integrity (Atomic Issue Keys & Relationship Constraints)

CREATE TABLE IF NOT EXISTS project_issue_counters (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  prefix VARCHAR(16) NOT NULL DEFAULT 'FEN',
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seed counters from existing tasks for Fenixa projects
INSERT INTO project_issue_counters (project_id, prefix, last_seq)
SELECT
  p.id,
  'FEN',
  COALESCE((
    SELECT MAX(NULLIF(regexp_replace(t.issue_key, '[^0-9]', '', 'g'), '')::int)
    FROM tasks t
    WHERE t.project_id = p.id AND t.issue_key IS NOT NULL
  ), 0)
FROM projects p
JOIN ventures v ON v.id = p.venture_id
WHERE v.slug = 'fenixa'
ON CONFLICT (project_id) DO UPDATE
SET last_seq = GREATEST(project_issue_counters.last_seq, EXCLUDED.last_seq);

-- Backfill eligible legacy Fenixa tasks with NULL issue_key in deterministic ID order
-- (preserves task IDs, assignments, client deliverables, and leaves story_points untouched)
WITH to_backfill AS (
  SELECT
    t.id,
    t.project_id,
    ROW_NUMBER() OVER (PARTITION BY t.project_id ORDER BY t.id ASC) AS rn
  FROM tasks t
  JOIN projects p ON p.id = t.project_id
  JOIN ventures v ON v.id = p.venture_id
  WHERE v.slug = 'fenixa'
    AND t.issue_key IS NULL
    AND t.project_id IS NOT NULL
),
updated_tasks AS (
  UPDATE tasks t
  SET issue_key = COALESCE(c.prefix, 'FEN') || '-' || (COALESCE(c.last_seq, 0) + b.rn)
  FROM to_backfill b
  JOIN project_issue_counters c ON c.project_id = b.project_id
  WHERE t.id = b.id
  RETURNING t.project_id, b.rn
)
UPDATE project_issue_counters c
SET last_seq = c.last_seq + m.max_rn,
    updated_at = CURRENT_TIMESTAMP
FROM (
  SELECT project_id, MAX(rn) AS max_rn
  FROM updated_tasks
  GROUP BY project_id
) m
WHERE c.project_id = m.project_id;

-- Enforce unique non-null issue_key per project
CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_project_issue_key
  ON tasks(project_id, issue_key)
  WHERE issue_key IS NOT NULL;
