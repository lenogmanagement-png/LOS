BEGIN;
ALTER TABLE homepage_preferences
  ADD COLUMN IF NOT EXISTS systems_view text NOT NULL DEFAULT 'detailed'
  CONSTRAINT homepage_preferences_systems_view_valid CHECK (systems_view IN ('detailed', 'simple'));
ALTER TABLE systems
  ADD COLUMN IF NOT EXISTS simple_view_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS icon_image bytea,
  ADD COLUMN IF NOT EXISTS icon_type text,
  ADD COLUMN IF NOT EXISTS icon_updated_at timestamp with time zone;
COMMIT;
