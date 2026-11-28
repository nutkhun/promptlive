-- PromptLive usage, sessions and admin settings
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  day TEXT NOT NULL,
  session_id TEXT,
  route TEXT NOT NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_day ON ai_calls(day);
CREATE INDEX IF NOT EXISTS idx_ai_calls_session ON ai_calls(session_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  started_at INTEGER,
  ended_at INTEGER,
  day TEXT,
  mode TEXT,
  skin TEXT,
  category TEXT,
  difficulty TEXT,
  minutes INTEGER,
  duration_sec INTEGER,
  score INTEGER,
  score_source TEXT,
  peak_viewers INTEGER,
  purchases INTEGER,
  questions INTEGER,
  answered INTEGER,
  violations INTEGER,
  suspended INTEGER,
  device TEXT,
  installed INTEGER,
  ai INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_day ON sessions(day);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
