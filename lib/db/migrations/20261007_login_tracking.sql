BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS historical_last_login_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS login_history_checked_at timestamptz;
CREATE TABLE IF NOT EXISTS login_sessions (
  session_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  signed_in_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS login_sessions_account_idx ON login_sessions(account_id);
CREATE TABLE IF NOT EXISTS system_visits (
  id serial PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  system_id text NOT NULL,
  system_name text NOT NULL,
  signed_in_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS system_visits_account_idx ON system_visits(account_id);
CREATE INDEX IF NOT EXISTS system_visits_time_idx ON system_visits(signed_in_at);
COMMIT;
