-- HR section: Employee Handbook, All Memos and Policies files, and the HR Admin role that manages them.
-- Additive only: the role rule accepts everything it accepted before, plus 'hr_admin'.
BEGIN;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_roles_valid;
ALTER TABLE accounts ADD CONSTRAINT accounts_roles_valid CHECK (
  roles IS NULL OR (
    cardinality(roles) BETWEEN 1 AND 6
    AND roles <@ ARRAY['user','sysadmin','superadmin','announcer','general_info_admin','hr_admin']::text[]
    AND array_position(roles, NULL) IS NULL
    AND role = CASE WHEN 'superadmin' = ANY(roles) THEN 'superadmin' WHEN 'sysadmin' = ANY(roles) THEN 'sysadmin' ELSE 'user' END
    AND announcer = ('announcer' = ANY(roles))
  )
);

CREATE TABLE IF NOT EXISTS hr_documents (
  id serial PRIMARY KEY,
  section text NOT NULL,
  name text NOT NULL,
  content_type text NOT NULL,
  size integer NOT NULL,
  content bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hr_documents_section_valid CHECK (section IN ('handbook', 'memos', 'policies'))
);

COMMIT;
