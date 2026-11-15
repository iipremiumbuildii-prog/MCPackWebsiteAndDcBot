// One-time link codes for /connect. 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L),
// valid 10 minutes, one active code per Discord user, rate limited per user. Restart-safe.
import crypto from 'node:crypto';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MIN_GAP_MS = 15_000; // between two /connect of the same user
export const CODE_MAX_PER_HOUR = 6;
const HOUR = 60 * 60_000;
const MAX_ACTIVE = 20_000;

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** Upper-case and strip spaces/dashes. Returns '' when the result cannot be a code. */
export function normalizeCode(input) {
  const code = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return CODE_RE.test(code) ? code : '';
}

export class RateLimitError extends Error {
  constructor(retryAfterMs) {
    super(`Too many codes - try again in ${Math.ceil(retryAfterMs / 1000)} s`);
    this.name = 'RateLimitError';
    this.code = 'RATE';
    this.retryAfterMs = retryAfterMs;
  }
}

function randomCode() {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

export function createCodes(file, { now }) {
  /** code -> { discordId, tag, createdAt, expiresAt } */
  const codes = new Map();
  /** discordId -> [createdAt...] within the last hour */
  const history = new Map();

  const loaded = file.load();
  for (const [code, rec] of Object.entries(loaded?.codes ?? {})) {
    if (CODE_RE.test(code) && rec && typeof rec.discordId === 'string' && Number.isFinite(rec.expiresAt)) codes.set(code, rec);
  }
  for (const [id, times] of Object.entries(loaded?.history ?? {})) {
    if (Array.isArray(times)) history.set(id, times.filter(Number.isFinite));
  }
  file.serialize(() => ({ v: 1, codes: Object.fromEntries(codes), history: Object.fromEntries(history) }));

  function prune() {
    const t = now();
    let changed = false;
    for (const [code, rec] of codes) {
      if (rec.expiresAt <= t) {
        codes.delete(code);
        changed = true;
      }
    }
    for (const [id, times] of history) {
      const keep = times.filter((x) => t - x < HOUR);
      if (keep.length !== times.length) {
        changed = true;
        if (keep.length) history.set(id, keep);
        else history.delete(id);
      }
    }
    if (changed) file.touch();
  }

  function findByUser(discordId) {
    for (const [code, rec] of codes) if (rec.discordId === discordId) return [code, rec];
    return undefined;
  }

  const view = (code, rec) => ({ code, discordId: rec.discordId, tag: rec.tag, createdAt: rec.createdAt, expiresAt: rec.expiresAt });

  return {
    /**
     * New code for `discordId` (replaces that user's previous code). opts.tag = the Discord tag to show in game.
     * Throws RateLimitError ({ code: 'RATE', retryAfterMs }) when the user asks too often.
     */
    create(discordId, opts = {}) {
      discordId = String(discordId ?? '');
      if (!/^\d{5,20}$/.test(discordId)) throw new TypeError('codes.create needs a Discord user id');
      prune();
      const t = now();
      const times = history.get(discordId) ?? [];
      const last = times.length ? Math.max(...times) : -Infinity;
      if (t - last < CODE_MIN_GAP_MS) throw new RateLimitError(CODE_MIN_GAP_MS - (t - last));
      if (times.length >= CODE_MAX_PER_HOUR) throw new RateLimitError(Math.min(...times) + HOUR - t);
      if (codes.size >= MAX_ACTIVE) throw new RateLimitError(60_000);

      const previous = findByUser(discordId);
      if (previous) codes.delete(previous[0]);
      let code;
      do code = randomCode();
      while (codes.has(code));
      codes.set(code, {
        discordId,
        tag: opts.tag == null ? '' : String(opts.tag).slice(0, 64),
        createdAt: t,
        expiresAt: t + CODE_TTL_MS,
      });
      history.set(discordId, [...times, t]);
      file.touch();
      return code;
    },
    /** Look without using it up. Returns { code, discordId, tag, createdAt, expiresAt } or undefined. */
    peek(input) {
      const code = normalizeCode(input);
      if (!code) return undefined;
      const rec = codes.get(code);
      if (!rec) return undefined;
      if (rec.expiresAt <= now()) {
        prune();
        return undefined;
      }
      return view(code, rec);
    },
    /** Use the code up. Returns the Discord user id, or undefined when wrong/expired. */
    consume(input) {
      const found = this.peek(input);
      if (!found) return undefined;
      codes.delete(found.code);
      file.touch();
      return found.discordId;
    },
    /** The user's current code (to show it again) or undefined. */
    active(discordId) {
      prune();
      const found = findByUser(String(discordId));
      return found ? view(found[0], found[1]) : undefined;
    },
    /** Throw the user's code away. Returns true if there was one. */
    revoke(discordId) {
      const found = findByUser(String(discordId));
      if (!found) return false;
      codes.delete(found[0]);
      file.touch();
      return true;
    },
  };
}
