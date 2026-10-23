BEGIN;
ALTER TABLE systems ADD COLUMN IF NOT EXISTS integration_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE systems ADD COLUMN IF NOT EXISTS integration_url text;
COMMIT;
