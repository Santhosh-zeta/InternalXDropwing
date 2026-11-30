'use client';

import { useState } from 'react';
import { Bug, Search } from 'lucide-react';
import type { User } from '@/lib/constants';
import { Badge } from '@/components/ui';
import SoftwareShell from './SoftwareShell';
import { PRIORITY_TONES } from './constants';

export default function QaDefectsView({ currentUser }: { currentUser: User }) {
  const [search, setSearch] = useState('');
  const [envFilter, setEnvFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="QA & Defects"
      subtitle="Bug tracking, environmental isolation, reproduction steps & resolution audits"
      defaultIssueType="bug"
      resources={['issues']}
      issueParams={{ issue_type: 'bug' }}
    >
      {({ issues, openIssue }) => {
        const allBugs = issues.filter((i) => i.issue_type === 'bug');
        const bugs = allBugs.filter((i) => {
          const matchSearch =
            !search ||
            i.title.toLowerCase().includes(search.toLowerCase()) ||
            (i.issue_key && i.issue_key.toLowerCase().includes(search.toLowerCase()));
          const matchEnv = envFilter === 'all' || (i.environment || 'production') === envFilter;
          const matchPriority = priorityFilter === 'all' || i.priority === priorityFilter;
          const matchStatus = statusFilter === 'all' || i.status === statusFilter;
          return matchSearch && matchEnv && matchPriority && matchStatus;
        });

        const openCount = allBugs.filter((b) => b.status !== 'completed').length;
        const criticalCount = allBugs.filter((b) => b.priority === 'urgent' || b.priority === 'high').length;
        const resolvedCount = allBugs.filter((b) => b.status === 'completed').length;

        return (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Total Defects', value: allBugs.length },
                { label: 'Open Defects', value: openCount },
                { label: 'High / Urgent', value: criticalCount },
                { label: 'Resolved', value: resolvedCount },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">{stat.label}</div>
                  <div className="mt-1 text-xl font-bold text-[var(--color-text-primary)]">{stat.value}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
                  <Search size={14} className="absolute left-3 top-2.5 text-[var(--color-text-secondary)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search bugs or FEN-key..."
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] pl-8 pr-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-purple-glow)] focus:outline-none"
                  />
                </div>
                <select
                  value={envFilter}
                  onChange={(e) => setEnvFilter(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Environments</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="qa">QA Testing</option>
                  <option value="dev">Local Dev</option>
                </select>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="in-progress">In Progress</option>
                  <option value="completed">Resolved</option>
                </select>
              </div>

              {bugs.length === 0 ? (
                <p className="text-xs text-center py-8 text-[var(--color-text-secondary)]">
                  No matching defects found.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {bugs.map((bug) => (
                    <div
                      key={bug.id}
                      onClick={() => openIssue(bug)}
                      className="cursor-pointer rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 hover:border-rose-500 transition-all flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <span className="shrink-0 rounded-lg bg-rose-500 p-1.5 text-white">
                          <Bug size={14} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-rose-400">
                              {bug.issue_key || `FEN-BUG-${bug.id}`}
                            </span>
                            <Badge tone={PRIORITY_TONES[bug.priority]}>{bug.priority.toUpperCase()}</Badge>
                            <span className="rounded bg-[var(--color-bg-card)] px-2 py-0.5 text-[10px] text-[var(--color-text-secondary)]">
                              Env: {bug.environment || 'production'}
                            </span>
                            {bug.release_version && (
                              <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                                Fix: {bug.release_version}
                              </span>
                            )}
                          </div>
                          <h4 className="mt-1 font-semibold text-[var(--color-text-primary)]">{bug.title}</h4>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <Badge tone={bug.status === 'completed' ? 'success' : bug.status === 'in-progress' ? 'info' : 'neutral'}>
                          {bug.status.toUpperCase()}
                        </Badge>
                        <span className="text-xs font-bold text-rose-400">
                          {bug.resolution || 'unresolved'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }}
    </SoftwareShell>
  );
}
