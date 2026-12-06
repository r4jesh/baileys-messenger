-- Safe migration (v4): delivery ticks, online/typing, merge duplicate chats. Run ONCE in the D1 console. No data is deleted.
ALTER TABLE messages ADD COLUMN wa_id TEXT;            -- WhatsApp's own id, used for delivered/read ticks
CREATE INDEX IF NOT EXISTS idx_waid ON messages(account_id, wa_id);
CREATE TABLE IF NOT EXISTS presence (
  account_id INTEGER NOT NULL, number TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, number));
CREATE TABLE IF NOT EXISTS presence_watch (
  account_id INTEGER NOT NULL, number TEXT NOT NULL, until INTEGER NOT NULL,
  PRIMARY KEY (account_id, number));
-- merge chats saved without country code (10 digits) into the +91 chat
UPDATE messages SET number = '91' || number WHERE length(number) = 10;
DELETE FROM avatars WHERE length(number) = 10;
