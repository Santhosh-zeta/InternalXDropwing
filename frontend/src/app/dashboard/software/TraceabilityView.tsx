'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, CheckCircle2, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { SecurityCheck, SoftwareIssue, TestCase, TraceabilityRow } from '@/lib/types';
import {
  createSecurityCheck, createTestCase, errMsg, getSecurityChecks,
  getTestCases, getTraceabilityMatrix, recordTestExecution, updateSecurityCheck,
} from '@/lib/api';
import { Badge, Button } from '@/components/ui';
import SoftwareShell from './SoftwareShell';

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string };
  return e.name === 'AbortError' || e.name === 'CanceledError' || e.code === 'ERR_CANCELED';
}

interface TraceabilityProjectPanelProps {
  selectedProjectId: number | null;
  issues: SoftwareIssue[];
  canVerifySecurity: boolean;
}

function TraceabilityProjectPanel({
  selectedProjectId,
  issues,
  canVerifySecurity,
}: TraceabilityProjectPanelProps) {
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [matrix, setMatrix] = useState<TraceabilityRow[]>([]);
  const [checks, setChecks] = useState<SecurityCheck[]>([]);
  const [loading, setLoading] = useState(Boolean(selectedProjectId));
  const [error, setError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [newTcTitle, setNewTcTitle] = useState('');
  const [newTcReqId, setNewTcReqId] = useState('');
  const [newCheckType, setNewCheckType] = useState<'sast' | 'dast' | 'threat_model' | 'dependency_audit' | 'pen_test'>('sast');
  const [activeTab, setActiveTab] = useState<'tests' | 'matrix' | 'security'>('tests');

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

    Promise.all([
      getTestCases(selectedProjectId, controller.signal),
      getTraceabilityMatrix(selectedProjectId, controller.signal),
      getSecurityChecks(selectedProjectId, controller.signal),
    ])
      .then(([tcRes, trRes, scRes]) => {
        if (controller.signal.aborted || !mountedRef.current) return;
        setTestCases(tcRes.data || []);
        setMatrix(trRes.data || []);
        setChecks(scRes.data || []);
        setError(null);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted || !mountedRef.current) return;
        setError(errMsg(err, 'Failed to load QA & DevSecOps data'));
      })
      .finally(() => {
        if (!controller.signal.aborted && mountedRef.current) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedProjectId, reloadSeq]);

  const triggerReload = useCallback(() => {
    if (!selectedProjectId) return;
    setLoading(true);
    setError(null);
    setReloadSeq((s) => s + 1);
  }, [selectedProjectId]);

  const requirements = issues.filter((i) => ['requirement', 'story', 'epic', 'feature'].includes(i.issue_type));

  const handleCreateTc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !newTcTitle.trim()) return;
    try {
      await createTestCase({
        project_id: selectedProjectId,
        requirement_task_id: newTcReqId ? Number(newTcReqId) : null,
        title: newTcTitle.trim(),
      });
      setNewTcTitle('');
      toast.success('Test case added');
      if (mountedRef.current) triggerReload();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to add test case'));
    }
  };

  const handleRunTest = async (tcId: number, status: 'passed' | 'failed') => {
    if (!selectedProjectId) return;
    try {
      await recordTestExecution(tcId, { status });
      toast.success(`Test marked ${status}`);
      if (mountedRef.current) triggerReload();
    } catch {
      toast.error('Failed to record test run');
    }
  };

  const handleAddSecurityCheck = async () => {
    if (!selectedProjectId) return;
    try {
      await createSecurityCheck({ project_id: selectedProjectId, check_type: newCheckType });
      toast.success('Security gate added');
      if (mountedRef.current) triggerReload();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to add security check'));
    }
  };

  const handleVerifyCheck = async (id: number, status: 'passed' | 'failed') => {
    if (!selectedProjectId) return;
    try {
      await updateSecurityCheck(id, { status });
      toast.success(`Security gate ${status}`);
      if (mountedRef.current) triggerReload();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to update security check'));
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-6 text-xs text-[var(--color-text-secondary)]">
        Loading QA &amp; DevSecOps workspace...
      </div>
    );
  }

  if (error && selectedProjectId) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-400">
        <div className="flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
        <Button size="sm" variant="secondary" leadingIcon={<RefreshCw size={13} />} onClick={triggerReload}>
          Retry
        </Button>
      </div>
    );
  }

  const passedTests = testCases.filter((tc) => tc.last_status === 'passed').length;
  const passRate = testCases.length > 0 ? Math.round((passedTests / testCases.length) * 100) : 0;
  const uncoveredReqs = matrix.filter((r) => r.test_cases.length === 0).length;
  const passedChecks = checks.filter((c) => c.status === 'passed').length;

  return (
    <div className="flex flex-col gap-5">
      {/* Quality & Security KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Test Cases', value: testCases.length },
          { label: 'Pass Rate', value: `${passRate}%` },
          { label: 'Uncovered Reqs', value: uncoveredReqs },
          { label: 'Security Gates', value: `${passedChecks}/${checks.length}` },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">{kpi.label}</div>
            <div className="mt-1 text-xl font-bold text-[var(--color-text-primary)]">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'tests' as const, label: `Test Cases (${testCases.length})` },
          { id: 'matrix' as const, label: `Traceability Matrix (${matrix.length})` },
          { id: 'security' as const, label: `DevSecOps Gates (${checks.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[var(--color-purple-glow)] text-white shadow-xs'
                : 'border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Test Cases & Execution */}
      {activeTab === 'tests' && (
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 flex flex-col gap-4">
        <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Test Cases ({testCases.length})</h3>
        <form onSubmit={handleCreateTc} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newTcTitle}
            onChange={(e) => setNewTcTitle(e.target.value)}
            placeholder="New test case title..."
            className="w-full sm:w-auto sm:flex-1 min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
          />
          <select
            value={newTcReqId}
            onChange={(e) => setNewTcReqId(e.target.value)}
            className="w-full sm:w-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
          >
            <option value="">Link to Requirement (optional)</option>
            {requirements.map((r) => (
              <option key={r.id} value={r.id}>{r.issue_key || `FEN-${r.id}`} — {r.title}</option>
            ))}
          </select>
          <Button type="submit" size="sm" variant="primary" leadingIcon={<Plus size={14} />}>Add Test Case</Button>
        </form>

        <div className="flex flex-col gap-2">
          {testCases.map((tc) => (
            <div key={tc.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs">
              <div>
                <span className="font-bold text-[var(--color-text-primary)]">{tc.title}</span>
                {tc.requirement_title && (
                  <span className="ml-2 text-[11px] text-cyan-500">({tc.requirement_key || tc.requirement_title})</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={tc.last_status === 'passed' ? 'success' : tc.last_status === 'failed' ? 'danger' : 'neutral'}>
                  {tc.last_status || 'not run'}
                </Badge>
                <Button size="sm" variant="secondary" onClick={() => void handleRunTest(tc.id, 'passed')}>Pass</Button>
                <Button size="sm" variant="danger" onClick={() => void handleRunTest(tc.id, 'failed')}>Fail</Button>
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Traceability Matrix */}
      {activeTab === 'matrix' && (
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 overflow-x-auto">
        <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-3">Requirement Traceability Matrix</h3>
        <table className="w-full min-w-[520px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
              <th className="py-2 pr-3">Requirement / Story</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Linked Tests</th>
            </tr>
          </thead>
          <tbody>
            {matrix.map((row) => (
              <tr key={row.id} className="border-b border-[var(--color-border)]/50">
                <td className="py-2.5 pr-3 font-semibold text-[var(--color-text-primary)]">{row.issue_key ? `${row.issue_key} — ` : ''}{row.title}</td>
                <td className="py-2.5 pr-3"><Badge tone="info">{row.status}</Badge></td>
                <td className="py-2.5">
                  {row.test_cases.length === 0 ? (
                    <span className="text-[var(--color-text-muted)] italic">Uncovered</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {row.test_cases.map((tc) => (
                        <Badge key={tc.test_case_id} tone={tc.last_status === 'passed' ? 'success' : tc.last_status === 'failed' ? 'danger' : 'neutral'}>
                          {tc.title}
                        </Badge>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* DevSecOps Security Gates */}
      {activeTab === 'security' && (
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert size={18} className="text-amber-500" />
            <h3 className="text-sm font-bold text-[var(--color-text-primary)]">DevSecOps Security Gates</h3>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={newCheckType}
              onChange={(e) => setNewCheckType(e.target.value as typeof newCheckType)}
              className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-xs"
            >
              <option value="threat_model">Threat Model</option>
              <option value="sast">SAST Scan</option>
              <option value="dast">DAST Scan</option>
              <option value="dependency_audit">Dependency Audit</option>
              <option value="pen_test">Penetration Test</option>
            </select>
            <Button size="sm" variant="secondary" onClick={() => void handleAddSecurityCheck()}>Add Gate</Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {checks.map((c) => (
            <div key={c.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3.5 text-xs flex items-center justify-between gap-2">
              <div>
                <div className="font-bold uppercase text-[var(--color-text-primary)]">{c.check_type.replace('_', ' ')}</div>
                {c.verified_by_name && <div className="text-[10px] text-[var(--color-text-muted)]">Verified by {c.verified_by_name}</div>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={c.status === 'passed' ? 'success' : c.status === 'failed' ? 'danger' : 'warning'}>{c.status}</Badge>
                {canVerifySecurity && c.status !== 'passed' && (
                  <Button size="sm" variant="primary" leadingIcon={<CheckCircle2 size={13} />} onClick={() => void handleVerifyCheck(c.id, 'passed')}>
                    Pass
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}

export default function TraceabilityView({ currentUser }: { currentUser: User }) {
  const canVerifySecurity = currentUser.accessLevel <= 5;

  return (
    <SoftwareShell
      currentUser={currentUser}
      title="Test Traceability & DevSecOps"
      subtitle="V-Model requirement-to-test traceability, test executions, and DevSecOps security gates"
      resources={['issues']}
    >
      {({ selectedProjectId, issues }) => (
        <TraceabilityProjectPanel
          key={selectedProjectId ?? 'none'}
          selectedProjectId={selectedProjectId}
          issues={issues}
          canVerifySecurity={canVerifySecurity}
        />
      )}
    </SoftwareShell>
  );
}
