'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, CheckCircle2, Layers, RefreshCw } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { ProjectPhase, SdlcTemplate } from '@/lib/types';
import {
  configureProjectSdlc, errMsg, getProjectSdlc, getSdlcTemplates, updateProjectSdlcPhase,
} from '@/lib/api';
import { Badge, Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string };
  return e.name === 'AbortError' || e.name === 'CanceledError' || e.code === 'ERR_CANCELED';
}

interface SdlcProjectPanelProps {
  selectedProjectId: number | null;
  templates: SdlcTemplate[];
  templatesLoading: boolean;
  templatesError: string | null;
  onRetryTemplates: () => void;
  categoryFilter: 'all' | 'traditional' | 'modern' | 'hybrid';
  setCategoryFilter: (cat: 'all' | 'traditional' | 'modern' | 'hybrid') => void;
  canManage: boolean;
}

function SdlcProjectPanel({
  selectedProjectId,
  templates,
  templatesLoading,
  templatesError,
  onRetryTemplates,
  categoryFilter,
  setCategoryFilter,
  canManage,
}: SdlcProjectPanelProps) {
  const [currentSlug, setCurrentSlug] = useState<string | null>(null);
  const [phases, setPhases] = useState<ProjectPhase[]>([]);
  const [loadingProject, setLoadingProject] = useState(Boolean(selectedProjectId));
  const [hasLoaded, setHasLoaded] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [applyingSlug, setApplyingSlug] = useState<string | null>(null);
  const [completingPhaseId, setCompletingPhaseId] = useState<number | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;

    const controller = new AbortController();

    getProjectSdlc(selectedProjectId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || !mountedRef.current) return;
        setCurrentSlug(res.data.current?.methodology_slug ?? null);
        setPhases(res.data.phases ?? []);
        setProjectError(null);
        setHasLoaded(true);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted || !mountedRef.current) return;
        setProjectError(errMsg(err, 'Failed to load project SDLC configuration'));
        setHasLoaded(true);
      })
      .finally(() => {
        if (!controller.signal.aborted && mountedRef.current) {
          setLoadingProject(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedProjectId, reloadSeq]);

  const triggerReload = useCallback(() => {
    if (!selectedProjectId) return;
    setLoadingProject(true);
    setProjectError(null);
    setReloadSeq((s) => s + 1);
  }, [selectedProjectId]);

  const handleApply = async (slug: string) => {
    if (!selectedProjectId) return;
    setApplyingSlug(slug);
    try {
      await configureProjectSdlc(selectedProjectId, slug);
      toast.success(`Methodology "${slug}" applied`);
      if (mountedRef.current) {
        triggerReload();
      }
    } catch (err) {
      toast.error(errMsg(err, 'Failed to apply methodology'));
    } finally {
      if (mountedRef.current) {
        setApplyingSlug(null);
      }
    }
  };

  const handleCompletePhase = async (phase: ProjectPhase) => {
    if (!selectedProjectId) return;
    setCompletingPhaseId(phase.id);
    try {
      await updateProjectSdlcPhase(selectedProjectId, phase.id, {
        status: 'completed',
        completion_pct: 100,
        approve: phase.approval_required,
      });
      toast.success(`${phase.name} marked completed`);
      if (mountedRef.current) {
        triggerReload();
      }
    } catch (err) {
      toast.error(errMsg(err, 'Failed to update phase'));
    } finally {
      if (mountedRef.current) {
        setCompletingPhaseId(null);
      }
    }
  };

  const visibleTemplates = templates.filter((t) => categoryFilter === 'all' || t.category === categoryFilter);

  return (
    <div className="flex flex-col gap-6">
      {selectedProjectId && loadingProject && (
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 text-xs text-[var(--color-text-secondary)]">
          Loading project SDLC methodology and phases...
        </div>
      )}

      {selectedProjectId && !loadingProject && projectError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-400">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{projectError}</span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            leadingIcon={<RefreshCw size={13} />}
            onClick={triggerReload}
          >
            Retry
          </Button>
        </div>
      )}

      {selectedProjectId && !loadingProject && !projectError && hasLoaded && currentSlug === null && (
        <div className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 text-xs text-[var(--color-text-secondary)]">
          No SDLC methodology is assigned to this project yet. Choose a template below to initialize its lifecycle phases.
        </div>
      )}

      {selectedProjectId && !loadingProject && !projectError && hasLoaded && currentSlug !== null && phases.length === 0 && (
        <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-5 text-xs text-[var(--color-text-secondary)]">
          Methodology <strong className="text-[var(--color-text-primary)]">{currentSlug.toUpperCase()}</strong> is active, with no custom phases configured yet.
        </div>
      )}

      {!loadingProject && !projectError && phases.length > 0 && (
        <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-cyan-500" />
              <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                Active Methodology Phases ({currentSlug?.toUpperCase()})
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {phases.map((p) => (
              <div key={p.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3.5 text-xs flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--color-text-primary)]">{p.name}</span>
                  <Badge tone={p.status === 'completed' ? 'success' : p.status === 'in_progress' ? 'info' : 'neutral'}>
                    {p.status}
                  </Badge>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--color-border)] overflow-hidden">
                  <div className="h-full bg-cyan-500" style={{ width: `${p.completion_pct}%` }} />
                </div>
                {canManage && p.status !== 'completed' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    leadingIcon={<CheckCircle2 size={13} />}
                    disabled={completingPhaseId === p.id}
                    onClick={() => void handleCompletePhase(p)}
                  >
                    {completingPhaseId === p.id ? 'Updating...' : 'Complete Phase'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
          Available SDLC Templates ({visibleTemplates.length})
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'traditional', 'modern', 'hybrid'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                categoryFilter === cat
                  ? 'bg-cyan-500 text-white'
                  : 'border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {templatesLoading ? (
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-6 text-xs text-[var(--color-text-secondary)]">
          Loading SDLC templates...
        </div>
      ) : templatesError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-400">
          <span>{templatesError}</span>
          <Button size="sm" variant="secondary" onClick={onRetryTemplates}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTemplates.map((t) => {
            const active = currentSlug === t.slug;
            return (
              <div
                key={t.slug}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col gap-3 ${
                  active
                    ? 'border-cyan-500 bg-cyan-500/5'
                    : 'border-[var(--color-border)] bg-[var(--color-bg-card)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[var(--color-text-primary)]">{t.name}</h4>
                  <Badge tone={t.category === 'traditional' ? 'warning' : t.category === 'modern' ? 'info' : 'success'}>
                    {t.category}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--color-text-secondary)]">{t.description}</p>
                <div className="flex flex-wrap gap-1">
                  {t.default_phases.slice(0, 5).map((ph) => (
                    <span key={ph} className="rounded bg-[var(--color-bg-secondary)] px-1.5 py-0.5 text-[10px] text-[var(--color-text-muted)]">
                      {ph}
                    </span>
                  ))}
                  {t.default_phases.length > 5 && (
                    <span className="text-[10px] text-[var(--color-text-muted)]">+{t.default_phases.length - 5} more</span>
                  )}
                </div>
                {canManage && (
                  <div className="mt-auto pt-2">
                    <Button
                      size="sm"
                      variant={active ? 'secondary' : 'primary'}
                      onClick={() => void handleApply(t.slug)}
                      disabled={active || applyingSlug !== null || !selectedProjectId}
                    >
                      {active ? 'Active Template' : applyingSlug === t.slug ? 'Applying...' : 'Apply to Project'}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SdlcView({ currentUser }: { currentUser: User }) {
  const [templates, setTemplates] = useState<SdlcTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templatesRefreshKey, setTemplatesRefreshKey] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'traditional' | 'modern' | 'hybrid'>('all');
  const canManage = currentUser.accessLevel <= 5;

  useEffect(() => {
    const controller = new AbortController();

    getSdlcTemplates(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTemplates(res.data || []);
          setTemplatesError(null);
        }
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          setTemplatesError(errMsg(err, 'Failed to load SDLC templates'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTemplatesLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [templatesRefreshKey]);

  const handleRetryTemplates = () => {
    setTemplatesLoading(true);
    setTemplatesError(null);
    setTemplatesRefreshKey((k) => k + 1);
  };

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="SDLC Methodologies"
      subtitle="Configure Traditional, Modern, or Hybrid SDLC templates and phase gates per Fenixa project"
      resources={[]}
    >
      {({ selectedProjectId }) => (
        <SdlcProjectPanel
          key={selectedProjectId ?? 'none'}
          selectedProjectId={selectedProjectId}
          templates={templates}
          templatesLoading={templatesLoading}
          templatesError={templatesError}
          onRetryTemplates={handleRetryTemplates}
          categoryFilter={categoryFilter}
          setCategoryFilter={setCategoryFilter}
          canManage={canManage}
        />
      )}
    </SoftwareShell>
  );
}
