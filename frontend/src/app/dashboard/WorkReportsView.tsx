'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ClipboardList, Download, Send, CheckCircle2, AlertCircle } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { Project, WorkReport } from '@/lib/types';
import { API_URL, errMsg, getMissingWorkReports, getProjects, getWorkReports, reviewWorkReport, saveWorkReport } from '@/lib/api';
import { Badge, Button } from '@/components/ui';

export default function WorkReportsView({ currentUser }: { currentUser: User }) {
  const [reports, setReports] = useState<WorkReport[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [missing, setMissing] = useState<{ id: number; full_name: string; department: string }[]>([]);
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectId, setProjectId] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [workInProgress, setWorkInProgress] = useState('');
  const [plannedNext, setPlannedNext] = useState('');
  const [blockers, setBlockers] = useState('');
  const [actualHours, setActualHours] = useState('');
  const [saving, setSaving] = useState(false);

  const canReview = currentUser.accessLevel <= 5;

  const loadData = async () => {
    try {
      const [repRes, projRes] = await Promise.all([getWorkReports(), getProjects()]);
      setReports(repRes.data || []);
      setProjects(projRes.data || []);
      if (canReview) {
        const missRes = await getMissingWorkReports(reportDate);
        setMissing(missRes.data || []);
      }
    } catch {
      toast.error('Failed to load work reports');
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([
      getWorkReports(),
      getProjects(),
      canReview ? getMissingWorkReports(reportDate) : Promise.resolve({ data: [] }),
    ])
      .then(([repRes, projRes, missRes]) => {
        if (ignore) return;
        setReports(repRes.data || []);
        setProjects(projRes.data || []);
        if (canReview) setMissing(missRes.data || []);
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load work reports');
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (submit: boolean) => {
    if (!workCompleted.trim()) {
      toast.error('Please describe the work completed');
      return;
    }
    setSaving(true);
    try {
      await saveWorkReport({
        project_id: projectId ? Number(projectId) : null,
        report_date: reportDate,
        work_completed: workCompleted.trim(),
        work_in_progress: workInProgress.trim() || null,
        planned_next_work: plannedNext.trim() || null,
        blockers: blockers.trim() || null,
        actual_hours: actualHours ? Number(actualHours) : null,
        submit,
      });
      toast.success(submit ? 'Daily work report submitted' : 'Draft saved');
      setWorkCompleted('');
      setWorkInProgress('');
      setPlannedNext('');
      setBlockers('');
      setActualHours('');
      await loadData();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to save work report'));
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (id: number, status: 'approved' | 'changes_requested') => {
    try {
      await reviewWorkReport(id, status);
      toast.success(`Report ${status === 'approved' ? 'approved' : 'returned for changes'}`);
      await loadData();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to review report'));
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-[var(--color-purple-glow)]" />
            <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Daily Work-Done Report</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Actual Hours</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={actualHours}
                onChange={(e) => setActualHours(e.target.value)}
                placeholder="e.g. 7.5"
                className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            >
              <option value="">General / Venture-wide</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Work Completed *</label>
            <textarea
              rows={3}
              value={workCompleted}
              onChange={(e) => setWorkCompleted(e.target.value)}
              placeholder="Summarize completed deliverables..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Work In Progress</label>
            <textarea
              rows={2}
              value={workInProgress}
              onChange={(e) => setWorkInProgress(e.target.value)}
              placeholder="Ongoing tasks..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Planned Next</label>
            <input
              type="text"
              value={plannedNext}
              onChange={(e) => setPlannedNext(e.target.value)}
              placeholder="Next priorities..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Blockers / Dependencies</label>
            <input
              type="text"
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder="Any blockers..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => void handleSave(false)} disabled={saving}>
              Save Draft
            </Button>
            <Button variant="primary" size="sm" leadingIcon={<Send size={14} />} onClick={() => void handleSave(true)} disabled={saving}>
              Submit Report
            </Button>
          </div>
        </div>

        <div className="lg:col-span-2 flex flex-col gap-5">
          {canReview && missing.length > 0 && (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs">
              <div className="font-bold text-[var(--color-text-primary)] mb-2">
                Missing Reports for {reportDate} ({missing.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {missing.map((m) => (
                  <span key={m.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-1 text-[11px]">
                    {m.full_name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                Submitted &amp; Draft Reports ({reports.length})
              </h3>
              <a
                href={`${API_URL}/api/work-reports/export.csv`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text-primary)] hover:border-[var(--color-border-hover)]"
              >
                <Download size={13} /> Export CSV
              </a>
            </div>

            {reports.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)] text-center py-8">No work reports recorded yet.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {reports.map((r) => (
                  <div key={r.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4 text-xs flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--color-text-primary)]">{r.employee_name || 'Team Member'}</span>
                        <span className="text-[var(--color-text-muted)]">· {String(r.report_date).slice(0, 10)}</span>
                        {r.project_name && <Badge tone="info">{r.project_name}</Badge>}
                      </div>
                      <div className="flex items-center gap-2">
                        {r.actual_hours != null && <span className="font-semibold text-[var(--color-text-secondary)]">{r.actual_hours}h</span>}
                        <Badge tone={r.status === 'approved' ? 'success' : r.status === 'changes_requested' ? 'danger' : 'warning'}>
                          {r.status}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-[var(--color-text-primary)] whitespace-pre-wrap">{r.work_completed}</p>
                    {r.blockers && (
                      <p className="text-amber-500 font-medium">Blocker: {r.blockers}</p>
                    )}
                    {canReview && r.status !== 'approved' && r.status !== 'draft' && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-border)]">
                        <Button size="sm" variant="primary" leadingIcon={<CheckCircle2 size={13} />} onClick={() => void handleReview(r.id, 'approved')}>
                          Approve
                        </Button>
                        <Button size="sm" variant="secondary" leadingIcon={<AlertCircle size={13} />} onClick={() => void handleReview(r.id, 'changes_requested')}>
                          Request Changes
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
