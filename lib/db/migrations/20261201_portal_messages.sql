BEGIN;

CREATE TABLE IF NOT EXISTS portal_messages (
  id serial PRIMARY KEY,
  sender_id text NOT NULL,
  sender_name text NOT NULL,
  client_message_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS portal_messages_sender_client_idx
  ON portal_messages (sender_id, client_message_id);
CREATE INDEX IF NOT EXISTS portal_messages_visible_idx
  ON portal_messages (id) WHERE removed_at IS NULL;

COMMIT;
