// Redeem codes made with /generate (GENERATE_CODES_SPEC.md). The game owns the real code list and does the
// redeeming; this is the bot's own record of what staff made, so /codes can list, explain and revoke them and
// the log can say who redeemed what. Codes look like SG-XXXX-XXXX (alphabet without 0/O/1/I/L, crypto random).
//
// Record: { code, rewards, forPlayer, uses, usesLeft, expiresAt, note, by, byId, createdAt, cmdId,
//           status: 'pending' | 'active' | 'failed' | 'revoked', detail, revokedAt, revokedBy, revokeCmdId,
//           redemptions: [{ id, playerId, name, at }] }
// "used up" and "expired" are worked out from usesLeft / expiresAt (see stateOf), never stored.
import crypto from 'node:crypto';
import { REDEEM_CODE_RE } from '../bridge/protocol.js';

export const REDEEM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DAY = 24 * 60 * 60_000;
const KEEP_DONE_MS = 180 * DAY; // finished codes (used up, expired, revoked, failed) are forgotten after this
const MAX_RECORDS = 5000;
const MAX_REDEMPTIONS = 100;

/** Any way a person might type a code -> 'SG-XXXX-XXXX', or '' when it can't be one. */
export function normalizeRedeemCode(input) {
  let s = String(input ?? '').toUpperCase().replace(/[\s_-]/g, '');
  if (s.length === 10 && s.startsWith('SG')) s = s.slice(2);
  if (s.length !== 8) return '';
  const code = `SG-${s.slice(0, 4)}-${s.slice(4)}`;
  return REDEEM_CODE_RE.test(code) ? code : '';
}

/** 'SG-AB12-CD34' -> 'SG-AB12-****' (what the log channel shows). */
export function maskRedeemCode(code) {
  const c = String(code ?? '');
  return REDEEM_CODE_RE.test(c) ? `${c.slice(0, 8)}****` : 'SG-****-****';
}

function randomRedeemCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += REDEEM_ALPHABET[crypto.randomInt(REDEEM_ALPHABET.length)];
  return `SG-${s.slice(0, 4)}-${s.slice(4)}`;
}

/** 'active' | 'pending' | 'failed' | 'revoked' | 'used' | 'expired' for a record at time t. */
export function stateOf(rec, t = Date.now()) {
  if (!rec) return 'missing';
  if (rec.status === 'revoked' || rec.status === 'failed') return rec.status;
  if (rec.usesLeft <= 0) return 'used';
  if (rec.expiresAt <= t) return 'expired';
  return rec.status === 'active' ? 'active' : 'pending';
}

const OPEN_STATES = new Set(['active', 'pending']);

export function createRedeemCodes(file, { now }) {
  /** code -> record; insertion order = creation order. */
  const codes = new Map();
  for (const rec of file.load()?.codes ?? []) {
    if (rec && typeof rec.code === 'string' && REDEEM_CODE_RE.test(rec.code) && Array.isArray(rec.rewards)) codes.set(rec.code, rec);
  }
  file.serialize(() => ({ v: 1, codes: [...codes.values()] }));

  const copy = (rec) => (rec ? structuredClone(rec) : undefined);
  const find = (input) => codes.get(normalizeRedeemCode(input));

  function prune() {
    const t = now();
    const before = codes.size;
    for (const [code, rec] of codes) {
      if (OPEN_STATES.has(stateOf(rec, t))) continue;
      const since = Math.max(rec.updatedAt ?? 0, rec.expiresAt <= t ? rec.expiresAt : 0);
      if (t - since > KEEP_DONE_MS) codes.delete(code);
    }
    // Still too many: the oldest finished codes go first, then the oldest of all.
    for (const pass of ['done', 'any']) {
      for (const [code, rec] of codes) {
        if (codes.size < MAX_RECORDS) break;
        if (pass === 'done' && OPEN_STATES.has(stateOf(rec, t))) continue;
        codes.delete(code);
      }
    }
    if (codes.size !== before) file.touch();
    return codes.size !== before;
  }

  return {
    /**
     * Saves a new code. fields = { rewards, forPlayer?, uses, expiresAt, note?, by, byId? }. Returns the record
     * (with a fresh unique code). cmdId is filled in by attach() once the code.create command is queued.
     */
    create(fields) {
      prune();
      let code;
      do code = randomRedeemCode();
      while (codes.has(code));
      const t = now();
      const rec = {
        code,
        rewards: structuredClone(fields.rewards ?? []),
        forPlayer: fields.forPlayer ? { ...fields.forPlayer } : null,
        uses: fields.uses,
        usesLeft: fields.uses,
        expiresAt: fields.expiresAt,
        note: fields.note ?? '',
        by: String(fields.by ?? 'bot').slice(0, 64),
        byId: fields.byId ?? null,
        createdAt: t,
        updatedAt: t,
        cmdId: null,
        status: 'pending',
        detail: '',
        redemptions: [],
      };
      codes.set(code, rec);
      file.touch();
      return copy(rec);
    },
    /** Remembers which queued command carries the code to the game. */
    attach(code, cmdId) {
      const rec = find(code);
      if (!rec) return undefined;
      rec.cmdId = cmdId;
      file.touch();
      return copy(rec);
    },
    /** Forget a code that never left the bot (its command couldn't be queued). */
    discard(code) {
      const ok = codes.delete(normalizeRedeemCode(code));
      if (ok) file.touch();
      return ok;
    },
    get(input) {
      return copy(find(input));
    },
    byCmd(cmdId) {
      if (!cmdId) return undefined;
      for (const rec of codes.values()) if (rec.cmdId === cmdId || rec.revokeCmdId === cmdId) return copy(rec);
      return undefined;
    },
    /** Newest first. opts.open = only codes that can still be redeemed. */
    list({ open = false, limit = 25 } = {}) {
      const t = now();
      const out = [];
      for (const rec of [...codes.values()].reverse()) {
        if (out.length >= limit) break;
        if (open && !OPEN_STATES.has(stateOf(rec, t))) continue;
        out.push(copy(rec));
      }
      return out;
    },
    /** The game's cmd.result for code.create: ok -> active, failed -> failed (with the reason). Idempotent. */
    setCreateResult(code, ok, detail = '') {
      const rec = find(code);
      if (!rec || rec.status === 'revoked') return copy(rec);
      const status = ok ? 'active' : 'failed';
      if (rec.status === status && rec.detail === String(detail ?? '')) return copy(rec);
      rec.status = status;
      rec.detail = String(detail ?? '').slice(0, 500);
      rec.updatedAt = now();
      file.touch();
      return copy(rec);
    },
    /** Marks the code revoked on the bot (the code.revoke command tells the game). */
    revoke(code, { by, cmdId = null } = {}) {
      const rec = find(code);
      if (!rec) return undefined;
      rec.status = 'revoked';
      rec.revokedAt = now();
      rec.revokedBy = String(by ?? 'bot').slice(0, 64);
      rec.revokeCmdId = cmdId;
      rec.updatedAt = rec.revokedAt;
      file.touch();
      return copy(rec);
    },
    /**
     * A code.revoked event (an admin revoked it in game). Idempotent: a code already revoked (from Discord or
     * an earlier copy of the event) keeps its first revoker. -> { record, changed }
     */
    revokedInGame(code, by) {
      const rec = find(code);
      if (!rec) return { record: undefined, changed: false };
      if (rec.status === 'revoked') return { record: copy(rec), changed: false };
      rec.status = 'revoked';
      rec.revokedAt = now();
      rec.revokedBy = `in game: ${String(by ?? 'an admin')}`.slice(0, 64);
      rec.revokeCmdId = null;
      rec.updatedAt = rec.revokedAt;
      file.touch();
      return { record: copy(rec), changed: true };
    },
    /** Undo revoke() when the code.revoke command could not be queued (nothing reached the game). */
    unrevoke(code, status) {
      const rec = find(code);
      if (!rec || rec.status !== 'revoked') return copy(rec);
      rec.status = status === 'active' || status === 'failed' ? status : 'pending';
      delete rec.revokedAt;
      delete rec.revokedBy;
      rec.revokeCmdId = null;
      rec.updatedAt = now();
      file.touch();
      return copy(rec);
    },
    /**
     * A code.redeemed event. Deduplicated by event id, so the bridge and Discord may both apply it.
     * Returns { record, changed } (record undefined for a code the bot doesn't know).
     */
    applyRedeemed(ev) {
      const rec = find(ev?.code);
      if (!rec) return { record: undefined, changed: false };
      if (rec.redemptions.some((r) => r.id === ev.id)) return { record: copy(rec), changed: false };
      rec.redemptions.push({ id: String(ev.id), playerId: ev.playerId, name: ev.name, at: ev.at ?? now() });
      if (rec.redemptions.length > MAX_REDEMPTIONS) rec.redemptions.splice(0, rec.redemptions.length - MAX_REDEMPTIONS);
      if (Number.isInteger(ev.usesLeft)) rec.usesLeft = Math.min(rec.usesLeft, Math.max(0, ev.usesLeft));
      // The game only redeems a code it accepted, so a missed create result can't leave it "pending".
      if (rec.status === 'pending') rec.status = 'active';
      rec.updatedAt = now();
      file.touch();
      return { record: copy(rec), changed: true };
    },
    count: () => codes.size,
  };
}
