// perkshop/perks.js - who owns which perk. Kept small and free of UI so other modules can import it
// (keepsInventory() is the cross-module question "does this death keep its items?").
//
// Ownership lives in the player's own dynamic property "sg:perks", a small JSON object:
//   { l: { haste: 2 },                        permanent level per perk
//     p: { keepinv: { l: 1, u: <ms> } },      timed pass: level and REAL-TIME end (Date.now() based,
//                                             so it also runs down while the player is offline, and a
//                                             restart - which resets system.currentTick - cannot
//                                             bring an expired pass back to life)
//     off: { magnet: 1 } }                    perks the player switched off
// Every change is written at once (setPlayerData), so a purchase is never lost to a crash.
import { world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { inDuel } from "../pvp/duels.js";
import { MAX_PASS_HOURS, perkCfg, perkDef, roman } from "./catalog.js";

const KEY = "perks";
const HOUR = 3600000;
const cache = new Map(); // player.id -> data (read on every mined block / hit, so parsed once)

// Tests replace the clock; everything that asks "has this pass run out" goes through now().
let clock = () => Date.now();

export function setPerkClock(fn) {
    clock = typeof fn === "function" ? fn : () => Date.now();
}

export function now() {
    return clock();
}

function clean(raw) {
    const d = { l: {}, p: {}, off: {} };
    if (!raw || typeof raw !== "object") return d;
    for (const [id, lvl] of Object.entries(raw.l ?? {})) {
        const def = perkDef(id);
        const n = Math.floor(Number(lvl));
        if (def && Number.isFinite(n) && n > 0) d.l[id] = Math.min(def.max, n);
    }
    for (const [id, pass] of Object.entries(raw.p ?? {})) {
        const def = perkDef(id);
        const lvl = Math.floor(Number(pass?.l));
        const until = Number(pass?.u);
        if (def && Number.isFinite(lvl) && lvl > 0 && Number.isFinite(until)) d.p[id] = { l: Math.min(def.max, lvl), u: until };
    }
    for (const id of Object.keys(raw.off ?? {})) if (perkDef(id)) d.off[id] = 1;
    return d;
}

function load(player) {
    let d = cache.get(player.id);
    if (!d) {
        d = clean(getPlayerData(player, KEY, undefined));
        cache.set(player.id, d);
    }
    return d;
}

function save(player, d) {
    cache.set(player.id, d);
    setPlayerData(player, KEY, d);
}

export function forgetPerkCache(playerId) {
    cache.delete(playerId);
}

/** /reset (perkshop/reset.js): no perks, no passes, nothing switched off. */
export function wipePerks(player) {
    cache.delete(player.id);
    setPlayerData(player, KEY, undefined);
}

world.afterEvents.playerLeave.subscribe((ev) => cache.delete(ev.playerId));

// --- reading ----------------------------------------------------------------------------------------

export function ownedLevel(player, id) {
    return load(player).l[id] ?? 0;
}

// The running pass, or undefined. An expired one is simply ignored here; expirePasses() tidies up.
export function activePass(player, id) {
    const pass = load(player).p[id];
    return pass && pass.u > now() ? pass : undefined;
}

export function passSecondsLeft(pass) {
    return pass ? Math.max(0, Math.ceil((pass.u - now()) / 1000)) : 0;
}

// The level the perk works at right now: the better of the permanent level and a running pass,
// 0 while the admin has the perk switched off for the whole server.
export function perkLevel(player, id) {
    const cfg = perkCfg(id);
    if (!cfg?.enabled) return 0;
    return Math.max(ownedLevel(player, id), activePass(player, id)?.l ?? 0);
}

export function isSwitchedOn(player, id) {
    return !load(player).off[id];
}

// What every feature asks: the level, or 0 when the player switched the perk off.
export function activeLevel(player, id) {
    try {
        if (!player?.isValid) return 0;
        return isSwitchedOn(player, id) ? perkLevel(player, id) : 0;
    } catch (e) {
        warnThrottled(`perkshop.level.${id}`, e);
        return 0;
    }
}

// A copy of everything the player has, for the admin screen and the shop.
export function perkSummary(player) {
    const d = load(player);
    return { l: { ...d.l }, p: JSON.parse(JSON.stringify(d.p)), off: { ...d.off } };
}

// --- writing ----------------------------------------------------------------------------------------

export function setOwnedLevel(player, id, level) {
    const def = perkDef(id);
    if (!def) return false;
    const d = load(player);
    const n = Math.max(0, Math.min(def.max, Math.floor(Number(level)) || 0));
    if (n > 0) d.l[id] = n;
    else delete d.l[id];
    save(player, d);
    return true;
}

// Raise to at least `level` (rewards). Returns false when the player already had that much.
export function grantLevel(player, id, level) {
    if (ownedLevel(player, id) >= level) return false;
    return setOwnedLevel(player, id, level);
}

// Add `hours` to a pass. A running pass of the SAME level is extended. A running pass of another
// level is refused unless `merge` (rewards and admins): then the better level is kept and the time is
// added on top. The total is capped at MAX_PASS_HOURS from now.
// -> { ok: true, until } | { ok: false, reason }
export function addPass(player, id, level, hours, merge = false) {
    const def = perkDef(id);
    if (!def) return { ok: false, reason: "There is no such perk." };
    const lvl = Math.max(1, Math.min(def.max, Math.floor(Number(level)) || 1));
    const h = Math.floor(Number(hours));
    if (!Number.isFinite(h) || h < 1) return { ok: false, reason: "A pass lasts at least one hour." };
    const d = load(player);
    const t = now();
    const cur = d.p[id] && d.p[id].u > t ? d.p[id] : undefined;
    if (cur && cur.l !== lvl && !merge) {
        return { ok: false, reason: `You already have a Level ${roman(cur.l)} pass running. Let it run out first.` };
    }
    const until = (cur ? cur.u : t) + h * HOUR;
    if (until - t > MAX_PASS_HOURS * HOUR) {
        return { ok: false, reason: `A pass can run for at most ${MAX_PASS_HOURS / 24} days at a time.` };
    }
    d.p[id] = { l: Math.max(lvl, cur?.l ?? 0), u: until };
    save(player, d);
    return { ok: true, until };
}

// A reward with `topUp` (the store packages, discord/donor_presets.js): like a merged addPass, but time
// that would run past MAX_PASS_HOURS is cut instead of the whole pass being refused - the pass is
// filled up to the cap, the better level kept. Never shortens a pass. -> { ok: true, until, cut }
// (cut: some of the hours did not fit) | { ok: false, reason }
export function topUpPass(player, id, level, hours) {
    const def = perkDef(id);
    if (!def) return { ok: false, reason: "There is no such perk." };
    const h = Math.floor(Number(hours));
    if (!Number.isFinite(h) || h < 1) return { ok: false, reason: "A pass lasts at least one hour." };
    const lvl = Math.max(1, Math.min(def.max, Math.floor(Number(level)) || 1));
    const d = load(player);
    const t = now();
    const cur = d.p[id] && d.p[id].u > t ? d.p[id] : undefined;
    const start = cur ? cur.u : t;
    const until = Math.max(start, Math.min(start + h * HOUR, t + MAX_PASS_HOURS * HOUR));
    d.p[id] = { l: Math.max(lvl, cur?.l ?? 0), u: until };
    save(player, d);
    return { ok: true, until, cut: until < start + h * HOUR };
}

// Admin: make the pass exactly this (replacing whatever ran), or remove it with hours <= 0.
export function setPass(player, id, level, hours) {
    const def = perkDef(id);
    if (!def) return false;
    const d = load(player);
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) delete d.p[id];
    else d.p[id] = { l: Math.max(1, Math.min(def.max, Math.floor(Number(level)) || 1)), u: now() + Math.min(MAX_PASS_HOURS, h) * HOUR };
    save(player, d);
    return true;
}

export function setSwitchedOn(player, id, on) {
    if (!perkDef(id)) return false;
    const d = load(player);
    if (on) delete d.off[id];
    else d.off[id] = 1;
    save(player, d);
    return true;
}

// Drop every pass that has run out and say which ones (the sweep tells the player).
export function expirePasses(player) {
    const d = load(player);
    const t = now();
    const gone = Object.keys(d.p).filter((id) => d.p[id].u <= t);
    if (!gone.length) return [];
    for (const id of gone) delete d.p[id];
    save(player, d);
    return gone;
}

// --- cross-module -----------------------------------------------------------------------------------

// Asked when a player dies (keepinv.js acts on it; graves, which also asked it, were removed),
// so any future death sweep must ask it too. Never true during a duel: the duel
// already hands the fighter's own gear back (pvp/inv.js). The anti combat-log drop happens on LEAVE,
// not on death, so it never reaches this at all.
export function keepsInventory(player) {
    try {
        if (!player || player.typeId !== "minecraft:player") return false;
        if (inDuel(player)) return false;
        return activeLevel(player, "keepinv") > 0;
    } catch (e) {
        warnThrottled("perkshop.keepsInventory", e);
        return false;
    }
}
