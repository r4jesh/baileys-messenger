-- DANGER: this file DROPS all tables and deletes every message and account.
-- Run it only on a brand new database. For existing installs use migration-002-media.sql instead.
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS meta;
DROP TABLE IF EXISTS accounts;

CREATE TABLE accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,                 -- e.g. "WABaileys 1"
  status TEXT NOT NULL DEFAULT 'offline',  -- online | qr | offline (reported by the relay)
  qr TEXT,
  relay_seen INTEGER NOT NULL DEFAULT 0,
  command TEXT,                       -- logout | restart (picked up by the relay)
  created_at INTEGER NOT NULL
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  direction TEXT NOT NULL,            -- out | in
  number TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,               -- pending | sending | sent | failed | received
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_queue ON messages(direction, status, account_id, id);
CREATE INDEX idx_acc ON messages(account_id, id);
