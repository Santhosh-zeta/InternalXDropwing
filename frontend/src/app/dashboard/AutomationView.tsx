'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Flag, Plus, Zap } from 'lucide-react';
import type { User } from '@/lib/constants';
import type { AutomationRule, AutomationRun, FeatureFlag } from '@/lib/types';
import {
  createAutomationRule, errMsg, getAutomationRules, getAutomationRuns,
  getFeatureFlags, toggleAutomationRule, updateFeatureFlag,
} from '@/lib/api';
import { Badge, Button } from '@/components/ui';

export default function AutomationView({ currentUser }: { currentUser: User }) {
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState('ticket_created');
  const [action, setAction] = useState('notify_managers');

  const isGlobalAdmin = currentUser.accessLevel <= 2;

  const loadAll = async () => {
    try {
      const [fRes, rRes, runRes] = await Promise.all([
        getFeatureFlags(),
        getAutomationRules(),
        getAutomationRuns(),
      ]);
      setFlags(fRes.data || []);
      setRules(rRes.data || []);
      setRuns(runRes.data || []);
    } catch {
      toast.error('Failed to load automation settings');
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([getFeatureFlags(), getAutomationRules(), getAutomationRuns()])
      .then(([fRes, rRes, runRes]) => {
        if (ignore) return;
        setFlags(fRes.data || []);
        setRules(rRes.data || []);
        setRuns(runRes.data || []);
      })
      .catch(() => {
        if (!ignore) toast.error('Failed to load automation settings');
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleToggleFlag = async (f: FeatureFlag) => {
    try {
      await updateFeatureFlag(f.key, !f.enabled);
      toast.success(`${f.name} ${!f.enabled ? 'enabled' : 'disabled'}`);
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to update feature flag'));
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createAutomationRule({ name: name.trim(), trigger_event: trigger, action_type: action });
      setName('');
      toast.success('Automation rule created');
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err, 'Failed to create rule'));
    }
  };

  const handleToggleRule = async (r: AutomationRule) => {
    try {
      await toggleAutomationRule(r.id, !r.is_active);
      await loadAll();
    } catch {
      toast.error('Failed to toggle rule');
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* Feature Flags */}
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Flag size={18} className="text-[var(--color-purple-glow)]" />
          <h2 className="text-sm font-bold text-[var(--color-text-primary)]">Enterprise Feature Flags</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {flags.map((f) => (
            <div key={f.key} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4 text-xs flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--color-text-primary)]">{f.name}</div>
                <p className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">{f.description}</p>
              </div>
              {isGlobalAdmin ? (
                <Button size="sm" variant={f.enabled ? 'primary' : 'secondary'} onClick={() => void handleToggleFlag(f)}>
                  {f.enabled ? 'ON' : 'OFF'}
                </Button>
              ) : (
                <Badge tone={f.enabled ? 'success' : 'neutral'}>{f.enabled ? 'ON' : 'OFF'}</Badge>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Automation Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreateRule} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Zap size={18} className="text-amber-500" />
            <h3 className="text-sm font-bold text-[var(--color-text-primary)]">New Automation Rule</h3>
          </div>
          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Rule Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alert managers on SEV-1"
              className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Trigger Event</label>
            <select value={trigger} onChange={(e) => setTrigger(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
              <option value="ticket_created">Ticket Created</option>
              <option value="task_status_changed">Task Status Changed</option>
              <option value="work_report_submitted">Work Report Submitted</option>
              <option value="security_check_failed">Security Check Failed</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[var(--color-text-secondary)]">Action</label>
            <select value={action} onChange={(e) => setAction(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
              <option value="notify_managers">Notify Venture Managers</option>
              <option value="notify_assignees">Notify Assignee</option>
              <option value="set_priority">Set Priority</option>
              <option value="assign_user">Assign User</option>
            </select>
          </div>
          <Button type="submit" variant="primary" size="sm" leadingIcon={<Plus size={14} />}>Create Rule</Button>
        </form>

        <div className="lg:col-span-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 sm:p-6 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Active Rules ({rules.length}) &amp; Recent Runs ({runs.length})</h3>
          <div className="flex flex-col gap-2">
            {rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 text-xs">
                <div>
                  <span className="font-bold text-[var(--color-text-primary)]">{r.name}</span>
                  <span className="ml-2 text-[11px] text-[var(--color-text-muted)]">
                    {r.trigger_event} → {r.action_type} ({r.run_count || 0} runs)
                  </span>
                </div>
                <Button size="sm" variant={r.is_active ? 'primary' : 'secondary'} onClick={() => void handleToggleRule(r)}>
                  {r.is_active ? 'Active' : 'Paused'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
