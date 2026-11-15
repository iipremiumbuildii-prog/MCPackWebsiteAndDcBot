// Pure-JS UTF-8, SHA-256 and HMAC-SHA256 for the Bedrock script runtime, which has no WebCrypto,
// no node:crypto and (not reliably) no TextEncoder. Checked against Node's crypto (RFC 4231 / NIST
// vectors plus randomised cross-checks) in link_pack/test/crypto.test.mjs.
//
// Everything works on Uint8Array; the string helpers encode as UTF-8 exactly like TextEncoder
// (a lone surrogate becomes U+FFFD) so both ends hash the same bytes.

const K = new Int32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const HEX = [];
for (let i = 0; i < 256; i++) HEX.push((i < 16 ? "0" : "") + i.toString(16));

/** UTF-8 bytes of a JS string (lone surrogates -> EF BF BD, same as TextEncoder). */
export function utf8Encode(str) {
    const s = String(str);
    const buf = new Uint8Array(s.length * 3);
    let p = 0;
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c < 0x80) {
            buf[p++] = c;
            continue;
        }
        if (c < 0x800) {
            buf[p++] = 0xc0 | (c >> 6);
            buf[p++] = 0x80 | (c & 63);
            continue;
        }
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            const d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) {
                const cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
                buf[p++] = 0xf0 | (cp >> 18);
                buf[p++] = 0x80 | ((cp >> 12) & 63);
                buf[p++] = 0x80 | ((cp >> 6) & 63);
                buf[p++] = 0x80 | (cp & 63);
                i++;
                continue;
            }
        }
        if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
        buf[p++] = 0xe0 | (c >> 12);
        buf[p++] = 0x80 | ((c >> 6) & 63);
        buf[p++] = 0x80 | (c & 63);
    }
    return buf.subarray(0, p);
}

function compress(H, W, bytes, off) {
    for (let t = 0; t < 16; t++) {
        const j = off + t * 4;
        W[t] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let t = 16; t < 64; t++) {
        const w15 = W[t - 15];
        const w2 = W[t - 2];
        const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
        const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
}

/** SHA-256 digest (32 bytes) of a Uint8Array. */
export function sha256(bytes) {
    const H = Int32Array.from(H0);
    const W = new Int32Array(64);
    const n = bytes.length;
    const full = n - (n % 64);
    for (let off = 0; off < full; off += 64) compress(H, W, bytes, off);
    const rem = n - full;
    const tail = new Uint8Array(rem < 56 ? 64 : 128);
    tail.set(bytes.subarray(full));
    tail[rem] = 0x80;
    const hi = Math.floor(n / 0x20000000);
    const lo = (n * 8) >>> 0;
    const at = tail.length - 8;
    tail[at] = hi >>> 24;
    tail[at + 1] = (hi >>> 16) & 255;
    tail[at + 2] = (hi >>> 8) & 255;
    tail[at + 3] = hi & 255;
    tail[at + 4] = lo >>> 24;
    tail[at + 5] = (lo >>> 16) & 255;
    tail[at + 6] = (lo >>> 8) & 255;
    tail[at + 7] = lo & 255;
    for (let off = 0; off < tail.length; off += 64) compress(H, W, tail, off);
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        out[i * 4] = H[i] >>> 24;
        out[i * 4 + 1] = (H[i] >>> 16) & 255;
        out[i * 4 + 2] = (H[i] >>> 8) & 255;
        out[i * 4 + 3] = H[i] & 255;
    }
    return out;
}

/** HMAC-SHA256 (RFC 2104) of Uint8Array key and message; returns 32 bytes. */
export function hmacSha256(key, msg) {
    const k = key.length > 64 ? sha256(key) : key;
    const inner = new Uint8Array(64 + msg.length);
    const outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) {
        const b = i < k.length ? k[i] : 0;
        inner[i] = b ^ 0x36;
        outer[i] = b ^ 0x5c;
    }
    inner.set(msg, 64);
    outer.set(sha256(inner), 64);
    return sha256(outer);
}

export function toHex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += HEX[bytes[i]];
    return s;
}

/** Lower-case hex HMAC-SHA256 of two strings (both UTF-8 encoded). */
export function hmacHex(key, msg) {
    const k = typeof key === "string" ? utf8Encode(key) : key;
    return toHex(hmacSha256(k, utf8Encode(msg)));
}

// The bridge signatures (DISCORD_CONTRACT.md). Each direction has its own label, and a reply also
// covers the nonce of the request it answers, so a signed message can never be reflected (our own
// request echoed back as a "reply", a bot reply replayed as a request) or moved onto another request.
export const REQUEST_LABEL = "sgreq";
export const REPLY_LABEL = "sgres";

/** Request (pack -> bot): hex HMAC(secret, `sgreq\n${time}\n${nonce}\n${body}`). */
export function signRequest(secret, time, nonce, body) {
    return hmacHex(secret, `${REQUEST_LABEL}\n${time}\n${nonce}\n${body}`);
}

/** Reply (bot -> pack): hex HMAC(secret, `sgres\n${time}\n${nonce}\n${requestNonce}\n${body}`). */
export function signReply(secret, time, nonce, requestNonce, body) {
    return hmacHex(secret, `${REPLY_LABEL}\n${time}\n${nonce}\n${requestNonce}\n${body}`);
}

/**
 * Constant-time comparison of a received hex signature against the expected one. Only the
 * length is allowed to short-circuit (it is not secret: every valid signature is 64 chars).
 */
export function safeEqualHex(expected, given) {
    if (typeof expected !== "string" || typeof given !== "string") return false;
    if (expected.length !== given.length || expected.length === 0) return false;
    const g = given.toLowerCase();
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ g.charCodeAt(i);
    return diff === 0;
}

/** n random hex chars from a [0,1) source (uniqueness only - nonces are not secrets). */
export function randomHex(n, random = Math.random) {
    let s = "";
    while (s.length < n) s += HEX[Math.floor(random() * 256) & 255];
    return s.slice(0, n);
}
