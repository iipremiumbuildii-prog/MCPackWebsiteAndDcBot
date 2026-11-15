// classes/state.js - who is in which class, and everything a class remembers about its player
// (CLASSES_CONTRACT.md "CORE's exported API"). ABILITIES and QUESTS import from here; nothing here
// touches the world at module top level.
//
// Storage: one player dynamic property, core/db.js getPlayerData(player, "cls"):
//   { cur: "<class id>" | undefined,
//     classes: { "<id>": { xp, unlocked: { ability2, weapon, passive, title }, freeWill?, progress, joined, gear?: [item ids given] } } }
// Every class a player has ever sworn to keeps its entry, so switching away and back later resumes
// the old level, unlocks and quest bag. The parsed record is cached per player; getClassState()'s
// `progress` is that cached bag itself (live: QUESTS may change it in place, saveProgress persists).
//
// Unlock ladder: join -> active #1 + stats; "ability2" -> active #2; "weapon" (+ "passive");
// "title" = max rank. Level 1..30: level = 1 + floor(sqrt(xp / 100)), capped at 30.
import { getPlayerData, setPlayerData } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { info, ok, sound } from "../core/ui.js";
import { CLASSES, classById } from "./data.js";

const KEY = "cls";
export const UNLOCKS = ["ability2", "weapon", "passive", "title"];
export const MAX_LEVEL = 30;
const MAX_XP = 1e9;

const cache = new Map(); // player.id -> record
const changeListeners = [];
const eventListeners = [];

// --- levels ---------------------------------------------------------------------------------------

export function classLevel(xp) {
    const n = Number.isFinite(xp) && xp > 0 ? xp : 0;
    return Math.min(MAX_LEVEL, 1 + Math.floor(Math.sqrt(n / 100)));
}

/** The class XP at which `level` starts (level 1 = 0, level 2 = 100, level 3 = 400 ...). */
export function xpForLevel(level) {
    const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
    return 100 * (l - 1) * (l - 1);
}

// --- the stored record ----------------------------------------------------------------------------

function freshEntry() {
    return { xp: 0, unlocked: { ability2: false, weapon: false, passive: false, title: false }, progress: {}, joined: Date.now() };
}

function normalize(raw) {
    const rec = raw && typeof raw === "object" ? raw : {};
    if (!rec.classes || typeof rec.classes !== "object") rec.classes = {};
    for (const e of Object.values(rec.classes)) {
        if (!Number.isFinite(e.xp)) e.xp = 0;
        e.unlocked = { ...freshEntry().unlocked, ...(e.unlocked ?? {}) };
        if (!e.progress || typeof e.progress !== "object") e.progress = {};
    }
    return rec;
}

function record(player) {
    let rec = cache.get(player.id);
    if (!rec) {
        rec = normalize(getPlayerData(player, KEY, undefined));
        cache.set(player.id, rec);
    }
    return rec;
}

function write(player) {
    const rec = record(player);
    try {
        setPlayerData(player, KEY, rec);
    } catch (e) {
        warnThrottled("classes.save", e); // e.g. the player left this tick; the cache still holds it
    }
}

function entry(rec, id) {
    if (!rec.classes[id]) rec.classes[id] = freshEntry();
    return rec.classes[id];
}

/** Drop the cached record (the player left; the next read parses it again). */
export function forgetPlayer(playerId) {
    cache.delete(playerId);
}

/** Every class id this player has an entry for (joined at some point), current one included. */
export function knownClasses(player) {
    return Object.keys(record(player).classes).filter((id) => classById(id));
}

// --- contract API ---------------------------------------------------------------------------------

export function getClassId(player) {
    const id = record(player).cur;
    return id && classById(id) ? id : undefined; // a class removed from data.js reads as classless
}

/**
 * The CURRENT class's state, or undefined for a classless player.
 * { id, xp, level, unlocked: { ability2, weapon, passive, title }, freeWill?: { actives, passive }, progress }
 */
export function getClassState(player) {
    const id = getClassId(player);
    if (!id) return undefined;
    return stateOf(player, id);
}

/** The same shape for any class the player has an entry for (the menu shows old classes too). */
export function stateOf(player, id) {
    const e = entry(record(player), id);
    const fw = classById(id)?.freeWill && e.freeWill ? { actives: [...(e.freeWill.actives ?? [])], passive: e.freeWill.passive } : undefined;
    return { id, xp: e.xp, level: classLevel(e.xp), unlocked: { ...e.unlocked }, freeWill: fw, progress: e.progress };
}

/** Add class XP to the current class. Returns the new level, or undefined (classless / bad amount). */
export function addClassXp(player, n) {
    const id = getClassId(player);
    if (!id || typeof n !== "number" || !Number.isFinite(n) || n <= 0) return undefined;
    const e = entry(record(player), id);
    const before = classLevel(e.xp);
    e.xp = Math.min(MAX_XP, Math.round(e.xp + n));
    write(player);
    const after = classLevel(e.xp);
    if (after > before) {
        const c = classById(id);
        ok(player, `${c.color}${c.name}§a reached class level §f${after}§a!`);
        sound(player, "random.levelup");
        emitClassEvent(player, "level", { id, level: after });
    }
    return after;
}

const UNLOCK_TEXT = {
    ability2: (c) => `your second ability: §f${c.abilities.filter((a) => a.kind === "active")[1]?.name ?? "?"}`,
    weapon: (c) => `your class weapon, ${c.weapon?.name ?? "?"}§r§a (My Class gives it again if you lose it)`,
    passive: (c) => `your passive: §f${c.abilities.find((a) => a.kind === "passive")?.name ?? "?"}`,
    title: (c) => `the title ${c.color}${c.title}§r§a - it now shows in chat and over your head`,
};

/** Unlock a rung of the ladder for the current class. True when it was newly unlocked. */
export function unlock(player, what) {
    const id = getClassId(player);
    if (!id || !UNLOCKS.includes(what)) return false;
    const e = entry(record(player), id);
    if (e.unlocked[what]) return false;
    e.unlocked[what] = true;
    write(player);
    const c = classById(id);
    ok(player, `${c.color}${c.name}§a unlocked ${UNLOCK_TEXT[what](c)}`);
    emitClassEvent(player, "unlock", { id, what });
    return true;
}

/** Persist QUESTS' bag for the current class. False for a classless player or a non-object bag. */
export function saveProgress(player, progress) {
    const id = getClassId(player);
    if (!id || !progress || typeof progress !== "object") return false;
    entry(record(player), id).progress = progress;
    write(player);
    return true;
}

/** The gear item ids (data.js `gear`, classes/gear.js) the current class has handed over. [] when classless. */
export function classGear(player) {
    const id = getClassId(player);
    const g = id ? record(player).classes[id]?.gear : undefined;
    return Array.isArray(g) ? [...g] : [];
}

/** Remember gear pieces as handed over for the current class. False for a classless player. */
export function addClassGear(player, ids) {
    const id = getClassId(player);
    if (!id || !Array.isArray(ids) || !ids.length) return false;
    const e = entry(record(player), id);
    e.gear = [...new Set([...(Array.isArray(e.gear) ? e.gear : []), ...ids])];
    write(player);
    return true;
}

/** fn(player, oldId, newId) - after the change: getClassId(player) is already newId (undefined = classless). */
export function onClassChange(fn) {
    if (typeof fn === "function") changeListeners.push(fn);
}

function fireChange(player, oldId, newId) {
    for (const fn of changeListeners) {
        try {
            fn(player, oldId, newId);
        } catch (e) {
            warnThrottled("classes.onClassChange", e);
        }
    }
}

/** fn(player, type, data). Types: "ability" (ABILITIES), "visit_shrine" { id }, "unlock" { id, what }, "level" { id, level }. */
export function onClassEvent(fn) {
    if (typeof fn === "function") eventListeners.push(fn);
}

export function emitClassEvent(player, type, data) {
    for (const fn of eventListeners) {
        try {
            fn(player, type, data);
        } catch (e) {
            warnThrottled(`classes.event.${type}`, e);
        }
    }
}

// --- abilities: signature, Free Will ------------------------------------------------------------------

let abilityIndex;

function index() {
    if (!abilityIndex) {
        abilityIndex = new Map();
        for (const c of CLASSES) for (const a of c.abilities ?? []) if (!abilityIndex.has(a.id)) abilityIndex.set(a.id, { def: a, classId: c.id });
    }
    return abilityIndex;
}

export function abilityById(id) {
    return index().get(id)?.def;
}

/** The class an ability belongs to (for "Bulwark (Warden)" labels). */
export function abilityClass(id) {
    return classById(index().get(id)?.classId);
}

/** Every class's abilities split by kind - what a Free Will build picks from. */
export function abilityPool() {
    const all = [...index().values()].map((v) => v.def);
    return { actives: all.filter((a) => a.kind === "active"), passives: all.filter((a) => a.kind === "passive") };
}

function signature(id) {
    const abilities = classById(id)?.abilities ?? [];
    return { actives: abilities.filter((a) => a.kind === "active"), passive: abilities.find((a) => a.kind === "passive") };
}

/** The 1-2 active ability defs the player may use now (Free Will aware). [] when classless. */
export function activeAbilities(player) {
    const st = getClassState(player);
    if (!st) return [];
    const own = signature(st.id).actives;
    const slots = st.unlocked.ability2 ? 2 : 1;
    const picks = [];
    for (let i = 0; i < slots; i++) {
        const chosen = abilityById(st.freeWill?.actives?.[i]);
        const def = chosen?.kind === "active" && !picks.includes(chosen) ? chosen : own.find((a) => !picks.includes(a) && !(st.freeWill?.actives ?? []).includes(a.id)) ?? own.find((a) => !picks.includes(a));
        if (def) picks.push(def);
    }
    return picks;
}

/** The passive def once "passive" is unlocked (Free Will aware), else undefined. */
export function passiveAbility(player) {
    const st = getClassState(player);
    if (!st?.unlocked.passive) return undefined;
    const chosen = abilityById(st.freeWill?.passive);
    return chosen?.kind === "passive" ? chosen : signature(st.id).passive;
}

/**
 * Save a Free Will build for the current (paid, freeWill) class. build = { actives: [id, id?], passive?: id }.
 * Slot 2 needs "ability2", the passive slot needs "passive". Returns { ok } or { ok: false, error }.
 */
export function setFreeWill(player, build) {
    const st = getClassState(player);
    if (!st) return { ok: false, error: "You are not in a class." };
    if (!classById(st.id).freeWill) return { ok: false, error: "Only Free Will classes choose their own abilities." };
    const actives = (build?.actives ?? []).filter(Boolean);
    if (!actives.length) return { ok: false, error: "Pick at least one active ability." };
    if (actives.length > 2) return { ok: false, error: "A build has two active slots." };
    if (actives.length === 2 && !st.unlocked.ability2) return { ok: false, error: "Your second slot unlocks when Act I is done." };
    if (actives.length === 2 && actives[0] === actives[1]) return { ok: false, error: "Pick two different abilities." };
    for (const a of actives) if (abilityById(a)?.kind !== "active") return { ok: false, error: `"${a}" is not an active ability.` };
    const passive = build?.passive || undefined;
    if (passive && !st.unlocked.passive) return { ok: false, error: "Your passive slot unlocks when Act II is done." };
    if (passive && abilityById(passive)?.kind !== "passive") return { ok: false, error: `"${passive}" is not a passive ability.` };
    entry(record(player), st.id).freeWill = { actives, passive };
    write(player);
    fireChange(player, st.id, st.id); // abilities drop their caches; nothing else changes
    return { ok: true };
}

// --- joining and leaving (shrines.js does the checks and the charging) ------------------------------

/** Make `id` the player's class. Old progress stays stored. False when unknown or already in it. */
export function joinClass(player, id) {
    if (!classById(id)) return false;
    const rec = record(player);
    const old = getClassId(player);
    if (old === id) return false;
    rec.cur = id;
    const first = !rec.classes[id];
    entry(rec, id);
    write(player);
    if (!first) info(player, `Your ${classById(id).name} progress is back: level ${classLevel(rec.classes[id].xp)}.`);
    fireChange(player, old, id);
    return true;
}

/** Wipe everything (reset). The player ends up classless with no stored progress. */
export function wipeClasses(player) {
    const old = getClassId(player);
    cache.set(player.id, normalize({}));
    setPlayerData(player, KEY, undefined);
    if (old) fireChange(player, old, undefined);
}
