// D1 data layer. Every function takes the D1 binding (env.DB) as its first argument.
import { now } from './lib.js';

const LEASE_SECONDS = 120;
const one = (db, sql, ...p) => db.prepare(sql).bind(...p).first();
const run = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).run()).meta.changes;

/* ---- links (written by your link plugin via PUT /api/plugin/link, or directly into D1) ---- */
export const findLinkByUuid = (db, uuid) => one(db, 'SELECT * FROM links WHERE mc_uuid = ?', uuid);
export const findLinkByDiscordId = (db, discordId) => one(db, 'SELECT * FROM links WHERE discord_id = ?', String(discordId));
export const findLinkByGamertag = (db, name) =>
  one(db, 'SELECT * FROM links WHERE LOWER(mc_gamertag) = LOWER(?)', name);

export function upsertLink(db, { discordId, uuid, xuid, gamertag }) {
  return db.batch([
    db.prepare('DELETE FROM links WHERE mc_uuid = ? AND discord_id != ?').bind(uuid, discordId),
    db.prepare(`INSERT INTO links (discord_id, mc_uuid, mc_xuid, mc_gamertag) VALUES (?, ?, ?, ?)
                ON CONFLICT(discord_id) DO UPDATE SET mc_uuid = excluded.mc_uuid, mc_xuid = excluded.mc_xuid,
                  mc_gamertag = excluded.mc_gamertag, linked_at = unixepoch()`).bind(discordId, uuid, xuid || null, gamertag),
  ]);
}

// Full snapshot from the bot: [{ discordId, uuid (= the game's playerId), gamertag }]. Only the differences are written.
export async function syncLinks(db, rows) {
  const { results: current } = await db.prepare('SELECT discord_id, mc_uuid, mc_gamertag FROM links').bind().all();
  const want = new Map(rows.map((r) => [r.discordId, r]));
  const have = new Map(current.map((r) => [r.discord_id, r]));
  const stmts = [];
  let removed = 0, added = 0, renamed = 0;
  for (const [id, row] of have) { // gone, or now linked to a different player
    const w = want.get(id);
    if (!w || w.uuid !== row.mc_uuid) { stmts.push(db.prepare('DELETE FROM links WHERE discord_id = ?').bind(id)); have.delete(id); removed++; }
  }
  for (const [id, w] of want) {
    const row = have.get(id);
    if (!row) {
      stmts.push(db.prepare('INSERT INTO links (discord_id, mc_uuid, mc_xuid, mc_gamertag) VALUES (?, ?, NULL, ?)').bind(id, w.uuid, w.gamertag));
      added++;
    } else if (row.mc_gamertag !== w.gamertag) {
      stmts.push(db.prepare('UPDATE links SET mc_gamertag = ? WHERE discord_id = ?').bind(w.gamertag, id));
      renamed++;
    }
  }
  for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
  return { added, removed, renamed, total: want.size };
}

export const countLinks = async (db) => (await one(db, 'SELECT COUNT(*) AS n FROM links')).n;

/* --------------------------------- orders -------------------------------- */
export const createOrder = (db, o) => run(db,
  `INSERT INTO orders (id, discord_id, recipient_discord_id, mc_uuid, mc_gamertag, package_id, amount_cents, currency)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  o.id, o.discord_id, o.recipient_discord_id, o.mc_uuid, o.mc_gamertag, o.package_id, o.amount_cents, o.currency);

export const attachStripeSession = (db, id, sessionId) =>
  run(db, 'UPDATE orders SET stripe_session_id = ? WHERE id = ?', sessionId, id);

export const getOrder = (db, id) => one(db, 'SELECT * FROM orders WHERE id = ?', id);

export const setStatus = (db, id, from, to) =>
  run(db, `UPDATE orders SET status = ? WHERE id = ? AND status IN (${from.map(() => '?').join(',')})`, to, id, ...from);

// status: 'paid' = automatic delivery queue, 'manual' = paid but staff finish it (e.g. custom chat tags)
export const markPaid = (db, id, paymentIntent, status = 'paid') =>
  run(db, `UPDATE orders SET status = ?, paid_at = ?, stripe_payment_intent = ?
           WHERE id = ? AND status IN ('pending','expired','failed')`, status, now(), paymentIntent || null, id);

// One atomic statement: hands out paid orders and leases them. Un-acked claims are re-offered
// after LEASE_SECONDS, so an offline player or a crashed plugin never loses a delivery.
export async function claimDeliveries(db, limit) {
  const t = now();
  const { results } = await db.prepare(
    `UPDATE orders SET status = 'delivering', claimed_at = ?
     WHERE id IN (SELECT id FROM orders
                  WHERE status = 'paid'
                     OR (status = 'delivering' AND claimed_at < ?)
                     -- A delivery the game refused is retried automatically, up to 3 times, so fixing a
                     -- missing in-game package heals the paid orders by itself. "cancelled in game" is the
                     -- buyer's own choice and is never forced again.
                     OR (status = 'failed' AND paid_at IS NOT NULL AND delivery_attempts < 3
                         AND (delivery_error IS NULL OR delivery_error NOT LIKE 'cancelled in game%'))
                  ORDER BY paid_at LIMIT ?)
     RETURNING *`).bind(t, t - LEASE_SECONDS, limit).all();
  return results;
}

// The bot has the order safely in its own persistent queue: push the re-offer time out (default 6 h) so the
// order is not handed out again every 2 minutes while an offline player is still away.
export const holdDelivery = (db, id, seconds) =>
  run(db, `UPDATE orders SET claimed_at = ? WHERE id = ? AND status = 'delivering'`, now() + seconds - LEASE_SECONDS, id);

// The game could not deliver (unknown package, player cancelled, ...). The reason and the attempt count
// stay on the order, so staff can see why and the queue can retry it after a fix.
export const failDelivery = (db, id, reason = '') =>
  run(db, `UPDATE orders SET status = 'failed', delivery_attempts = delivery_attempts + 1,
             delivery_error = ?, claimed_at = NULL
           WHERE id = ? AND status = 'delivering'`, String(reason).slice(0, 300), id);

export const ackDelivery = (db, id) =>
  run(db, `UPDATE orders SET status = 'delivered', delivered_at = ?, delivery_error = NULL, claimed_at = NULL
           WHERE id = ? AND status = 'delivering'`, now(), id);

/* ---- delivery support: retry failed orders and show staff what went wrong ---- */
export async function listDeliveries(db, status, limit = 50) {
  const ok = ['failed', 'delivering', 'paid', 'manual', 'delivered'];
  const s = ok.includes(status) ? status : 'failed';
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const { results } = await db.prepare(
    `SELECT id, package_id, mc_gamertag, amount_cents, status, delivery_attempts, delivery_error,
            datetime(paid_at,'unixepoch') AS paid_at, datetime(claimed_at,'unixepoch') AS claimed_at,
            datetime(delivered_at,'unixepoch') AS delivered_at
     FROM orders WHERE status = ? ORDER BY paid_at DESC, created_at DESC LIMIT ?`).bind(s, n).all();
  return results;
}

// Put one failed/stuck order back in the delivery queue (staff button).
export const retryDelivery = (db, id) =>
  run(db, `UPDATE orders SET status = 'paid', claimed_at = NULL, delivery_error = NULL
           WHERE id = ? AND status IN ('failed','delivering','manual') AND paid_at IS NOT NULL`, id);

// Every failed delivery at once, for when a missing in-game package has just been added.
export const retryFailedDeliveries = (db) =>
  run(db, `UPDATE orders SET status = 'paid', claimed_at = NULL, delivery_error = NULL
           WHERE id IN (SELECT id FROM orders WHERE status = 'failed' AND paid_at IS NOT NULL
                        AND (delivery_error IS NULL OR delivery_error NOT LIKE 'cancelled in game%')
                        ORDER BY paid_at LIMIT 200)`);

// Every package id this Discord account has already paid for (or is being delivered). Used to stop someone
// buying the same one-time thing twice (ranks, classes, custom tag).
export async function ownedPackages(db, discordId) {
  const { results } = await db.prepare(
    `SELECT DISTINCT package_id FROM orders
     WHERE discord_id = ? AND status IN ('paid','manual','delivering','delivered')`).bind(discordId).all();
  return results.map((r) => r.package_id);
}

export async function recentOrders(db, discordId) {
  const { results } = await db.prepare(
    `SELECT id, package_id, status, created_at FROM orders
     WHERE discord_id = ? ORDER BY created_at DESC LIMIT 5`).bind(discordId).all();
  return results;
}

/* ---------------------- webhook idempotency + misc ----------------------- */
export const recordEvent = async (db, id, type) =>
  (await run(db, 'INSERT OR IGNORE INTO stripe_events (event_id, type) VALUES (?, ?)', id, type)) === 1;
export const forgetEvent = (db, id) => run(db, 'DELETE FROM stripe_events WHERE event_id = ?', id);

/* ---------------------------------- ads ----------------------------------- */
// Sponsor ads: submitted by an advertiser, approved by staff (invoice recorded by hand, never Stripe),
// then rotated into the site's slots. Impressions and clicks only ever count, never expose a visitor.
export async function activeAds(db, slot, limit = 3) {
  const { results } = await db.prepare(
    `SELECT id, slot, title, body, image_url, link_url, advertiser
     FROM ads WHERE status = 'active' AND slot = ?
       AND (starts_at IS NULL OR starts_at <= unixepoch())
       AND (ends_at IS NULL OR ends_at > unixepoch())
     ORDER BY RANDOM() LIMIT ?`).bind(slot, Math.min(Math.max(limit, 1), 6)).all();
  return results;
}

export const createAd = (db, a) => run(db,
  `INSERT INTO ads (id, slot, title, body, image_url, link_url, advertiser, contact)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  a.id, a.slot, a.title, a.body, a.image_url, a.link_url, a.advertiser, a.contact);

export async function listAds(db, limit = 200) {
  const { results } = await db.prepare(
    `SELECT id, slot, title, body, image_url, link_url, advertiser, contact, status, invoice_ref,
            amount_cents, impressions, clicks, datetime(starts_at,'unixepoch') AS starts_at,
            datetime(ends_at,'unixepoch') AS ends_at, datetime(created_at,'unixepoch') AS created_at
     FROM ads ORDER BY created_at DESC LIMIT ?`).bind(Math.min(Math.max(limit, 1), 500)).all();
  return results;
}

export const reviewAd = (db, id, status, { invoiceRef = null, amountCents = 0, days = 30 } = {}) => {
  if (status === 'active') {
    return run(db, `UPDATE ads SET status = 'active', invoice_ref = ?, amount_cents = ?,
                      starts_at = unixepoch(), ends_at = unixepoch() + ?, reviewed_at = unixepoch()
                    WHERE id = ?`, invoiceRef, amountCents, Math.min(Math.max(days, 1), 365) * 86400, id);
  }
  return run(db, `UPDATE ads SET status = ?, reviewed_at = unixepoch() WHERE id = ?`, status, id);
};

// id -> public link target, plus one click event and counter. Null when the ad is not running.
export async function clickAd(db, id) {
  const row = await one(db, `SELECT link_url FROM ads WHERE id = ? AND status = 'active'
    AND (starts_at IS NULL OR starts_at <= unixepoch()) AND (ends_at IS NULL OR ends_at > unixepoch())`, id);
  if (!row) return null;
  await db.batch([
    db.prepare('INSERT INTO ad_events (ad_id, kind) VALUES (?, ?)').bind(id, 'click'),
    db.prepare('UPDATE ads SET clicks = clicks + 1 WHERE id = ?').bind(id),
  ]);
  return row.link_url;
}

export async function countAdImpressions(db, ids) {
  const clean = [...new Set(ids.filter((x) => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 6);
  if (!clean.length) return 0;
  const stmts = [];
  for (const id of clean) {
    stmts.push(db.prepare('INSERT INTO ad_events (ad_id, kind) VALUES (?, ?)').bind(id, 'impression'));
    stmts.push(db.prepare(`UPDATE ads SET impressions = impressions + 1
      WHERE id = ? AND status = 'active'`).bind(id));
  }
  await db.batch(stmts);
  return clean.length;
}

/* --------------------------------- skins --------------------------------- */
export const getSkinRow = (db, uuid) => one(db, 'SELECT slim, png_b64 FROM skins WHERE uuid = ?', uuid);
export const hasSkin = (db, uuid) => one(db, 'SELECT slim FROM skins WHERE uuid = ?', uuid);
export const saveSkin = (db, uuid, slim, b64) => run(db,
  `INSERT INTO skins (uuid, slim, png_b64) VALUES (?, ?, ?)
   ON CONFLICT(uuid) DO UPDATE SET slim = excluded.slim, png_b64 = excluded.png_b64, updated_at = unixepoch()`,
  uuid, slim ? 1 : 0, b64);

/* ------------------------------- rate limits ----------------------------- */
// Fixed window counter in D1. Returns true while the caller is within `max` hits per `windowSec`.
export async function allow(db, key, windowSec, max) {
  const t = now();
  const row = await one(db,
    `INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(k) DO UPDATE SET
       n = CASE WHEN reset_at <= ? THEN 1 ELSE n + 1 END,
       reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
     RETURNING n`, key, t + windowSec, t, t, t + windowSec);
  if (Math.random() < 0.01) await run(db, 'DELETE FROM rate_limits WHERE reset_at < ?', t - 3600);
  return row.n <= max;
}

/* ----------------------------- friend requests ---------------------------- */
const FRIEND_LEASE_SECONDS = 120;       // un-reported claims are re-offered after this
const FRIEND_MAX_ATTEMPTS = 3;          // then the request is marked failed
const FRIEND_DEDUPE_SECONDS = 24 * 3600; // the same gamertag is only queued once per day
const FRIEND_QUEUE_MAX = 100;           // flood guard: waiting requests at any one time

// -> { id, status, duplicate } | { full: true }
export async function createFriendRequest(db, { id, gamertag }) {
  const key = gamertag.toLowerCase();
  const t = now();
  const recent = await one(db,
    `SELECT id, status FROM friend_requests WHERE gt_key = ? AND created_at > ? AND status != 'failed'
     ORDER BY created_at DESC LIMIT 1`, key, t - FRIEND_DEDUPE_SECONDS);
  if (recent) return { id: recent.id, status: recent.status, duplicate: true };
  const q = await one(db, `SELECT COUNT(*) AS n FROM friend_requests WHERE status IN ('pending','sending')`);
  if (q.n >= FRIEND_QUEUE_MAX) return { full: true };
  await run(db, 'DELETE FROM friend_requests WHERE done_at IS NOT NULL AND done_at < ?', t - 30 * 86400);
  // One statement checks "not queued in the last day" AND inserts, so 50 simultaneous requests for the same
  // gamertag cannot all slip past the check above and queue 50 friend requests.
  const made = await run(db,
    `INSERT INTO friend_requests (id, gamertag, gt_key)
     SELECT ?, ?, ? WHERE NOT EXISTS (
       SELECT 1 FROM friend_requests WHERE gt_key = ? AND created_at > ? AND status != 'failed')`,
    id, gamertag, key, key, t - FRIEND_DEDUPE_SECONDS);
  if (!made) {
    const again = await one(db,
      `SELECT id, status FROM friend_requests WHERE gt_key = ? AND created_at > ? AND status != 'failed'
       ORDER BY created_at DESC LIMIT 1`, key, t - FRIEND_DEDUPE_SECONDS);
    if (again) return { id: again.id, status: again.status, duplicate: true };
  }
  return { id, status: 'pending', duplicate: false };
}

export const getFriendRequest = (db, id) => one(db, 'SELECT status, error FROM friend_requests WHERE id = ?', id);

// Hands out waiting requests and leases them; a request the bot keeps failing to finish ends up 'failed'.
export async function claimFriendRequests(db, limit) {
  const t = now();
  await run(db,
    `UPDATE friend_requests SET status = 'failed', error = 'error', done_at = ?
     WHERE status = 'sending' AND claimed_at < ? AND attempts >= ?`, t, t - FRIEND_LEASE_SECONDS, FRIEND_MAX_ATTEMPTS);
  const { results } = await db.prepare(
    `UPDATE friend_requests SET status = 'sending', claimed_at = ?, attempts = attempts + 1
     WHERE id IN (SELECT id FROM friend_requests
                  WHERE status = 'pending' OR (status = 'sending' AND claimed_at < ?)
                  ORDER BY created_at LIMIT ?)
     RETURNING id, gamertag`).bind(t, t - FRIEND_LEASE_SECONDS, limit).all();
  return results;
}

export const finishFriendRequest = (db, id, ok, error) =>
  run(db, `UPDATE friend_requests SET status = ?, error = ?, done_at = ? WHERE id = ? AND status = 'sending'`,
    ok ? 'sent' : 'failed', ok ? null : error, now(), id);

/* ------------------- codes: creator, promo and gift cards ------------------- */
export const getCode = (db, code) => one(db, 'SELECT * FROM store_codes WHERE code = ?', code);

export async function listCodes(db) {
  const { results } = await db.prepare('SELECT * FROM store_codes ORDER BY created_at DESC LIMIT 500').bind().all();
  return results;
}

export const createCode = (db, c) => run(db,
  `INSERT INTO store_codes (code, kind, creator, percent_off, initial_cents, balance_cents, max_uses, locked_discord_id)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  c.code, c.kind, c.creator, c.percent_off, c.initial_cents, c.balance_cents, c.max_uses, c.locked_discord_id ?? null);

export const setCodeActive = (db, code, active) => run(db, 'UPDATE store_codes SET active = ? WHERE code = ?', active ? 1 : 0, code);
export const deleteCode = (db, code) => run(db, 'DELETE FROM store_codes WHERE code = ?', code);

// Takes the gift balance or one use in a single conditional UPDATE, so ten checkouts started at once can
// never spend more than the card holds or go over max uses. Returns false if it could not be taken.
// A gift card locked to a Discord user is only taken when that user is the buyer (checked again here, in the same
// UPDATE, so the lock cannot be raced or bypassed).
export async function reserveCode(db, orderId, c, { giftCents, discountCents }, discordId) {
  const took = c.kind === 'gift'
    ? await run(db, `UPDATE store_codes SET balance_cents = balance_cents - ?
                     WHERE code = ? AND active = 1 AND balance_cents >= ?
                       AND (locked_discord_id IS NULL OR locked_discord_id = ?)`,
        giftCents, c.code, giftCents, String(discordId ?? ''))
    : await run(db, `UPDATE store_codes SET uses = uses + 1
                     WHERE code = ? AND active = 1 AND (max_uses IS NULL OR uses < max_uses)`, c.code);
  if (!took) return false;
  try {
    await run(db, 'INSERT INTO store_code_orders (order_id, code, gift_cents, discount_cents) VALUES (?, ?, ?, ?)',
      orderId, c.code, giftCents, discountCents);
  } catch (e) {
    await giveBack(db, c.code, giftCents);
    throw e;
  }
  return true;
}

const giveBack = (db, code, giftCents) => giftCents > 0
  ? run(db, 'UPDATE store_codes SET balance_cents = balance_cents + ? WHERE code = ?', giftCents, code)
  : run(db, 'UPDATE store_codes SET uses = MAX(uses - 1, 0) WHERE code = ?', code);

// Session expired or failed: hand the balance / use back. The status flip makes this happen once only.
export async function releaseOrderCode(db, orderId) {
  const oc = await one(db, 'SELECT * FROM store_code_orders WHERE order_id = ?', orderId);
  if (!oc) return;
  if (!(await run(db, `UPDATE store_code_orders SET status = 'released' WHERE order_id = ? AND status = 'reserved'`, orderId))) return;
  await giveBack(db, oc.code, oc.gift_cents);
}

// Order paid: the reservation becomes final and sales are counted for creator/promo codes.
export async function consumeOrderCode(db, orderId, paidCents) {
  const oc = await one(db, 'SELECT * FROM store_code_orders WHERE order_id = ?', orderId);
  if (!oc) return;
  if (!(await run(db, `UPDATE store_code_orders SET status = 'consumed' WHERE order_id = ? AND status = 'reserved'`, orderId))) return;
  if (!(oc.gift_cents > 0)) await run(db, 'UPDATE store_codes SET revenue_cents = revenue_cents + ? WHERE code = ?', paidCents, oc.code);
}
