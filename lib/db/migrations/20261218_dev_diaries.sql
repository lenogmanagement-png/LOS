-- Max Dev Diaries: one row per improvement shown to staff. Additive only; no existing table changes.
-- Names match what drizzle-kit push creates, so a later push finds nothing to change.
BEGIN;

CREATE TABLE IF NOT EXISTS dev_diary_entries (
  id serial PRIMARY KEY,
  source_key text NOT NULL,
  source text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  benefit text NOT NULL DEFAULT '',
  system text NOT NULL,
  kind text NOT NULL,
  delivered_on date NOT NULL,
  ticket_refs text[] NOT NULL,
  requested_by text,
  visible boolean NOT NULL DEFAULT true,
  edited_at timestamptz,
  edited_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS dev_diary_entries_source_key_unique ON dev_diary_entries (source_key);
CREATE INDEX IF NOT EXISTS dev_diary_entries_delivered_on_idx ON dev_diary_entries (delivered_on);

COMMIT;
