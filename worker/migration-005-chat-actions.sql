-- Safe migration (v5): replies, reactions, edit, delete-for-everyone, voice notes. Run ONCE in the D1 console. Deletes nothing.
ALTER TABLE messages ADD COLUMN reply_id INTEGER;       -- local id of the message being replied to
ALTER TABLE messages ADD COLUMN reply_wa_id TEXT;       -- WhatsApp id of the quoted message
ALTER TABLE messages ADD COLUMN reply_text TEXT;        -- short preview of the quoted message
ALTER TABLE messages ADD COLUMN reaction TEXT;          -- their reaction on this message
ALTER TABLE messages ADD COLUMN my_reaction TEXT;       -- our reaction on this message
ALTER TABLE messages ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;   -- 1 = deleted for everyone
ALTER TABLE messages ADD COLUMN ptt INTEGER NOT NULL DEFAULT 0;       -- 1 = voice note
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL, number TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- react | edit | revoke
  target_id INTEGER NOT NULL,         -- messages.id
  text TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | sending | done | failed
  error TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_actions ON actions(status, account_id, id);
