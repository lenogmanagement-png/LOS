-- Portal tutorial: one row per person per finished lesson. Additive only; no existing table changes.
-- Constraint names match what drizzle-kit push creates, so a later push finds nothing to change.
BEGIN;

CREATE TABLE IF NOT EXISTS tutorial_progress (
  account_id text NOT NULL,
  lesson_id text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tutorial_progress_account_id_lesson_id_pk PRIMARY KEY (account_id, lesson_id),
  CONSTRAINT tutorial_progress_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
);

COMMIT;
