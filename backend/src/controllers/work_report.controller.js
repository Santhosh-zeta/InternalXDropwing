const { pool } = require('../config/database');
const { pgPool } = require('../config/database.pg');
const { logAudit } = require('../services/audit.service');
const { toId, getAccessibleProject, canAccessVenture } = require('../utils/scope');

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const VALID_STATUSES = new Set(['draft', 'submitted', 'under_review', 'approved', 'changes_requested', 'resubmitted']);

const listWorkReports = async (req, res) => {
  try {
    const { scope } = req;
    const { project_id, user_id, status, from, to } = req.query;
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

    const params = [];
    const where = ['1=1'];

    if (scope.global) {
      if (toId(req.query.venture_id)) {
        params.push(toId(req.query.venture_id));
        where.push(`wr.venture_id = $${params.length}`);
      }
    } else if (scope.isVentureAdmin) {
      params.push(scope.ventureId);
      where.push(`wr.venture_id = $${params.length}`);
    } else {
      params.push(scope.userId);
      where.push(`wr.user_id = $${params.length}`);
    }

    if (toId(project_id)) {
      params.push(toId(project_id));
      where.push(`wr.project_id = $${params.length}`);
    }
    if (toId(user_id) && (scope.global || scope.isVentureAdmin)) {
      params.push(toId(user_id));
      where.push(`wr.user_id = $${params.length}`);
    }
    if (status && VALID_STATUSES.has(status)) {
      params.push(status);
      where.push(`wr.status = $${params.length}`);
    }
    if (from) {
      params.push(from);
      where.push(`wr.report_date >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      where.push(`wr.report_date <= $${params.length}`);
    }

    params.push(limit, offset);
    const [rows] = await pool.query(
      `SELECT wr.*, u.full_name AS employee_name, p.name AS project_name, v.name AS venture_name,
              ru.full_name AS reviewer_name
       FROM work_reports wr
       JOIN users u ON wr.user_id = u.id
       LEFT JOIN projects p ON wr.project_id = p.id
       LEFT JOIN ventures v ON wr.venture_id = v.id
       LEFT JOIN users ru ON wr.reviewer_id = ru.id
       WHERE ${where.join(' AND ')}
       ORDER BY wr.report_date DESC, wr.updated_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('listWorkReports error:', err);
    return fail(res, 500, 'Failed to fetch work reports');
  }
};

const upsertWorkReport = async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { scope } = req;
    const {
      project_id, report_date, work_completed, work_in_progress, pending_work,
      planned_next_work, blockers, dependencies, estimated_hours, actual_hours,
      commit_links = [], notes, task_ids = [], submit = false,
    } = req.body;

    if (!report_date || !work_completed || !String(work_completed).trim()) {
      return fail(res, 400, 'Report date and work completed are required');
    }

    let ventureId = scope.ventureId;
    const projId = toId(project_id);
    if (projId) {
      const proj = await getAccessibleProject(scope, projId);
      if (!proj) return fail(res, 404, 'Project not found');
      ventureId = proj.venture_id;
    }

    const nextStatus = submit ? 'submitted' : 'draft';
    await client.query('BEGIN');
    const resRow = await client.query(
      `INSERT INTO work_reports (
        user_id, venture_id, project_id, report_date, work_completed, work_in_progress,
        pending_work, planned_next_work, blockers, dependencies, estimated_hours, actual_hours,
        commit_links, notes, status, submitted_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16)
      ON CONFLICT (user_id, project_id, report_date) DO UPDATE SET
        work_completed = EXCLUDED.work_completed,
        work_in_progress = EXCLUDED.work_in_progress,
        pending_work = EXCLUDED.pending_work,
        planned_next_work = EXCLUDED.planned_next_work,
        blockers = EXCLUDED.blockers,
        dependencies = EXCLUDED.dependencies,
        estimated_hours = EXCLUDED.estimated_hours,
        actual_hours = EXCLUDED.actual_hours,
        commit_links = EXCLUDED.commit_links,
        notes = EXCLUDED.notes,
        status = CASE
          WHEN work_reports.status = 'changes_requested' AND EXCLUDED.status = 'submitted' THEN 'resubmitted'
          ELSE EXCLUDED.status
        END,
        submitted_at = COALESCE(work_reports.submitted_at, EXCLUDED.submitted_at),
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        scope.userId, ventureId, projId, report_date, String(work_completed).trim(),
        work_in_progress || null, pending_work || null, planned_next_work || null,
        blockers || null, dependencies || null,
        estimated_hours != null && estimated_hours !== '' ? Number(estimated_hours) : null,
        actual_hours != null && actual_hours !== '' ? Number(actual_hours) : null,
        JSON.stringify(Array.isArray(commit_links) ? commit_links : []),
        notes || null, nextStatus, submit ? new Date() : null,
      ]
    );
    const report = resRow.rows[0];

    if (Array.isArray(task_ids)) {
      await client.query(`DELETE FROM work_report_tasks WHERE report_id = $1`, [report.id]);
      for (const rawTid of task_ids) {
        const tid = toId(rawTid);
        if (tid) {
          await client.query(
            `INSERT INTO work_report_tasks (report_id, task_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [report.id, tid]
          );
        }
      }
    }

    await client.query('COMMIT');
    return res.status(201).json({ success: true, data: report });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('upsertWorkReport error:', err);
    return fail(res, 500, 'Failed to save work report');
  } finally {
    client.release();
  }
};

const reviewWorkReport = async (req, res) => {
  try {
    const { scope } = req;
    const id = toId(req.params.id);
    const { status, feedback } = req.body;
    if (!id || !['under_review', 'approved', 'changes_requested'].includes(status)) {
      return fail(res, 400, 'Valid review status is required');
    }

    const [rows] = await pool.query(`SELECT * FROM work_reports WHERE id = $1`, [id]);
    const report = rows[0];
    if (!report) return fail(res, 404, 'Work report not found');
    if (report.venture_id != null && !canAccessVenture(scope, report.venture_id)) {
      return fail(res, 403, 'Access denied');
    }

    await pool.query(
      `UPDATE work_reports SET status = $1, reviewer_id = $2, reviewer_feedback = $3, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [status, scope.userId, feedback || null, id]
    );
    await logAudit(scope.userId, 'REVIEW_WORK_REPORT', 'work_report', id, { status, employee_id: report.user_id });
    return res.json({ success: true, message: `Report marked ${status}` });
  } catch (err) {
    console.error('reviewWorkReport error:', err);
    return fail(res, 500, 'Failed to review work report');
  }
};

const getMissingReports = async (req, res) => {
  try {
    const { scope } = req;
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const params = [date];
    let ventureFilter = '';
    if (!scope.global) {
      params.push(scope.ventureId);
      ventureFilter = `AND u.venture_id = $2`;
    }
    const [rows] = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.department, v.name AS venture_name
       FROM users u
       LEFT JOIN ventures v ON u.venture_id = v.id
       WHERE u.is_active = TRUE AND u.access_level BETWEEN 4 AND 8
         ${ventureFilter}
         AND NOT EXISTS (
           SELECT 1 FROM work_reports wr
           WHERE wr.user_id = u.id AND wr.report_date = $1 AND wr.status <> 'draft'
         )
       ORDER BY u.full_name ASC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('getMissingReports error:', err);
    return fail(res, 500, 'Failed to check missing reports');
  }
};

const csvCell = (val) => {
  const s = String(val ?? '').replace(/"/g, '""');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe}"`;
};

const exportWorkReportsCsv = async (req, res) => {
  try {
    const { scope } = req;
    const params = [];
    let where = '1=1';
    if (!scope.global && scope.isVentureAdmin) {
      params.push(scope.ventureId);
      where = `wr.venture_id = $1`;
    } else if (!scope.global) {
      params.push(scope.userId);
      where = `wr.user_id = $1`;
    }
    const [rows] = await pool.query(
      `SELECT wr.report_date, u.full_name AS employee, p.name AS project, wr.status,
              wr.actual_hours, wr.work_completed, wr.blockers
       FROM work_reports wr
       JOIN users u ON wr.user_id = u.id
       LEFT JOIN projects p ON wr.project_id = p.id
       WHERE ${where}
       ORDER BY wr.report_date DESC LIMIT 500`,
      params
    );

    const header = ['Date', 'Employee', 'Project', 'Status', 'Actual Hours', 'Work Completed', 'Blockers'].join(',');
    const lines = rows.map((r) => [
      csvCell(r.report_date ? new Date(r.report_date).toISOString().slice(0, 10) : ''),
      csvCell(r.employee),
      csvCell(r.project || 'General'),
      csvCell(r.status),
      csvCell(r.actual_hours ?? ''),
      csvCell(r.work_completed),
      csvCell(r.blockers || ''),
    ].join(','));

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="work-reports.csv"');
    return res.send([header, ...lines].join('\n'));
  } catch (err) {
    console.error('exportWorkReportsCsv error:', err);
    return fail(res, 500, 'Failed to export work reports');
  }
};

module.exports = {
  listWorkReports,
  upsertWorkReport,
  reviewWorkReport,
  getMissingReports,
  exportWorkReportsCsv,
};
