-- deployment-rollback-compatible: true
-- Every retired refresh token hash is kept for the life of its session, so
-- reuse of any earlier generation revokes the session, not only the last one.
-- Rows are removed with the session (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS auth_refresh_token_history (
  token_hash text PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  rotated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_refresh_token_history_session_idx
  ON auth_refresh_token_history (session_id);
