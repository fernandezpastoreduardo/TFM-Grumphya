-- deployment-rollback-compatible: true
-- Every retired refresh token hash is kept for the life of its session, so
-- reuse of any earlier generation revokes the session, not only the last one.
-- No foreign key on purpose: account removal clears its rows explicitly and
-- the retention job removes hashes whose session no longer exists.
CREATE TABLE IF NOT EXISTS auth_refresh_token_history (
  token_hash text PRIMARY KEY,
  session_id uuid NOT NULL,
  rotated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_refresh_token_history_session_idx
  ON auth_refresh_token_history (session_id);
