'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, CheckSquare, Clock, GitBranch, MessageSquare, Search } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { SoftwareIssue, TaskStatus } from '@/lib/types';
import { updateSoftwareIssue } from '@/lib/api';
import { Badge } from '@/components/ui';
import SoftwareShell from './SoftwareShell';
import { BOARD_COLUMNS, PRIORITY_TONES, TYPE_COLORS, TYPE_ICONS } from './constants';

const COLUMN_WIP_LIMITS: Partial<Record<TaskStatus, number>> = {
  'in-progress': 5,
};

function getIssueAgeDays(createdAt?: string | null): number | null {
  if (!createdAt) return null;
  const ts = Date.parse(createdAt);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

export default function KanbanBoardView({ currentUser }: { currentUser: User }) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterAssignee, setFilterAssignee] = useState('all');
  const [filterSprint, setFilterSprint] = useState('all');
  const [filterEpic, setFilterEpic] = useState('all');
  const [swimlane, setSwimlane] = useState<'none' | 'priority' | 'epic'>('none');
  const [onlyMine, setOnlyMine] = useState(false);

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Scrum Board"
      subtitle="Interactive Kanban board with WIP limits, swimlanes, issue aging, and sprint progress"
      resources={['issues', 'sprints', 'epics', 'members']}
    >
      {({ issues, setIssues, sprints, epics, members, reloadData, openIssue }) => {
        const activeSprint = sprints.find((s) => s.status === 'active');

        const filteredIssues = issues.filter((i) => {
          const matchSearch =
            !search ||
            i.title.toLowerCase().includes(search.toLowerCase()) ||
            (i.issue_key && i.issue_key.toLowerCase().includes(search.toLowerCase()));
          const matchType = filterType === 'all' || i.issue_type === filterType;
          const matchPriority = filterPriority === 'all' || i.priority === filterPriority;
          const matchAssignee =
            filterAssignee === 'all' ||
            (filterAssignee === 'unassigned' && !i.assigned_to) ||
            String(i.assigned_to) === filterAssignee;
          const matchMine =
            !onlyMine ||
            i.assigned_to === currentUser.id ||
            i.assignees?.some((a) => a.id === currentUser.id);
          const matchSprint =
            filterSprint === 'all' ||
            (filterSprint === 'backlog' && !i.sprint_id) ||
            (filterSprint === 'active' && i.sprint_status === 'active') ||
            String(i.sprint_id) === filterSprint;
          const matchEpic =
            filterEpic === 'all' ||
            (filterEpic === 'none' && !i.epic_id) ||
            String(i.epic_id) === filterEpic;
          return matchSearch && matchType && matchPriority && matchAssignee && matchMine && matchSprint && matchEpic;
        });

        const handleMoveStatus = async (issue: SoftwareIssue, targetStatus: TaskStatus) => {
          setIssues((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status: targetStatus } : i)));
          try {
            await updateSoftwareIssue(issue.id, { status: targetStatus });
            toast.success(`Moved to ${targetStatus}`);
          } catch {
            toast.error('Failed to move issue');
            reloadData();
          }
        };

        const lanes: { key: string; label: string; items: SoftwareIssue[] }[] =
          swimlane === 'none'
            ? [{ key: 'all', label: '', items: filteredIssues }]
            : swimlane === 'priority'
            ? (['urgent', 'high', 'medium', 'low'] as const)
                .map((p) => ({
                  key: p,
                  label: `${p.toUpperCase()} PRIORITY`,
                  items: filteredIssues.filter((i) => i.priority === p),
                }))
                .filter((l) => l.items.length > 0)
            : [
                ...epics
                  .map((e) => ({
                    key: `epic-${e.id}`,
                    label: `${e.key} — ${e.title}`,
                    items: filteredIssues.filter((i) => i.epic_id === e.id),
                  }))
                  .filter((l) => l.items.length > 0),
                {
                  key: 'no-epic',
                  label: 'No Epic Assigned',
                  items: filteredIssues.filter((i) => !i.epic_id),
                },
              ].filter((l) => l.items.length > 0);

        return (
          <div className="flex flex-col gap-4">
            {/* Quick Filters Bar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-auto sm:min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-2.5 text-[var(--color-text-secondary)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search issue title, FEN-key..."
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] pl-8 pr-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-purple-glow)] focus:outline-none"
                  />
                </div>

                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Types</option>
                  <option value="story">Story</option>
                  <option value="task">Task</option>
                  <option value="bug">Bug</option>
                  <option value="epic">Epic</option>
                  <option value="subtask">Subtask</option>
                </select>

                <select
                  value={filterPriority}
                  onChange={(e) => setFilterPriority(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>

                <select
                  value={filterAssignee}
                  onChange={(e) => setFilterAssignee(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Assignees</option>
                  <option value="unassigned">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.id} value={String(m.id)}>{m.full_name}</option>
                  ))}
                </select>

                <select
                  value={filterSprint}
                  onChange={(e) => setFilterSprint(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Sprints</option>
                  <option value="active">Active Sprint Only</option>
                  <option value="backlog">Backlog Items</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>

                <select
                  value={filterEpic}
                  onChange={(e) => setFilterEpic(e.target.value)}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                >
                  <option value="all">All Epics</option>
                  <option value="none">No Epic</option>
                  {epics.map((e) => (
                    <option key={e.id} value={String(e.id)}>{e.key} — {e.title}</option>
                  ))}
                </select>

                <select
                  value={swimlane}
                  onChange={(e) => setSwimlane(e.target.value as 'none' | 'priority' | 'epic')}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-primary)]"
                >
                  <option value="none">Swimlanes: Off</option>
                  <option value="priority">Swimlanes: Priority</option>
                  <option value="epic">Swimlanes: Epic</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyMine((v) => !v)}
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    onlyMine
                      ? 'border-[var(--color-purple-glow)] bg-[var(--color-purple-glow)]/15 text-[var(--color-purple-glow)]'
                      : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  My Issues
                </button>
              </div>

              <span className="text-xs text-[var(--color-text-secondary)]">
                Showing <strong>{filteredIssues.length}</strong> issues
              </span>
            </div>

            {activeSprint && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 px-4 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-cyan-500 px-2 py-0.5 text-[10px] font-bold text-white uppercase">Active Sprint</span>
                  <span className="font-bold text-[var(--color-text-primary)]">{activeSprint.name}</span>
                  {activeSprint.goal && <span className="text-[var(--color-text-secondary)] hidden sm:inline">— {activeSprint.goal}</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[var(--color-text-secondary)]">
                    {activeSprint.completed_points}/{activeSprint.total_points} pts completed
                  </span>
                  <div className="h-2 w-28 rounded-full bg-[var(--color-border)] overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 transition-all"
                      style={{ width: `${activeSprint.total_points > 0 ? Math.round((activeSprint.completed_points / activeSprint.total_points) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Swimlanes + Kanban Columns */}
            <div className="flex flex-col gap-6">
              {lanes.map((lane) => (
                <div key={lane.key} className="flex flex-col gap-2.5">
                  {lane.label && (
                    <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-4 py-2 text-xs font-bold text-[var(--color-text-primary)]">
                      <span>{lane.label}</span>
                      <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">{lane.items.length} issues</span>
                    </div>
                  )}

                  <div className="flex gap-4 overflow-x-auto pb-2">
                    {BOARD_COLUMNS.map((col) => {
                      const colIssues = lane.items.filter((i) => i.status === col.id);
                      const wipLimit = swimlane === 'none' ? COLUMN_WIP_LIMITS[col.id] : undefined;
                      const wipExceeded = wipLimit !== undefined && colIssues.length > wipLimit;

                      return (
                        <div
                          key={col.id}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            const issueId = Number(e.dataTransfer.getData('issueId'));
                            const issue = issues.find((i) => i.id === issueId);
                            if (issue && issue.status !== col.id) void handleMoveStatus(issue, col.id);
                          }}
                          className={`flex w-[82vw] max-w-[340px] shrink-0 sm:w-auto sm:max-w-none sm:min-w-[300px] sm:flex-1 flex-col gap-3 rounded-2xl border p-3.5 ${
                            wipExceeded
                              ? 'border-amber-500/50 bg-amber-500/5'
                              : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3.5 py-2.5 shadow-xs">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                              <h3 className="text-xs font-bold text-[var(--color-text-primary)]">{col.label}</h3>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {wipLimit !== undefined && (
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    wipExceeded
                                      ? 'bg-amber-500/20 text-amber-400'
                                      : 'bg-[var(--color-bg-secondary)] text-[var(--color-text-muted)]'
                                  }`}
                                >
                                  WIP {colIssues.length}/{wipLimit}
                                </span>
                              )}
                              <span className="rounded-full bg-[var(--color-bg-secondary)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-text-secondary)]">
                                {colIssues.length}
                              </span>
                            </div>
                          </div>

                          <div className={`flex flex-col gap-2.5 ${swimlane === 'none' ? 'min-h-[340px]' : 'min-h-[120px]'}`}>
                            {colIssues.map((issue) => {
                              const TypeIcon = TYPE_ICONS[issue.issue_type] || CheckSquare;
                              const ageDays = getIssueAgeDays(issue.created_at);
                              const isUrgent = issue.priority === 'urgent';

                              return (
                                <div
                                  key={issue.id}
                                  draggable
                                  onDragStart={(e) => e.dataTransfer.setData('issueId', String(issue.id))}
                                  onClick={() => openIssue(issue)}
                                  className={`cursor-pointer rounded-xl border bg-[var(--color-bg-card)] p-3.5 shadow-xs hover:border-[var(--color-purple-glow)] hover:shadow-md transition-all flex flex-col gap-2.5 ${
                                    isUrgent ? 'border-rose-500/40' : 'border-[var(--color-border)]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className="flex items-center gap-1 text-[11px] font-bold"
                                      style={{ color: TYPE_COLORS[issue.issue_type] }}
                                    >
                                      <TypeIcon size={13} />
                                      {issue.issue_key || `FEN-${issue.id}`}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {isUrgent && <AlertTriangle size={12} className="text-rose-500" aria-label="Urgent priority" />}
                                      <Badge tone={PRIORITY_TONES[issue.priority]}>{issue.priority}</Badge>
                                    </div>
                                  </div>

                                  <p className="text-xs font-semibold text-[var(--color-text-primary)] leading-snug">
                                    {issue.title}
                                  </p>

                                  {issue.epic_title && (
                                    <div>
                                      <span className="inline-block rounded bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-purple-400">
                                        {issue.epic_key || issue.epic_title}
                                      </span>
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]/60 text-[11px] text-[var(--color-text-secondary)]">
                                    <span className="font-medium text-[var(--color-text-primary)]">
                                      {issue.assigned_to_name ? issue.assigned_to_name.split(' ')[0] : 'Unassigned'}
                                    </span>

                                    <div className="flex items-center gap-2">
                                      {ageDays !== null && issue.status !== 'completed' && (
                                        <span className="flex items-center gap-0.5 text-[10px] text-[var(--color-text-muted)]" title={`Created ${ageDays}d ago`}>
                                          <Clock size={10} /> {ageDays}d
                                        </span>
                                      )}
                                      {issue.story_points ? (
                                        <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-400">
                                          {issue.story_points} pts
                                        </span>
                                      ) : null}
                                      {issue.subtask_count ? (
                                        <span className="flex items-center gap-0.5" title="Subtasks">
                                          <GitBranch size={11} /> {issue.subtask_count}
                                        </span>
                                      ) : null}
                                      {issue.comment_count ? (
                                        <span className="flex items-center gap-0.5">
                                          <MessageSquare size={11} /> {issue.comment_count}
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }}
    </SoftwareShell>
  );
}
