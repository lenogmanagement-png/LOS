BEGIN;
CREATE TABLE IF NOT EXISTS homepage_preferences (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  tab text NOT NULL DEFAULT 'all',
  CONSTRAINT homepage_preferences_tab_valid CHECK (tab IN ('all', 'pinned'))
);
CREATE TABLE IF NOT EXISTS system_pins (
  account_id text NOT NULL,
  system_id integer NOT NULL,
  PRIMARY KEY (account_id, system_id),
  FOREIGN KEY (account_id, system_id) REFERENCES system_access(account_id, system_id) ON DELETE CASCADE
);
COMMIT;
