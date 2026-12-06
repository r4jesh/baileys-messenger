-- Safe migration: adds media support. Run ONCE in the D1 console. Does NOT delete data.
ALTER TABLE messages ADD COLUMN media_key TEXT;
ALTER TABLE messages ADD COLUMN media_type TEXT;   -- image | video | audio | document | sticker
ALTER TABLE messages ADD COLUMN media_name TEXT;
ALTER TABLE messages ADD COLUMN media_mime TEXT;
ALTER TABLE messages ADD COLUMN read_at INTEGER;   -- NULL = unread incoming message
CREATE INDEX IF NOT EXISTS idx_conv ON messages(account_id, number, id);
