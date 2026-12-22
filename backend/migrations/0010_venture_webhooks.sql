-- Optional outgoing alert webhook per venture (services/webhook.js). The URL is
-- server-side only; the settings API reports just its host and last result.
CREATE TABLE IF NOT EXISTS venture_webhooks (
  venture_id INTEGER PRIMARY KEY REFERENCES ventures(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_status INTEGER,
  last_error VARCHAR(200),
  last_sent_at TIMESTAMP
);

-- A persistent finding is posted to a venture webhook at most once a week.
CREATE TABLE IF NOT EXISTS venture_webhook_alerts (
  venture_id INTEGER NOT NULL REFERENCES ventures(id) ON DELETE CASCADE,
  finding_key VARCHAR(80) NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (venture_id, finding_key)
);
