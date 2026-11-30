'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { LifeBuoy, Plus } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { Project, ServiceTicket } from '@/lib/types';
import { createServiceTicket, errMsg, getProjects, getServiceTickets, updateServiceTicket } from '@/lib/api';
import { Badge, Button } from '@/components/ui';

export default function ItsmView({ currentUser }: { currentUser: User }) {
  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'incident' | 'service_request' | 'change' | 'problem'>('incident');
  const [severity, setSeverity] = useState<'sev1' | 'sev2' | 'sev3' | 'sev4'>('sev3');
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');

  const canTriage = currentUser.accessLevel <= 5;

  const loadAll = async () => {
    try {
      const [tRes, pRes] = await Promise.all([getServiceTickets(), getProjects()]);
      setTickets(tRes.data || []);
      const pList = pRes.data || [];
      setProjects(pList);
      if (pList[0] && !projectId) setProjectId(String(pList[0].id));
    } catch {
      toast.error('Failed to load service desk tickets');
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([getServiceTickets(), getProjects()])
      .then(([tRes, pRes]) => {
        if (ignore) return;
        setTickets(tRes.data || []);
        const pList = pRes.data || [];
        setProjects(pList);
        if (pList[0]) setProjectId(String(pList[0].id));
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load service desk tickets');
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await createServiceTicket({
        project_id: projectId ? Number(projectId) : null,
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        severity,
      });
      setTitle('');
      setDescription('');
      toast.success('Ticket submitted');
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to submit ticket'));
    }
  };

  const handleResolve = async (id: number) => {
    try {
      await updateServiceTicket(id, { status: 'resolved' });
      toast.success('Ticket resolved');
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to resolve ticket'));
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <LifeBuoy size={18} className="text-[var(--color-purple-glow)]" />
            <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Raise Support / Incident Ticket</h2>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Production SSO timeout..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
                <option value="incident">Incident</option>
                <option value="service_request">Service Request</option>
                <option value="change">Change Request</option>
                <option value="problem">Problem</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Severity (SLA)</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)} className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
                <option value="sev1">SEV-1 (4h SLA)</option>
                <option value="sev2">SEV-2 (8h SLA)</option>
                <option value="sev3">SEV-3 (24h SLA)</option>
                <option value="sev4">SEV-4 (72h SLA)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Project</label>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
              {currentUser.accessLevel < 9 && <option value="">General / Venture</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Impact and reproduction context..."
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs text-[var(--color-text-primary)]"
            />
          </div>

          <Button type="submit" variant="primary" size="sm" leadingIcon={<Plus size={14} />}>Submit Ticket</Button>
        </form>

        <div className="lg:col-span-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Service Desk Queue ({tickets.length})</h3>
          {tickets.length === 0 ? (
            <p className="text-xs text-[var(--color-text-muted)] text-center py-8">No service tickets in queue.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {tickets.map((tk) => (
                <div key={tk.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4 text-xs flex flex-col gap-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-cyan-500">{tk.ticket_key}</span>
                      <span className="font-bold text-[var(--color-text-primary)]">{tk.title}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={tk.severity === 'sev1' || tk.severity === 'sev2' ? 'danger' : 'info'}>{tk.severity.toUpperCase()}</Badge>
                      <Badge tone={tk.status === 'resolved' || tk.status === 'closed' ? 'success' : 'warning'}>{tk.status}</Badge>
                      {tk.sla_breached && <Badge tone="danger">SLA BREACHED</Badge>}
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--color-text-muted)]">
                    Requester: {tk.requester_name} {tk.project_name ? `· ${tk.project_name}` : ''}
                    {tk.sla_due_at && ` · SLA Due: ${new Date(tk.sla_due_at).toLocaleString()}`}
                  </div>
                  {canTriage && tk.status !== 'resolved' && tk.status !== 'closed' && (
                    <div className="pt-2">
                      <Button size="sm" variant="primary" onClick={() => void handleResolve(tk.id)}>Mark Resolved</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
