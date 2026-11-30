'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import type { User } from '@/lib/constants';
import { createSprintRetro, getSprintRetros } from '@/lib/api';
import { Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';

export default function VelocityRetrosView({ currentUser }: { currentUser: User }) {
  const [retroContent, setRetroContent] = useState('');
  const [retroCategory, setRetroCategory] = useState<'went_well' | 'to_improve' | 'action_item'>('went_well');

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Velocity & Retros"
      subtitle="Committed vs completed story points across sprints, plus team retrospective insights"
      resources={['sprints', 'metrics', 'retros']}
    >
      {({ sprints, retros, setRetros, metrics }) => {
        const handleAddRetro = async (e: React.FormEvent) => {
          e.preventDefault();
          const activeSprint = sprints.find((s) => s.status === 'active') || sprints[0];
          if (!activeSprint || !retroContent.trim()) return;
          try {
            await createSprintRetro(activeSprint.id, {
              category: retroCategory,
              content: retroContent.trim(),
            });
            setRetroContent('');
            const refreshed = await getSprintRetros(activeSprint.id);
            setRetros(refreshed.data || []);
            toast.success('Retrospective note added');
          } catch {
            toast.error('Failed to add retro note');
          }
        };

        return (
          <div className="flex flex-col gap-6">
            {metrics && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(() => {
                    const vel = metrics.velocity || [];
                    const avgVel = vel.length > 0
                      ? Math.round(vel.reduce((s, v) => s + Number(v.completed_points || 0), 0) / vel.length)
                      : 0;
                    const totalCommitted = vel.reduce((s, v) => s + Number(v.committed_points || 0), 0);
                    const totalCompleted = vel.reduce((s, v) => s + Number(v.completed_points || 0), 0);
                    const predictability = totalCommitted > 0 ? Math.round((totalCompleted / totalCommitted) * 100) : 0;
                    const activeSprint = sprints.find((s) => s.status === 'active');
                    return [
                      { label: 'Avg Velocity', value: `${avgVel} pts` },
                      { label: 'Predictability', value: `${predictability}%` },
                      { label: 'Sprints Tracked', value: vel.length },
                      { label: 'Active Sprint', value: activeSprint ? `${activeSprint.completed_points}/${activeSprint.total_points} pts` : 'None' },
                    ];
                  })().map((kpi) => (
                    <div key={kpi.label} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">{kpi.label}</div>
                      <div className="mt-1 text-xl font-bold text-[var(--color-text-primary)]">{kpi.value}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5">
                  <h3 className="text-xs font-bold text-[var(--color-text-primary)] mb-3">Sprint Velocity (Story Points)</h3>
                  {metrics.velocity.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-secondary)] py-8 text-center">No sprint velocity data yet.</p>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={metrics.velocity}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="committed_points" name="Committed" fill="#64748b" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="completed_points" name="Completed" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 flex flex-col gap-3">
                  <h3 className="text-xs font-bold text-[var(--color-text-primary)]">Issue Distribution</h3>
                  <div className="flex flex-col gap-2">
                    {metrics.types.map((t) => (
                      <div key={t.type} className="flex items-center justify-between rounded-lg bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
                        <span className="capitalize font-medium text-[var(--color-text-primary)]">{t.type}</span>
                        <span className="font-bold text-cyan-500">{t.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              </>
            )}

            <form
              onSubmit={handleAddRetro}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4"
            >
              <select
                value={retroCategory}
                onChange={(e) => setRetroCategory(e.target.value as 'went_well' | 'to_improve' | 'action_item')}
                className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)]"
              >
                <option value="went_well">🟢 What Went Well</option>
                <option value="to_improve">🟡 What To Improve</option>
                <option value="action_item">🔵 Action Item</option>
              </select>
              <input
                type="text"
                value={retroContent}
                onChange={(e) => setRetroContent(e.target.value)}
                placeholder="Share an observation, impediment, or constructive improvement..."
                className="w-full sm:w-auto sm:flex-1 min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3.5 py-2 text-xs text-[var(--color-text-primary)] focus:border-cyan-500 focus:outline-none"
              />
              <Button type="submit" variant="primary" size="sm">
                Post Note
              </Button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { id: 'went_well', title: 'What Went Well', color: '#10b981' },
                { id: 'to_improve', title: 'What To Improve', color: '#f59e0b' },
                { id: 'action_item', title: 'Action Items', color: '#0ea5e9' },
              ].map((col) => {
                const notes = retros.filter((r) => r.category === col.id);
                return (
                  <div
                    key={col.id}
                    className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)]/40 p-4"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)]">
                      <h3 className="text-xs font-bold" style={{ color: col.color }}>{col.title}</h3>
                      <span className="text-xs font-bold text-[var(--color-text-secondary)]">{notes.length}</span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {notes.map((note) => (
                        <div key={note.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 text-xs shadow-xs">
                          <p className="text-[var(--color-text-primary)]">{note.content}</p>
                          <div className="mt-2 text-[10px] text-[var(--color-text-secondary)]">— {note.author_name}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }}
    </SoftwareShell>
  );
}
