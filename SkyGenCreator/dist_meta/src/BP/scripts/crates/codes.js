// crates/codes.js - codes that open a crate whose "opens with" is `code` or `key or code`.
//
// Codes belong to ONE crate: they are stored under its id and only ever looked up there, so a code
// made for crate A never opens crate B. They are case-insensitive (stored in capitals). A code has
// a total-use limit (0 = unlimited), an optional once-per-player rule and an optional expiry; a
// generated batch is single use.
//
// useCode() is the only way a code is spent, and it runs every check at the moment the player
// submits (redeem.js calls it after the form closes - the form may be minutes old):
//   lockout -> the code exists for THIS crate -> not expired / used up -> not already used by this
//   player -> the use is counted AND written to disk -> only then does the caller start the spin.
// Brute-force brake: 5 wrong codes in 10 minutes lock the player out of code entry until the
// oldest of those 5 is 10 minutes old. Only a code that does not exist (for this crate) counts; a
// real code that is used up or expired is not a guess.
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { duration } from "../core/util.js";
import { own } from "./store.js";

export const CODE_RE = /^[A-Z0-9_-]{3,24}$/;
export const WRONG_TRIES = 5;
export const WRONG_WINDOW_MS = 10 * 60 * 1000;
export const MAX_CODES = 500; // per crate
export const BATCH_MAX = 100;
export const PREFIX_MAX = 8;
const DAY_MS = 86400000;
const USED_KEY = "crateCodesUsed"; // per player: uids of once-per-player codes they have used
// No 0/O and no 1/I/L: a code read off a screen or a chat message is typed right the first time.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

// { next, crates: { <crate id>: [code] } }
// code = { u: uid, code: "VIP-7KQ2-M9XD", max (0 = unlimited), uses, created, by,
//          once?: true, expires?: ms, batch?: true }
const store = new Store("crateCodes", () => ({ next: 1, crates: {} }));
const wrong = new Map(); // player id -> times of wrong codes (memory only: a restart forgives)

let clock = () => Date.now();

/** Tests move time; the game uses Date.now. */
export function setCodeClock(fn) {
    clock = typeof fn === "function" ? fn : () => Date.now();
}

export function now() {
    return clock();
}

function data() {
    const d = store.data;
    d.next ??= 1;
    d.crates ??= {};
    return d;
}

export function normaliseCode(text) {
    return String(text ?? "").trim().toUpperCase();
}

export function listCodes(crateId) {
    const d = data();
    return own(d.crates, crateId) ? d.crates[crateId] : [];
}

export function findCode(crateId, text) {
    const want = normaliseCode(text);
    return listCodes(crateId).find((c) => c.code === want);
}

export function getCode(crateId, uid) {
    return listCodes(crateId).find((c) => c.u === uid);
}

export function codeStatus(c, t = now()) {
    if (c.expires && t >= c.expires) return "expired";
    if (c.max > 0 && c.uses >= c.max) return "used up";
    return "active";
}

function limitInt(n, hi) {
    const v = Math.floor(Number(n));
    return Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0;
}

/** `days` from now (fractions allowed: 0.5 = 12 hours); 0 or nonsense = never. */
export function expiryFrom(days, t = now()) {
    const d = Number(days);
    return Number.isFinite(d) && d > 0 ? t + Math.min(d, 3650) * DAY_MS : 0;
}

function add(crateId, fields) {
    const d = data();
    if (!own(d.crates, crateId)) d.crates[crateId] = [];
    const list = d.crates[crateId];
    const code = { u: `k${d.next++}`, uses: 0, created: now(), ...fields };
    if (!code.once) delete code.once;
    if (!code.expires) delete code.expires;
    list.push(code);
    return code;
}

/** An admin's own code. -> { ok: true, code } | { ok: false, error } */
export function createCode(crateId, text, { max = 0, once = false, days = 0, by = "" } = {}) {
    const code = normaliseCode(text);
    if (!CODE_RE.test(code)) return { ok: false, error: "A code is 3-24 letters, digits, - or _ (no spaces)." };
    if (findCode(crateId, code)) return { ok: false, error: `This crate already has the code ${code}.` };
    if (listCodes(crateId).length >= MAX_CODES) {
        return { ok: false, error: `A crate can have at most ${MAX_CODES} codes. Delete used ones first.` };
    }
    const made = add(crateId, { code, max: limitInt(max, 1e9), once: once === true, expires: expiryFrom(days), by: String(by).slice(0, 32) });
    store.flush();
    return { ok: true, code: made };
}

function randomBlock(n) {
    let s = "";
    for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    return s;
}

/** A batch prefix: capitals and digits only, at most PREFIX_MAX ("vip crate" -> "VIPCRATE"). */
export function cleanPrefix(text) {
    return normaliseCode(text).replace(/[^A-Z0-9]/g, "").slice(0, PREFIX_MAX);
}

/** `count` new single-use codes "<PREFIX>-XXXX-XXXX". -> { ok: true, codes: [text] } | { ok: false, error } */
export function generateCodes(crateId, count, { prefix = "", days = 0, by = "" } = {}) {
    const n = Math.floor(Number(count));
    if (!(n >= 1 && n <= BATCH_MAX)) return { ok: false, error: `Make 1 to ${BATCH_MAX} codes at a time.` };
    const room = MAX_CODES - listCodes(crateId).length;
    if (n > room) {
        return { ok: false, error: `This crate has room for ${Math.max(0, room)} more codes (at most ${MAX_CODES}). Delete used ones first.` };
    }
    const head = cleanPrefix(prefix);
    const expires = expiryFrom(days);
    const taken = new Set(listCodes(crateId).map((c) => c.code));
    const out = [];
    // 31^8 combinations: a clash is vanishingly rare, but never loop forever on one.
    for (let tries = 0; out.length < n && tries < n * 50; tries++) {
        const text = `${head ? `${head}-` : ""}${randomBlock(4)}-${randomBlock(4)}`;
        if (taken.has(text)) continue;
        taken.add(text);
        add(crateId, { code: text, max: 1, expires, by: String(by).slice(0, 32), batch: true });
        out.push(text);
    }
    store.flush();
    return { ok: true, codes: out };
}

export function deleteCode(crateId, uid) {
    const list = listCodes(crateId);
    const i = list.findIndex((c) => c.u === uid);
    if (i < 0) return false;
    list.splice(i, 1);
    store.flush();
    return true;
}

/** Delete every used-up and expired code of a crate; returns how many went. */
export function deleteDeadCodes(crateId) {
    const d = data();
    const list = listCodes(crateId);
    const t = now();
    const keep = list.filter((c) => codeStatus(c, t) === "active");
    const gone = list.length - keep.length;
    if (gone) {
        d.crates[crateId] = keep;
        store.flush();
    }
    return gone;
}

/** A deleted crate's codes go with it (a new crate could get the same id later). */
export function dropCrateCodes(crateId) {
    const d = data();
    if (!own(d.crates, crateId)) return;
    delete d.crates[crateId];
    store.flush();
}

// --- brute-force brake ---------------------------------------------------------------------------

function recentWrong(player, t) {
    const list = (wrong.get(player.id) ?? []).filter((at) => t - at < WRONG_WINDOW_MS);
    if (list.length) wrong.set(player.id, list);
    else wrong.delete(player.id);
    return list;
}

/** Milliseconds until this player may enter codes again (0 = not locked out). */
export function lockedFor(player, t = now()) {
    const list = recentWrong(player, t);
    if (list.length < WRONG_TRIES) return 0;
    return Math.max(0, list[list.length - WRONG_TRIES] + WRONG_WINDOW_MS - t);
}

export function lockText(ms) {
    return `Too many wrong codes. Try again in ${duration(Math.ceil(ms / 1000))}.`;
}

function strike(player, t) {
    const list = recentWrong(player, t);
    list.push(t);
    wrong.set(player.id, list);
    return WRONG_TRIES - list.length;
}

// --- spending a code -------------------------------------------------------------------------------

function usedList(player) {
    const v = getPlayerData(player, USED_KEY, []);
    return Array.isArray(v) ? v : [];
}

// Uids of deleted codes are dropped as we go, so the per-player list cannot grow forever.
function liveOnly(list) {
    const live = new Set();
    for (const codes of Object.values(data().crates)) for (const c of codes) live.add(c.u);
    return list.filter((u) => live.has(u));
}

/**
 * Check a typed code against ONE crate and, when it is good, count the use and write it to disk
 * before returning. -> { ok: true, uid } | { ok: false, error }
 */
export function useCode(player, crateId, text) {
    const t = now();
    const wait = lockedFor(player, t);
    if (wait > 0) return { ok: false, error: lockText(wait) };
    const typed = normaliseCode(text);
    if (!typed) return { ok: false, error: "Type a code first." };
    const code = CODE_RE.test(typed) ? findCode(crateId, typed) : undefined;
    if (!code) {
        const left = strike(player, t);
        return {
            ok: false,
            error: left > 0
                ? `That code does not work on this crate (${left} ${left === 1 ? "try" : "tries"} left).`
                : `That code does not work on this crate. ${lockText(lockedFor(player, t))}`,
        };
    }
    const status = codeStatus(code, t);
    if (status === "expired") return { ok: false, error: "That code has expired." };
    if (status === "used up") return { ok: false, error: code.max === 1 ? "That code has already been used." : "That code has been used up." };
    const used = usedList(player);
    if (code.once && used.includes(code.u)) return { ok: false, error: "You have already used that code." };
    code.uses++;
    if (code.once) setPlayerData(player, USED_KEY, [...liveOnly(used), code.u]);
    store.flush();
    return { ok: true, uid: code.u };
}

/** Give one use back (the reward it paid for could not be handed over). */
export function releaseUse(player, crateId, uid) {
    const code = getCode(crateId, uid);
    if (code) {
        code.uses = Math.max(0, code.uses - 1);
        store.flush();
    }
    const used = usedList(player);
    if (used.includes(uid)) setPlayerData(player, USED_KEY, used.filter((u) => u !== uid));
}
