// quests/redeem.js - admin-made redeem codes: case-insensitive text, a reward list, a total use
// limit, one use per player, an optional expiry, and a brute-force brake on guessing.
import { Store, getPlayerData, setPlayerData } from "../core/db.js";
import { duration } from "../core/util.js";
import { DAY_MS, MINUTE_MS, now } from "./clock.js";
import { payRewards } from "./pay.js";

export const CODE_PATTERN = /^[a-z0-9_-]{3,24}$/;
export const WRONG_TRIES = 5;
export const WRONG_WINDOW_MS = 10 * MINUTE_MS;
const USED_KEY = "redeemed"; // per player: ids of the codes they have used

// code = { id, code (lower case), rewards, max (0 = unlimited), uses, expires (ms, 0 = never), created }
const store = new Store("quests_codes", () => ({ next: 1, list: [] }));
const wrong = new Map(); // player.id -> timestamps of wrong guesses (memory only: a restart forgives)

export function normalizeCode(text) {
    return String(text ?? "").trim().toLowerCase();
}

export function listCodes() {
    return store.data.list;
}

export function getCode(id) {
    return listCodes().find((c) => c.id === id);
}

export function findCode(text) {
    const want = normalizeCode(text);
    return listCodes().find((c) => c.code === want);
}

function limit(n, hi) {
    const v = Math.floor(Number(n));
    return Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0;
}

export function expiryFrom(days, t = now()) {
    const d = limit(days, 3650);
    return d > 0 ? t + d * DAY_MS : 0;
}

export function createCode(text, { max = 0, days = 0, rewards = [] } = {}) {
    const code = normalizeCode(text);
    if (!CODE_PATTERN.test(code)) return { ok: false, error: "A code is 3-24 letters, digits, - or _ (no spaces)." };
    if (findCode(code)) return { ok: false, error: `The code ${code.toUpperCase()} already exists.` };
    const data = store.data;
    const made = { id: `c${data.next++}`, code, rewards, max: limit(max, 1e9), uses: 0, expires: expiryFrom(days), created: now() };
    data.list.push(made);
    store.save();
    return { ok: true, code: made };
}

// `days` counts from now; 0 = never expires.
export function setCodeLimits(id, { max, days }) {
    const c = getCode(id);
    if (!c) return false;
    c.max = limit(max, 1e9);
    c.expires = expiryFrom(days);
    store.save();
    return true;
}

export function setCodeRewards(id, list) {
    const c = getCode(id);
    if (!c) return;
    c.rewards = Array.isArray(list) ? list : [];
    store.save();
}

export function deleteCode(id) {
    const data = store.data;
    const before = data.list.length;
    data.list = data.list.filter((c) => c.id !== id);
    if (data.list.length !== before) store.save();
    return data.list.length !== before;
}

export function codeStatus(c, t = now()) {
    if (c.expires && t >= c.expires) return "expired";
    if (c.max > 0 && c.uses >= c.max) return "used up";
    return "active";
}

function recentWrong(player, t) {
    const list = (wrong.get(player.id) ?? []).filter((at) => t - at < WRONG_WINDOW_MS);
    if (list.length) wrong.set(player.id, list);
    else wrong.delete(player.id);
    return list;
}

// Milliseconds until this player may try again (0 = not locked out).
export function lockedFor(player, t = now()) {
    const list = recentWrong(player, t);
    if (list.length < WRONG_TRIES) return 0;
    return Math.max(0, list[list.length - WRONG_TRIES] + WRONG_WINDOW_MS - t);
}

function strike(player, t) {
    const list = recentWrong(player, t);
    list.push(t);
    wrong.set(player.id, list);
    return WRONG_TRIES - list.length;
}

export function hasRedeemed(player, codeId) {
    return getPlayerData(player, USED_KEY, []).includes(codeId);
}

// -> { ok: true, code } | { ok: false, error }
export function redeemCode(player, text) {
    const t = now();
    const wait = lockedFor(player, t);
    if (wait > 0) return { ok: false, error: `Too many wrong codes. Try again in ${duration(Math.ceil(wait / 1000))}.` };
    const typed = normalizeCode(text);
    const code = CODE_PATTERN.test(typed) ? findCode(typed) : undefined;
    // Only a code that does not exist counts as a guess; a real code that is expired or used up
    // is not something the player could have known.
    if (!code) {
        const left = strike(player, t);
        return { ok: false, error: left > 0 ? `That code does not exist (${left} ${left === 1 ? "try" : "tries"} left).` : "That code does not exist. Too many wrong codes - wait 10 minutes." };
    }
    const status = codeStatus(code, t);
    if (status === "expired") return { ok: false, error: "That code has expired." };
    if (status === "used up") return { ok: false, error: "That code has been used up." };
    const used = getPlayerData(player, USED_KEY, []);
    if (used.includes(code.id)) return { ok: false, error: "You already redeemed that code." };
    if (!code.rewards?.length) return { ok: false, error: "That code has no rewards yet - tell an admin." };
    // Recorded before anything is handed out. Ids of deleted codes are dropped as we go so the
    // list cannot grow forever.
    const live = new Set(listCodes().map((c) => c.id));
    setPlayerData(player, USED_KEY, [...used.filter((id) => live.has(id)), code.id]);
    code.uses++;
    store.save();
    payRewards(player, code.rewards);
    return { ok: true, code };
}
