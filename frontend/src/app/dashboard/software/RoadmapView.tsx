'use client';

import type { User } from '@/lib/constants';
import { Badge } from '@/components/ui';
import SoftwareShell from './SoftwareShell';

export default function RoadmapView({ currentUser }: { currentUser: User }) {
  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Timeline Roadmap"
      subtitle="Epic delivery progress, story-point burn, and upcoming release milestones"
      resources={['epics', 'releases']}
    >
      {({ epics, releases }) => {
        const totalPoints = epics.reduce((acc, e) => acc + (e.total_points || 0), 0);
        const completedPoints = epics.reduce((acc, e) => acc + (e.completed_points || 0), 0);
        const overallPct = totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0;

        return (
          <div className="flex flex-col gap-5">
            {/* Summary KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Active Epics', value: epics.length },
                { label: 'Story Points', value: `${completedPoints}/${totalPoints}` },
                { label: 'Delivery Progress', value: `${overallPct}%` },
                { label: 'Target Releases', value: releases.length },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">{stat.label}</div>
                  <div className="mt-1 text-xl font-bold text-[var(--color-text-primary)]">{stat.value}</div>
                </div>
              ))}
            </div>

            {/* Epic Timeline */}
            <div className="flex flex-col gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 sm:p-6">
              <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Epic Delivery Timeline</h3>
              {epics.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--color-text-secondary)]">
                  No epics yet. Create an Epic in PRDs &amp; Epics to track it on the roadmap.
                </p>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {epics.map((epic) => {
                    const progressPct =
                      epic.total_points > 0 ? Math.round((epic.completed_points / epic.total_points) * 100) : 0;
                    return (
                      <div key={epic.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4">
                        <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-purple-500/15 px-2 py-0.5 text-xs font-bold text-purple-400">
                              {epic.key}
                            </span>
                            <h4 className="text-xs font-bold text-[var(--color-text-primary)]">{epic.title}</h4>
                            <Badge tone={epic.status === 'completed' ? 'success' : 'info'}>{epic.status}</Badge>
                          </div>
                          <span className="text-xs font-semibold text-[var(--color-text-secondary)]">
                            {progressPct}% ({epic.completed_points}/{epic.total_points} pts)
                          </span>
                        </div>

                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                          <div
                            className="h-full bg-gradient-to-r from-[var(--color-purple-glow)] to-cyan-500 transition-all duration-500"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Release Milestones */}
            <div className="flex flex-col gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 sm:p-6">
              <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Release Milestones</h3>
              {releases.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--color-text-secondary)]">
                  No releases scheduled yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {releases.map((rel) => (
                    <div key={rel.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--color-text-primary)]">{rel.version_name}</span>
                        <Badge tone={rel.status === 'released' ? 'success' : 'info'}>{rel.status}</Badge>
                      </div>
                      {rel.release_date && (
                        <div className="mt-1.5 text-[11px] text-[var(--color-text-muted)]">
                          Target: {new Date(rel.release_date).toLocaleDateString()}
                        </div>
                      )}
                      {rel.release_notes && (
                        <p className="mt-2 line-clamp-2 text-[11px] text-[var(--color-text-secondary)]">{rel.release_notes}</p>
                      )}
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
