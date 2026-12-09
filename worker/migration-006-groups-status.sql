-- Safe migration (v9): groups, statuses, names, last seen. Run ONCE in the D1 console. Deletes nothing.
ALTER TABLE messages ADD COLUMN sender TEXT;         -- phone number of who wrote it (inside a group, or who posted a status)
ALTER TABLE messages ADD COLUMN sender_name TEXT;    -- their WhatsApp display name
ALTER TABLE presence ADD COLUMN last_seen INTEGER;   -- when we last saw them go offline (ms)
CREATE TABLE IF NOT EXISTS chat_meta (
  account_id INTEGER NOT NULL, number TEXT NOT NULL, name TEXT, updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, number));
CREATE INDEX IF NOT EXISTS idx_status ON messages(account_id, number, created_at);
