// End-to-end smoke test: real worker code, SQLite standing in for D1, Stripe/Discord mocked.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const stmt = (q, p = []) => ({
  first: async () => sql.prepare(q).get(...p) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...p) }),
  run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } }),
});
const DB = {
  prepare: (q) => ({ bind: (...p) => stmt(q, p) }),
  batch: async (list) => { for (const s of list) await s.run(); },
};
const SECRET = 'whsec_test';
const env = {
  DB, ASSETS: { fetch: async () => new Response('<html>site</html>', { headers: { 'Content-Type': 'text/html' } }) },
  BASE_URL: 'https://shop.example.dev', CURRENCY: 'usd', DISCORD_GUILD_ID: 'G1', DISCORD_BOT_TOKEN: 'bot',
  STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, SESSION_KEYS: 'k1,k2',
  PLUGIN_API_KEY: 'pluginkey', ROLE_DONATOR_2: 'ROLE2', DISCORD_NOTIFY_CHANNEL_ID: '',
};

// ---- mocked outbound HTTP ----
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); calls.push({ url, init });
  const ok = (b, s = 200) => new Response(b == null ? null : JSON.stringify(b), { status: s });
  if (url.includes('/guilds/G1/members/search')) {
    const q = decodeURIComponent(new URL(url).searchParams.get('query') || '');
    return ok(q === 'alice' ? [{ nick: null, user: { id: '100000000000000001', username: 'alice', global_name: 'Alice' } }] : []);
  }
  if (url.endsWith('/guilds/G1/members/100000000000000001')) return ok({ nick: null, user: { id: '100000000000000001', username: 'alice', global_name: 'Alice' } });
  if (url.includes('/guilds/G1/members/') && init.method === 'PUT') return ok(null, 204);
  if (url.includes('/guilds/G1/members/')) return ok({ code: 10007, message: 'Unknown Member' }, 404);
  if (url.endsWith('/users/@me/channels')) return ok({ id: 'DM1' });
  if (url.includes('/channels/DM1/messages')) return ok({ id: 'm' });
  if (url.endsWith('/v1/checkout/sessions')) return ok({ id: 'cs_test_1', url: 'https://checkout.stripe.com/pay/cs_test_1' });
  throw new Error('unexpected fetch ' + url);
};

const ctxs = [];
const ctx = { waitUntil: (p) => ctxs.push(p) };
let cookie = '';
async function call(path, { method = 'GET', body, headers = {}, raw, auth } = {}) {
  const h = { ...headers };
  if (cookie) h.Cookie = cookie;
  if (auth) h.Authorization = `Bearer ${auth}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await worker.fetch(new Request('https://shop.example.dev' + path, {
    method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  }), env, ctx);
  const sc = res.headers.get('Set-Cookie');
  if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { /* not json */ }
  await Promise.all(ctxs.splice(0));
  return { res, json, text };
}
const sign = (payload, t = Math.floor(Date.now() / 1000), secret = SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;
const step = (n) => console.log('ok -', n);
const orderRow = (n) => sql.prepare('SELECT status FROM orders WHERE id = ?').get(`00000000-0000-0000-0000-0000000000${n}`).status;

// static + headers
let r = await call('/');
assert.equal(r.text, '<html>site</html>');
assert.match(r.res.headers.get('content-security-policy'), /script-src 'self'/);
step('static files served with CSP');

// plugin: link registration, auth required
r = await call('/api/plugin/link', { method: 'PUT', body: {}, auth: 'wrong' });
assert.equal(r.res.status, 401);
const uuid = '00000000-0000-0000-0009-000000000001';
r = await call('/api/plugin/link', { method: 'PUT', auth: 'pluginkey', body: { discordId: '100000000000000001', uuid, gamertag: 'AliceMC' } });
assert.equal(r.json.ok, true);
step('plugin auth + link upsert');

// not logged in
r = await call('/api/me'); assert.equal(r.json.stage, 'entry');
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-2' } });
assert.equal(r.res.status, 401);
step('checkout blocked when logged out');

// verify: wrong discord name, then right one
r = await call('/api/verify', { method: 'POST', body: { gamertag: 'alicemc', discord: 'bob' } });
assert.equal(r.res.status, 403);
r = await call('/api/verify', { method: 'POST', body: { gamertag: 'alicemc', discord: '@Alice' } });
assert.equal(r.json.ok, true);
r = await call('/api/me'); assert.equal(r.json.stage, 'confirm'); assert.equal(r.json.minecraft.gamertag, 'AliceMC');
r = await call('/api/confirm', { method: 'POST', body: { uuid } }); assert.equal(r.json.ok, true);
r = await call('/api/me'); assert.equal(r.json.stage, 'shop');
step('verify -> confirm -> shop (signed cookie session)');

// tampered cookie is rejected
const good = cookie; cookie = good.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
r = await call('/api/me'); assert.equal(r.json.stage, 'entry'); cookie = good;
step('tampered cookie rejected');

// checkout builds the right Stripe request, price comes from server catalog
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'nope' } }); assert.equal(r.res.status, 400);
r = await call('/api/checkout', { method: 'POST', body: { packageId: '__proto__' } }); assert.equal(r.res.status, 400);
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-2', price: 1 } });
assert.equal(r.json.url, 'https://checkout.stripe.com/pay/cs_test_1');
const sc = calls.find((c) => c.url.endsWith('/v1/checkout/sessions'));
const form = new URLSearchParams(sc.init.body);
assert.equal(form.get('line_items[0][price_data][unit_amount]'), '999');
assert.equal(form.get('line_items[0][price_data][currency]'), 'usd');
assert.equal(form.get('mode'), 'payment');
assert.equal(sc.init.headers.Authorization, 'Bearer sk_test_x');
const order = sql.prepare('SELECT * FROM orders').get();
assert.equal(order.status, 'pending'); assert.equal(order.amount_cents, 999);
assert.equal(form.get('client_reference_id'), order.id);
step('checkout session created with server-side price');

// webhook: bad signature, wrong amount, then valid
const ev = (id, type, obj) => JSON.stringify({ id, type, data: { object: obj } });
const paid = (amount) => ({ id: 'cs_test_1', client_reference_id: order.id, payment_status: 'paid', amount_total: amount, currency: 'usd', payment_intent: 'pi_1' });
let payload = ev('evt_1', 'checkout.session.completed', paid(999));
r = await call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload, undefined, 'wrong') } });
assert.equal(r.res.status, 400);
r = await call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload, 1000) } });
assert.equal(r.res.status, 400);
payload = ev('evt_bad', 'checkout.session.completed', paid(1));
r = await call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload) } });
assert.equal(sql.prepare('SELECT status FROM orders').get().status, 'failed');
step('bad signature / stale timestamp / wrong amount rejected');

payload = ev('evt_1', 'checkout.session.completed', paid(999));
r = await call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload) } });
assert.equal(r.json.received, true);
assert.equal(sql.prepare('SELECT status FROM orders').get().status, 'paid');
assert.ok(calls.some((c) => c.url.endsWith('/members/100000000000000001/roles/ROLE2')), 'role granted');
assert.ok(calls.some((c) => c.url.includes('/channels/DM1/messages')), 'DM sent');
r = await call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload) } });
assert.equal(r.json.duplicate, true);
step('valid webhook marks paid, grants role, DMs; duplicate ignored');

// plugin delivery lease + ack
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' });
assert.equal(r.json.length, 1); assert.equal(r.json[0].packageId, 'donator-2'); assert.equal(r.json[0].gamertag, 'AliceMC');
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' }); assert.equal(r.json.length, 0);
r = await call(`/api/plugin/deliveries/${order.id}/ack`, { method: 'POST', auth: 'pluginkey', body: {} }); assert.equal(r.json.ok, true);
r = await call(`/api/plugin/deliveries/${order.id}/ack`, { method: 'POST', auth: 'pluginkey', body: {} }); assert.equal(r.res.status, 409);
assert.equal(sql.prepare('SELECT status FROM orders').get().status, 'delivered');
r = await call('/api/orders/mine'); assert.equal(r.json[0].status, 'delivered');
step('plugin claim (leased) + ack + delivered notice');

// expired lease is re-offered
sql.prepare("INSERT INTO orders (id,discord_id,mc_uuid,mc_gamertag,package_id,amount_cents,currency,status,paid_at,claimed_at) VALUES ('stale','100000000000000001',?,'AliceMC','donator-1',499,'usd','delivering',1,1)").run(uuid);
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' });
assert.equal(r.json.map((o) => o.orderId).join(), 'stale');
step('un-acked delivery re-offered after lease');

// skin upload + serve
const png = Buffer.alloc(64 * 64 * 4 + 100); Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(png);
png.writeUInt32BE(64, 16); png.writeUInt32BE(64, 20);
r = await worker.fetch(new Request(`https://shop.example.dev/api/plugin/skin/${uuid}?slim=1`, { method: 'PUT', body: png, headers: { Authorization: 'Bearer pluginkey' } }), env, ctx);
assert.equal(r.status, 200);
r = await worker.fetch(new Request(`https://shop.example.dev/skin/${uuid}.slim.png`), env, ctx);
assert.equal(r.status, 200); assert.equal(Buffer.from(await r.arrayBuffer()).compare(png), 0);
r = await worker.fetch(new Request(`https://shop.example.dev/skin/${uuid}.png`), env, ctx);
assert.equal(r.status, 404);
r = await worker.fetch(new Request(`https://shop.example.dev/api/plugin/skin/${uuid}`, { method: 'PUT', body: Buffer.alloc(200), headers: { Authorization: 'Bearer pluginkey' } }), env, ctx);
assert.equal(r.status, 400);
step('skin upload validated, stored, served');

// ---- Discord bot integration: links snapshot, hold, fail, game package ids ----
r = await call('/api/plugin/links', { method: 'PUT', auth: 'wrong', body: { links: [] } }); assert.equal(r.res.status, 401);
const snap = [{ discordId: '100000000000000001', playerId: '2535000000000001', name: 'AliceMC' }, { discordId: '100000000000000002', playerId: '2535000000000002', name: 'BobMC' }];
r = await call('/api/plugin/links', { method: 'PUT', auth: 'pluginkey', body: { links: snap } });
assert.deepEqual([r.json.added, r.json.removed, r.json.renamed, r.json.total], [2, 1, 0, 2]); // Alice moved from the old uuid to the bot's playerId
r = await call('/api/plugin/links', { method: 'PUT', auth: 'pluginkey', body: { links: snap } });
assert.deepEqual([r.json.added, r.json.removed, r.json.renamed], [0, 0, 0]);
r = await call('/api/plugin/links', { method: 'PUT', auth: 'pluginkey', body: { links: [{ ...snap[1], name: 'BobRenamed' }, snap[0]] } });
assert.deepEqual([r.json.added, r.json.removed, r.json.renamed], [0, 0, 1]);
r = await call('/api/plugin/links', { method: 'PUT', auth: 'pluginkey', body: { links: [{ discordId: '1', playerId: 'bad id!', name: 'X' }] } }); assert.equal(r.res.status, 400);
r = await call('/api/plugin/links', { method: 'PUT', auth: 'pluginkey', body: { links: [] } }); assert.equal(r.res.status, 409);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM links').get().n, 2, 'an empty list must not wipe the links');
r = await call('/api/plugin/link', { method: 'PUT', auth: 'pluginkey', body: { discordId: '100000000000000003', playerId: '2535000000000003', name: 'CarolMC' } });
assert.equal(r.json.ok, true);
assert.equal(sql.prepare("SELECT mc_uuid FROM links WHERE discord_id = '100000000000000003'").get().mc_uuid, '2535000000000003');
step('bot link snapshot: add / move / rename / refuse-empty, playerIds accepted');

const ORD = (n) => `00000000-0000-0000-0000-0000000000${n}`;
sql.prepare("INSERT INTO orders (id,discord_id,recipient_discord_id,mc_uuid,mc_gamertag,package_id,amount_cents,currency,status,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
  .run(ORD('a1'), '100000000000000002', '100000000000000001', '2535000000000001', 'AliceMC', 'class-galeborn', 499, 'usd', 'paid', 5);
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' });
const offer = r.json.find((o) => o.orderId === ORD('a1'));
assert.deepEqual([offer.gamePackage, offer.playerId, offer.discordId, offer.buyerDiscordId], ['class_galeborn', '2535000000000001', '100000000000000001', '100000000000000002']);
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' }); assert.equal(r.json.some((o) => o.orderId === ORD('a1')), false);
sql.prepare('UPDATE orders SET claimed_at = 1 WHERE id = ?').run(ORD('a1'));            // lease ran out
r = await call(`/api/plugin/deliveries/${ORD('a1')}/hold`, { method: 'POST', auth: 'pluginkey', body: { seconds: 3600 } }); assert.equal(r.json.ok, true);
r = await call('/api/plugin/deliveries', { auth: 'pluginkey' }); assert.equal(r.json.some((o) => o.orderId === ORD('a1')), false, 'held order is not re-offered');
r = await call(`/api/plugin/deliveries/${ORD('a1')}/fail`, { method: 'POST', auth: 'pluginkey', body: { reason: 'unknown package' } }); assert.equal(r.json.ok, true);
assert.equal(orderRow('a1'), 'failed');
r = await call(`/api/plugin/deliveries/${ORD('a1')}/fail`, { method: 'POST', auth: 'pluginkey', body: {} }); assert.equal(r.res.status, 409);
r = await call(`/api/plugin/deliveries/${ORD('a1')}/hold`, { method: 'POST', auth: 'wrong', body: {} }); assert.equal(r.res.status, 401);
step('delivery hold + fail + in-game package id + recipient/buyer ids');

// ---- Xbox friend requests: website form -> queue -> friend bot -> status ----
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: 'bad<name>' } }); assert.equal(r.res.status, 400);
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: '' } }); assert.equal(r.res.status, 400);
r = await call('/api/friend-request', { method: 'POST', raw: '{"gamertag":"x"}', headers: { 'Content-Type': 'text/plain' } }); assert.equal(r.res.status, 415);
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: '  Steve  Miner ' } });
assert.equal(r.res.status, 200); assert.equal(r.json.status, 'pending'); assert.equal(r.json.duplicate, false);
const FR1 = r.json.id;
assert.equal(sql.prepare('SELECT gamertag FROM friend_requests WHERE id = ?').get(FR1).gamertag, 'Steve Miner', 'spaces are tidied');
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: 'steve miner' } });
assert.deepEqual([r.json.id, r.json.duplicate], [FR1, true]);                         // same gamertag: not queued twice
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: 'Alex#1234' } }); const FR2 = r.json.id;
assert.equal((await call(`/api/friend-request/${FR1}`)).json.status, 'pending');
assert.equal((await call('/api/friend-request/00000000-0000-0000-0000-000000000000')).res.status, 404);
r = await call('/api/plugin/friend-requests', { auth: 'wrong' }); assert.equal(r.res.status, 401);
r = await call('/api/plugin/friend-requests?limit=5', { auth: 'pluginkey' });
assert.deepEqual(r.json.map((x) => x.gamertag).sort(), ['Alex#1234', 'Steve Miner']);
assert.equal((await call('/api/plugin/friend-requests', { auth: 'pluginkey' })).json.length, 0, 'claimed requests are leased');
assert.equal((await call(`/api/friend-request/${FR1}`)).json.status, 'sending');
r = await call(`/api/plugin/friend-requests/${FR1}/result`, { method: 'POST', auth: 'pluginkey', body: { ok: true } }); assert.equal(r.json.ok, true);
r = await call(`/api/plugin/friend-requests/${FR2}/result`, { method: 'POST', auth: 'pluginkey', body: { ok: false, error: 'not_found' } }); assert.equal(r.json.ok, true);
assert.deepEqual(Object.values((await call(`/api/friend-request/${FR1}`)).json), ['sent', null]);
assert.deepEqual(Object.values((await call(`/api/friend-request/${FR2}`)).json), ['failed', 'not_found']);
r = await call(`/api/plugin/friend-requests/${FR1}/result`, { method: 'POST', auth: 'pluginkey', body: { ok: true } }); assert.equal(r.res.status, 409);
sql.prepare("DELETE FROM rate_limits WHERE k LIKE 'friend:%'").run();                          // (the limit is 6/hour per IP)
r = await call('/api/friend-request', { method: 'POST', body: { gamertag: 'Alex#1234' } });   // a failed lookup may be retried
assert.equal(r.json.duplicate, false);
// a request the bot never reports on is re-offered, then given up on after 3 tries
for (let i = 0; i < 3; i++) {
  sql.prepare("UPDATE friend_requests SET claimed_at = 1 WHERE status = 'sending'").run();
  await call('/api/plugin/friend-requests', { auth: 'pluginkey' });
}
sql.prepare("UPDATE friend_requests SET claimed_at = 1 WHERE status = 'sending'").run();
await call('/api/plugin/friend-requests', { auth: 'pluginkey' });
assert.equal(sql.prepare("SELECT status FROM friend_requests WHERE gt_key = 'alex#1234' ORDER BY created_at DESC, rowid DESC LIMIT 1").get().status, 'failed');
step('friend requests: validation, de-dupe, lease, result, retry limit');

// rate limit on verify
let last; for (let i = 0; i < 32; i++) last = await call('/api/verify', { method: 'POST', body: { gamertag: 'x', discord: 'y' } });
assert.equal(last.res.status, 429);
step('verify rate limit kicks in');
sql.prepare("DELETE FROM rate_limits WHERE k LIKE 'friend:%'").run();
let fl; for (let i = 0; i < 8; i++) fl = await call('/api/friend-request', { method: 'POST', body: { gamertag: 'Flood' + i } });
assert.equal(fl.res.status, 429);
step('friend request rate limit kicks in');

// ---- sponsor ads: submit -> staff approve -> rotate -> click / impression ----
const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const salt = randomBytes(16);
env.ADMIN_PASSWORD_HASH = `pbkdf2-sha256$100000$${b64u(salt)}$${b64u(pbkdf2Sync('test-admin-pass', salt, 100000, 32, 'sha256'))}`;
r = await call('/api/ads/submit', { method: 'POST', body: { advertiser: 'A', title: 'x', contact: 'nope', linkUrl: 'http://x' } });
assert.equal(r.res.status, 400);
r = await call('/api/ads/submit', { method: 'POST', body: { advertiser: 'Acme', title: 'Play Acme', contact: 'ads@acme.test', linkUrl: 'https://acme.test/join', slot: 'bar', body: 'A friendly server.' } });
assert.equal(r.res.status, 200);
const adId = r.json.id;
assert.equal((await call('/api/ads?slot=bar')).json.ads.length, 0, 'pending ads are never served');
r = await call('/ad/' + adId); assert.equal(r.res.status, 404, 'a pending ad does not redirect');
r = await call('/api/admin/ads'); assert.equal(r.res.status, 404, 'staff only');
r = await call('/api/admin/login', { method: 'POST', body: { password: 'wrong' } }); assert.equal(r.res.status, 401);
r = await call('/api/admin/login', { method: 'POST', body: { password: 'test-admin-pass' } }); assert.equal(r.json.ok, true);
r = await call('/api/admin/ads'); assert.equal(r.json.ads.length, 1);
r = await call('/api/admin/ads/review', { method: 'POST', body: { id: adId, action: 'approve', days: 1, invoiceRef: 'INV-9', amountCents: 500 } });
assert.equal(r.json.ok, true);
assert.equal(sql.prepare('SELECT invoice_ref FROM ads WHERE id = ?').get(adId).invoice_ref, 'INV-9');
r = await call('/api/ads?slot=bar'); assert.equal(r.json.ads[0].title, 'Play Acme');
r = await call('/ad/' + adId); assert.equal(r.res.status, 302); assert.equal(r.res.headers.get('location'), 'https://acme.test/join');
r = await call('/api/ads/impression', { method: 'POST', body: { ids: [adId] } }); assert.equal(r.json.ok, true);
const counts = sql.prepare('SELECT impressions, clicks FROM ads WHERE id = ?').get(adId);
assert.deepEqual([counts.impressions, counts.clicks], [1, 1]);
step('ads: submit -> staff review -> rotate -> click/impression');

// ---- failed delivery: reason kept, staff can requeue it ----
r = await call('/api/admin/deliveries?status=failed');
const failed = r.json.orders.find((o) => o.id === ORD('a1'));
assert.equal(failed.delivery_error, 'unknown package');
assert.equal(failed.delivery_attempts, 1);
r = await call('/api/admin/deliveries/retry', { method: 'POST', body: { orderId: ORD('a1') } }); assert.equal(r.json.ok, true);
assert.equal(orderRow('a1'), 'paid');
r = await call('/api/admin/deliveries/retry-failed', { method: 'POST', body: {} }); assert.equal(r.json.ok, true);
step('failed delivery keeps its reason and staff can retry it');

console.log('\nALL PASSED');
