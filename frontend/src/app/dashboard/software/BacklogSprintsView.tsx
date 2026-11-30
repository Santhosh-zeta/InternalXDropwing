'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { CheckSquare, Play, Plus } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { SoftwareSprint } from '@/lib/types';
import { updateSoftwareIssue } from '@/lib/api';
import { Badge, Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';
import SprintModal from './SprintModal';
import { PRIORITY_TONES, TYPE_COLORS, TYPE_ICONS } from './constants';

export default function BacklogSprintsView({ currentUser }: { currentUser: User }) {
  const [editingSprint, setEditingSprint] = useState<SoftwareSprint | null | 'new'>(null);
  const canManage = currentUser.accessLevel <= 5;

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Backlog & Sprints"
      subtitle="Sprint capacity planning, backlog refinement, and iteration execution"
      resources={['issues', 'sprints']}
      actions={
        canManage ? (
          <Button variant="secondary" size="sm" leadingIcon={<Plus size={15} />} onClick={() => setEditingSprint('new')}>
            Create Sprint
          </Button>
        ) : undefined
      }
    >
      {({ selectedProjectId, issues, sprints, reloadData, openIssue }) => {
        const activeSprint = sprints.find((s) => s.status === 'active');
        const backlogIssues = issues.filter((i) => !i.sprint_id);

        const handleMoveToSprint = async (issueId: number, sprintId: number | null) => {
          try {
            await updateSoftwareIssue(issueId, { sprint_id: sprintId });
            toast.success(sprintId ? 'Moved to sprint' : 'Moved to backlog');
            reloadData();
          } catch {
            toast.error('Failed to update sprint assignment');
          }
        };

        return (
          <div className="flex flex-col gap-6">
            {/* Active Sprint Section */}
            <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500 text-white font-bold text-xs">
                    <Play size={14} />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                      {activeSprint ? activeSprint.name : 'No Active Sprint'}
                    </h3>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {activeSprint?.goal || 'Set a sprint goal and activate from planned sprints below.'}
                    </p>
                  </div>
                </div>
                {activeSprint && (
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                      {activeSprint.total_points} Story Points
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => setEditingSprint(activeSprint)}>
                      Manage Sprint
                    </Button>
                  </div>
                )}
              </div>

              {activeSprint && (
                <div className="mt-4 flex flex-col gap-2">
                  {issues
                    .filter((i) => i.sprint_id === activeSprint.id)
                    .map((issue) => {
                      const TypeIcon = TYPE_ICONS[issue.issue_type] || CheckSquare;
                      return (
                        <div
                          key={issue.id}
                          onClick={() => openIssue(issue)}
                          className="flex cursor-pointer flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 hover:border-cyan-500 transition-all text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="shrink-0" style={{ color: TYPE_COLORS[issue.issue_type] }}><TypeIcon size={15} /></span>
                            <span className="shrink-0 font-bold text-[var(--color-text-secondary)]">{issue.issue_key || `FEN-${issue.id}`}</span>
                            <span className="truncate font-semibold text-[var(--color-text-primary)]">{issue.title}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {issue.story_points && (
                              <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 font-bold text-cyan-600 dark:text-cyan-400">
                                {issue.story_points} pts
                              </span>
                            )}
                            <Badge tone={PRIORITY_TONES[issue.priority]}>{issue.status}</Badge>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMoveToSprint(issue.id, null);
                              }}
                              className="text-[10px] text-[var(--color-text-secondary)] hover:text-red-500 underline"
                            >
                              Send to Backlog
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Planned Sprints Section */}
            {sprints.filter((s) => s.status === 'planned').map((ps) => {
              const sprintIssues = issues.filter((i) => i.sprint_id === ps.id);
              return (
                <div key={ps.id} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-[var(--color-border)]">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone="info">PLANNED</Badge>
                        <h3 className="text-sm font-bold text-[var(--color-text-primary)]">{ps.name}</h3>
                      </div>
                      <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                        {ps.goal || 'No sprint goal set yet.'} · {sprintIssues.length} issues ({ps.total_points} pts)
                      </p>
                    </div>
                    {canManage && (
                      <Button variant="secondary" size="sm" onClick={() => setEditingSprint(ps)}>
                        Edit / Start Sprint
                      </Button>
                    )}
                  </div>
                  {sprintIssues.length > 0 && (
                    <div className="mt-3 flex flex-col gap-2">
                      {sprintIssues.map((issue) => (
                        <div
                          key={issue.id}
                          onClick={() => openIssue(issue)}
                          className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-2.5 text-xs hover:border-cyan-500"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[var(--color-text-secondary)]">{issue.issue_key || `FEN-${issue.id}`}</span>
                            <span className="font-medium text-[var(--color-text-primary)]">{issue.title}</span>
                          </div>
                          <Badge tone={PRIORITY_TONES[issue.priority]}>{issue.priority}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Product Backlog Pool */}
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                    Product Backlog Pool ({backlogIssues.length} items)
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Prioritized software items ready for sprint refinement
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                {backlogIssues.length === 0 ? (
                  <p className="text-xs text-center py-6 text-[var(--color-text-secondary)] italic">
                    Backlog is clean! Click &quot;New Issue&quot; above to groom new features or bugs.
                  </p>
                ) : (
                  backlogIssues.map((issue) => {
                    const TypeIcon = TYPE_ICONS[issue.issue_type] || CheckSquare;
                    return (
                      <div
                        key={issue.id}
                        onClick={() => openIssue(issue)}
                        className="flex cursor-pointer flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 hover:border-[var(--color-text-primary)] transition-all text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0" style={{ color: TYPE_COLORS[issue.issue_type] }}><TypeIcon size={15} /></span>
                          <span className="shrink-0 font-bold text-[var(--color-text-secondary)]">{issue.issue_key || `FEN-${issue.id}`}</span>
                          <span className="truncate font-medium text-[var(--color-text-primary)]">{issue.title}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {issue.story_points && (
                            <span className="rounded bg-[var(--color-bg-card)] border border-[var(--color-border)] px-1.5 py-0.5 font-bold">
                              {issue.story_points} pts
                            </span>
                          )}
                          <Badge tone={PRIORITY_TONES[issue.priority]}>{issue.priority}</Badge>
                          {activeSprint && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMoveToSprint(issue.id, activeSprint.id);
                              }}
                              className="rounded bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500 hover:text-white transition-all"
                            >
                              + Add to Active Sprint
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {editingSprint && selectedProjectId && (
              <SprintModal
                projectId={selectedProjectId}
                sprint={editingSprint === 'new' ? null : editingSprint}
                onClose={() => setEditingSprint(null)}
                onSaved={reloadData}
              />
            )}
          </div>
        );
      }}
    </SoftwareShell>
  );
}
