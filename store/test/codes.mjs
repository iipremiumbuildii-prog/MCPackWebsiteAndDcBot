// End-to-end smoke test: real worker code, SQLite standing in for D1, Stripe/Discord mocked.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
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
  PLUGIN_API_KEY: 'pluginkey', ADMIN_IPS: '9.9.9.9', ROLE_DONATOR_2: 'ROLE2', DISCORD_NOTIFY_CHANNEL_ID: '',
};

// ---- mocked outbound HTTP ----
const calls = [];
let sessN = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); calls.push({ url, init });
  const ok = (b, s = 200) => new Response(b == null ? null : JSON.stringify(b), { status: s });
  if (url.includes('/members/search')) return ok([{ nick: null, user: { id: '100000000000000001', username: 'alice', global_name: 'Alice' } }]);
  if (url.endsWith('/guilds/G1/members/100000000000000001')) return ok({ nick: null, user: { id: '100000000000000001', username: 'alice', global_name: 'Alice' } });
  if (url.includes('/guilds/G1/members/') && init.method === 'PUT') return ok(null, 204);
  if (url.includes('/guilds/G1/members/')) return ok({ code: 10007, message: 'Unknown Member' }, 404);
  if (url.endsWith('/users/@me/channels')) return ok({ id: 'DM1' });
  if (url.includes('/channels/DM1/messages')) return ok({ id: 'm' });
  if (url.endsWith('/v1/checkout/sessions')) return ok({ id: 'cs_' + (++sessN), url: 'https://checkout.stripe.com/pay/cs_' + sessN });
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

const ADMIN = { 'CF-Connecting-IP': '9.9.9.9' };
const code = (c) => sql.prepare('SELECT * FROM store_codes WHERE code = ?').get(c);
const lastForm = () => new URLSearchParams(calls.filter((c) => c.url.endsWith('/v1/checkout/sessions')).at(-1).init.body);
const lastOrder = () => sql.prepare('SELECT * FROM orders ORDER BY rowid DESC LIMIT 1').get();
const sessionEvent = (type, order, extra = {}) => JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: { id: 'cs_x', client_reference_id: order.id, currency: 'usd', ...extra } } });
const hook = (payload) => call('/webhook/stripe', { method: 'POST', raw: payload, headers: { 'Stripe-Signature': sign(payload) } });

// admin gate: only the admin IP can manage codes
let r = await call('/api/admin/codes/create', { method: 'POST', body: { kind: 'gift', amount: '20' }, headers: { 'CF-Connecting-IP': '1.2.3.4' } });
assert.equal(r.res.status, 404);
r = await call('/api/admin/codes/create', { method: 'POST', body: { kind: 'gift', amount: '20' } });
assert.equal(r.res.status, 404);
step('non-admins cannot create codes');

// create: gift card (the case that showed "Not found"), promo, validation
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'gift', code: '', creator: '', percentOff: '', amount: '20', maxUses: '' } });
assert.equal(r.res.status, 200); assert.match(r.json.code, /^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
const GIFT = r.json.code;
assert.equal(code(GIFT).balance_cents, 2000);
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'promo', code: 'test10', percentOff: '10', maxUses: '2' } });
assert.equal(r.json.code, 'TEST10');
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'promo', code: 'TEST10', percentOff: '10' } });
assert.equal(r.res.status, 409);
for (const bad of [{ kind: 'gift', amount: '0' }, { kind: 'gift', amount: 'abc' }, { kind: 'gift', amount: '99999' }, { kind: 'promo', code: 'X', percentOff: '10' },
  { kind: 'promo', code: 'GOOD1', percentOff: '0' }, { kind: 'promo', code: 'GOOD1', percentOff: '100' }, { kind: 'creator', code: 'GOOD1', percentOff: '10' }, { kind: 'nope' }]) {
  r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: bad });
  assert.equal(r.res.status, 400, JSON.stringify(bad));
}
r = await call('/api/admin/codes', { headers: ADMIN });
assert.equal(r.json.codes.length, 2);
step('admin creates gift card and promo code, bad input rejected');

// log in as a linked player
const uuid = '00000000-0000-0000-0009-000000000001';
await call('/api/plugin/link', { method: 'PUT', auth: 'pluginkey', body: { discordId: '100000000000000001', uuid, gamertag: 'AliceMC' } });
r = await call('/api/verify', { method: 'POST', body: { gamertag: 'alicemc', discord: '@Alice' } }); assert.equal(r.json.ok, true);
r = await call('/api/confirm', { method: 'POST', body: { uuid } }); assert.equal(r.json.ok, true);

// redeem
r = await call('/api/redeem', { method: 'POST', body: { code: 'NOPE-NOPE' } });
assert.equal(r.res.status, 400); assert.equal(r.json.codeProblem, true);
r = await call('/api/redeem', { method: 'POST', body: { code: GIFT.toLowerCase() } });
assert.equal(r.res.status, 200); assert.match(r.json.message, /\$20\.00/);
step('redeem: unknown code refused, gift card accepted (any case)');

// gift card covers a whole $9.99 order: free checkout, balance drops, webhook consumes
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-2', code: GIFT } });
assert.equal(r.res.status, 200);
let f = lastForm(); assert.equal(f.get('line_items[0][price_data][unit_amount]'), '0'); assert.equal(f.get('payment_intent_data[metadata][order_id]'), null);
let o = lastOrder(); assert.equal(o.amount_cents, 0);
assert.equal(code(GIFT).balance_cents, 1001);
r = await hook(sessionEvent('checkout.session.completed', o, { payment_status: 'no_payment_required', amount_total: 0 }));
assert.equal(r.json.received, true);
assert.equal(sql.prepare('SELECT status FROM orders WHERE id = ?').get(o.id).status, 'paid');
assert.equal(sql.prepare('SELECT status FROM store_code_orders WHERE order_id = ?').get(o.id).status, 'consumed');
step('gift card pays a whole order for $0 and is consumed on payment');

// the rest of the balance covers part of a $19.99 order; expiry gives it back exactly once
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-3', code: GIFT } });
f = lastForm(); assert.equal(f.get('line_items[0][price_data][unit_amount]'), '998');
o = lastOrder(); assert.equal(o.amount_cents, 998); assert.equal(code(GIFT).balance_cents, 0);
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: GIFT } });
assert.equal(r.res.status, 400); assert.equal(r.json.codeProblem, true);
const expired = sessionEvent('checkout.session.expired', o);
await hook(expired);
assert.equal(code(GIFT).balance_cents, 1001);
await hook(JSON.stringify({ ...JSON.parse(expired), id: 'evt_again' }));
assert.equal(code(GIFT).balance_cents, 1001, 'released only once');
step('partial gift use, empty card refused, expiry restores balance once');

// paying less than the real price never happens: wrong amount from Stripe is rejected and gives the code back
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-3', code: GIFT } });
o = lastOrder(); assert.equal(code(GIFT).balance_cents, 0);
await hook(sessionEvent('checkout.session.completed', o, { payment_status: 'paid', amount_total: 1 }));
assert.equal(sql.prepare('SELECT status FROM orders WHERE id = ?').get(o.id).status, 'failed');
assert.equal(code(GIFT).balance_cents, 1001);
step('amount mismatch fails the order and returns the gift balance');

// promo code: 10% off $4.99, max 2 uses, counted at checkout, returned on expiry
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: 'test10' } });
f = lastForm(); assert.equal(f.get('line_items[0][price_data][unit_amount]'), '450');
o = lastOrder(); assert.equal(o.amount_cents, 450); assert.equal(code('TEST10').uses, 1);
await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: 'TEST10' } });
assert.equal(code('TEST10').uses, 2);
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: 'TEST10' } });
assert.equal(r.res.status, 400);
await hook(sessionEvent('checkout.session.completed', o, { payment_status: 'paid', amount_total: 450, payment_intent: 'pi_9' }));
assert.equal(code('TEST10').revenue_cents, 450);
step('promo code: discount priced on the server, max uses enforced, revenue counted');

// gift card locked to a Discord user: only that person can redeem or spend it
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'gift', amount: '5', discordId: 'abc' } });
assert.equal(r.res.status, 400);
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'gift', amount: '5', discordId: '<@555555555555555555>' } });
assert.equal(r.res.status, 200);
const OTHER = r.json.code;
assert.equal(code(OTHER).locked_discord_id, '555555555555555555');
r = await call('/api/redeem', { method: 'POST', body: { code: OTHER } });
assert.equal(r.res.status, 400); assert.match(r.json.error, /different Discord account/);
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: OTHER } });
assert.equal(r.res.status, 400); assert.equal(code(OTHER).balance_cents, 500, 'balance untouched');
r = await call('/api/admin/codes/create', { method: 'POST', headers: ADMIN, body: { kind: 'gift', amount: '5', discordId: '100000000000000001' } });
const MINE = r.json.code;
r = await call('/api/redeem', { method: 'POST', body: { code: MINE } });
assert.equal(r.res.status, 200);
r = await call('/api/checkout', { method: 'POST', body: { packageId: 'donator-1', code: MINE } });
assert.equal(r.res.status, 200); assert.equal(code(MINE).balance_cents, 1, 'spent $4.99 of $5.00');
step('gift card locked to a Discord ID: other users refused, owner can use it');

// switched-off and deleted codes stop working
await call('/api/admin/codes/toggle', { method: 'POST', headers: ADMIN, body: { code: GIFT, active: false } });
r = await call('/api/redeem', { method: 'POST', body: { code: GIFT } }); assert.equal(r.res.status, 400);
await call('/api/admin/codes/toggle', { method: 'POST', headers: ADMIN, body: { code: GIFT, active: true } });
r = await call('/api/redeem', { method: 'POST', body: { code: GIFT } }); assert.equal(r.res.status, 200);
await call('/api/admin/codes/delete', { method: 'POST', headers: ADMIN, body: { code: GIFT } });
assert.equal(code(GIFT), undefined);
step('toggle and delete work');

// redeem is rate limited (code guessing)
let rl; for (let i = 0; i < 20; i++) rl = await call('/api/redeem', { method: 'POST', body: { code: 'GUESS-' + i + '-AAA' } });
assert.equal(rl.res.status, 429);
step('redeem rate limit kicks in');
console.log('\nCODES TESTS PASSED');
