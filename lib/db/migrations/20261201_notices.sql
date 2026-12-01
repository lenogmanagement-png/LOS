BEGIN;

CREATE TABLE IF NOT EXISTS notices (
  id serial PRIMARY KEY,
  title text NOT NULL,
  content text NOT NULL
);

COMMIT;
