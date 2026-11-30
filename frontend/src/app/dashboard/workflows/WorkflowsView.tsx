'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { GitMerge, Plus, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { Project, WorkflowApproval, WorkflowDef } from '@/lib/types';
import {
  assignWorkflowToProject, createWorkflow, decideWorkflowApproval, errMsg,
  getPendingWorkflowApprovals, getProjects, getWorkflow, getWorkflows, updateWorkflow,
} from '@/lib/api';
import { Badge, Button } from '@/components/ui';

export default function WorkflowsView({ currentUser }: { currentUser: User }) {
  const [workflows, setWorkflows] = useState<WorkflowDef[]>([]);
  const [selected, setSelected] = useState<WorkflowDef | null>(null);
  const [approvals, setApprovals] = useState<WorkflowApproval[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [assignProjectId, setAssignProjectId] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const canManage = currentUser.accessLevel <= 5;

  const loadAll = async () => {
    try {
      const [wfRes, appRes, projRes] = await Promise.all([
        getWorkflows(),
        getPendingWorkflowApprovals(),
        getProjects(),
      ]);
      const list = wfRes.data || [];
      setWorkflows(list);
      setApprovals(appRes.data || []);
      setProjects(projRes.data || []);
      if (list[0]) {
        const detail = await getWorkflow(list[0].id);
        setSelected(detail.data);
      }
    } catch {
      toast.error('Failed to load workflows');
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([getWorkflows(), getPendingWorkflowApprovals(), getProjects()])
      .then(async ([wfRes, appRes, projRes]) => {
        if (ignore) return;
        const list = wfRes.data || [];
        setWorkflows(list);
        setApprovals(appRes.data || []);
        setProjects(projRes.data || []);
        if (list[0]) {
          const detail = await getWorkflow(list[0].id);
          if (!ignore) setSelected(detail.data);
        }
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load workflows');
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleSelect = async (id: number) => {
    try {
      const res = await getWorkflow(id);
      setSelected(res.data);
    } catch {
      toast.error('Failed to load workflow details');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await createWorkflow({ name: newName.trim(), description: newDesc.trim() || undefined });
      setNewName('');
      setNewDesc('');
      toast.success('Workflow created');
      await loadAll();
      if (res.data?.id) await handleSelect(res.data.id);
    } catch (err) {
      toast.error(errMsg(err, 'Failed to create workflow'));
    } finally {
      setCreating(false);
    }
  };

  const handlePublish = async () => {
    if (!selected) return;
    try {
      await updateWorkflow(selected.id, { status: 'published' });
      toast.success('Workflow published');
      await handleSelect(selected.id);
    } catch (err) {
      toast.error(errMsg(err, 'Failed to publish workflow'));
    }
  };

  const handleAssign = async () => {
    if (!selected || !assignProjectId) return;
    try {
      await assignWorkflowToProject(selected.id, Number(assignProjectId));
      toast.success('Workflow assigned to project');
      setAssignProjectId('');
    } catch (err) {
      toast.error(errMsg(err, 'Failed to assign workflow'));
    }
  };

  const handleDecide = async (id: number, decision: 'approved' | 'rejected') => {
    try {
      await decideWorkflowApproval(id, decision);
      toast.success(`Approval ${decision}`);
      const appRes = await getPendingWorkflowApprovals();
      setApprovals(appRes.data || []);
    } catch (err) {
      toast.error(errMsg(err, 'Failed to record decision'));
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-12">
      {approvals.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-3">
            Pending Workflow Approvals ({approvals.length})
          </h3>
          <div className="flex flex-col gap-2">
            {approvals.map((a) => (
              <div
                key={a.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 text-xs"
              >
                <div>
                  <span className="font-bold text-[var(--color-text-primary)]">
                    {a.issue_key ? `${a.issue_key} — ` : ''}{a.task_title}
                  </span>
                  <p className="text-[var(--color-text-secondary)]">
                    Transition: <strong>{a.transition_name}</strong> · Requested by {a.requester_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="primary" leadingIcon={<CheckCircle2 size={14} />} onClick={() => void handleDecide(a.id, 'approved')}>
                    Approve
                  </Button>
                  <Button size="sm" variant="danger" leadingIcon={<XCircle size={14} />} onClick={() => void handleDecide(a.id, 'rejected')}>
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <GitMerge size={18} className="text-[var(--color-purple-glow)]" />
            <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Workflows</h2>
          </div>

          {canManage && (
            <form onSubmit={handleCreate} className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New workflow name..."
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 py-1.5 text-xs text-[var(--color-text-primary)]"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 py-1.5 text-xs text-[var(--color-text-primary)]"
              />
              <Button type="submit" size="sm" variant="primary" loading={creating} leadingIcon={<Plus size={14} />}>
                Create Workflow
              </Button>
            </form>
          )}

          <div className="flex flex-col gap-2">
            {workflows.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)] text-center py-6">No workflows yet.</p>
            ) : (
              workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => void handleSelect(wf.id)}
                  className={`flex flex-col gap-1 rounded-xl border p-3 text-left text-xs transition-all ${
                    selected?.id === wf.id
                      ? 'border-[var(--color-purple-glow)] bg-[var(--color-bg-tertiary)]'
                      : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)] hover:border-[var(--color-border-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--color-text-primary)]">{wf.name}</span>
                    <Badge tone={wf.status === 'published' ? 'success' : 'info'}>{wf.status}</Badge>
                  </div>
                  <span className="text-[11px] text-[var(--color-text-muted)]">
                    v{wf.version} · {wf.status_count || 0} statuses · {wf.transition_count || 0} transitions
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-5">
          {!selected ? (
            <p className="text-xs text-[var(--color-text-muted)] py-12 text-center">Select or create a workflow to inspect its statuses and transition rules.</p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--color-border)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--color-text-primary)]">{selected.name}</h3>
                    <Badge tone={selected.status === 'published' ? 'success' : 'info'}>{selected.status.toUpperCase()} v{selected.version}</Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{selected.description || 'Configurable status and approval rules'}</p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selected.status !== 'published' && (
                      <Button size="sm" variant="primary" onClick={() => void handlePublish()}>
                        Publish
                      </Button>
                    )}
                    <select
                      value={assignProjectId}
                      onChange={(e) => setAssignProjectId(e.target.value)}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                    >
                      <option value="">Assign to project...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <Button size="sm" variant="secondary" onClick={() => void handleAssign()} disabled={!assignProjectId}>
                      Assign
                    </Button>
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-3">
                  Visual Workflow Nodes
                </h4>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4">
                  {(selected.statuses || []).map((st, idx) => (
                    <div key={st.key} className="flex items-center gap-2">
                      <div
                        className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3.5 py-2 text-xs shadow-xs"
                        style={{ borderLeftWidth: '4px', borderLeftColor: st.color }}
                      >
                        <div className="font-bold text-[var(--color-text-primary)]">{st.name}</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">{st.key} · {st.category}</div>
                      </div>
                      {idx < (selected.statuses?.length || 0) - 1 && (
                        <ArrowRight size={14} className="text-[var(--color-text-muted)] hidden sm:block" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-3">
                  Transition Rules &amp; Gates
                </h4>
                <div className="flex flex-col gap-2">
                  {(selected.transitions || []).map((t, i) => {
                    const fromName = selected.statuses?.find((s) => s.id === t.from_status_id)?.name || 'Any';
                    const toName = selected.statuses?.find((s) => s.id === t.to_status_id)?.name || 'Target';
                    return (
                      <div key={t.id || i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[var(--color-text-primary)]">{t.name}</span>
                          <span className="text-[var(--color-text-muted)]">({fromName} → {toName})</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.require_comment && <Badge tone="info">Comment Required</Badge>}
                          {t.require_approval && <Badge tone="warning">Approval Gate</Badge>}
                          <Badge tone="neutral">L{(t.allowed_levels || []).join(', L')}</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
