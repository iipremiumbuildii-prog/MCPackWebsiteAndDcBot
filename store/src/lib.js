// Small dependency-free helpers: signed-cookie sessions, Stripe REST + webhook verification.
const enc = new TextEncoder();
const dec = new TextDecoder();

export const now = () => Math.floor(Date.now() / 1000);

/* ------------------------------ encoding ------------------------------ */
export function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64uEnc = (bytes) => bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uDec = (s) => b64ToBytes(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/* ------------------------------- crypto ------------------------------- */
async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
export async function sha256Hex(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))));
}
export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------- signed cookie session ----------------------- */
// Cookie value = base64url(JSON) + "." + base64url(HMAC). First key signs, all keys verify (rotation).
// "__Host-" makes browsers insist on Secure + Path=/ + no Domain (so a sibling subdomain can't plant a cookie).
// It needs HTTPS, so plain-http local dev (wrangler dev) keeps the old name.
const cookieName = (secure) => (secure ? '__Host-sg' : 'sg');
const MAX_AGE = 2 * 60 * 60;

export const sessionKeys = (env) => String(env.SESSION_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean);

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export async function loadSession(request, keys, secure = false) {
  const raw = readCookie(request, cookieName(secure));
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot < 1) return null;
  const payload = raw.slice(0, dot), sig = raw.slice(dot + 1);
  let ok = false;
  for (const k of keys) {
    if (safeEqual(sig, b64uEnc(await hmac(k, payload)))) { ok = true; break; }
  }
  if (!ok) return null;
  try {
    const data = JSON.parse(dec.decode(b64uDec(payload)));
    return data && data.exp > now() ? data : null;
  } catch { return null; }
}

export async function sessionCookie(data, keys, secure) {
  const flags = `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  const COOKIE = cookieName(secure);
  if (!data) return `${COOKIE}=; Max-Age=0; ${flags}`;
  const payload = b64uEnc(enc.encode(JSON.stringify({ ...data, exp: now() + MAX_AGE })));
  const sig = b64uEnc(await hmac(keys[0], payload));
  return `${COOKIE}=${payload}.${sig}; Max-Age=${MAX_AGE}; ${flags}`;
}

/* --------------------------------- Stripe -------------------------------- */
// Stripe's API takes form-encoded bodies with bracket notation for nesting.
export function encodeForm(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') encodeForm(item, `${key}[${i}]`, out);
        else out.push([`${key}[${i}]`, String(item)]);
      });
    } else if (typeof v === 'object') encodeForm(v, key, out);
    else out.push([key, String(v)]);
  }
  return out;
}

export async function createCheckoutSession(env, params, idempotencyKey) {
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': idempotencyKey,
    },
    body: new URLSearchParams(encodeForm(params)).toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${json?.error?.message || 'request failed'}`);
  return json;
}

// Verifies the "Stripe-Signature" header over the EXACT raw body, then returns the parsed event.
export async function verifyStripeEvent(rawBody, header, secret, toleranceSec = 300) {
  if (!header) throw new Error('missing signature');
  let t = null;
  const sigs = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=');
    if (k === 't') t = v;
    else if (k === 'v1' && v) sigs.push(v);
  }
  if (!t || !sigs.length) throw new Error('malformed signature header');
  const expected = toHex(await hmac(secret, `${t}.${rawBody}`));
  if (!sigs.some((s) => safeEqual(s, expected))) throw new Error('signature mismatch');
  if (Math.abs(now() - Number(t)) > toleranceSec) throw new Error('timestamp outside tolerance');
  return JSON.parse(rawBody);
}

/* ------------------------- Cloudflare Turnstile ------------------------- */
// Off (always passes) until the TURNSTILE_SECRET secret is set. Fails CLOSED if Cloudflare can't be reached.
export async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip && ip !== 'unknown') form.set('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: form, signal: AbortSignal.timeout(5000),
    });
    const out = await res.json();
    return out?.success === true;
  } catch { return false; }
}

/* --------------------- Cloudflare Access (admin login) -------------------- */
// Cloudflare Access sits in front of /api/admin/* and adds a signed JWT in "Cf-Access-Jwt-Assertion".
// We re-check that signature here (never trust the header's mere presence).
// -> null when Access is not configured, true / false when it is.
const TEAM_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.cloudflareaccess\.com$/;
let jwksCache = { team: '', at: 0, keys: [] };
async function accessKeys(team, force) {
  if (!force && jwksCache.team === team && Date.now() - jwksCache.at < 3_600_000) return jwksCache.keys;
  if (force && jwksCache.team === team && Date.now() - jwksCache.at < 60_000) return jwksCache.keys; // refetch at most 1/min
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('certs ' + res.status);
  const j = await res.json();
  jwksCache = { team, at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
  return jwksCache.keys;
}
/* --------------------------- admin password login -------------------------- */
// Password is checked against PBKDF2-SHA256 (ADMIN_PASSWORD_HASH), then a separate signed cookie
// carries the admin session. The password itself is never stored or sent to the browser.
const ADMIN_MAX_AGE = 8 * 60 * 60;
const adminCookieName = (secure) => (secure ? '__Host-sgadmin' : 'sgadmin');

export async function verifyAdminPassword(env, password) {
  const m = /^pbkdf2-sha256\$(\d{5,7})\$([A-Za-z0-9_-]{16,})\$([A-Za-z0-9_-]{32,})$/.exec(String(env.ADMIN_PASSWORD_HASH || ''));
  if (!m || typeof password !== 'string' || password.length < 1 || password.length > 200) return false;
  const iterations = Number(m[1]);
  if (!Number.isInteger(iterations) || iterations < 50_000 || iterations > 2_000_000) return false;
  const salt = b64uDec(m[2]);
  const expected = b64uDec(m[3]);
  try {
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, expected.length * 8));
    if (bits.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
    return diff === 0;
  } catch { return false; }
}

export async function adminCookie(keys, secure) {
  const payload = b64uEnc(enc.encode(JSON.stringify({ admin: true, exp: now() + ADMIN_MAX_AGE })));
  const sig = b64uEnc(await hmac(keys[0], `admin.${payload}`));
  const flags = `Max-Age=${ADMIN_MAX_AGE}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
  return `${adminCookieName(secure)}=${payload}.${sig}; ${flags}`;
}

export async function loadAdminSession(request, keys, secure = false) {
  const raw = readCookie(request, adminCookieName(secure));
  if (!raw) return false;
  const dot = raw.lastIndexOf('.');
  if (dot < 1) return false;
  const payload = raw.slice(0, dot), sig = raw.slice(dot + 1);
  let ok = false;
  for (const k of keys) {
    if (safeEqual(sig, b64uEnc(await hmac(k, `admin.${payload}`)))) { ok = true; break; }
  }
  if (!ok) return false;
  try {
    const data = JSON.parse(dec.decode(b64uDec(payload)));
    return !!data?.admin && data.exp > now();
  } catch { return false; }
}

export const clearAdminCookie = (secure) =>
  `${adminCookieName(secure)}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;

export async function verifyAccessJwt(env, request) {
  const team = String(env.ACCESS_TEAM_DOMAIN || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const aud = String(env.ACCESS_AUD || '').trim();
  if (!team || !aud) return null;
  if (!TEAM_RE.test(team)) return false;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const header = JSON.parse(dec.decode(b64uDec(parts[0])));
    const payload = JSON.parse(dec.decode(b64uDec(parts[1])));
    if (header.alg !== 'RS256' || !header.kid) return false;
    let jwk = (await accessKeys(team, false)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await accessKeys(team, true)).find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uDec(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return false;
    const audOk = Array.isArray(payload.aud) ? payload.aud.includes(aud) : payload.aud === aud;
    const t = now();
    if (!audOk || payload.iss !== `https://${team}` || !(payload.exp > t) || (payload.nbf && payload.nbf > t + 60)) return false;
    return true;
  } catch { return false; }
}
