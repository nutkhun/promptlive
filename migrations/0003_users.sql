-- Google sign-in: one row per Google account, with the level and practice history synced across devices
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,          -- Google account ID ("sub")
  email TEXT,
  name TEXT,
  picture TEXT,
  created_at INTEGER,
  last_login INTEGER,
  stage INTEGER NOT NULL DEFAULT 1,
  history TEXT NOT NULL DEFAULT '[]',
  progress_at INTEGER
);
-- which signed-in user ran each session (null for sessions before sign-in existed)
ALTER TABLE sessions ADD COLUMN user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
