-- Additive only. Apply soft-delete migration first. Never run via db push.
-- Abort on drift rather than silently accepting incompatible IF NOT EXISTS fields.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $$
DECLARE expected record; actual record;
BEGIN
  FOR expected IN SELECT * FROM (VALUES
    ('accounts','deleted_at','timestamp with time zone',false,NULL::text),
    ('accounts','deleted_by','text',false,NULL::text),
    ('accounts','password_reset_required','boolean',true,'false'),
    ('accounts','temporary_password_hash','text',false,NULL::text),
    ('accounts','temporary_password_expires_at','timestamp with time zone',false,NULL::text),
    ('accounts','reset_challenge_hash','text',false,NULL::text),
    ('accounts','reset_challenge_expires_at','timestamp with time zone',false,NULL::text),
    ('accounts','password_reset_by','text',false,NULL::text),
    ('accounts','sessions_invalid_before','timestamp with time zone',false,NULL::text),
    ('accounts','auth_version','integer',true,'0'),
    ('oidc_codes','auth_version','integer',true,'0'),
    ('sign_in_tickets','id','text',true,NULL::text),
    ('sign_in_tickets','account_id','text',true,NULL::text),
    ('sign_in_tickets','expires_at','timestamp with time zone',true,NULL::text)
  ) AS fields(table_name,column_name,type_name,required,default_value)
  LOOP
    SELECT format_type(a.atttypid,a.atttypmod) AS type_name,a.attnotnull,
      pg_get_expr(d.adbin,d.adrelid) AS default_value INTO actual
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE n.nspname=current_schema() AND c.relname=expected.table_name
      AND a.attname=expected.column_name AND NOT a.attisdropped;
    IF FOUND THEN
      IF actual.type_name <> expected.type_name OR actual.attnotnull <> expected.required
         OR actual.default_value IS DISTINCT FROM expected.default_value THEN
        RAISE EXCEPTION 'Incompatible existing field %.%; review drift without modifying records',expected.table_name,expected.column_name;
      END IF;
    ELSIF expected.column_name IN ('deleted_at','deleted_by') THEN
      RAISE EXCEPTION 'Apply reviewed soft-delete migration before recovery migration';
    END IF;
  END LOOP;
END $$;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS password_reset_required boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS temporary_password_hash text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS temporary_password_expires_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS reset_challenge_hash text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS reset_challenge_expires_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS password_reset_by text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS sessions_invalid_before timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS auth_version integer NOT NULL DEFAULT 0;
ALTER TABLE oidc_codes ADD COLUMN IF NOT EXISTS auth_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS sign_in_tickets (
  id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sign_in_tickets_account_idx ON sign_in_tickets(account_id);
DO $$
DECLARE ticket_table regclass := 'sign_in_tickets'::regclass;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=ticket_table AND contype='p'
    AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=ticket_table AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'Incompatible ticket primary key';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=ticket_table AND contype='f'
    AND confrelid='accounts'::regclass AND confdeltype='c'
    AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=ticket_table AND attname='account_id')]::smallint[]
    AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='accounts'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'Incompatible ticket identity foreign key';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid='sign_in_tickets_account_idx'::regclass
    AND indrelid=ticket_table AND indisvalid AND indpred IS NULL
    AND indkey::text=(SELECT attnum::text FROM pg_attribute WHERE attrelid=ticket_table AND attname='account_id')) THEN
    RAISE EXCEPTION 'Incompatible ticket account index';
  END IF;
END $$;
COMMIT;
