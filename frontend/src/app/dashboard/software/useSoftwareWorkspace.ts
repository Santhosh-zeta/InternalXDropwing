'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import type {
  SoftwareEpic, SoftwareSprint, SoftwareRelease, SoftwareIssue,
  SoftwareMetricsData, SprintRetroNote, Project, TeamMember, IssueType,
} from '@/lib/types';
import {
  getSoftwareEpics, getSoftwareSprints, getSoftwareReleases, getSoftwareIssues,
  createSoftwareIssue, getSprintRetros, getSoftwareMetrics, getProjects, getUsers, errMsg,
} from '@/lib/api';

const PROJECT_STORAGE_KEY = 'fenixa_selected_project_id';
const CACHE_TTL_MS = 30_000;

export type SoftwareResource =
  | 'issues'
  | 'epics'
  | 'sprints'
  | 'releases'
  | 'metrics'
  | 'retros'
  | 'members';

export interface SoftwareWorkspaceOptions {
  resources?: SoftwareResource[];
  issueParams?: Record<string, unknown>;
}

const DEFAULT_RESOURCES: SoftwareResource[] = [
  'issues', 'epics', 'sprints', 'releases', 'metrics', 'retros', 'members',
];

interface CacheEntry {
  data: unknown;
  ts: number;
}

interface InflightEntry {
  promise: Promise<unknown>;
  controller: AbortController;
  subscribers: number;
}

const responseCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, InflightEntry>();

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string };
  return e.name === 'AbortError' || e.name === 'CanceledError' || e.code === 'ERR_CANCELED';
}

function stableParamsKey(params?: Record<string, unknown>): string {
  if (!params) return 'default';
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.length > 0 ? JSON.stringify(entries) : 'default';
}

export function invalidateSoftwareCache(projectId?: number, resources?: SoftwareResource[]) {
  if (!projectId) {
    responseCache.clear();
    return;
  }
  const prefix = `${projectId}:`;
  for (const key of Array.from(responseCache.keys())) {
    if (!key.startsWith(prefix)) continue;
    if (!resources || resources.some((r) => key.startsWith(`${prefix}${r}`))) {
      responseCache.delete(key);
    }
  }
}

async function fetchCached<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
  force = false,
): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (!force) {
    const cached = responseCache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data as T;
    }
  } else {
    responseCache.delete(key);
  }

  let entry = inflightRequests.get(key);
  if (!entry) {
    const controller = new AbortController();
    const promise = fetcher(controller.signal)
      .then((data) => {
        responseCache.set(key, { data, ts: Date.now() });
        return data;
      })
      .finally(() => {
        if (inflightRequests.get(key)?.promise === promise) {
          inflightRequests.delete(key);
        }
      });
    entry = { promise, controller, subscribers: 0 };
    inflightRequests.set(key, entry);
  }

  entry.subscribers += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    entry!.subscribers -= 1;
    if (entry!.subscribers <= 0) {
      entry!.controller.abort();
      if (inflightRequests.get(key) === entry) {
        inflightRequests.delete(key);
      }
    }
  };

  const onAbort = () => release();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    return (await entry.promise) as T;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    release();
  }
}

export function useSoftwareWorkspace(options?: SoftwareWorkspaceOptions) {
  const resourcesKey = (options?.resources ?? DEFAULT_RESOURCES).slice().sort().join(',');
  const activeResources = useMemo(
    () => (resourcesKey ? (resourcesKey.split(',') as SoftwareResource[]) : []),
    [resourcesKey],
  );
  const issueParamsKey = useMemo(() => stableParamsKey(options?.issueParams), [options?.issueParams]);
  const parsedIssueParams = useMemo<Record<string, unknown>>(
    () => (issueParamsKey === 'default' ? {} : Object.fromEntries(JSON.parse(issueParamsKey) as [string, unknown][])),
    [issueParamsKey],
  );

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectIdState] = useState<number | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const forceNextRef = useRef(false);

  const [issues, setIssues] = useState<SoftwareIssue[]>([]);
  const [epics, setEpics] = useState<SoftwareEpic[]>([]);
  const [sprints, setSprints] = useState<SoftwareSprint[]>([]);
  const [releases, setReleases] = useState<SoftwareRelease[]>([]);
  const [retros, setRetros] = useState<SprintRetroNote[]>([]);
  const [metrics, setMetrics] = useState<SoftwareMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingByResource, setLoadingByResource] = useState<Partial<Record<SoftwareResource, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [errorsByResource, setErrorsByResource] = useState<Partial<Record<SoftwareResource, string>>>({});

  const reloadData = useCallback(
    (targetResources?: SoftwareResource[]) => {
      if (selectedProjectId) {
        invalidateSoftwareCache(selectedProjectId, targetResources ?? activeResources);
      } else {
        invalidateSoftwareCache();
      }
      forceNextRef.current = true;
      setError(null);
      setLoading(true);
      setRefreshKey((k) => k + 1);
    },
    [selectedProjectId, activeResources],
  );

  const setSelectedProjectId = useCallback((id: number) => {
    setError(null);
    setErrorsByResource({});
    setLoading(true);
    setSelectedProjectIdState(id);
    try {
      localStorage.setItem(PROJECT_STORAGE_KEY, String(id));
    } catch {
      /* ignore */
    }
  }, []);

  // Load Fenixa project list (and members only when requested by the page)
  useEffect(() => {
    const controller = new AbortController();
    const needMembers = activeResources.includes('members');

    Promise.all([
      fetchCached(
        'projects:fenixa',
        async (sig) => {
          const res = await getProjects(sig);
          return (res.data || []).filter((p) => p.venture_name?.toLowerCase().includes('fenixa'));
        },
        controller.signal,
      ),
      needMembers
        ? fetchCached(
            'members:all',
            async (sig) => (await getUsers(sig)).data || [],
            controller.signal,
          )
        : Promise.resolve<TeamMember[]>([]),
    ])
      .then(([pList, mList]) => {
        if (controller.signal.aborted) return;
        setProjects(pList);
        if (needMembers) setMembers(mList);

        let savedId: number | null = null;
        try {
          const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
          if (raw) savedId = Number(raw);
        } catch {
          /* ignore */
        }
        const match = pList.find((p) => p.id === savedId) || pList[0];
        if (match) setSelectedProjectIdState((prev) => prev ?? match.id);
        else setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        setError(errMsg(err, 'Failed to load Fenixa projects'));
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeResources]);

  // Load only the project-scoped resources required by the current engineering page
  useEffect(() => {
    if (!selectedProjectId || activeResources.length === 0) return;

    const controller = new AbortController();
    const force = forceNextRef.current;
    forceNextRef.current = false;

    const needSet = new Set(activeResources);
    const tasks: Promise<void>[] = [];
    const nextErrors: Partial<Record<SoftwareResource, string>> = {};

    const track = <T>(
      resName: SoftwareResource,
      promise: Promise<T>,
      onSuccess: (val: T) => void,
    ) =>
      promise
        .then((val) => {
          if (!controller.signal.aborted) onSuccess(val);
        })
        .catch((err) => {
          if (isAbortError(err) || controller.signal.aborted) return;
          nextErrors[resName] = errMsg(err, `Failed to load ${resName}`);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoadingByResource((prev) => ({ ...prev, [resName]: false }));
          }
        });

    if (needSet.has('issues')) {
      const mergedParams = { ...parsedIssueParams, project_id: selectedProjectId };
      tasks.push(
        track(
          'issues',
          fetchCached(
            `${selectedProjectId}:issues:${issueParamsKey}`,
            async (sig) => (await getSoftwareIssues(sig, mergedParams)).data || [],
            controller.signal,
            force,
          ),
          setIssues,
        ),
      );
    }

    if (needSet.has('epics')) {
      tasks.push(
        track(
          'epics',
          fetchCached(
            `${selectedProjectId}:epics`,
            async (sig) => (await getSoftwareEpics(sig, selectedProjectId)).data || [],
            controller.signal,
            force,
          ),
          setEpics,
        ),
      );
    }

    if (needSet.has('sprints') || needSet.has('retros')) {
      tasks.push(
        track(
          'sprints',
          fetchCached(
            `${selectedProjectId}:sprints`,
            async (sig) => (await getSoftwareSprints(sig, selectedProjectId)).data || [],
            controller.signal,
            force,
          ),
          (sList) => {
            setSprints(sList);
            if (needSet.has('retros')) {
              const active = sList.find((s) => s.status === 'active') || sList[0];
              if (active) {
                void track(
                  'retros',
                  fetchCached(
                    `${selectedProjectId}:retros:${active.id}`,
                    async (sig) => (await getSprintRetros(active.id, sig)).data || [],
                    controller.signal,
                    force,
                  ),
                  setRetros,
                );
              } else {
                setRetros([]);
                setLoadingByResource((prev) => ({ ...prev, retros: false }));
              }
            }
          },
        ),
      );
    }

    if (needSet.has('releases')) {
      tasks.push(
        track(
          'releases',
          fetchCached(
            `${selectedProjectId}:releases`,
            async (sig) => (await getSoftwareReleases(sig, selectedProjectId)).data || [],
            controller.signal,
            force,
          ),
          setReleases,
        ),
      );
    }

    if (needSet.has('metrics')) {
      tasks.push(
        track(
          'metrics',
          fetchCached(
            `${selectedProjectId}:metrics`,
            async (sig) => (await getSoftwareMetrics(sig, selectedProjectId)).data || null,
            controller.signal,
            force,
          ),
          setMetrics,
        ),
      );
    }

    Promise.all(tasks).finally(() => {
      if (controller.signal.aborted) return;
      setErrorsByResource(nextErrors);
      const firstError = Object.values(nextErrors)[0] ?? null;
      if (firstError) {
        setError(firstError);
        toast.error('Failed to load Fenixa engineering data');
      }
      setLoading(false);
    });

    return () => {
      controller.abort();
    };
  }, [selectedProjectId, refreshKey, activeResources, issueParamsKey, parsedIssueParams]);

  const createQuickIssue = useCallback(
    async (title: string, issueType: IssueType) => {
      if (!selectedProjectId || !title.trim()) return false;
      try {
        const activeSprint = sprints.find((s) => s.status === 'active');
        await createSoftwareIssue({
          project_id: selectedProjectId,
          title: title.trim(),
          issue_type: issueType,
          sprint_id: activeSprint ? activeSprint.id : null,
        });
        toast.success('Issue created');
        invalidateSoftwareCache(selectedProjectId, ['issues', 'epics', 'sprints', 'metrics']);
        reloadData(['issues', 'epics', 'sprints', 'metrics']);
        return true;
      } catch (err) {
        toast.error(errMsg(err, 'Failed to create issue'));
        return false;
      }
    },
    [selectedProjectId, sprints, reloadData],
  );

  return {
    projects,
    selectedProjectId,
    setSelectedProjectId,
    members,
    issues,
    setIssues,
    epics,
    sprints,
    releases,
    retros,
    setRetros,
    metrics,
    loading: activeResources.length === 0 ? false : loading,
    loadingByResource,
    error,
    errorsByResource,
    reloadData,
    createQuickIssue,
  };
}
