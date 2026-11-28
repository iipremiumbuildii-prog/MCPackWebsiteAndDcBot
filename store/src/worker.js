import catalog from './catalog.js';
import * as store from './db.js';
import * as bot from './discord.js';
import {
  loadSession, sessionCookie, sessionKeys, createCheckoutSession, verifyStripeEvent,
  sha256Hex, safeEqual, bytesToB64, b64ToBytes, verifyTurnstile, verifyAccessJwt,
  verifyAdminPassword, adminCookie, clearAdminCookie, loadAdminSession,
} from './lib.js';

const UUID_RE = /^[0-9a-f-]{32,36}$/i;
// The Discord bot identifies players by the game's playerId (1-64 of A-Z a-z 0-9 : . _ -), not by a UUID.
const PLAYER_ID_RE = /^[A-Za-z0-9:._-]{1,64}$/;
// Xbox gamertags: letters, digits and spaces (up to 15), optionally with a "#1234" suffix.
const GAMERTAG_RE = /^[A-Za-z0-9][A-Za-z0-9 ]{0,14}(#\d{1,10})?$/;
const cleanGamertag = (s) => { const g = String(s ?? '').trim().replace(/\s+/g, ' '); return GAMERTAG_RE.test(g) ? g : null; };
// Player names end up in Discord messages and in {player} command templates: drop control characters and
// shell / command separators and "@" (selectors like @a) instead of rejecting the name (one odd name must never block the whole link sync).
const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f;|&$`"\\{}<>@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 32);
const FRIEND_ERRORS = new Set(['not_found', 'blocked', 'error']);
const normId = (s) => (UUID_RE.test(s) ? s.toLowerCase() : s);
const NOT_LINKED = "That Discord user isn't linked to a Minecraft account yet. Type /connect in the bot-commands channel on Discord, then /link CODE in Minecraft, and try again.";
const NO_MATCH = "We couldn't match that Minecraft name with that Discord user. Check both spellings, and make sure they're connected: type /connect in the bot-commands channel on Discord, then /link CODE in Minecraft.";
const REQUIRED = ['BASE_URL', 'SESSION_KEYS', 'DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID',
  'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PLUGIN_API_KEY'];

/* ---- $0 test packages ----
   Switched OFF unless the TEST_DISCORD_IDS secret is set (comma-separated Discord user IDs).
   Only those accounts see or can buy "test-<package id>", a free copy of any real package, so the whole
   flow (Stripe -> webhook -> delivery -> in game) can be tested without paying. */
const TEST_PREFIX = 'test-';
const testAllowed = (env, discordId) =>
  !!discordId && String(env.TEST_DISCORD_IDS || '').split(',').map((x) => x.trim()).filter(Boolean).includes(String(discordId));
async function isTester(env, discordId) {
  if (!discordId) return false;
  if (testAllowed(env, discordId)) return true;
  try {
    const r = await env.DB.prepare('SELECT 1 AS ok FROM testers WHERE discord_id = ?').bind(String(discordId)).first();
    return !!r;
  } catch { return false; }
}
function getPkg(env, id) {
  if (typeof id !== 'string') return null;
  if (Object.hasOwn(catalog, id)) return catalog[id];
  const baseId = id.startsWith(TEST_PREFIX) ? id.slice(TEST_PREFIX.length) : null;
  if (!baseId || !Object.hasOwn(catalog, baseId)) return null;
  const base = catalog[baseId];
  return { ...base, id, name: `[TEST] ${base.name}`, priceCents: 0, gamePackage: base.gamePackage || baseId.replaceAll('-', '_') };
}


/* ---- creator codes, promo codes and gift cards ---- */
const CODE_RE = /^[A-Z0-9_-]{3,40}$/;
const MIN_CHARGE = 50; // Stripe cannot charge between 1 and 49 cents
const AD_SLOTS = new Set(['bar', 'home', 'sidebar']);
// Only a real https address is ever linked or shown as an ad image (no javascript:, no credentials).
const webUrl = (v) => {
  try {
    const u = new URL(String(v));
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null;
    return u.toString().slice(0, 500);
  } catch { return null; }
};
const money = (c) => '$' + (c / 100).toFixed(2);
// Accepts a plain ID or a pasted mention like <@123...>. Discord IDs (snowflakes) are 17-20 digits.
const cleanDiscordId = (v) => String(v ?? '').trim().replace(/^<@!?(\d+)>$/, '$1');
const DISCORD_ID_RE = /^\d{17,20}$/;
const GIFT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 letters, no 0/O/1/I
function newGiftCode() {
  const s = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => GIFT_ALPHABET[x % 32]).join('');
  return `GIFT-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
// Same answer for "does not exist" and "switched off" so codes cannot be probed.
async function checkCode(env, raw, discordId) {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!CODE_RE.test(code)) return { problem: 'That code is not valid.' };
  const c = await store.getCode(env.DB, code);
  if (!c || !c.active) return { problem: 'That code is not valid.' };
  if (c.kind === 'gift' && c.locked_discord_id) { // personal gift card: only its owner may use it
    if (!discordId) return { problem: 'This gift card is for a specific Discord user. Log in with Discord first.' };
    if (String(discordId) !== c.locked_discord_id) return { problem: 'This gift card belongs to a different Discord account.' };
  }
  if (c.kind === 'gift' && !(c.balance_cents > 0)) return { problem: 'That gift card has no balance left.' };
  if (c.kind !== 'gift' && c.max_uses && c.uses >= c.max_uses) return { problem: 'That code has been used up.' };
  return { c };
}
function priceWithCode(c, price) {
  if (c.kind === 'gift') {
    let gift = Math.min(c.balance_cents, price);
    let rest = price - gift;
    if (rest > 0 && rest < MIN_CHARGE) { rest = MIN_CHARGE; gift = price - rest; }
    return { finalCents: rest, giftCents: gift, discountCents: 0 };
  }
  let off = Math.floor((price * c.percent_off) / 100);
  let rest = price - off;
  if (rest > 0 && rest < MIN_CHARGE) { rest = MIN_CHARGE; off = price - rest; }
  return { finalCents: rest, giftCents: 0, discountCents: off };
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

/* ------------------------------ helpers ------------------------------ */
// Security log line (visible in Workers Logs) plus an optional Discord alert, max 3 alerts per kind per 10 minutes.
function secEvent(env, ctx, request, pathname, name, extra = {}, alertText = null) {
  console.warn(JSON.stringify({ security: name, ip: clientIp(request), path: pathname, ...extra }));
  if (!alertText) return;
  ctx.waitUntil((async () => {
    try {
      if (!(await store.allow(env.DB, `alert:${name}`, 600, 3))) return;
      await bot.alert(env, `[security] ${alertText} (ip ${clientIp(request)})`);
    } catch (e) { console.error('alert failed:', e.message); }
  })());
}

function securityHeaders(res, env, pathname = '') {
  const secure = env.BASE_URL.startsWith('https://');
  const turnstile = !!(env.TURNSTILE_SECRET && env.TURNSTILE_SITEKEY);
  const r = new Response(res.body, res);
  r.headers.set('Content-Security-Policy', [
    "default-src 'self'", `script-src 'self'${turnstile ? ' https://challenges.cloudflare.com' : ''}`,
    ...(turnstile ? ['frame-src https://challenges.cloudflare.com'] : []),
    // inline style="" attributes are used all over the site design; scripts stay locked to 'self'.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https:",
    "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ...(secure ? ['upgrade-insecure-requests'] : []),
  ].join('; '));
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('X-Frame-Options', 'DENY');
  r.headers.set('Referrer-Policy', 'no-referrer');
  r.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  r.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  // Personal / order data must never sit in a shared or browser cache.
  if ((pathname.startsWith('/api/') || pathname.startsWith('/auth/') || pathname.startsWith('/webhook/')) && !r.headers.has('Cache-Control')) {
    r.headers.set('Cache-Control', 'no-store');
  }
  if (secure) r.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  return r;
}

async function readJson(request, maxChars = 10_000) {
  if (Number(request.headers.get('Content-Length')) > maxChars * 4) return { error: fail(413, 'Body too large') };
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) {
    return { error: fail(415, 'JSON required') };
  }
  const text = await request.text();
  if (text.length > maxChars) return { error: fail(413, 'Body too large') };
  try { return { body: JSON.parse(text || '{}') }; } catch { return { error: fail(400, 'Bad JSON') }; }
}

async function pluginAuthorized(request, env) {
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer /i, '');
  return safeEqual(await sha256Hex(given), await sha256Hex(env.PLUGIN_API_KEY));
}

const clientIp = (request) => request.headers.get('CF-Connecting-IP') || 'unknown';
async function limited(env, request, bucket, windowMin, max) {
  const hit = !(await store.allow(env.DB, `${bucket}:${clientIp(request)}`, windowMin * 60, max));
  if (hit) console.warn(JSON.stringify({ security: 'rate-limited', bucket, ip: clientIp(request) }));
  return hit;
}

/* ----------------------- Skin lookup + serving ------------------------ */
const skinCache = new Map();

// Floodgate-style Bedrock UUIDs are 0000000000000000 + xuid (hex).
function xuidFromFloodgateUuid(uuid) {
  const hex = uuid.replace(/-/g, '');
  return /^0{16}[0-9a-f]{16}$/i.test(hex) ? BigInt('0x' + hex.slice(16)).toString() : null;
}

async function getSkin(env, link) {
  // 1) Skin uploaded by your in-game plugin (best option for a native Bedrock server)
  if (UUID_RE.test(link.mc_uuid)) {
    const row = await store.hasSkin(env.DB, link.mc_uuid);
    if (row) return { url: `/skin/${link.mc_uuid}${row.slim ? '.slim' : ''}.png`, slim: !!row.slim };
  }
  // 2) GeyserMC Global API (only knows players who have joined a Geyser+Floodgate server)
  const xuid = link.mc_xuid || xuidFromFloodgateUuid(link.mc_uuid);
  if (!xuid || !/^\d+$/.test(xuid)) return null;
  const hit = skinCache.get(xuid);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;

  let value = null;
  try {
    const r = await fetch(`https://api.geysermc.org/v2/skin/${xuid}`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const j = await r.json();
      if (j.texture_id && /^[0-9a-f]+$/i.test(j.texture_id)) {
        let slim = false;
        try { slim = JSON.parse(atob(j.value)).textures?.SKIN?.metadata?.model === 'slim'; } catch { /* ignore */ }
        value = { url: `https://textures.minecraft.net/texture/${j.texture_id}`, slim };
      }
    }
  } catch (e) { console.warn('Geyser skin lookup failed:', e.message); }
  if (skinCache.size > 500) skinCache.clear();
  skinCache.set(xuid, { value, at: Date.now() });
  return value;
}

async function serveSkin(env, file) {
  const m = /^([0-9a-f-]{32,36})(\.slim)?\.png$/i.exec(file);
  if (!m) return new Response(null, { status: 404 });
  const row = await store.getSkinRow(env.DB, m[1]);
  if (!row || !!row.slim !== !!m[2]) return new Response(null, { status: 404 });
  return new Response(b64ToBytes(row.png_b64), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' },
  });
}

/* ------------------------------- handler ------------------------------ */
async function handle(request, env, ctx, url, sess) {
  const { pathname } = url;
  const method = request.method;
  const BASE_URL = env.BASE_URL.replace(/\/$/, '');
  const CURRENCY = (env.CURRENCY || 'usd').toLowerCase();
  const inviteUrl = env.DISCORD_INVITE_URL || null;
  const bg = (p) => ctx.waitUntil(p.catch((e) => console.error('background task failed:', e.message)));
  const needLogin = () => (sess.data?.discordId ? null : fail(401, 'Not logged in'));
  const sec = (name, extra = {}, alertText = null) => secEvent(env, ctx, request, pathname, name, extra, alertText);
  const audit = (text) => {
    console.warn(JSON.stringify({ audit: text, ip: clientIp(request) }));
    bg(bot.alert(env, `[admin] ${text} (ip ${clientIp(request)})`));
  };
  const keys = sessionKeys(env);
  const secureCookie = BASE_URL.startsWith('https://');
  const adminSession = await loadAdminSession(request, keys, secureCookie);

  /* ---- CSRF: browser requests that change something must come from our own site ----
     (SameSite=Lax + JSON-only bodies already stop classic CSRF; this is the belt on top of the braces.
      The Stripe webhook and the plugin API are server-to-server and carry no browser Origin.) */
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !pathname.startsWith('/webhook/') && !pathname.startsWith('/api/plugin/')) {
    const origin = request.headers.get('Origin');
    let bad = request.headers.get('Sec-Fetch-Site') === 'cross-site';
    if (origin) { try { bad = bad || new URL(origin).host !== url.host; } catch { bad = true; } }
    if (bad) { sec('bad-origin', { origin }); return fail(403, 'Request blocked.'); }
  }

  /* ---- Stripe webhook: verified against the exact raw body, deduped by event id ---- */
  if (method === 'POST' && pathname === '/webhook/stripe') {
    let event;
    try {
      event = await verifyStripeEvent(await request.text(), request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      sec('webhook-bad-signature', { reason: err.message }, 'A request to the Stripe webhook failed signature check');
      return new Response('Invalid signature', { status: 400 });
    }
    if (!(await store.recordEvent(env.DB, event.id, event.type))) return json({ received: true, duplicate: true });

    try {
      const s = event.data.object;
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded': {
          // Delayed methods (bank debits etc.) complete the session before the money arrives.
          // A $0 test order (no card) completes with "no_payment_required"; the amount check below must still see 0 = 0.
          const freeOrder = s.payment_status === 'no_payment_required' && s.amount_total === 0;
          if (s.payment_status !== 'paid' && !freeOrder) break;

          // A whole cart checked out in one session: every order it created is marked paid together.
          const cartIds = String(s.metadata?.order_ids || '').split(',').filter(Boolean);
          if (cartIds.length) {
            const orders = [];
            for (const id of cartIds) {
              const o = await store.getOrder(env.DB, id);
              if (!o) { console.error('Cart session with unknown order', id); break; }
              orders.push(o);
            }
            if (orders.length !== cartIds.length) break;
            const expected = orders.reduce((n, o) => n + o.amount_cents, 0);
            if (s.amount_total !== expected || s.currency !== orders[0].currency) {
              sec('amount-mismatch', { order: cartIds[0] }, `Cart ${cartIds[0].slice(0, 8)} was paid with the wrong amount (got ${s.amount_total}, expected ${expected}). No part of it was fulfilled.`);
              for (const o of orders) {
                await store.setStatus(env.DB, o.id, ['pending'], 'failed');
                await store.releaseOrderCode(env.DB, o.id);
              }
              break;
            }
            const cartPi = typeof s.payment_intent === 'string' ? s.payment_intent : null;
            for (const o of orders) {
              const oPkg = getPkg(env, o.package_id);
              if (await store.markPaid(env.DB, o.id, cartPi, oPkg?.manual ? 'manual' : 'paid')) {
                await store.consumeOrderCode(env.DB, o.id, o.amount_cents);
                bg(bot.grantRole(env, o.recipient_discord_id || o.discord_id, oPkg?.roleEnv && env[oPkg.roleEnv]));
                bg(bot.notifyPaid(env, o));
              }
            }
            break;
          }

          const orderId = s.client_reference_id || s.metadata?.order_id;
          const order = orderId && await store.getOrder(env.DB, orderId);
          if (!order) { console.error('Paid session with unknown order', s.id); break; }
          if (s.amount_total !== order.amount_cents || s.currency !== order.currency) {
            sec('amount-mismatch', { order: order.id }, `Order ${order.id.slice(0, 8)} was paid with the wrong amount (got ${s.amount_total} ${s.currency}, expected ${order.amount_cents}). It was NOT fulfilled.`);
            await store.setStatus(env.DB, order.id, ['pending'], 'failed');
            await store.releaseOrderCode(env.DB, order.id);
            break;
          }
          const pkg = getPkg(env, order.package_id);
          const pi = typeof s.payment_intent === 'string' ? s.payment_intent : null;
          if (await store.markPaid(env.DB, order.id, pi, pkg?.manual ? 'manual' : 'paid')) {
            await store.consumeOrderCode(env.DB, order.id, order.amount_cents);
            // Discord role right away; in-game perks are delivered by the plugin when the player is online.
            bg(bot.grantRole(env, order.recipient_discord_id || order.discord_id, pkg?.roleEnv && env[pkg.roleEnv]));
            bg(bot.notifyPaid(env, order));
          }
          break;
        }
        case 'checkout.session.expired':
        case 'checkout.session.async_payment_failed': {
          const orderId = s.client_reference_id || s.metadata?.order_id;
          const cartIds = String(s.metadata?.order_ids || '').split(',').filter(Boolean);
          if (cartIds.length) {
            for (const id of cartIds) {
              await store.setStatus(env.DB, id, ['pending'], event.type.endsWith('expired') ? 'expired' : 'failed');
              await store.releaseOrderCode(env.DB, id);
            }
            break;
          }
          if (orderId) {
            await store.setStatus(env.DB, orderId, ['pending'], event.type.endsWith('expired') ? 'expired' : 'failed');
            await store.releaseOrderCode(env.DB, orderId);
          }
          break;
        }
      }
      return json({ received: true });
    } catch (err) {
      console.error('Webhook handler error:', err);
      sec('webhook-handler-error', { error: String(err?.message || err).slice(0, 200) }, 'Stripe webhook handler crashed (Stripe will retry)');
      await store.forgetEvent(env.DB, event.id).catch(() => {}); // let Stripe retry this event
      return new Response('handler error', { status: 500 });
    }
  }

  /* ---- session / account state machine: entry -> confirm (skin) -> shop ---- */
  if (method === 'POST' && pathname === '/auth/logout') {
    const { error } = await readJson(request);
    if (error) return error;
    sess.clear();
    return json({ ok: true });
  }

  /* ---- admin login: password + signed session cookie ---- */
  // /admin opens the Testers tab, which shows the staff login form when there is no admin session.
  if (method === 'GET' && pathname === '/admin') return new Response(null, { status: 302, headers: { Location: '/#testers' } });
  if (method === 'POST' && pathname === '/api/admin/login') {
    if (await limited(env, request, 'admin-login', 15, 5)) return fail(429, 'Too many attempts. Try again in a few minutes.');
    const { body, error } = await readJson(request, 500);
    if (error) return error;
    if (!env.ADMIN_PASSWORD_HASH) return fail(503, 'Admin login is not configured.');
    if (!(await verifyAdminPassword(env, body?.password))) {
      sec('admin-login-failed');
      return fail(401, 'Wrong password.');
    }
    return json({ ok: true }, 200, { 'Set-Cookie': await adminCookie(keys, secureCookie), 'Cache-Control': 'no-store' });
  }
  if (method === 'POST' && pathname === '/api/admin/logout') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearAdminCookie(secureCookie), 'Cache-Control': 'no-store' });
  }
  if (method === 'GET' && pathname === '/api/config') {
    return json({ turnstileSiteKey: env.TURNSTILE_SECRET && env.TURNSTILE_SITEKEY ? String(env.TURNSTILE_SITEKEY) : null });
  }

  const adminIp = request.headers.get('CF-Connecting-IP') || '';
  const ipList = String(env.ADMIN_IPS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const accessOn = !!(String(env.ACCESS_TEAM_DOMAIN || '').trim() && String(env.ACCESS_AUD || '').trim());
  // ipAdmin only controls who can see and buy the free test packages. Admin access itself is the password login.
  const ipAdmin = !!adminIp && ipList.includes(adminIp);
  let legacyAdmin = false, accessOk = !accessOn;
  if (!adminSession) {
    if (accessOn) accessOk = (await verifyAccessJwt(env, request)) === true;
    // Bootstrap fallback only until ADMIN_PASSWORD_HASH is set: old IP/Access gate keeps the panel reachable.
    legacyAdmin = (ipList.length > 0 || accessOn) && (ipList.length === 0 || ipAdmin) && accessOk;
  }
  const isAdmin = adminSession || (!env.ADMIN_PASSWORD_HASH && legacyAdmin);
  if (method === 'GET' && pathname === '/api/admin/me') return json({ admin: isAdmin, ip: adminIp, access: accessOn, password: !!env.ADMIN_PASSWORD_HASH }, 200, { 'Cache-Control': 'no-store' });
  if (pathname.startsWith('/api/admin/')) {
    if (!isAdmin) { sec('admin-denied', { ipAdmin, accessOk, password: !!env.ADMIN_PASSWORD_HASH }); return fail(404, 'Not found'); }
    if (method === 'GET' && pathname === '/api/admin/testers') {
      const { results } = await env.DB.prepare('SELECT discord_id, note, added_at FROM testers ORDER BY added_at DESC').all();
      return json({ testers: results }, 200, { 'Cache-Control': 'no-store' });
    }
    if (method === 'POST' && pathname === '/api/admin/testers/add') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const id = String(body?.discordId ?? '').trim();
      if (!/^\d{15,25}$/.test(id)) return fail(400, 'That does not look like a Discord ID (15 to 25 digits).');
      const note = String(body?.note ?? '').trim().slice(0, 60);
      await env.DB.prepare('INSERT OR REPLACE INTO testers (discord_id, note) VALUES (?, ?)').bind(id, note).run();
      audit(`tester added: ${id}`);
      return json({ ok: true });
    }
    if (method === 'POST' && pathname === '/api/admin/testers/remove') {
      const { body, error } = await readJson(request);
      if (error) return error;
      await env.DB.prepare('DELETE FROM testers WHERE discord_id = ?').bind(String(body?.discordId ?? '')).run();
      audit(`tester removed: ${String(body?.discordId ?? '').slice(0, 25)}`);
      return json({ ok: true });
    }
    if (method === 'GET' && pathname === '/api/admin/codes') {
      let rows;
      try { rows = await store.listCodes(env.DB); }
      catch (e) { console.error('list codes failed:', e.message); return fail(500, 'Database error. See the worker logs (did you run the schema update?)'); }
      return json({ codes: rows.map((c) => ({ ...c, active: !!c.active })) }, 200, { 'Cache-Control': 'no-store' });
    }
    if (method === 'POST' && pathname === '/api/admin/codes/create') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const kind = String(body?.kind ?? '');
      let row;
      if (kind === 'gift') {
        const dollars = Number(String(body?.amount ?? '').replace(/[$,\s]/g, ''));
        if (!Number.isFinite(dollars) || dollars < 1 || dollars > 1000) return fail(400, 'Gift card amount must be from 1 to 1000 dollars.');
        const cents = Math.round(dollars * 100);
        const lockId = cleanDiscordId(body?.discordId);
        if (lockId && !DISCORD_ID_RE.test(lockId)) return fail(400, 'That is not a Discord ID. It is 17 to 20 digits (turn on Developer Mode in Discord, right-click the user, Copy User ID).');
        row = { code: newGiftCode(), kind, creator: null, percent_off: null, initial_cents: cents, balance_cents: cents, max_uses: null, locked_discord_id: lockId || null };
      } else if (kind === 'creator' || kind === 'promo') {
        const code = String(body?.code ?? '').trim().toUpperCase();
        if (!CODE_RE.test(code)) return fail(400, 'Codes use 3 to 40 letters, numbers, - and _ only.');
        const pct = Number(body?.percentOff);
        if (!Number.isInteger(pct) || pct < 1 || pct > 90) return fail(400, 'Percent off must be a whole number from 1 to 90.');
        const creator = kind === 'creator' ? String(body?.creator ?? '').trim().slice(0, 40) : null;
        if (kind === 'creator' && !creator) return fail(400, 'Enter the creator name.');
        const maxRaw = String(body?.maxUses ?? '').trim();
        let max = null;
        if (maxRaw) {
          max = Number(maxRaw);
          if (!Number.isInteger(max) || max < 1 || max > 1_000_000) return fail(400, 'Max uses must be a whole number.');
        }
        row = { code, kind, creator, percent_off: pct, initial_cents: null, balance_cents: null, max_uses: max };
      } else return fail(400, 'Pick a code type.');
      try { await store.createCode(env.DB, row); }
      catch (e) {
        const m = String(e?.message || e);
        if (/UNIQUE constraint failed/i.test(m)) return fail(409, 'That code already exists.');
        console.error('create code failed:', m);
        return fail(500, 'Database error. See the worker logs (did you run the schema update?)');
      }
      audit(row.kind === 'gift' ? `gift card created: ${money(row.initial_cents)}` + (row.locked_discord_id ? ` (locked to ${row.locked_discord_id})` : '') : `${row.kind} code created: ${row.code} (${row.percent_off}% off)`);
      return json({ ok: true, code: row.code });
    }
    if (method === 'POST' && pathname === '/api/admin/codes/toggle') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const c = String(body?.code ?? '').toUpperCase();
      await store.setCodeActive(env.DB, c, !!body?.active);
      audit(`code ...${c.slice(-4)} ${body?.active ? 'enabled' : 'disabled'}`);
      return json({ ok: true });
    }
    if (method === 'POST' && pathname === '/api/admin/codes/delete') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const c = String(body?.code ?? '').toUpperCase();
      await store.deleteCode(env.DB, c);
      audit(`code ...${c.slice(-4)} deleted`);
      return json({ ok: true });
    }

    /* ---- staff: deliveries (why an order failed, retry it) ---- */
    if (method === 'GET' && pathname === '/api/admin/deliveries') {
      const rows = await store.listDeliveries(env.DB, url.searchParams.get('status') || 'failed', Number(url.searchParams.get('limit')) || 50);
      return json({ orders: rows }, 200, { 'Cache-Control': 'no-store' });
    }
    if (method === 'POST' && pathname === '/api/admin/deliveries/retry') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const id = String(body?.orderId ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'Unknown order.');
      if (!(await store.retryDelivery(env.DB, id))) return fail(404, 'That order is not failed, stuck or paid.');
      audit(`delivery retried: ${id.slice(0, 8)}`);
      return json({ ok: true });
    }
    if (method === 'POST' && pathname === '/api/admin/deliveries/retry-failed') {
      const { error } = await readJson(request);
      if (error) return error;
      const n = await store.retryFailedDeliveries(env.DB);
      audit(`all failed deliveries retried (${n})`);
      return json({ ok: true, retried: n });
    }

    /* ---- staff: sponsor ads (manual invoice, approve / reject) ---- */
    if (method === 'GET' && pathname === '/api/admin/ads') {
      const ads = await store.listAds(env.DB);
      return json({ ads }, 200, { 'Cache-Control': 'no-store' });
    }
    if (method === 'POST' && pathname === '/api/admin/ads/review') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const id = String(body?.id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'Unknown ad.');
      const statuses = { approve: 'active', resume: 'active', reject: 'rejected', pause: 'paused', end: 'ended' };
      const status = statuses[String(body?.action ?? '')];
      if (!status) return fail(400, 'Pick approve, reject, pause, resume or end.');
      const days = Math.min(Math.max(Number(body?.days) || 30, 1), 365);
      const amount = Math.min(Math.max(Math.round(Number(body?.amountCents) || 0), 0), 10_000_000);
      const invoice = String(body?.invoiceRef ?? '').trim().slice(0, 80) || null;
      if (!(await store.reviewAd(env.DB, id, status, { invoiceRef: invoice, amountCents: amount, days }))) return fail(404, 'Unknown ad.');
      audit(`ad ${status}: ${id.slice(0, 8)}${invoice ? ` (invoice ${invoice})` : ''}`);
      return json({ ok: true });
    }
    return fail(404, 'Not found');
  }

  if (method === 'POST' && pathname === '/api/redeem') {
    if (await limited(env, request, 'redeem', 10, 15)) return fail(429, 'Too many attempts, try again in a few minutes.');
    const { body, error } = await readJson(request);
    if (error) return error;
    const r = await checkCode(env, body?.code, sess.data?.discordId);
    if (r.problem) return fail(400, r.problem, { codeProblem: true });
    const message = r.c.kind === 'gift'
      ? `Gift card added: ${money(r.c.balance_cents)} balance. It is applied when you check out.`
      : `${r.c.percent_off}% off added. It is applied when you check out.`;
    return json({ ok: true, kind: r.c.kind, message });
  }

  /* ---- sponsor ads (public) ---- */
  if (method === 'GET' && pathname === '/api/ads') {
    const slot = AD_SLOTS.has(url.searchParams.get('slot')) ? url.searchParams.get('slot') : 'bar';
    const ads = await store.activeAds(env.DB, slot, Number(url.searchParams.get('limit')) || 3);
    return json({ ads }, 200, { 'Cache-Control': 'no-store' });
  }
  if (method === 'POST' && pathname === '/api/ads/impression') {
    if (await limited(env, request, 'adimp', 10, 60)) return new Response(null, { status: 204 });
    const { body, error } = await readJson(request);
    if (error) return error;
    await store.countAdImpressions(env.DB, Array.isArray(body?.ids) ? body.ids : []);
    return json({ ok: true });
  }
  const adClick = method === 'GET' && /^\/ad\/([0-9a-f-]{36})$/i.exec(pathname);
  if (adClick) {
    const target = await store.clickAd(env.DB, adClick[1].toLowerCase());
    return target
      ? new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store' } })
      : fail(404, 'This ad is no longer running.');
  }
  // An advertiser asks for a slot. Nothing is shown until staff approve it and record the invoice.
  if (method === 'POST' && pathname === '/api/ads/submit') {
    if (await limited(env, request, 'adsubmit', 3600, 5)) return fail(429, 'Too many ad requests. Try again later.');
    const { body, error } = await readJson(request, 5000);
    if (error) return error;
    if (!(await verifyTurnstile(env, body?.turnstile, clientIp(request)))) return fail(400, 'Please complete the verification box and try again.', { captcha: true });
    const title = String(body?.title ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const advertiser = String(body?.advertiser ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const contact = String(body?.contact ?? '').trim().slice(0, 120);
    const text = String(body?.body ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
    const slot = AD_SLOTS.has(body?.slot) ? body.slot : 'bar';
    const link = webUrl(body?.linkUrl);
    const image = body?.imageUrl ? webUrl(body?.imageUrl) : null;
    if (title.length < 3 || advertiser.length < 2) return fail(400, 'Enter your name and a short ad title.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) return fail(400, 'Enter an email address we can reply to.');
    if (!link) return fail(400, 'The link must be a full https:// address.');
    if (body?.imageUrl && !image) return fail(400, 'The image must be a full https:// address.');
    const id = crypto.randomUUID();
    await store.createAd(env.DB, { id, slot, title, body: text, image_url: image, link_url: link, advertiser, contact });
    sec('ad-submitted', { id });
    bg(bot.alert(env, `[ads] New sponsor request from ${advertiser}: ${title} (${slot}) - review it in Testers > Ads.`));
    return json({ ok: true, id, reference: id.slice(0, 8).toUpperCase() });
  }

  if (method === 'GET' && pathname === '/api/me') {
    const s = sess.data;
    const entry = { stage: 'entry', inviteUrl };
    if (!s?.discordId) return json(entry);
    if (!(await bot.isGuildMember(env, s.discordId))) { sess.clear(); return json(entry); }

    const discord = { id: s.discordId, name: s.discordName };
    const mc = (link) => ({ gamertag: link.mc_gamertag, uuid: link.mc_uuid });

    if (s.recipientUuid) { // already confirmed
      const link = await store.findLinkByUuid(env.DB, s.recipientUuid);
      if (link && link.discord_id === s.discordId) return json({ stage: 'shop', discord, minecraft: mc(link) });
      sess.set({ recipientUuid: null });
    }
    if (s.candidateUuid) { // verified, waiting for "Is this your character?"
      const link = await store.findLinkByUuid(env.DB, s.candidateUuid);
      if (link && link.discord_id === s.discordId) {
        return json({ stage: 'confirm', discord, minecraft: mc(link), skin: await getSkin(env, link) });
      }
      sess.set({ candidateUuid: null });
    }
    return json(entry);
  }

  // The popup: the visitor types ONLY their Discord name. We find that member in our server, look up the
  // Minecraft account linked to them (/connect on Discord + /link CODE in game) and ask them to confirm it.
  // (An old popup that still sends "gamertag" works too: if it is filled in, it must match the linked account.)
  if (method === 'POST' && pathname === '/api/verify') {
    if (await limited(env, request, 'verify', 5, 30)) return fail(429, 'Too many attempts, try again in a few minutes.');
    const { body, error } = await readJson(request, 4000);
    if (error) return error;
    if (!(await verifyTurnstile(env, body?.turnstile, clientIp(request)))) { sec('turnstile-failed', { form: 'verify' }); return fail(400, 'Please complete the verification box and try again.', { captcha: true }); }
    const dcName = String(body?.discord ?? '').trim();
    const mcName = String(body?.gamertag ?? '').trim();
    if (!dcName) return fail(400, 'Enter your Discord username.');
    if (dcName.length > 64 || mcName.length > 32) return fail(400, NO_MATCH);

    let found;
    try { found = await bot.findMemberByName(env, dcName); }
    catch (e) {
      console.error('member search failed:', e.message);
      return fail(502, 'Could not look up your Discord name right now. Please try again in a minute.');
    }
    if (found.ambiguous) return fail(409, 'More than one member has that name. Please type your unique Discord username (the one without spaces).');
    if (!found.member) return fail(403, 'We could not find that user in our Discord server. Join the server first (check the spelling too), then try again.', { inviteUrl });

    const link = await store.findLinkByDiscordId(env.DB, found.member.id);
    if (!link) return fail(404, NOT_LINKED);
    if (mcName && link.mc_gamertag.toLowerCase() !== mcName.toLowerCase()) return fail(404, NO_MATCH);

    sess.replace({ discordId: link.discord_id, discordName: found.member.displayName, candidateUuid: link.mc_uuid });
    return json({ ok: true });
  }

  if (method === 'POST' && pathname === '/api/confirm') {
    const denied = needLogin(); if (denied) return denied;
    const { body, error } = await readJson(request);
    if (error) return error;
    const s = sess.data;
    const link = s.candidateUuid && await store.findLinkByUuid(env.DB, s.candidateUuid);
    // the uuid the user saw must still be the one that was verified (guards re-links / stale tabs)
    if (!link || link.discord_id !== s.discordId || body?.uuid !== link.mc_uuid) {
      return fail(409, 'Please enter your details again.');
    }
    if (!(await bot.isGuildMember(env, s.discordId))) return fail(403, 'Join the Discord server first.');
    sess.set({ recipientUuid: link.mc_uuid, candidateUuid: null });
    return json({ ok: true });
  }

  if (method === 'POST' && pathname === '/api/recipient/clear') {
    const denied = needLogin(); if (denied) return denied;
    const { error } = await readJson(request);
    if (error) return error;
    sess.set({ recipientUuid: null, candidateUuid: null });
    return json({ ok: true });
  }

  /* ---- catalog + checkout ---- */
  if (method === 'GET' && pathname === '/api/packages') {
    const pub = ({ id, name, priceCents }) => ({ id, name, priceCents, currency: CURRENCY });
    const tests = (ipAdmin && (await isTester(env, sess.data?.discordId))) ? Object.keys(catalog).map((k) => pub(getPkg(env, TEST_PREFIX + k))) : [];
    return json([...Object.values(catalog).map(pub), ...tests]);
  }

  // One-time packages (ranks, classes, custom tag) this account already bought, so the store can grey them out.
  if (method === 'GET' && pathname === '/api/owned') {
    const denied = needLogin(); if (denied) return denied;
    const all = await store.ownedPackages(env.DB, sess.data.discordId);
    return json({ owned: all.filter((id) => catalog[id]?.oneTime) }, 200, { 'Cache-Control': 'no-store' });
  }

  if (method === 'POST' && pathname === '/api/checkout') {
    const denied = needLogin(); if (denied) return denied;
    if (await limited(env, request, 'checkout', 10, 20)) return fail(429, 'Too many attempts, try again in a few minutes.');
    const { body, error } = await readJson(request);
    if (error) return error;
    const pkg = getPkg(env, body?.packageId);
    if (!pkg) return fail(400, 'Unknown package');
    const isTest = !Object.hasOwn(catalog, pkg.id); // a "test-..." package
    if (isTest && !(ipAdmin && (await isTester(env, sess.data?.discordId)))) return fail(400, 'Unknown package');

    // Ranks, classes and the custom tag are one-time: never sell the same account the same thing twice.
    if (pkg.oneTime) {
      const owned = await store.ownedPackages(env.DB, sess.data.discordId);
      if (owned.includes(pkg.id)) return fail(400, 'You already own this - it can only be bought once. Open a ticket in Discord if you think that is wrong.');
    }

    const s = sess.data;
    const link = s.recipientUuid && await store.findLinkByUuid(env.DB, s.recipientUuid);
    if (!link || link.discord_id !== s.discordId) return fail(403, 'Enter your details first.');
    if (!(await bot.isGuildMember(env, s.discordId))) return fail(403, 'Join the Discord server first.');

    // optional creator / promo code or gift card (sent by the browser, checked and priced here)
    const codeRaw = typeof body?.code === 'string' ? body.code.trim() : '';
    let applied = null, codeRow = null;
    if (codeRaw && pkg.priceCents > 0) {
      const r = await checkCode(env, codeRaw, s.discordId);
      if (r.problem) return fail(400, r.problem, { codeProblem: true });
      codeRow = r.c;
      applied = priceWithCode(codeRow, pkg.priceCents);
    }
    const finalCents = applied ? applied.finalCents : pkg.priceCents;
    if (finalCents > 0 && finalCents < MIN_CHARGE) {
      return fail(400, `Stripe's card minimum is ${money(MIN_CHARGE)}. Add another item to your cart to reach it.`);
    }
    const freeCheckout = isTest || finalCents === 0; // no PaymentIntent for a $0 session

    const orderId = crypto.randomUUID();
    if (applied && !(await store.reserveCode(env.DB, orderId, codeRow, applied, s.discordId))) {
      return fail(400, 'That code can not be used right now. Try again.', { codeProblem: true });
    }
    try {
      await store.createOrder(env.DB, {
        id: orderId, discord_id: s.discordId, recipient_discord_id: link.discord_id,
        mc_uuid: link.mc_uuid, mc_gamertag: link.mc_gamertag,
        package_id: pkg.id, amount_cents: finalCents, currency: CURRENCY,
      });
      const session = await createCheckoutSession(env, {
        mode: 'payment',
        client_reference_id: orderId,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: CURRENCY, unit_amount: finalCents,
            product_data: { name: pkg.name, description: `Delivered to ${link.mc_gamertag}` + (applied ? ' (code applied)' : '') },
          },
        }],
        metadata: { order_id: orderId, package_id: pkg.id, buyer_discord_id: s.discordId, mc_uuid: link.mc_uuid },
        // a $0 session creates no PaymentIntent, so it gets none of this
        ...(freeCheckout ? {} : { payment_intent_data: { metadata: { order_id: orderId } } }),
        success_url: `${BASE_URL}/?checkout=success`,
        cancel_url: `${BASE_URL}/?checkout=cancel`,
        // Stripe's Managed Payments is on by default for this account and then needs a product tax code on every
        // line item. We don't send one, so it is switched off for these sessions.
        managed_payments: { enabled: false },
        // Stripe wants 30 min - 24 h from creation; exactly 30 min can land just under the limit, so use 35.
        expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      }, orderId);
      await store.attachStripeSession(env.DB, orderId, session.id);
      return json({ url: session.url });
    } catch (err) {
      await store.setStatus(env.DB, orderId, ['pending'], 'failed');
      await store.releaseOrderCode(env.DB, orderId).catch(() => {});
      console.error('checkout failed:', err);
      return fail(502, 'The payment could not be started. Please try again, or open a ticket if it keeps happening.');
    }
  }

  // Whole cart in ONE Stripe Checkout session. Each item still becomes its own order, so the bot
  // delivers and the receipts/support tools stay per item; only the payment is shared.
  if (method === 'POST' && pathname === '/api/checkout-cart') {
    const denied = needLogin(); if (denied) return denied;
    if (await limited(env, request, 'checkout', 10, 20)) return fail(429, 'Too many attempts, try again in a few minutes.');
    const { body, error } = await readJson(request);
    if (error) return error;
    // 12 lines keeps order_ids under Stripe's 500 character limit for one metadata value.
    const MAX_CART = 12;
    const refs = [...new Set((Array.isArray(body?.refs) ? body.refs : []).filter((r) => typeof r === 'string'))];
    if (refs.length > MAX_CART) return fail(400, `One payment can cover ${MAX_CART} items - take ${refs.length - MAX_CART} out and pay for those separately.`);
    if (!refs.length) return fail(400, 'Your cart is empty.');

    const items = [];
    for (const ref of refs) {
      const pkg = getPkg(env, ref);
      if (!pkg) return fail(400, 'One of the items in your cart is no longer for sale - remove it and try again.');
      const isTest = !Object.hasOwn(catalog, pkg.id);
      if (isTest && !(ipAdmin && (await isTester(env, sess.data?.discordId)))) return fail(400, 'Unknown package');
      items.push(pkg);
    }

    const s = sess.data;
    const oneTime = items.filter((p) => p.oneTime);
    if (oneTime.length) {
      const owned = await store.ownedPackages(env.DB, s.discordId);
      const dupe = oneTime.find((p) => owned.includes(p.id));
      if (dupe) return fail(400, `You already own ${dupe.name} - it can only be bought once.`);
    }

    const link = s.recipientUuid && await store.findLinkByUuid(env.DB, s.recipientUuid);
    if (!link || link.discord_id !== s.discordId) return fail(403, 'Enter your details first.');
    if (!(await bot.isGuildMember(env, s.discordId))) return fail(403, 'Join the Discord server first.');

    // A promo code discounts the cart as a whole. The saving is taken off the order lines in the
    // order they were added, so the orders always add up to exactly what Stripe charges.
    const gross = items.reduce((n, p) => n + p.priceCents, 0);
    let applied = null, codeRow = null;
    const codeRaw = typeof body?.code === 'string' ? body.code.trim() : '';
    if (codeRaw && gross > 0) {
      const r = await checkCode(env, codeRaw, s.discordId);
      if (r.problem) return fail(400, r.problem, { codeProblem: true });
      codeRow = r.c;
      applied = priceWithCode(codeRow, gross);
    }
    const amounts = items.map((p) => p.priceCents);
    if (applied) {
      let saving = Math.max(0, gross - applied.finalCents);
      for (let i = 0; i < amounts.length && saving > 0; i++) {
        const cut = Math.min(amounts[i], saving);
        amounts[i] -= cut;
        saving -= cut;
      }
    }
    const total = amounts.reduce((n, a) => n + a, 0);
    if (total > 0 && total < MIN_CHARGE) {
      return fail(400, `Stripe's card minimum is ${money(MIN_CHARGE)}. Add another item to your cart to reach it.`);
    }
    const freeCheckout = total === 0;

    const orderIds = [];
    try {
      for (let i = 0; i < items.length; i++) {
        const pkg = items[i];
        const orderId = crypto.randomUUID();
        if (applied && i === 0 && !(await store.reserveCode(env.DB, orderId, codeRow, { ...applied, finalCents: total }, s.discordId))) {
          for (const id of orderIds) { await store.setStatus(env.DB, id, ['pending'], 'failed').catch(() => {}); }
          return fail(400, 'That code can not be used right now. Try again.', { codeProblem: true });
        }
        await store.createOrder(env.DB, {
          id: orderId, discord_id: s.discordId, recipient_discord_id: link.discord_id,
          mc_uuid: link.mc_uuid, mc_gamertag: link.mc_gamertag,
          package_id: pkg.id, amount_cents: amounts[i], currency: CURRENCY,
        });
        orderIds.push(orderId);
      }

      const session = await createCheckoutSession(env, {
        mode: 'payment',
        client_reference_id: orderIds[0],
        line_items: items.map((pkg, i) => ({
          quantity: 1,
          price_data: {
            currency: CURRENCY, unit_amount: amounts[i],
            product_data: { name: pkg.name, description: `Delivered to ${link.mc_gamertag}` },
          },
        })),
        metadata: {
          order_ids: orderIds.join(','),
          package_ids: items.map((p) => p.id).join(','),
          buyer_discord_id: s.discordId, mc_uuid: link.mc_uuid,
        },
        ...(freeCheckout ? {} : { payment_intent_data: { metadata: { order_ids: orderIds.join(',') } } }),
        success_url: `${BASE_URL}/?checkout=success`,
        cancel_url: `${BASE_URL}/?checkout=cancel`,
        managed_payments: { enabled: false },
        expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      }, orderIds[0]);
      // orders.stripe_session_id is UNIQUE (one order per Stripe session), so only the lead order
      // carries it. The webhook finds the others from the order_ids metadata.
      await store.attachStripeSession(env.DB, orderIds[0], session.id);
      return json({ url: session.url, orders: orderIds.length });
    } catch (err) {
      for (const id of orderIds) {
        await store.setStatus(env.DB, id, ['pending'], 'failed').catch(() => {});
        await store.releaseOrderCode(env.DB, id).catch(() => {});
      }
      console.error('cart checkout failed:', err);
      return fail(502, `The payment could not be started: ${err?.message || 'unknown error'}`);
    }
  }

  if (method === 'GET' && pathname === '/api/orders/mine') {
    const denied = needLogin(); if (denied) return denied;
    const rows = await store.recentOrders(env.DB, sess.data.discordId);
    return json(rows.map((o) => ({ id: o.id, status: o.status, packageName: getPkg(env, o.package_id)?.name || o.package_id })));
  }

  /* ---- visitors ask the Xbox friend bot to send them a friend request ---- */
  if (method === 'POST' && pathname === '/api/friend-request') {
    if (await limited(env, request, 'friend', 60, 6)) return fail(429, 'Too many requests. Please try again in a little while.');
    const { body, error } = await readJson(request, 4000);
    if (error) return error;
    if (!(await verifyTurnstile(env, body?.turnstile, clientIp(request)))) { sec('turnstile-failed', { form: 'friend' }); return fail(400, 'Please complete the verification box and try again.', { captcha: true }); }
    const gamertag = cleanGamertag(body?.gamertag);
    if (!gamertag) return fail(400, 'That doesn\u2019t look like an Xbox gamertag. Use letters, numbers and spaces only (up to 15 characters).');
    const r = await store.createFriendRequest(env.DB, { id: crypto.randomUUID(), gamertag });
    if (r.full) return fail(503, 'We have a lot of requests right now. Please try again in a few minutes.');
    return json({ id: r.id, status: r.status, duplicate: r.duplicate });
  }
  const friendStatus = method === 'GET' && /^\/api\/friend-request\/([0-9a-f-]{36})$/i.exec(pathname);
  if (friendStatus) {
    if (await limited(env, request, 'friendpoll', 10, 120)) return fail(429, 'Too many requests');
    const row = await store.getFriendRequest(env.DB, friendStatus[1].toLowerCase());
    return row ? json({ status: row.status, error: row.error }) : fail(404, 'not found');
  }

  /* ---- skins ---- */
  if (method === 'GET' && pathname.startsWith('/skin/')) return serveSkin(env, pathname.slice(6));

  /* ---- in-game plugin API (server-to-server) ---- */
  if (pathname.startsWith('/api/plugin/')) {
    if (!(await pluginAuthorized(request, env))) {
      if (await limited(env, request, 'pluginauth', 10, 30)) return fail(429, 'Too many attempts');
      sec('plugin-bad-key', {}, 'A request to /api/plugin used a wrong API key (a guesser, or one of your bots has an old key)');
      return fail(401, 'unauthorized');
    }

    // Plugin polls this every few seconds. Claimed orders are leased for 120s and re-offered if not acked.
    if (method === 'GET' && pathname === '/api/plugin/deliveries') {
      const n = Math.min(Math.max(parseInt(url.searchParams.get('limit'), 10) || 10, 1), 50);
      const rows = await store.claimDeliveries(env.DB, n);
      return json(rows.map((o) => ({
        orderId: o.id, mcUuid: o.mc_uuid, playerId: o.mc_uuid, gamertag: o.mc_gamertag, packageId: o.package_id,
        gamePackage: getPkg(env, o.package_id)?.gamePackage || String(o.package_id).replaceAll('-', '_'),
        discordId: o.recipient_discord_id || o.discord_id, buyerDiscordId: o.discord_id,
        commands: (getPkg(env, o.package_id)?.commands || []).map((c) =>
          c.replaceAll('{player}', o.mc_gamertag).replaceAll('{uuid}', o.mc_uuid)),
      })));
    }

    // Plugin calls this AFTER the rewards were actually applied.
    const ack = method === 'POST' && /^\/api\/plugin\/deliveries\/([0-9a-f-]{36})\/ack$/i.exec(pathname);
    if (ack) {
      const { error } = await readJson(request);
      if (error) return error;
      if (!(await store.ackDelivery(env.DB, ack[1]))) return fail(409, 'not in delivering state');
      const order = await store.getOrder(env.DB, ack[1]);
      bg(bot.notifyDelivered(env, order));
      return json({ ok: true });
    }

    // The Discord bot has put the order in its own delivery queue: stop re-offering it for a while.
    const hold = method === 'POST' && /^\/api\/plugin\/deliveries\/([0-9a-f-]{36})\/hold$/i.exec(pathname);
    if (hold) {
      const { body, error } = await readJson(request);
      if (error) return error;
      const seconds = Math.min(Math.max(parseInt(body?.seconds, 10) || 6 * 3600, 60), 7 * 86400);
      await store.holdDelivery(env.DB, hold[1], seconds);
      return json({ ok: true });
    }

    // The game rejected the order for good: mark it failed so staff can handle it by hand.
    const failed = method === 'POST' && /^\/api\/plugin\/deliveries\/([0-9a-f-]{36})\/fail$/i.exec(pathname);
    if (failed) {
      const { body, error } = await readJson(request);
      if (error) return error;
      if (!(await store.failDelivery(env.DB, failed[1], String(body?.reason ?? '')))) return fail(409, 'not in delivering state');
      console.error(`Order ${failed[1]} failed in game: ${String(body?.reason ?? '').slice(0, 200)}`);
      return json({ ok: true });
    }

    // Xbox friend bot: take waiting friend requests (leased for 120 s, re-offered if not reported).
    if (method === 'GET' && pathname === '/api/plugin/friend-requests') {
      const n = Math.min(Math.max(parseInt(url.searchParams.get('limit'), 10) || 5, 1), 20);
      return json(await store.claimFriendRequests(env.DB, n));
    }

    // Xbox friend bot: { ok: true } once the request was sent, or { ok: false, error: not_found|blocked|error }.
    const friendResult = method === 'POST' && /^\/api\/plugin\/friend-requests\/([0-9a-f-]{36})\/result$/i.exec(pathname);
    if (friendResult) {
      const { body, error } = await readJson(request);
      if (error) return error;
      const ok = body?.ok === true;
      const code = FRIEND_ERRORS.has(body?.error) ? body.error : 'error';
      if (!(await store.finishFriendRequest(env.DB, friendResult[1].toLowerCase(), ok, code))) return fail(409, 'not in sending state');
      return json({ ok: true });
    }

    // Register ONE Discord <-> Minecraft link: { discordId, playerId (or uuid), xuid?, gamertag (or name) }
    if (method === 'PUT' && pathname === '/api/plugin/link') {
      const { body, error } = await readJson(request);
      if (error) return error;
      const discordId = String(body?.discordId ?? '');
      const uuid = normId(String(body?.playerId ?? body?.uuid ?? ''));
      const gamertag = cleanName(body?.gamertag ?? body?.name), xuid = body?.xuid ? String(body.xuid) : null;
      if (!/^\d{5,25}$/.test(discordId) || !PLAYER_ID_RE.test(uuid) || !gamertag || (xuid && !/^\d{1,25}$/.test(xuid))) {
        return fail(400, 'bad request');
      }
      await store.upsertLink(env.DB, { discordId, uuid, xuid, gamertag });
      return json({ ok: true });
    }

    // The Discord bot's FULL list of links; the store mirrors it (adds, renames, removes).
    // Body: { links: [{ discordId, playerId, name }], allowEmpty? }
    if (method === 'PUT' && pathname === '/api/plugin/links') {
      const { body, error } = await readJson(request, 1_000_000);
      if (error) return error;
      if (!Array.isArray(body?.links) || body.links.length > 5000) return fail(400, 'links must be a list of at most 5000');
      const byDiscord = new Map(), seenPlayers = new Set();
      for (const l of body.links) {
        const discordId = String(l?.discordId ?? ''), uuid = normId(String(l?.playerId ?? l?.uuid ?? ''));
        const gamertag = cleanName(l?.name ?? l?.gamertag) || `Player ${uuid.slice(-6)}`;
        if (!/^\d{5,25}$/.test(discordId) || !PLAYER_ID_RE.test(uuid)) return fail(400, 'bad link entry');
        if (seenPlayers.has(uuid)) continue; // one player, one link
        seenPlayers.add(uuid);
        byDiscord.set(discordId, { discordId, uuid, gamertag });
      }
      // Safety net: an empty list would unlink everybody. Only accepted when the bot says it really means it.
      if (byDiscord.size === 0 && body.allowEmpty !== true && (await store.countLinks(env.DB)) > 0) {
        return fail(409, 'refusing to delete every link (send allowEmpty: true if that is intended)');
      }
      return json({ ok: true, ...(await store.syncLinks(env.DB, [...byDiscord.values()])) });
    }

    // Plugin uploads the player's skin PNG on join (?slim=1 for 3px-arm models).
    const skin = method === 'PUT' && /^\/api\/plugin\/skin\/([0-9a-f-]{32,36})$/i.exec(pathname);
    if (skin) {
      if (Number(request.headers.get('Content-Length')) > 128 * 1024) return fail(413, 'too large');
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length < 33 || bytes.length > 128 * 1024) return fail(400, 'bad request');
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      const view = new DataView(bytes.buffer);
      const w = view.getUint32(16), h = view.getUint32(20);
      if (!sig.every((b, i) => bytes[i] === b) || w % 64 !== 0 || w > 512 || (h !== w && h !== w / 2)) {
        return fail(400, 'not a valid skin png');
      }
      await store.saveSkin(env.DB, skin[1].toLowerCase(), url.searchParams.get('slim') === '1', bytesToB64(bytes));
      return json({ ok: true });
    }
    return fail(404, 'not found');
  }

  if (pathname.startsWith('/api/') || pathname.startsWith('/auth/') || pathname.startsWith('/webhook/')) {
    return fail(404, 'not found');
  }
  return null; // not ours: fall through to static files
}

/* -------------------------------- entry ------------------------------- */
export default {
  async fetch(request, env, ctx) {
    const missing = REQUIRED.filter((k) => !env[k]);
    if (missing.length) {
      console.error('Missing config:', missing.join(', '));
      return new Response('Store is not configured yet.', { status: 503 });
    }

    const url = new URL(request.url);
    const keys = sessionKeys(env);
    const secure = env.BASE_URL.startsWith('https://');
    const state = { data: await loadSession(request, keys, secure), dirty: false };
    const sess = {
      get data() { return state.data; },
      set(fields) { state.data = { ...(state.data || {}), ...fields }; state.dirty = true; },
      replace(data) { state.data = data; state.dirty = true; },
      clear() { state.data = null; state.dirty = true; },
    };

    let res;
    try {
      res = await handle(request, env, ctx, url, sess);
    } catch (err) {
      console.error(err);
      res = fail(500, 'Something went wrong');
    }
    if (res === null) res = await env.ASSETS.fetch(request);

    res = securityHeaders(res, env, url.pathname);
    if (state.dirty) res.headers.append('Set-Cookie', await sessionCookie(state.data, keys, secure));
    return res;
  },
};