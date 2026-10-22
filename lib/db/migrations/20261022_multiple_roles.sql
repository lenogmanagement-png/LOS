BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS roles text[];
-- Null preserves the existing role/Announcer assignment until it is next edited.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_roles_valid') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_roles_valid CHECK (
      roles IS NULL OR (
        cardinality(roles) BETWEEN 1 AND 4
        AND roles <@ ARRAY['user','sysadmin','superadmin','announcer']::text[]
        AND array_position(roles, NULL) IS NULL
        AND role = CASE WHEN 'superadmin' = ANY(roles) THEN 'superadmin' WHEN 'sysadmin' = ANY(roles) THEN 'sysadmin' ELSE 'user' END
        AND announcer = ('announcer' = ANY(roles))
      )
    );
  END IF;
END $$;
COMMIT;
