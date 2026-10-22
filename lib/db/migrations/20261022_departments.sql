BEGIN;
CREATE TABLE IF NOT EXISTS departments (
  id serial PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT departments_name_valid CHECK (length(btrim(name)) BETWEEN 1 AND 100)
);
CREATE UNIQUE INDEX IF NOT EXISTS departments_name_unique ON departments (lower(btrim(name)));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS department_id integer REFERENCES departments(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS accounts_department_idx ON accounts (department_id);
COMMIT;
