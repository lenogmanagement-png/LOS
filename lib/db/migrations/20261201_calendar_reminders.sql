BEGIN;

CREATE TABLE IF NOT EXISTS calendar_reminders (
  id serial PRIMARY KEY,
  title text NOT NULL,
  details text NOT NULL DEFAULT '',
  start_date date NOT NULL,
  end_date date NOT NULL,
  CONSTRAINT calendar_reminders_date_order CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS calendar_reminders_dates_idx
  ON calendar_reminders (end_date, start_date);

COMMIT;
