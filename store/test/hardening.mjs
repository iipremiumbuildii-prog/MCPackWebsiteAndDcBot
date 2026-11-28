// Security hardening tests: headers, CSRF origin check, Turnstile, Cloudflare Access admin login,
// __Host- cookie, name sanitising, limit clamps, size guards. Same SQLite-for-D1 setup as smoke.mjs.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, createSign } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const stmt = (q, p = []) => ({
  first: async () => sql.prepare(q).get(...p) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...p) }),
  run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } }),
});
const DB = { prepare: (q) => ({ ...stmt(q), bind: (...p) => stmt(q, p) }), batch: async (l) => { for (const s of l) await s.run(); } };

const TEAM = 'skygen.cloudflareaccess.com', AUD = 'aud123';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = (b) => Buffer.from(b).toString('base64url');
function accessJwt(over = {}, key = privateKey) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const pl = b64u(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, exp: Math.floor(Date.now() / 1000) + 600, ...over }));
  const sig = createSign('RSA-SHA256').update(`${h}.${pl}`).sign(key).toString('base64url');
  return `${h}.${pl}.${sig}`;
}

const sent = [];
let tsResult = true;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const ok = (b, s = 200) => new Response(b == null ? null : JSON.stringify(b), { status: s });
  if (url.endsWith('/cdn-cgi/access/certs')) return ok({ keys: [jwk] });
  if (url.includes('/turnstile/v0/siteverify')) { sent.push(String(init.body)); return ok({ success: tsResult }); }
  if (url.includes('/channels/12345678/messages')) { sent.push(JSON.parse(init.body).content); return ok({ id: 'm' }); }
  throw new Error('unexpected fetch ' + url);
};

const base = {
  DB, ASSETS: { fetch: async () => new Response('<html>site</html>', { headers: { 'Content-Type': 'text/html' } }) },
  BASE_URL: 'https://shop.example.dev', CURRENCY: 'usd', DISCORD_GUILD_ID: 'G1', DISCORD_BOT_TOKEN: 'bot',
  STRIPE_SECRET_KEY: 'sk', STRIPE_WEBHOOK_SECRET: 'wh', SESSION_KEYS: 'k1', PLUGIN_API_KEY: 'pluginkey',
};
let pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
async function call(env, path, { method = 'GET', body, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await worker.fetch(new Request('https://shop.example.dev' + path, {
    method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  }), env, ctx);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { /* not json */ }
  await Promise.all(pending.splice(0));
  return { res, json, text };
}
const step = (n) => console.log('ok -', n);
const quiet = console.warn; console.warn = () => {};

/* ---- headers ---- */
let r = await call(base, '/');
const hd = (n) => r.res.headers.get(n);
assert.equal(hd('x-frame-options'), 'DENY');
assert.match(hd('content-security-policy'), /frame-ancestors 'none'/);
assert.doesNotMatch(hd('content-security-policy'), /challenges\.cloudflare\.com/);
assert.equal(hd('x-content-type-options'), 'nosniff');
assert.match(hd('strict-transport-security'), /max-age=31536000/);
assert.ok(hd('permissions-policy'));
r = await call(base, '/api/me');
assert.equal(hd('cache-control'), 'no-store');
step('security headers (X-Frame-Options DENY, CSP none, HSTS 1y, no-store on API)');

/* ---- CSRF / origin ---- */
r = await call(base, '/auth/logout', { method: 'POST', body: {}, headers: { Origin: 'https://evil.example' } });
assert.equal(r.res.status, 403);
r = await call(base, '/auth/logout', { method: 'POST', body: {}, headers: { 'Sec-Fetch-Site': 'cross-site' } });
assert.equal(r.res.status, 403);
r = await call(base, '/auth/logout', { method: 'POST', body: {}, headers: { Origin: 'null' } });
assert.equal(r.res.status, 403);
r = await call(base, '/auth/logout', { method: 'POST', body: {}, headers: { Origin: 'https://shop.example.dev', 'Sec-Fetch-Site': 'same-origin' } });
assert.equal(r.res.status, 200);
assert.match(r.res.headers.get('set-cookie'), /^__Host-sg=; Max-Age=0; Path=\/; HttpOnly; SameSite=Lax; Secure/);
r = await call(base, '/api/plugin/friend-requests', { headers: { Origin: 'https://evil.example', Authorization: 'Bearer pluginkey' } });
assert.equal(r.res.status, 200); // server-to-server API is exempt (GET anyway); key still required
step('cross-site POSTs blocked, same-origin allowed, __Host- cookie flags');

/* ---- Turnstile ---- */
r = await call(base, '/api/config'); assert.equal(r.json.turnstileSiteKey, null);
r = await call(base, '/api/friend-request', { method: 'POST', body: { gamertag: 'Steve' } });
assert.equal(r.res.status, 200); // off => no token needed
const tsEnv = { ...base, TURNSTILE_SECRET: 'tsecret', TURNSTILE_SITEKEY: '0xSITE' };
r = await call(tsEnv, '/api/config'); assert.equal(r.json.turnstileSiteKey, '0xSITE');
r = await call(tsEnv, '/'); assert.match(r.res.headers.get('content-security-policy'), /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
assert.match(r.res.headers.get('content-security-policy'), /frame-src https:\/\/challenges\.cloudflare\.com/);
r = await call(tsEnv, '/api/friend-request', { method: 'POST', body: { gamertag: 'Alex' } });
assert.equal(r.res.status, 400); assert.equal(r.json.captcha, true);
tsResult = false;
r = await call(tsEnv, '/api/friend-request', { method: 'POST', body: { gamertag: 'Alex', turnstile: 'tok' } });
assert.equal(r.res.status, 400);
r = await call(tsEnv, '/api/verify', { method: 'POST', body: { discord: 'alice', turnstile: 'tok' } });
assert.equal(r.res.status, 400); assert.equal(r.json.captcha, true);
tsResult = true;
r = await call(tsEnv, '/api/friend-request', { method: 'POST', body: { gamertag: 'Alex', turnstile: 'tok' } });
assert.equal(r.res.status, 200);
assert.ok(sent.some((b) => b.includes('secret=tsecret') && b.includes('response=tok')));
step('Turnstile: off by default, required + verified when configured, CSP opened only then');

/* ---- Cloudflare Access on /api/admin ---- */
const adminEnv = { ...base, ADMIN_IPS: '1.2.3.4', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, DISCORD_ALERT_CHANNEL_ID: '12345678' };
const ip = { 'CF-Connecting-IP': '1.2.3.4' };
r = await call(adminEnv, '/api/admin/testers', { headers: ip });
assert.equal(r.res.status, 404); // right IP, no Access login
r = await call(adminEnv, '/api/admin/testers', { headers: { ...ip, 'Cf-Access-Jwt-Assertion': accessJwt({ aud: ['other'] }) } });
assert.equal(r.res.status, 404); // wrong audience
r = await call(adminEnv, '/api/admin/testers', { headers: { ...ip, 'Cf-Access-Jwt-Assertion': accessJwt({ exp: 1 }) } });
assert.equal(r.res.status, 404); // expired
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
r = await call(adminEnv, '/api/admin/testers', { headers: { ...ip, 'Cf-Access-Jwt-Assertion': accessJwt({}, other.privateKey) } });
assert.equal(r.res.status, 404); // forged signature
r = await call(adminEnv, '/api/admin/testers', { headers: { 'CF-Connecting-IP': '9.9.9.9', 'Cf-Access-Jwt-Assertion': accessJwt() } });
assert.equal(r.res.status, 404); // valid login but wrong IP
r = await call(adminEnv, '/api/admin/testers', { headers: { ...ip, 'Cf-Access-Jwt-Assertion': accessJwt() } });
assert.equal(r.res.status, 200);
r = await call(adminEnv, '/api/admin/codes/create', { method: 'POST', body: { kind: 'gift', amount: '25' }, headers: { ...ip, 'Cf-Access-Jwt-Assertion': accessJwt() } });
assert.equal(r.res.status, 200); assert.match(r.json.code, /^GIFT-/);
assert.ok(sent.some((m) => typeof m === 'string' && m.startsWith('[admin] gift card created: $25.00')), 'audit line sent');
assert.ok(!sent.some((m) => typeof m === 'string' && m.includes(r.json.code)), 'gift code itself never posted');
r = await call(adminEnv, '/api/admin/me', { headers: ip }); assert.equal(r.json.admin, true);
r = await call({ ...base, ADMIN_IPS: '1.2.3.4' }, '/api/admin/testers', { headers: ip }); assert.equal(r.res.status, 200); // IP-only mode still works
r = await call(base, '/api/admin/testers', { headers: ip }); assert.equal(r.res.status, 404); // nothing configured = nobody
step('admin needs IP + valid Cloudflare Access JWT (aud, exp, signature); audit alert without the gift code');

/* ---- plugin API input hardening ---- */
const auth = { Authorization: 'Bearer pluginkey' };
r = await call(base, '/api/plugin/link', { method: 'PUT', headers: auth, body: { discordId: '100000000000000009', playerId: 'p9', gamertag: 'Bob;op @a|`x`\n$HOME' } });
assert.equal(r.res.status, 200);
assert.equal(sql.prepare('SELECT mc_gamertag FROM links WHERE discord_id = ?').get('100000000000000009').mc_gamertag, 'Bobop axHOME');
r = await call(base, '/api/plugin/links', { method: 'PUT', headers: auth, body: { links: [{ discordId: '100000000000000009', playerId: 'p9', name: ';;;' }] } });
assert.equal(r.res.status, 200);
assert.equal(sql.prepare('SELECT mc_gamertag FROM links WHERE discord_id = ?').get('100000000000000009').mc_gamertag, 'Player p9');
r = await call(base, '/api/plugin/friend-requests?limit=-5', { headers: auth }); assert.equal(r.res.status, 200);
assert.ok(r.json.length <= 1, 'negative limit must not mean "no limit"');
r = await call(base, '/api/plugin/skin/00000000-0000-0000-0009-000000000009', { method: 'PUT', headers: { ...auth, 'Content-Length': String(500_000) }, raw: 'x' });
assert.equal(r.res.status, 413);
r = await call(base, '/api/friend-request', { method: 'POST', raw: 'x', headers: { 'Content-Type': 'application/json', 'Content-Length': '999999' } });
assert.equal(r.res.status, 413);
step('names sanitised (never block a sync), negative limit clamped, oversize bodies refused');

/* ---- friend request de-dupe is atomic ---- */
const results = await Promise.all(Array.from({ length: 8 }, (_, i) => call(base, '/api/friend-request', { method: 'POST', body: { gamertag: 'RaceGuy' }, headers: { 'CF-Connecting-IP': `10.0.0.${i + 1}` } })));
assert.equal(sql.prepare("SELECT COUNT(*) n FROM friend_requests WHERE gt_key = 'raceguy'").get().n, 1);
assert.equal(new Set(results.map((x) => x.json.id)).size, 1);
step('simultaneous friend requests for one gamertag queue exactly once');

/* ---- plugin key brute force is throttled ---- */
let last;
for (let i = 0; i < 35; i++) last = await call(base, '/api/plugin/deliveries', { headers: { Authorization: 'Bearer wrong' + i } });
assert.equal(last.res.status, 429);
step('wrong plugin keys get throttled (429)');

console.warn = quiet;
console.log('\nHARDENING TESTS PASSED');
