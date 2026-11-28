-- Run once: npm run db:init   (and npm run db:init:local for wrangler dev)

-- Discord <-> Minecraft links. Your link plugin writes here through PUT /api/plugin/link.
CREATE TABLE IF NOT EXISTS links (
  discord_id   TEXT PRIMARY KEY,
  mc_uuid      TEXT NOT NULL UNIQUE,      -- lowercase, dashed
  mc_xuid      TEXT,                      -- Xbox user id (decimal), optional
  mc_gamertag  TEXT NOT NULL,
  linked_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS orders (
  id                    TEXT PRIMARY KEY,   -- random UUID, also Stripe client_reference_id
  discord_id            TEXT NOT NULL,      -- the BUYER
  recipient_discord_id  TEXT,               -- owner of the receiving account (differs on gifts)
  mc_uuid               TEXT NOT NULL,      -- the RECEIVING account
  mc_gamertag           TEXT NOT NULL,
  package_id            TEXT NOT NULL,
  amount_cents          INTEGER NOT NULL,
  currency              TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','manual','delivering','delivered','expired','failed')),
  stripe_session_id     TEXT UNIQUE,
  stripe_payment_intent TEXT,
  created_at            INTEGER NOT NULL DEFAULT (unixepoch()),
  paid_at               INTEGER,
  claimed_at            INTEGER,            -- delivery lease start
  delivered_at          INTEGER,
  delivery_attempts     INTEGER NOT NULL DEFAULT 0,  -- failed in-game deliveries (auto-retried up to 3)
  delivery_error        TEXT                          -- what the game said, shown to staff
);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_discord ON orders(discord_id, created_at DESC);

-- Webhook idempotency: Stripe retries and may deliver an event more than once.
CREATE TABLE IF NOT EXISTS stripe_events (
  event_id    TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  received_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Player skins uploaded by the plugin (PNG stored as base64).
CREATE TABLE IF NOT EXISTS skins (
  uuid       TEXT PRIMARY KEY,
  slim       INTEGER NOT NULL DEFAULT 0,
  png_b64    TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Fixed-window rate limiting for /api/verify and /api/checkout.
CREATE TABLE IF NOT EXISTS rate_limits (
  k        TEXT PRIMARY KEY,
  n        INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

-- Xbox friend requests typed in on the website. The Xbox friend bot (its own Microsoft account) polls
-- /api/plugin/friend-requests, sends the request on Xbox and reports back.
CREATE TABLE IF NOT EXISTS friend_requests (
  id         TEXT PRIMARY KEY,               -- random UUID, the browser polls with it
  gamertag   TEXT NOT NULL,
  gt_key     TEXT NOT NULL,                  -- lowercase gamertag, used to de-duplicate
  status     TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sending','sent','failed')),
  error      TEXT,                           -- not_found | blocked | error
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  claimed_at INTEGER,                        -- lease start while the bot works on it
  done_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_friend_status ON friend_requests(status, created_at);
CREATE INDEX IF NOT EXISTS idx_friend_key    ON friend_requests(gt_key, created_at DESC);

CREATE TABLE IF NOT EXISTS testers (discord_id TEXT PRIMARY KEY, note TEXT, added_at INTEGER NOT NULL DEFAULT (unixepoch()));

-- Sponsor ads. Advertisers submit, staff record the invoice and approve; the site rotates active ads.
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

-- One row per impression/click (aggregates live on ads; this keeps the raw history).
CREATE TABLE IF NOT EXISTS ad_events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ad_id   TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('impression','click')),
  at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_ad_events ON ad_events(ad_id, at);

-- Creator codes, promo codes and gift cards (managed from the Testers tab, used at checkout).
CREATE TABLE IF NOT EXISTS store_codes (
  code          TEXT PRIMARY KEY,            -- uppercase
  kind          TEXT NOT NULL CHECK (kind IN ('creator','promo','gift')),
  creator       TEXT,
  percent_off   INTEGER,                     -- creator/promo
  initial_cents INTEGER,                     -- gift
  balance_cents INTEGER,                     -- gift
  max_uses      INTEGER,                     -- creator/promo, NULL = unlimited
  locked_discord_id TEXT,                    -- gift: only this Discord user can use it, NULL = anyone
  uses          INTEGER NOT NULL DEFAULT 0,
  revenue_cents INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

-- One row per order that used a code. The code is reserved when checkout starts, consumed when the
-- order is paid, and given back if the Stripe session expires or fails.
CREATE TABLE IF NOT EXISTS store_code_orders (
  order_id       TEXT PRIMARY KEY,
  code           TEXT NOT NULL,
  gift_cents     INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','consumed','released'))
);
