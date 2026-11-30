'use client';

import { useState, type ReactNode } from 'react';
import {
  Activity, AlertCircle, Bug, Cpu, Kanban, Layers, Map, Plus, RefreshCw, Rocket, ShieldAlert, Zap,
} from 'lucide-react';
import type { User } from '@/lib/constants';
import type { IssueType, SoftwareIssue } from '@/lib/types';
import { Button } from '@/components/ui';
import { useView } from '../useView';
import IssueDetailModal from './IssueDetailModal';
import { useSoftwareWorkspace, type SoftwareResource } from './useSoftwareWorkspace';

const ENGINEERING_TABS = [
  { id: 'board', label: 'Board', icon: Kanban },
  { id: 'backlog', label: 'Backlog', icon: Layers },
  { id: 'requirements', label: 'PRDs & Epics', icon: Zap },
  { id: 'roadmap', label: 'Roadmap', icon: Map },
  { id: 'qa', label: 'QA & Defects', icon: Bug },
  { id: 'releases', label: 'Releases', icon: Rocket },
  { id: 'retros', label: 'Velocity', icon: Activity },
  { id: 'sdlc', label: 'SDLC', icon: Cpu },
  { id: 'traceability', label: 'DevSecOps', icon: ShieldAlert },
] as const;

interface SoftwareShellProps {
  currentUser: User;
  title: string;
  subtitle: string;
  defaultIssueType?: IssueType;
  resources?: SoftwareResource[];
  issueParams?: Record<string, unknown>;
  actions?: ReactNode;
  children: (ctx: ReturnType<typeof useSoftwareWorkspace> & {
    openIssue: (issue: SoftwareIssue) => void;
    openQuickCreate: (type?: IssueType) => void;
  }) => ReactNode;
}

export default function SoftwareShell({
  currentUser,
  title,
  subtitle,
  defaultIssueType = 'story',
  resources,
  issueParams,
  actions,
  children,
}: SoftwareShellProps) {
  const ws = useSoftwareWorkspace({ resources, issueParams });
  const { viewId, setView } = useView();
  const [selectedIssue, setSelectedIssue] = useState<SoftwareIssue | null>(null);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickType, setQuickType] = useState<IssueType>(defaultIssueType);

  const openQuickCreate = (type?: IssueType) => {
    setQuickType(type || defaultIssueType);
    setQuickCreateOpen(true);
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await ws.createQuickIssue(quickTitle, quickType);
    if (ok) {
      setQuickTitle('');
      setQuickCreateOpen(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-12">
      {/* Engineering Quick-Nav Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)]/70 p-1.5">
        {ENGINEERING_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = viewId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? 'bg-[var(--color-purple-glow)] text-white shadow-xs'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-card)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Page Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-4 py-3.5 shadow-xs sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-500">
              Fenixa Engineering
            </span>
            <h2 className="text-base font-bold text-[var(--color-text-primary)]">{title}</h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ws.projects.length > 0 && (
            <select
              value={ws.selectedProjectId || ''}
              onChange={(e) => ws.setSelectedProjectId(Number(e.target.value))}
              aria-label="Select Fenixa project"
              className="w-full sm:w-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
            >
              {ws.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {actions}

          <Button
            variant="primary"
            size="sm"
            leadingIcon={<Plus size={15} />}
            onClick={() => openQuickCreate()}
          >
            New Issue
          </Button>

          <button
            type="button"
            onClick={() => ws.reloadData()}
            title="Refresh"
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {ws.error && !ws.loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{ws.error}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => ws.reloadData()}>
            Retry
          </Button>
        </div>
      )}

      {ws.projects.length === 0 && !ws.loading ? (
        <div className="rounded-2xl border border-dashed border-[var(--color-border)] p-12 text-center text-xs text-[var(--color-text-secondary)]">
          No Fenixa Solutions projects found for your account.
        </div>
      ) : (
        children({ ...ws, openIssue: setSelectedIssue, openQuickCreate })
      )}

      {/* Quick Create Issue Modal */}
      {quickCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--color-text-primary)]">Quick Create Issue</h3>
            <form onSubmit={handleQuickSubmit} className="mt-4 flex flex-col gap-4">
              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Issue Type</label>
                <select
                  value={quickType}
                  onChange={(e) => setQuickType(e.target.value as IssueType)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="story">Story (Feature)</option>
                  <option value="task">Engineering Task</option>
                  <option value="bug">Bug / Defect</option>
                  <option value="epic">Epic</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Summary / Title</label>
                <input
                  type="text"
                  required
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g. Implement refresh token rotation"
                  className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" type="button" onClick={() => setQuickCreateOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Create Issue
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Detail Modal */}
      {selectedIssue && (
        <IssueDetailModal
          issue={selectedIssue}
          members={ws.members}
          sprints={ws.sprints}
          epics={ws.epics}
          releases={ws.releases}
          allIssues={ws.issues}
          canDelete={currentUser.accessLevel <= 5}
          onClose={() => setSelectedIssue(null)}
          onUpdated={() => ws.reloadData()}
        />
      )}
    </div>
  );
}
