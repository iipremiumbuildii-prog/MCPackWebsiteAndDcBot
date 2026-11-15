// HMAC-SHA256 request/response signing (DISCORD_CONTRACT.md "Bridge protocol").
// Headers both ways: X-SG-Time = unix ms, X-SG-Nonce = 16 hex, X-SG-Sig = hex HMAC-SHA256(secret, <string>).
//
// Scheme 2 (current) - the signed string names its direction and ties each reply to its request, so a signed
// message can never be reflected back as the other kind (security review #3):
//   request: `sgreq\n${time}\n${nonce}\n${body}`
//   reply:   `sgres\n${time}\n${nonce}\n${requestNonce}\n${body}`   (requestNonce = the request's X-SG-Nonce as sent)
// Scheme 1 (first link pack build, never deployed): `${time}\n${nonce}\n${body}` both ways. It is refused; it is
// only recognised so the owner gets a clear "install the current link pack" hint instead of "bad signature".
// The bot also records its own reply nonces as used, so a reply can never be replayed to it as a request.
import crypto from 'node:crypto';

export const SKEW_MS = 60_000;
export const HEADER_TIME = 'X-SG-Time';
export const HEADER_NONCE = 'X-SG-Nonce';
export const HEADER_SIG = 'X-SG-Sig';
export const REQUEST_TAG = 'sgreq';
export const REPLY_TAG = 'sgres';

const TIME_RE = /^\d{10,16}$/;
const NONCE_RE = /^[0-9a-fA-F]{16}$/;
const SIG_RE = /^[0-9a-fA-F]{64}$/;

const hmac = (secret, prefix, body) => crypto.createHmac('sha256', secret).update(prefix).update(body).digest('hex');

/** Scheme 1 (old): hex HMAC over `${time}\n${nonce}\n${body}` (body: string or Buffer, hashed as raw bytes). */
export function computeSignature(secret, time, nonce, body) {
  return hmac(secret, `${time}\n${nonce}\n`, body);
}

/** Scheme 2 request signature: `sgreq\n${time}\n${nonce}\n${body}`. */
export function requestSignature(secret, time, nonce, body) {
  return hmac(secret, `${REQUEST_TAG}\n${time}\n${nonce}\n`, body);
}

/** Scheme 2 reply signature: `sgres\n${time}\n${nonce}\n${requestNonce}\n${body}`. */
export function replySignature(secret, time, nonce, requestNonce, body) {
  return hmac(secret, `${REPLY_TAG}\n${time}\n${nonce}\n${requestNonce}\n`, body);
}

export function newNonce() {
  return crypto.randomBytes(8).toString('hex');
}

const headersFor = (time, nonce, sig) => ({ [HEADER_TIME]: String(time), [HEADER_NONCE]: nonce, [HEADER_SIG]: sig });

/** Headers for a signed REQUEST (what the link pack sends; the tests use it). scheme 1 = the old format. */
export function signRequest(secret, body, { time = Date.now(), nonce = newNonce(), scheme = 2 } = {}) {
  const t = String(time);
  return headersFor(t, nonce, scheme === 1 ? computeSignature(secret, t, nonce, body) : requestSignature(secret, t, nonce, body));
}

/** Headers for a signed REPLY to the request whose nonce was `requestNonce` (exactly as it arrived). */
export function signReply(secret, body, { time = Date.now(), nonce = newNonce(), requestNonce } = {}) {
  if (typeof requestNonce !== 'string' || !requestNonce) throw new TypeError('signReply needs the request nonce');
  const t = String(time);
  return headersFor(t, nonce, replySignature(secret, t, nonce, requestNonce, body));
}

function header(headers, name) {
  const v = headers[name.toLowerCase()] ?? headers[name];
  return Array.isArray(v) ? undefined : v; // a repeated header is malformed
}

/**
 * Cheap pre-check before the body is read: are the three headers there, well-formed and inside the clock
 * window? -> { ok: true, time, nonce, sig } or { ok: false, reason: 'headers' | 'skew', skewMs? }.
 */
export function readAuthHeaders(headers, { now = Date.now(), skewMs = SKEW_MS } = {}) {
  const time = header(headers, HEADER_TIME);
  const nonce = header(headers, HEADER_NONCE);
  const sig = header(headers, HEADER_SIG);
  if (typeof time !== 'string' || typeof nonce !== 'string' || typeof sig !== 'string') return { ok: false, reason: 'headers' };
  if (!TIME_RE.test(time) || !NONCE_RE.test(nonce) || !SIG_RE.test(sig)) return { ok: false, reason: 'headers' };
  const t = Number(time);
  if (Math.abs(now - t) > skewMs) return { ok: false, reason: 'skew', skewMs: now - t };
  return { ok: true, time, nonce, sig };
}

function sameHex(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/**
 * Check a request's scheme-2 signature against its raw body. Pure: the nonce replay check is the caller's.
 * Returns { ok: true, time, nonce (lower case), rawNonce (as sent) }
 *      or { ok: false, reason: 'headers' | 'skew' | 'signature' | 'old_scheme', skewMs? }
 * ('old_scheme' = right secret, but the old scheme-1 format: an outdated link pack).
 */
export function verifyRequest(headers, rawBody, { secret, now = Date.now(), skewMs = SKEW_MS }) {
  const h = readAuthHeaders(headers, { now, skewMs });
  if (!h.ok) return h;
  if (sameHex(requestSignature(secret, h.time, h.nonce, rawBody), h.sig)) {
    return { ok: true, time: Number(h.time), nonce: h.nonce.toLowerCase(), rawNonce: h.nonce };
  }
  if (sameHex(computeSignature(secret, h.time, h.nonce, rawBody), h.sig)) return { ok: false, reason: 'old_scheme' };
  return { ok: false, reason: 'signature' };
}

/** JSON with every char >= 0x7f escaped as \uXXXX, so the signed bytes are the same in any decoder. */
export function asciiJson(value) {
  return JSON.stringify(value).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
