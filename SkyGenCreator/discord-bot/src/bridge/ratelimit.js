// Per-IP protection for the bridge endpoint: a token bucket for unauthenticated requests and a "jail" for
// addresses that keep failing authentication. Memory is bounded; idle entries are dropped by sweep().
// A correctly signed request is never limited (the server checks the signature first), so a shared egress IP
// can't be used to lock the real Bedrock server out.
const MAX_KEYS = 10_000;

/** Loopback, RFC 1918, link-local and IPv6 ULA addresses (also IPv4-mapped IPv6). */
export function isPrivateAddress(ip) {
  let a = String(ip ?? '').trim().toLowerCase();
  if (a.startsWith('::ffff:') && a.includes('.')) a = a.slice(7);
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (v4) {
    const [p, q] = [Number(v4[1]), Number(v4[2])];
    return p === 127 || p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 169 && q === 254);
  }
  if (a === '::1') return true;
  return /^f[cd][0-9a-f]{0,2}:/.test(a) || /^fe[89ab][0-9a-f]?:/.test(a);
}

/**
 * The address the limits apply to. X-Forwarded-For is used only when trustProxy > 0 AND the direct peer is a
 * private/loopback address (the reverse proxy on this host or Docker network); a public peer that sends the
 * header is talking to the port directly, so its header is ignored.
 * -> { ip, ignoredHeader } (ignoredHeader: a public peer sent X-Forwarded-For while trustProxy is on).
 */
export function resolveClientIp(remote, xff, trustProxy) {
  const peer = remote || 'unknown';
  if (!trustProxy || !xff) return { ip: peer, ignoredHeader: false };
  if (!isPrivateAddress(peer)) return { ip: peer, ignoredHeader: true };
  const hops = String(xff).split(',').map((s) => s.trim()).filter(Boolean);
  return { ip: hops[hops.length - trustProxy] ?? hops[0] ?? peer, ignoredHeader: false };
}

/** Token bucket: `capacity` burst, refilled at `perSecond`. take(key) -> 0 when allowed, else ms to wait. */
export function createRateLimiter({ capacity = 60, perSecond = 2, now = Date.now } = {}) {
  const buckets = new Map();
  return {
    take(key) {
      const t = now();
      let b = buckets.get(key);
      if (!b) {
        if (buckets.size >= MAX_KEYS) this.sweep(true);
        b = { tokens: capacity, at: t };
        buckets.set(key, b);
      }
      b.tokens = Math.min(capacity, b.tokens + ((t - b.at) / 1000) * perSecond);
      b.at = t;
      if (b.tokens >= 1) {
        b.tokens -= 1;
        return 0;
      }
      return Math.ceil(((1 - b.tokens) / perSecond) * 1000);
    },
    /** Drop buckets that are full again (idle). force: drop the oldest half when the map is full. */
    sweep(force = false) {
      const t = now();
      for (const [k, b] of buckets) {
        if (b.tokens + ((t - b.at) / 1000) * perSecond >= capacity) buckets.delete(k);
      }
      if (force && buckets.size >= MAX_KEYS) {
        let n = Math.floor(buckets.size / 2);
        for (const k of buckets.keys()) {
          if (n-- <= 0) break;
          buckets.delete(k);
        }
      }
    },
    get size() {
      return buckets.size;
    },
  };
}

/**
 * Auth-failure jail: `maxFailures` within `windowMs` puts the key in jail for `jailMs`.
 * fail(key) -> { jailed, justJailed }; jailedFor(key) -> ms left (0 = free).
 */
export function createJail({ maxFailures = 10, windowMs = 10 * 60_000, jailMs = 5 * 60_000, now = Date.now } = {}) {
  const entries = new Map(); // key -> { fails: [times], until }
  return {
    jailedFor(key) {
      const e = entries.get(key);
      const left = e ? e.until - now() : 0;
      return left > 0 ? left : 0;
    },
    fail(key) {
      const t = now();
      let e = entries.get(key);
      if (!e) {
        if (entries.size >= MAX_KEYS) this.sweep();
        e = { fails: [], until: 0 };
        entries.set(key, e);
      }
      e.fails = e.fails.filter((x) => t - x < windowMs);
      e.fails.push(t);
      if (e.until > t) return { jailed: true, justJailed: false };
      if (e.fails.length >= maxFailures) {
        e.until = t + jailMs;
        e.fails = [];
        return { jailed: true, justJailed: true };
      }
      return { jailed: false, justJailed: false };
    },
    sweep() {
      const t = now();
      for (const [k, e] of entries) {
        if (e.until <= t && e.fails.every((x) => t - x >= windowMs)) entries.delete(k);
      }
      if (entries.size >= MAX_KEYS) entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
