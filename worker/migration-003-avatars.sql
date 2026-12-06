-- Safe migration: adds profile picture cache. Run ONCE in the D1 console. Does NOT delete data.
CREATE TABLE IF NOT EXISTS avatars (
  account_id INTEGER NOT NULL,
  number TEXT NOT NULL,
  media_key TEXT,            -- KV key of the cached picture (NULL = no picture / hidden)
  checked_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, number)
);
