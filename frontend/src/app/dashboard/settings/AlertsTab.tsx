'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Send } from 'lucide-react';
import api, { apiGet, errMsg, getVentures } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import type { User } from '@/lib/constants';
import type { Envelope } from '@/lib/types';
import { AsyncState, Badge, Button, Card, CardHeader, Field, Select, SkeletonText, TextField, useConfirm } from '@/components/ui';

interface WebhookStatus {
  configured: boolean;
  enabled?: boolean;
  host?: string | null;
  updated_at?: string;
  last_status?: number | null;
  last_error?: string | null;
  last_sent_at?: string | null;
}

/**
 * Slack / webhook delivery of the daily alerts for one venture (L1-L3).
 * The saved URL is never shown again: the server only returns its host.
 */
export default function AlertsTab({ currentUser }: { currentUser: User }) {
  const confirm = useConfirm();
  const global = currentUser.accessLevel <= 2;
  const ventures = useApi(global ? 'ventures' : null, async (signal) => (await getVentures(signal)).data ?? []);
  const [picked, setPicked] = useState<number | null>(null);
  const ventureId = global ? picked ?? ventures.data?.[0]?.id ?? null : currentUser.venture?.id ?? null;

  const hook = useApi(ventureId ? `venture-webhook-${ventureId}` : null, async (signal) => {
    const res = await apiGet<Envelope<WebhookStatus>>(`/ventures/${ventureId}/webhook`, signal);
    if (!res.success || !res.data) throw new Error(res.message || 'Could not load the webhook settings');
    return res.data;
  });
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(what);
    try {
      await fn();
      toast.success(ok);
      hook.refetch();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(null);
    }
  };

  if (!ventureId && !global) {
    return (
      <Card>
        <CardHeader title="Alerts to Slack" description="Your account is not part of a venture, so there is nothing to configure here." />
      </Card>
    );
  }

  const status = hook.data;
  const base = `/ventures/${ventureId}/webhook`;

  return (
    <Card>
      <CardHeader
        title="Alerts to Slack or a webhook"
        description="The daily alerts (timesheet anomalies, overdue clusters, idle projects, tasks with no active assignee) can also be posted to a Slack channel or any HTTPS endpoint. Only this venture's findings are sent."
      />
      {global && (
        <div className="mb-4 max-w-sm">
          <Field label="Venture">
            {({ id }) => (
              <Select id={id} value={ventureId ?? ''} onChange={(e) => setPicked(Number(e.target.value))}>
                {(ventures.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
      )}
      <AsyncState loading={hook.loading} error={hook.error} onRetry={hook.refetch} what="webhook settings" skeleton={<SkeletonText lines={3} />}>
        {status && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--color-text-secondary)]" aria-live="polite">
              {status.configured ? (
                <>
                  <Badge tone={status.enabled ? 'success' : 'warning'} dot>{status.enabled ? 'On' : 'Paused'}</Badge>
                  <span>Posting to <span className="font-bold">{status.host}</span></span>
                  {status.last_sent_at && (
                    <span>
                      · last attempt {new Date(status.last_sent_at).toLocaleString()}{' '}
                      {status.last_error ? `failed (${status.last_error})` : `delivered (HTTP ${status.last_status})`}
                    </span>
                  )}
                </>
              ) : (
                <span>No webhook set. Alerts arrive in the app and by email as usual.</span>
              )}
            </div>

            <form
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                run('save', () => api.put(base, { url }), 'Webhook saved').then(() => setUrl(''));
              }}
            >
              <TextField
                className="flex-1"
                label={status.configured ? 'Replace the URL' : 'Webhook URL'}
                hint="A Slack incoming-webhook URL or any https:// endpoint that accepts JSON. It is stored on the server and never shown again."
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://hooks.slack.com/services/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" loading={busy === 'save'} disabled={!url.trim()}>Save</Button>
            </form>

            {status.configured && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" leadingIcon={<Send size={14} aria-hidden="true" />} loading={busy === 'test'}
                  onClick={() => run('test', async () => {
                    const r = (await api.post(`${base}/test`)).data;
                    if (!r.data?.delivered) throw new Error(`The endpoint answered with HTTP ${r.data?.status || 'no response'}`);
                  }, 'Test message delivered')}>
                  Send a test message
                </Button>
                <Button size="sm" variant="secondary" loading={busy === 'toggle'}
                  onClick={() => run('toggle', () => api.patch(base, { enabled: !status.enabled }), status.enabled ? 'Webhook paused' : 'Webhook turned on')}>
                  {status.enabled ? 'Pause' : 'Turn on'}
                </Button>
                <Button size="sm" variant="danger" loading={busy === 'delete'}
                  onClick={async () => {
                    const proceed = await confirm({
                      title: 'Remove this webhook?',
                      description: 'Alerts for this venture will stop going to it. You can add a URL again at any time.',
                      confirmLabel: 'Remove webhook',
                    });
                    if (proceed) run('delete', () => api.delete(base), 'Webhook removed');
                  }}>
                  Remove
                </Button>
              </div>
            )}
          </div>
        )}
      </AsyncState>
    </Card>
  );
}
