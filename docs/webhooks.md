# Alerts to Slack or a webhook

The daily alerts (see `backend/src/services/alerts.js`) are always delivered
in the app and by email. A venture can also have them posted to one Slack
channel or any HTTPS endpoint that accepts JSON.

## Turning it on

1. In Slack, create an incoming webhook for the channel
   (Apps → Incoming Webhooks → Add to Slack) and copy its URL.
2. In InternalX, open **Settings → Alerts**. Super Admin and Managing
   Director (L1, L2) can pick any venture; a venture admin at L3 sets their
   own venture.
3. Paste the URL, press **Save**, then **Send a test message**.

**Pause** stops posting without forgetting the URL; **Remove** deletes it.
Every change is written to the audit log (`SET_VENTURE_WEBHOOK`,
`TOGGLE_VENTURE_WEBHOOK`, `DELETE_VENTURE_WEBHOOK`).

The URL works like a password for the channel, so it is stored on the
server only. The settings screen and the API show just its host and the
result of the last delivery.

## What is sent

Once a day, when the alert job runs (`ALERTS_HOUR`, default 9 in
`APP_TIMEZONE`), each venture with an enabled webhook gets one POST with its
own findings: the same rules a venture admin sees for that venture, and
nothing from other ventures or any person's private items. A finding that
stays true is posted again at most once a week. A venture with no new
findings gets no message.

```json
{
  "text": "*2 things need attention in Fenixa Solutions*\n• \"Invoice export\" (Billing) is overdue and has no active assignee.\n• Website revamp has 3 overdue tasks.",
  "source": "internalx",
  "type": "daily_alerts",
  "generated_at": "2026-12-23T03:30:00.000Z",
  "venture": { "id": 2, "name": "Fenixa Solutions" },
  "alerts": [
    { "rule": "unassigned", "text": "\"Invoice export\" (Billing) is overdue and has no active assignee." },
    { "rule": "cluster", "text": "Website revamp has 3 overdue tasks." }
  ]
}
```

`text` is what Slack shows. Other receivers can read `alerts[].rule`, one of
`hours`, `cluster`, `idle`, `unassigned`, or `test` for the test message. At
most 20 alerts go in one message.

## Safety checks on the URL

Because the server opens the connection, the URL is checked when it is saved
and again on every send:

- `https://` only, with no user name or password in it;
- the host must not be `localhost` or end in `.local` / `.internal`;
- every address the host resolves to must be public: loopback, private
  ranges, link-local (including the cloud metadata address
  169.254.169.254), carrier-grade NAT, multicast, reserved and documentation
  ranges, and IPv4-mapped IPv6 forms of all of those are refused;
- the request goes to the exact address that passed the check, so a DNS
  answer that changes between the check and the connection can't redirect it;
- redirects are not followed, and the request times out after 5 seconds.

A failed delivery is shown in Settings with its HTTP status and is retried
the next day.
