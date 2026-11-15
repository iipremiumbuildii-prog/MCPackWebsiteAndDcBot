// The command queue (bot -> game). Every command gets a UUID and is re-sent until the game acks it; results
// reported by the game (done / queued for an offline player / delivered / failed) are tracked per command.
// Status flow:  pending -> sent -> acked -> queued -> delivered        (or done / failed)
//               pending|sent -> cancelled (staff) | expired (ttl) | failed (never acked after MAX_TRIES sends)
import crypto from 'node:crypto';
import { LIMITS, RESULT_STATUSES, cleanText, normalizeCommand } from '../bridge/protocol.js';

export const STATUSES = Object.freeze(['pending', 'sent', 'acked', 'queued', 'done', 'delivered', 'failed', 'cancelled', 'expired']);
const OPEN = new Set(['pending', 'sent']); // still has to reach the game
const LIVE = new Set(['pending', 'sent', 'acked', 'queued']); // list({ status: 'open' })
const RESULT_FINAL = new Set(['done', 'delivered', 'failed']);
const FINAL = new Set([...RESULT_FINAL, 'cancelled', 'expired']);
// Commands that must not arrive late: chat, the package refresh, and console/kick (a console command typed while
// the server was down must not run days later, maybe after that admin lost the role). Gives, bans and links
// never expire - they wait until the server is back.
export const DEFAULT_TTL_MS = Object.freeze({
  chat: 5 * 60_000,
  'packages.list': 5 * 60_000,
  console: 10 * 60_000,
  'mod.kick': 10 * 60_000,
  'inv.see': 2 * 60_000, // /invsee only waits ~20 s for the answer
});
export const MAX_TRIES = 100;
// Discord -> game chat: at most this many chat lines per sync, after every other command, and at most
// CHAT_BACKLOG unsent lines per server (the oldest is dropped), so a raid can't flood the game or delay gives.
export const CHAT_PER_SYNC = 8;
export const CHAT_BACKLOG = 40;
const DAY = 24 * 60 * 60_000;
const KEEP_FINAL_MS = 30 * DAY;
const KEEP_LIVE_MS = 90 * DAY;
const MAX_FINAL = 5000;
const MAX_LIVE = 20_000;
const HISTORY = 12;
const SERVER_RE = /^[A-Za-z0-9_-]{1,32}$/;

export function createQueue(file, { now, serverId = 'main' }) {
  /** id -> record; Map insertion order = creation order (oldest first). */
  const items = new Map();
  for (const rec of file.load()?.items ?? []) {
    if (rec && typeof rec.id === 'string' && rec.cmd && STATUSES.includes(rec.status)) items.set(rec.id, rec);
  }
  file.serialize(() => ({ v: 1, items: [...items.values()] }));

  const copy = (rec) => (rec ? structuredClone(rec) : undefined);

  function setStatus(rec, status, detail) {
    rec.status = status;
    rec.updatedAt = now();
    if (detail != null) rec.detail = cleanText(detail, 500);
    rec.history.push({ status, at: rec.updatedAt, ...(detail ? { detail: rec.detail } : {}) });
    if (rec.history.length > HISTORY) rec.history.splice(1, rec.history.length - HISTORY); // keep the first entry
  }

  function prune() {
    const t = now();
    let finals = 0;
    for (const rec of items.values()) if (FINAL.has(rec.status)) finals++;
    let changed = false;
    for (const [id, rec] of items) {
      const age = t - rec.updatedAt;
      const drop =
        (FINAL.has(rec.status) && (age > KEEP_FINAL_MS || finals > MAX_FINAL)) ||
        ((rec.status === 'acked' || rec.status === 'queued') && age > KEEP_LIVE_MS);
      if (drop) {
        if (FINAL.has(rec.status)) finals--;
        items.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  function matchesTarget(cmd, want) {
    if (want == null || want === '') return true;
    const t = cmd.target;
    if (typeof want === 'object') {
      if (want.playerId && (t?.playerId === want.playerId || cmd.playerId === want.playerId)) return true;
      return Boolean(want.name && t?.name?.toLowerCase() === String(want.name).toLowerCase());
    }
    const w = String(want).toLowerCase();
    return t?.name?.toLowerCase() === w || t?.playerId === want || cmd.playerId === want;
  }

  /** Keep at most `keep` unsent chat lines for `server`: the oldest extra ones expire. */
  function dropOldChat(server, keep) {
    const open = [];
    for (const rec of items.values()) if (rec.server === server && rec.cmd.type === 'chat' && OPEN.has(rec.status)) open.push(rec);
    for (const rec of open.slice(0, Math.max(0, open.length - keep))) setStatus(rec, 'expired', 'dropped: too many chat messages waiting');
  }

  prune();

  return {
    /**
     * Validate and queue a command; returns it with id/at. opts.server (default: this store's server id),
     * opts.ttlMs (default: 5 min for chat and packages.list, otherwise never expires).
     * Throws ProtocolError (err.code === 'INVALID') for a bad command.
     */
    enqueue(input, opts = {}) {
      const t = now();
      const cmd = normalizeCommand(input, { id: crypto.randomUUID(), at: t });
      const server = opts.server ?? serverId;
      if (!SERVER_RE.test(server)) throw new TypeError('server id must be 1-32 letters, digits, _ or -');
      let live = 0;
      for (const rec of items.values()) if (LIVE.has(rec.status)) live++;
      if (live >= MAX_LIVE) throw new RangeError('the command queue is full - is the Minecraft server connected?');
      const ttl = opts.ttlMs ?? DEFAULT_TTL_MS[cmd.type] ?? null;
      if (cmd.type === 'chat') dropOldChat(server, CHAT_BACKLOG - 1);
      items.set(cmd.id, {
        id: cmd.id,
        server,
        status: 'pending',
        cmd,
        createdAt: t,
        updatedAt: t,
        expiresAt: ttl ? t + ttl : null,
        sentAt: null,
        tries: 0,
        ackedAt: null,
        detail: '',
        history: [{ status: 'pending', at: t }],
      });
      prune();
      file.touch();
      return structuredClone(cmd);
    },

    /**
     * Commands of `server` that still have to reach the game, at most `max`: every other command first (oldest
     * first), then up to CHAT_PER_SYNC chat lines (oldest first).
     * opts.resendMs: skip commands already sent less than this long ago (the ack may be on its way).
     */
    pending(server, max = LIMITS.commandsPerSync, opts = {}) {
      const t = now();
      const out = [];
      const chat = [];
      for (const rec of items.values()) {
        if (out.length >= max) break;
        if (rec.server !== server || !OPEN.has(rec.status)) continue;
        if ((rec.expiresAt != null && rec.expiresAt <= t) || rec.tries >= MAX_TRIES) continue;
        if (opts.resendMs && rec.status === 'sent' && t - rec.sentAt < opts.resendMs) continue;
        if (rec.cmd.type === 'chat') {
          if (chat.length < CHAT_PER_SYNC) chat.push(rec);
        } else out.push(structuredClone(rec.cmd));
      }
      for (const rec of chat.slice(0, Math.max(0, max - out.length))) out.push(structuredClone(rec.cmd));
      return out;
    },

    /** The bridge put these commands in a response. */
    markSent(ids) {
      const t = now();
      let n = 0;
      for (const id of ids) {
        const rec = items.get(id);
        if (!rec || !OPEN.has(rec.status)) continue;
        if (rec.status === 'pending') setStatus(rec, 'sent');
        rec.sentAt = t;
        rec.tries += 1;
        n++;
      }
      if (n) file.touch();
      return n;
    },

    /** The game confirmed it received these commands. Unknown ids are ignored. Returns how many changed. */
    ack(ids) {
      const t = now();
      let n = 0;
      for (const id of ids ?? []) {
        const rec = items.get(String(id));
        if (!rec || rec.ackedAt) continue;
        if (OPEN.has(rec.status)) {
          rec.ackedAt = t;
          setStatus(rec, 'acked');
          n++;
        } else if ((rec.status === 'cancelled' || rec.status === 'expired') && rec.sentAt) {
          rec.ackedAt = t;
          setStatus(rec, 'acked', `the server received it although it was ${rec.status}`);
          n++;
        }
      }
      if (n) file.touch();
      return n;
    },

    /**
     * Record a result reported by the game (status: done | queued | delivered | failed). A final result is
     * never overwritten (duplicates/out-of-order events are harmless). Returns the record or undefined.
     */
    markResult(cmdId, status, detail = '') {
      if (!RESULT_STATUSES.includes(status)) throw new TypeError(`result status must be one of ${RESULT_STATUSES.join(', ')}`);
      const rec = items.get(String(cmdId));
      if (!rec) return undefined;
      if (RESULT_FINAL.has(rec.status) || (rec.status === 'queued' && status === 'queued')) return copy(rec);
      if (!rec.ackedAt) rec.ackedAt = now();
      setStatus(rec, status, String(detail ?? ''));
      file.touch();
      return copy(rec);
    },

    get(id) {
      return copy(items.get(String(id)));
    },

    /**
     * Newest first. status: one status, a list, or 'open' (pending/sent/acked/queued). target: MC name or
     * playerId (or { playerId, name }). Also type, server, limit (default 25, max 500).
     */
    list({ status, target, type, server, limit = 25 } = {}) {
      let wanted = null;
      if (status === 'open') wanted = LIVE;
      else if (Array.isArray(status)) wanted = new Set(status);
      else if (status) wanted = new Set([status]);
      const cap = Math.max(1, Math.min(500, Number(limit) || 25));
      const out = [];
      const all = [...items.values()];
      for (let i = all.length - 1; i >= 0 && out.length < cap; i--) {
        const rec = all[i];
        if (wanted && !wanted.has(rec.status)) continue;
        if (type && rec.cmd.type !== type) continue;
        if (server && rec.server !== server) continue;
        if (!matchesTarget(rec.cmd, target)) continue;
        out.push(copy(rec));
      }
      return out;
    },

    /**
     * Stop sending a command that has not reached the game yet. Returns
     * { ok: true, wasSent, record } or { ok: false, reason: 'not_found' | 'too_late', record? }.
     * wasSent = it was already in a response, so the game might have it anyway (its result will still show up).
     */
    cancel(id) {
      const rec = items.get(String(id));
      if (!rec) return { ok: false, reason: 'not_found' };
      if (!OPEN.has(rec.status)) return { ok: false, reason: 'too_late', record: copy(rec) };
      const wasSent = rec.status === 'sent';
      setStatus(rec, 'cancelled', wasSent ? 'cancelled after it was sent - the server may still apply it' : 'cancelled before it was sent');
      file.touch();
      return { ok: true, wasSent, record: copy(rec) };
    },

    /** Expire commands past their ttl and fail ones never acked after MAX_TRIES sends. Returns changed records. */
    sweep() {
      const t = now();
      const changed = [];
      for (const rec of items.values()) {
        if (!OPEN.has(rec.status)) continue;
        if (rec.expiresAt != null && rec.expiresAt <= t) setStatus(rec, 'expired', 'expired before the server picked it up');
        else if (rec.tries >= MAX_TRIES) setStatus(rec, 'failed', `the server never confirmed this command (sent ${rec.tries} times)`);
        else continue;
        changed.push(copy(rec));
      }
      if (prune() || changed.length) file.touch();
      return changed;
    },

    /** Count of commands per status (optionally for one server). */
    stats(server) {
      const out = Object.fromEntries(STATUSES.map((s) => [s, 0]));
      for (const rec of items.values()) if (!server || rec.server === server) out[rec.status]++;
      return out;
    },
  };
}
