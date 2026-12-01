BEGIN;
CREATE TABLE IF NOT EXISTS homepage_shortcuts (
  slot integer PRIMARY KEY,
  label text NOT NULL,
  system_id integer REFERENCES systems(id) ON DELETE SET NULL,
  page_path text NOT NULL DEFAULT '',
  CONSTRAINT homepage_shortcuts_slot_valid CHECK (slot BETWEEN 1 AND 4)
);
COMMIT;
