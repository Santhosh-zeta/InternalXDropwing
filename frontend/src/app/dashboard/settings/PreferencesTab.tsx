'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, CalendarRange, Check, Mail, Palette, type LucideIcon } from 'lucide-react';
import { errMsg, getNotificationPrefs, setNotificationPrefs, type NotificationPrefs } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/lib/theme';
import { AsyncState, Card, CardHeader, SkeletonText, cn } from '@/components/ui';

type PrefKey = 'digest' | 'alerts' | 'email';

const ROWS: { key: PrefKey; icon: LucideIcon; tone: string; title: string; desc: string; available: (p: NotificationPrefs) => boolean }[] = [
  { key: 'digest', icon: CalendarRange, tone: 'text-[var(--color-purple-glow)]', title: 'Weekly digest', desc: 'A Monday summary of your tasks, deadlines and projects.', available: (p) => p.digestAvailable !== false },
  { key: 'alerts', icon: BellRing, tone: 'text-amber-500', title: 'Alerts', desc: 'Heads-up when something in your scope needs attention, such as overdue work.', available: (p) => p.alertsAvailable !== false },
  { key: 'email', icon: Mail, tone: 'text-cyan-500', title: 'Also send by email', desc: 'Email a copy of the digest and alerts. In-app notifications are always kept.', available: () => true },
];

function Switch({ checked, onChange, titleId, descId, busy }: { checked: boolean; onChange: (v: boolean) => void; titleId: string; descId: string; busy: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={titleId}
      aria-describedby={descId}
      disabled={busy}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60', checked ? 'bg-[var(--color-purple-glow)]' : 'bg-[var(--color-border)]')}
    >
      <span aria-hidden="true" className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-0.5')} />
    </button>
  );
}

/** Notification switches save immediately (`PUT /api/notifications/preferences`); the theme is a per-device setting. */
export default function PreferencesTab() {
  const prefs = useApi('notification-prefs', async (signal) => (await getNotificationPrefs(signal)).data);
  const [busy, setBusy] = useState<PrefKey | null>(null);
  const { theme, setTheme, currentMeta, themes } = useTheme();

  const toggle = async (key: PrefKey, value: boolean) => {
    setBusy(key);
    try {
      const res = await setNotificationPrefs({ [key]: value });
      prefs.setData((prev) => (prev ? { ...prev, ...res.data } : res.data));
      toast.success('Preference saved');
    } catch (err) {
      toast.error(errMsg(err, 'Could not save the preference'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Notifications" description="Choose what InternalX sends you. Changes are saved as you switch." />
        <AsyncState loading={prefs.loading} error={prefs.error} onRetry={prefs.refetch} what="notification settings" skeleton={<SkeletonText lines={3} />}>
          {prefs.data && (
            <div className="flex flex-col gap-4">
              {ROWS.filter((r) => r.available(prefs.data!)).map((row) => {
                const titleId = `pref-${row.key}-title`;
                const descId = `pref-${row.key}-desc`;
                const Icon = row.icon;
                return (
                  <div key={row.key} className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5">
                    <div className="flex items-center gap-4">
                      <div aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)]">
                        <Icon size={20} className={row.tone} />
                      </div>
                      <div>
                        <h4 id={titleId} className="mb-0.5 text-[14px] font-bold text-[var(--color-text-primary)]">{row.title}</h4>
                        <p id={descId} className="text-[12px] font-medium text-[var(--color-text-muted)]">{row.desc}</p>
                      </div>
                    </div>
                    <Switch checked={prefs.data![row.key]} onChange={(v) => toggle(row.key, v)} titleId={titleId} descId={descId} busy={busy === row.key} />
                  </div>
                );
              })}
            </div>
          )}
        </AsyncState>
      </Card>

      {/* Theme gallery — synced with the header ThemeSwitcher. */}
      <Card>
        <CardHeader
          title="Appearance &amp; Themes"
          description={`Currently using ${currentMeta.label}. Your choice is saved on this device and synced across tabs.`}
        />
        <div
          role="radiogroup"
          aria-label="App theme"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {themes.map((item) => {
            const active = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(item.id)}
                className={cn(
                  'flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all',
                  active
                    ? 'border-[var(--color-purple-glow)] bg-[var(--color-bg-tertiary)] shadow-sm'
                    : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)] hover:border-[var(--color-border-hover)]',
                )}
              >
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)]"
                  style={{ background: item.bg }}
                >
                  <Palette size={16} style={{ color: item.accent }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-[var(--color-text-primary)]">{item.label}</span>
                    {active && <Check size={14} className="shrink-0 text-[var(--color-purple-glow)]" aria-hidden="true" />}
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--color-text-muted)]">{item.description}</p>
                </div>
              </button>
            );
          })}
        </div>
        <p role="status" className="sr-only">{`${currentMeta.label} theme active`}</p>
      </Card>
    </div>
  );
}
