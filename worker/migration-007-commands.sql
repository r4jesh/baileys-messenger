-- Safe migration (v10): group management, block, profile (one-off commands to the relay). Run ONCE in the D1 console. Deletes nothing.
CREATE TABLE IF NOT EXISTS commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | sending | done | failed
  result TEXT, error TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_commands ON commands(status, account_id, id);
