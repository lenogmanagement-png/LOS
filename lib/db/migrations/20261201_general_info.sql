BEGIN;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_roles_valid;
ALTER TABLE accounts ADD CONSTRAINT accounts_roles_valid CHECK (
  roles IS NULL OR (
    cardinality(roles) BETWEEN 1 AND 5
    AND roles <@ ARRAY['user','sysadmin','superadmin','announcer','general_info_admin']::text[]
    AND array_position(roles, NULL) IS NULL
    AND role = CASE WHEN 'superadmin' = ANY(roles) THEN 'superadmin' WHEN 'sysadmin' = ANY(roles) THEN 'sysadmin' ELSE 'user' END
    AND announcer = ('announcer' = ANY(roles))
  )
);

CREATE TABLE IF NOT EXISTS general_info_settings (
  id integer PRIMARY KEY,
  title text NOT NULL,
  CONSTRAINT general_info_settings_single_row CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS general_info_files (
  id serial PRIMARY KEY,
  name text NOT NULL,
  content_type text NOT NULL,
  size integer NOT NULL,
  content bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
