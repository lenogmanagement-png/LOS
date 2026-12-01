BEGIN;
ALTER TABLE homepage_shortcuts
  ADD COLUMN IF NOT EXISTS external_url text NOT NULL DEFAULT ''
  CONSTRAINT homepage_shortcuts_one_destination CHECK (external_url = '' OR system_id IS NULL);
COMMIT;
