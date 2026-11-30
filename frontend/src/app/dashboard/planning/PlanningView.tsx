'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CalendarRange, Flag, Layers, Users } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { CapacityMember, PortfolioProject, Project, ProjectBaseline, WbsItem } from '@/lib/types';
import {
  createProjectBaseline, errMsg, getPortfolioRoadmap, getProjectBaselines,
  getProjectCapacity, getProjects, getProjectWbs, upsertResourceAllocation,
} from '@/lib/api';
import { Badge, Button } from '@/components/ui';

type PlanningTab = 'wbs' | 'capacity' | 'portfolio';

export default function PlanningView({ currentUser }: { currentUser: User }) {
  const [tab, setTab] = useState<PlanningTab>('wbs');
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [wbsItems, setWbsItems] = useState<WbsItem[]>([]);
  const [summary, setSummary] = useState<{
    totalTasks: number;
    completedTasks: number;
    projectDurationDays: number;
    criticalTaskCount: number;
    scheduleVarianceDays: number;
    effortVarianceHours: number;
  } | null>(null);
  const [baselines, setBaselines] = useState<ProjectBaseline[]>([]);
  const [capacity, setCapacity] = useState<CapacityMember[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioProject[]>([]);
  const [allocUserId, setAllocUserId] = useState('');
  const [allocHours, setAllocHours] = useState('16');
  const [weekStart, setWeekStart] = useState(() => new Date().toISOString().slice(0, 10));

  const canManage = currentUser.accessLevel <= 5;

  useEffect(() => {
    let ignore = false;
    Promise.all([getProjects(), getPortfolioRoadmap()])
      .then(([pRes, portRes]) => {
        if (ignore) return;
        const list = pRes.data || [];
        setProjects(list);
        setPortfolio(portRes.data || []);
        if (list[0]) setSelectedProjectId(list[0].id);
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load planning projects');
      });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    let ignore = false;
    Promise.all([
      getProjectWbs(selectedProjectId),
      getProjectBaselines(selectedProjectId),
      getProjectCapacity(selectedProjectId, weekStart),
    ])
      .then(([wRes, bRes, cRes]) => {
        if (ignore) return;
        setWbsItems(wRes.data.items || []);
        setSummary(wRes.data.summary);
        setBaselines(bRes.data || []);
        setCapacity(cRes.data.members || []);
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load project planning data');
      });
    return () => {
      ignore = true;
    };
  }, [selectedProjectId, weekStart]);

  const handleCaptureBaseline = async () => {
    if (!selectedProjectId) return;
    try {
      await createProjectBaseline(selectedProjectId);
      toast.success('Project baseline captured');
      const bRes = await getProjectBaselines(selectedProjectId);
      setBaselines(bRes.data || []);
    } catch (err) {
      toast.error(errMsg(err, 'Failed to capture baseline'));
    }
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !allocUserId) return;
    try {
      await upsertResourceAllocation({
        user_id: Number(allocUserId),
        project_id: selectedProjectId,
        week_start: weekStart,
        allocated_hours: Number(allocHours),
      });
      toast.success('Resource allocation saved');
      const cRes = await getProjectCapacity(selectedProjectId, weekStart);
      setCapacity(cRes.data.members || []);
      setAllocUserId('');
    } catch (err) {
      toast.error(errMsg(err, 'Failed to save allocation'));
    }
  };

  const maxEnd = Math.max(1, summary?.projectDurationDays || 1);

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-[var(--color-text-primary)]">
            Advanced Project Planning (WBS, Gantt &amp; Capacity)
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Critical path analysis, baselines, schedule/effort variance, and venture resource allocation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {projects.length > 0 && (
            <select
              value={selectedProjectId || ''}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="w-full sm:w-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          {canManage && selectedProjectId && (
            <Button size="sm" variant="primary" leadingIcon={<Flag size={14} />} onClick={() => void handleCaptureBaseline()}>
              Capture Baseline
            </Button>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'wbs', label: 'WBS & Gantt Critical Path', icon: Layers },
          { id: 'capacity', label: 'Resource Capacity', icon: Users },
          { id: 'portfolio', label: 'Portfolio Roadmap', icon: CalendarRange },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as PlanningTab)}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--color-purple-glow)] text-white'
                  : 'border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'
              }`}
            >
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'wbs' && summary && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
              <div className="text-[11px] text-[var(--color-text-muted)]">Project Duration</div>
              <div className="text-lg font-bold text-[var(--color-text-primary)]">{summary.projectDurationDays}d</div>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
              <div className="text-[11px] text-[var(--color-text-muted)]">Critical Path Tasks</div>
              <div className="text-lg font-bold text-rose-500">{summary.criticalTaskCount}</div>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
              <div className="text-[11px] text-[var(--color-text-muted)]">Schedule Variance</div>
              <div className="text-lg font-bold text-cyan-500">{summary.scheduleVarianceDays}d</div>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
              <div className="text-[11px] text-[var(--color-text-muted)]">Effort Variance</div>
              <div className="text-lg font-bold text-emerald-500">{summary.effortVarianceHours}h</div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
                  <th className="py-2 pr-3">WBS</th>
                  <th className="py-2 pr-3">Work Item</th>
                  <th className="py-2 pr-3">Assignee</th>
                  <th className="py-2 pr-3">Dur</th>
                  <th className="py-2 pr-3">Slack</th>
                  <th className="py-2">Gantt Timeline</th>
                </tr>
              </thead>
              <tbody>
                {wbsItems.map((item) => {
                  const leftPct = Math.min(95, Math.round((item.es / maxEnd) * 100));
                  const widthPct = Math.max(5, Math.min(100 - leftPct, Math.round((item.durationDays / maxEnd) * 100)));
                  return (
                    <tr key={item.id} className="border-b border-[var(--color-border)]/50">
                      <td className="py-2.5 pr-3 font-mono font-bold text-[var(--color-text-secondary)]">{item.wbs_code}</td>
                      <td className="py-2.5 pr-3 font-semibold text-[var(--color-text-primary)]">
                        {item.title}
                        {item.isCritical && <span className="ml-2 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-500">Critical</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-[var(--color-text-secondary)]">{item.assigned_to_name || 'Unassigned'}</td>
                      <td className="py-2.5 pr-3">{item.durationDays}d</td>
                      <td className="py-2.5 pr-3">{item.slack}d</td>
                      <td className="py-2.5 w-56">
                        <div className="h-3 w-full rounded-full bg-[var(--color-bg-secondary)] relative overflow-hidden">
                          <div
                            className={`absolute top-0 h-full rounded-full ${item.isCritical ? 'bg-rose-500' : 'bg-cyan-500'}`}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {baselines.length > 0 && (
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 text-xs">
              <h3 className="font-bold text-[var(--color-text-primary)] mb-2">Captured Baselines ({baselines.length})</h3>
              <div className="flex flex-wrap gap-2">
                {baselines.map((b) => (
                  <span key={b.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-1.5">
                    <strong>{b.name}</strong> · {new Date(b.created_at).toLocaleDateString()}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'capacity' && (
        <div className="flex flex-col gap-5">
          {canManage && (
            <form onSubmit={handleAllocate} className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-[var(--color-text-secondary)]">Week Start</label>
                <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="mt-1 block rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-1.5" />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="text-[11px] font-semibold text-[var(--color-text-secondary)]">Team Member</label>
                <select value={allocUserId} onChange={(e) => setAllocUserId(e.target.value)} className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-1.5">
                  <option value="">Select member...</option>
                  {capacity.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name} ({m.available_hours}h free)</option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label className="text-[11px] font-semibold text-[var(--color-text-secondary)]">Hours</label>
                <input type="number" min="0" max="80" value={allocHours} onChange={(e) => setAllocHours(e.target.value)} className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-1.5" />
              </div>
              <Button type="submit" size="sm" variant="primary">Allocate</Button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {capacity.map((m) => (
              <div key={m.id} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 text-xs flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--color-text-primary)]">{m.full_name}</span>
                  <Badge tone={m.utilization_pct > 90 ? 'danger' : m.utilization_pct > 70 ? 'warning' : 'success'}>
                    {m.utilization_pct}%
                  </Badge>
                </div>
                <span className="text-[var(--color-text-muted)]">{m.designation || m.department || 'Staff'}</span>
                <div className="h-2 w-full rounded-full bg-[var(--color-bg-secondary)] overflow-hidden">
                  <div className="h-full bg-cyan-500" style={{ width: `${Math.min(100, m.utilization_pct)}%` }} />
                </div>
                <div className="flex justify-between text-[11px] text-[var(--color-text-secondary)]">
                  <span>Allocated: {m.allocated_hours}h</span>
                  <span>Available: {m.available_hours}h</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'portfolio' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {portfolio.map((p) => {
            const pct = p.total_tasks > 0 ? Math.round((p.completed_tasks / p.total_tasks) * 100) : 0;
            return (
              <div key={p.id} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 text-xs flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--color-text-primary)]">{p.name}</span>
                  <Badge tone={p.health_status === 'at_risk' || p.health_status === 'blocked' ? 'danger' : 'success'}>
                    {(p.health_status || 'on_track').replace('_', ' ')}
                  </Badge>
                </div>
                <div className="text-[var(--color-text-muted)]">{p.venture_name || 'Venture'} · {p.completed_tasks}/{p.total_tasks} tasks ({pct}%)</div>
                <div className="h-2 w-full rounded-full bg-[var(--color-bg-secondary)] overflow-hidden">
                  <div className="h-full bg-[var(--color-purple-glow)]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
