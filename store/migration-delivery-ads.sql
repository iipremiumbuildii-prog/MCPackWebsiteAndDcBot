-- Run once against the live D1 database:
--   npx wrangler d1 execute skygen --remote --file=migration-delivery-ads.sql
-- (Fresh databases get all of this from schema.sql.)

ALTER TABLE orders ADD COLUMN delivery_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN delivery_error TEXT;

CREATE TABLE IF NOT EXISTS ads (
  id            TEXT PRIMARY KEY,
  slot          TEXT NOT NULL DEFAULT 'bar' CHECK (slot IN ('bar','home','sidebar')),
  title         TEXT NOT NULL,
  body          TEXT NOT NULL DEFAULT '',
  image_url     TEXT,
  link_url      TEXT NOT NULL,
  advertiser    TEXT NOT NULL,
  contact       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected','paused','ended')),
  invoice_ref   TEXT,
  amount_cents  INTEGER NOT NULL DEFAULT 0,
  impressions   INTEGER NOT NULL DEFAULT 0,
  clicks        INTEGER NOT NULL DEFAULT 0,
  starts_at     INTEGER,
  ends_at       INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  reviewed_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ads_slot ON ads(status, slot);

CREATE TABLE IF NOT EXISTS ad_events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ad_id   TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('impression','click')),
  at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_ad_events ON ad_events(ad_id, at);
