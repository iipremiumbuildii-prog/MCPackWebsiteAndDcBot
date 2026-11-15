// anticheat/core.js - the anti-cheat engine every check file builds on (ANTICHEAT_CONTRACT.md).
// Owner: "add a bunch of anti cheat features and toggles like a cps cap and things like that".
//
// A check registers itself (registerCheck) with its defaults and its own threshold settings; core
// keeps the saved overrides, decides who is checked (isChecked), tracks violation levels (VL) that
// decay over time, records flags, alerts staff and - only when an admin turned it on for that check -
// kicks or temp-bans. flag() is safe inside a before-event: it never changes the world itself, the
// alert / log save / punishment all run later through system.run.
//
// Safety: a false positive punishes an honest player, so every check ships with punish "none",
// creative / spectator players and the `ac:bypass` tag are never checked, admins are exempt while
// "Exempt admins" is on (unless they turned on "Test me"), and pack features that launch or
// teleport a player call exempt() first.
import { GameMode, system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { notifyFlag, recordFlag, startRecorder } from "./core_log.js";
import { punishLater } from "./core_punish.js";

export { clearFlags, flagsOf, recentFlags } from "./core_log.js";

export const GROUPS = ["combat", "movement", "blocks", "items", "chat"];
export const GROUP_NAMES = { combat: "Combat", movement: "Movement", blocks: "Blocks", items: "Items", chat: "Chat" };
export const ACTIONS = ["block", "alert"];
export const PUNISHES = ["none", "kick", "ban"]; // ban = a temp ban of banMinutes
export const EXEMPT_KINDS = ["move", "combat", "blocks", "all"];
export const BYPASS_TAG = "ac:bypass";
export const NAME_MAX = 18;
export const DECAY_TICKS = 600; // `decay` VL is removed every 30 seconds
// A flag of a check in this group is ignored while the player is exempt from that kind (or "all").
const GROUP_KIND = { combat: "combat", movement: "move", blocks: "blocks" };

// Every check starts from these; its own `defaults` override them (thresholds are added there).
export const BASE_DEFAULTS = { on: true, action: "alert", punish: "none", punishAt: 20, banMinutes: 30, decay: 1 };
// Limits for the base settings every check screen shows.
export const BASE_LIMITS = { punishAt: [1, 200], banMinutes: [1, 10080], decay: [0, 10] };

export const GLOBAL_DEFAULTS = { enabled: true, exemptAdmins: true, alerts: true, alertCooldownSec: 5, logFlags: true };
export const GLOBAL_LIMITS = { alertCooldownSec: [0, 60] };

// { g: global overrides, c: { [checkId]: overrides }, off: { [playerId]: 1 } alerts off for that
// staff member, t: { [playerId]: 1 } admins in "Test me" }
const store = new Store("anticheat_cfg", () => ({ g: {}, c: {}, off: {}, t: {} }));

const checks = new Map(); // id -> definition, in registration order
const cfgCache = new Map(); // id -> merged config
let globalCache;
let started = false;

// Per online player: { vl: Map<checkId, number>, ex: { kind: untilTick } }.
const state = new Map();

function data() {
    const d = store.data;
    d.g ??= {};
    d.c ??= {};
    d.off ??= {};
    d.t ??= {};
    return d;
}

function pidOf(player) {
    return typeof player === "string" ? player : player?.id;
}

function stateOf(player) {
    const id = pidOf(player);
    let s = state.get(id);
    if (!s) {
        s = { vl: new Map(), ex: {} };
        state.set(id, s);
    }
    return s;
}

const round1 = (n) => Math.round(n * 10) / 10;

// --- registration --------------------------------------------------------------------------------

// A mistake in a check's definition is reported (console warning, the harness fails on it) and
// repaired or skipped - never thrown: a throw here, at import time, would stop the whole pack.
function bad(id, text) {
    console.warn(`[SkyGen] anti-cheat check "${id}": ${text}`);
}

/**
 * Register a check (at module top level of its file - no world access there).
 * def = { id: "combat.cps", name (<= 18 chars), group, about, defaults, settings: [{ key, label,
 * type: "toggle"|"slider"|"dropdown", min?, max?, step?, options? }], init?(), checksCreative?,
 * screens? }. Returns the registered entry (undefined when the definition was unusable).
 *   checksCreative: true  keeps the check running on creative / spectator players (the creative
 *                         lock exists to catch exactly them); the tag and admin rules still apply.
 *   screens: [{ text, icon?, open(player, back) }]  extra buttons on the check's menu screen.
 *   noVl: true            the check never adds VL (so never punishes): its screen hides Punish,
 *                         Punish at VL, Ban length and VL decay (the Creative Lock only sends back).
 */
export function registerCheck(def) {
    const id = def?.id;
    if (typeof id !== "string" || !id) return bad("?", "registerCheck needs an id - skipped");
    if (checks.has(id)) return bad(id, "registered twice - the second one is skipped");
    if (!GROUPS.includes(def.group)) return bad(id, `group must be one of ${GROUPS.join(", ")} - skipped`);
    let name = String(def.name ?? "") || id;
    if (name.length > NAME_MAX) {
        bad(id, `name "${name}" is longer than ${NAME_MAX} characters - cut`);
        name = name.slice(0, NAME_MAX);
    }
    const defaults = { ...BASE_DEFAULTS, ...(def.defaults ?? {}) };
    if (!ACTIONS.includes(defaults.action)) {
        bad(id, `action "${defaults.action}" must be block or alert - alert used`);
        defaults.action = "alert";
    }
    if (defaults.punish !== "none") {
        bad(id, 'punish must default to "none" (admins opt in) - none used');
        defaults.punish = "none";
    }
    const settings = [];
    for (const s of (def.settings ?? []).filter(Boolean)) {
        if (!(s.key in defaults)) bad(id, `setting "${s.key}" has no default - left out`);
        else if (!["toggle", "slider", "dropdown"].includes(s.type)) bad(id, `setting "${s.key}" has type "${s.type}" - left out`);
        else settings.push({ ...s });
    }
    const entry = {
        id,
        name,
        group: def.group,
        about: String(def.about ?? ""),
        defaults,
        settings,
        init: def.init,
        checksCreative: def.checksCreative === true,
        screens: Array.isArray(def.screens) ? def.screens : undefined,
        noVl: def.noVl === true,
    };
    checks.set(def.id, entry);
    cfgCache.delete(def.id);
    if (started) runInit(entry); // a check registered after start-up still gets its init
    return entry;
}

/** Every registered check (optionally one group), in registration order. */
export function listChecks(group) {
    const all = [...checks.values()];
    return group ? all.filter((c) => c.group === group) : all;
}

export function getCheck(id) {
    return checks.get(id);
}

// --- configuration -------------------------------------------------------------------------------

function clampNum(v, [lo, hi]) {
    return Math.min(hi, Math.max(lo, v));
}

// One value of a check's config, cleaned: the same type as its default, inside its slider's range,
// one of its dropdown's options. Returns undefined for a value that cannot be used.
function cleanValue(def, key, v) {
    const base = def.defaults[key];
    if (key === "action") return ACTIONS.includes(v) ? v : undefined;
    if (key === "punish") return PUNISHES.includes(v) ? v : undefined;
    const setting = def.settings.find((s) => s.key === key);
    if (typeof base === "boolean") return typeof v === "boolean" ? v : undefined;
    if (typeof base === "number") {
        const n = Number(v);
        if (!Number.isFinite(n)) return undefined;
        if (BASE_LIMITS[key]) return clampNum(n, BASE_LIMITS[key]);
        if (setting?.type === "slider" && Number.isFinite(setting.min) && Number.isFinite(setting.max)) return clampNum(n, [setting.min, setting.max]);
        return n;
    }
    if (typeof base === "string") {
        if (typeof v !== "string") return undefined;
        if (setting?.type === "dropdown" && Array.isArray(setting.options)) {
            const values = setting.options.map((o) => (typeof o === "object" ? o.value : o));
            return values.includes(v) ? v : undefined;
        }
        return v;
    }
    if (Array.isArray(base)) return Array.isArray(v) ? v.slice() : undefined;
    return v;
}

/** The check's config: its defaults with the saved overrides on top (unknown keys dropped). Cached. */
export function checkCfg(id) {
    const hit = cfgCache.get(id);
    if (hit) return hit;
    const def = checks.get(id);
    if (!def) return { ...BASE_DEFAULTS, on: false };
    const saved = data().c[id] ?? {};
    const out = { ...def.defaults };
    for (const [k, v] of Object.entries(saved)) {
        if (!(k in def.defaults)) continue;
        const clean = cleanValue(def, k, v);
        if (clean !== undefined) out[k] = clean;
    }
    cfgCache.set(id, out);
    return out;
}

/** Save a change to one check's config. Only known keys are kept; values are cleaned. */
export function setCheckCfg(id, patch) {
    const def = checks.get(id);
    if (!def) return undefined;
    const d = data();
    const saved = { ...(d.c[id] ?? {}) };
    for (const [k, v] of Object.entries(patch ?? {})) {
        if (!(k in def.defaults)) continue;
        const clean = cleanValue(def, k, v);
        if (clean === undefined) continue;
        if (JSON.stringify(clean) === JSON.stringify(def.defaults[k])) delete saved[k];
        else saved[k] = clean;
    }
    if (Object.keys(saved).length) d.c[id] = saved;
    else delete d.c[id];
    store.save();
    cfgCache.delete(id);
    return checkCfg(id);
}

/** Back to the defaults (one check, or every check when id is omitted). */
export function resetCheckCfg(id) {
    const d = data();
    if (id) delete d.c[id];
    else d.c = {};
    store.save();
    if (id) cfgCache.delete(id);
    else cfgCache.clear();
}

/** The global settings: enabled, exemptAdmins, alerts, alertCooldownSec, logFlags. */
export function acCfg() {
    if (globalCache) return globalCache;
    const saved = data().g;
    const out = { ...GLOBAL_DEFAULTS };
    for (const [k, v] of Object.entries(saved)) {
        if (!(k in GLOBAL_DEFAULTS) || typeof v !== typeof GLOBAL_DEFAULTS[k]) continue;
        out[k] = GLOBAL_LIMITS[k] ? clampNum(v, GLOBAL_LIMITS[k]) : v;
    }
    globalCache = out;
    return out;
}

export function setAcCfg(patch) {
    const d = data();
    for (const [k, v] of Object.entries(patch ?? {})) {
        if (!(k in GLOBAL_DEFAULTS) || typeof v !== typeof GLOBAL_DEFAULTS[k]) continue;
        if (typeof v === "number" && !Number.isFinite(v)) continue;
        d.g[k] = GLOBAL_LIMITS[k] ? clampNum(v, GLOBAL_LIMITS[k]) : v;
    }
    store.save();
    globalCache = undefined;
    return acCfg();
}

// --- per staff member ----------------------------------------------------------------------------

/** Does this staff member get alert lines in chat (their own toggle, on by default)? */
export function alertsOn(player) {
    return !data().off[pidOf(player)];
}

export function setAlertsOn(player, on) {
    const d = data();
    if (on) delete d.off[pidOf(player)];
    else d.off[pidOf(player)] = 1;
    store.save();
}

/** "Test me": an admin who turned it on is checked like any player (to try every check). */
export function testerMode(player) {
    return !!data().t[pidOf(player)];
}

export function setTesterMode(player, on) {
    const d = data();
    if (on) d.t[pidOf(player)] = 1;
    else delete d.t[pidOf(player)];
    store.save();
}

// --- who is checked ------------------------------------------------------------------------------

/** Why this player is never checked right now ("" = they are checked). */
export function bypassReason(player, def) {
    if (player.hasTag(BYPASS_TAG)) return "bypass tag";
    if (!def?.checksCreative) {
        const mode = player.getGameMode();
        if (mode === GameMode.Creative || mode === GameMode.Spectator) return "creative";
    }
    if (acCfg().exemptAdmins && isAdmin(player) && !testerMode(player)) return "admin";
    return "";
}

/** Global on, check on, and the player not bypassed (creative/spectator, tag, exempt admin). */
export function isChecked(player, id) {
    try {
        if (!player?.isValid || !acCfg().enabled) return false;
        const def = id === undefined ? undefined : checks.get(id);
        if (id !== undefined && (!def || !checkCfg(id).on)) return false;
        return bypassReason(player, def) === "";
    } catch (e) {
        warnThrottled("ac.isChecked", e);
        return false;
    }
}

// --- exemptions ----------------------------------------------------------------------------------

/** Ignore this player's `kind` checks ("move" | "combat" | "blocks" | "all") for `ticks` ticks. */
export function exempt(player, kind = "move", ticks = 40) {
    if (!player || !EXEMPT_KINDS.includes(kind)) return;
    const s = stateOf(player);
    const until = system.currentTick + Math.max(0, Math.floor(Number(ticks) || 0));
    if ((s.ex[kind] ?? 0) < until) s.ex[kind] = until;
}

/** Is the player exempt from `kind` right now (an "all" exemption counts for every kind)? */
export function isExempt(player, kind = "all") {
    const s = state.get(pidOf(player));
    if (!s) return false;
    const now = system.currentTick;
    return (s.ex.all ?? 0) > now || (kind !== "all" && (s.ex[kind] ?? 0) > now);
}

// --- violation levels ----------------------------------------------------------------------------

/** VL of one check, or { checkId: vl } for every check with VL when id is omitted. */
export function vlOf(player, id) {
    const s = state.get(pidOf(player));
    if (id !== undefined) return s?.vl.get(id) ?? 0;
    return Object.fromEntries(s ? [...s.vl.entries()] : []);
}

/** Clear a player's VL (every check, or one). */
export function resetVl(player, id) {
    const s = state.get(pidOf(player));
    if (!s) return;
    if (id === undefined) s.vl.clear();
    else s.vl.delete(id);
}

function decayAll() {
    const now = system.currentTick;
    for (const [pid, s] of state) {
        for (const [id, vl] of s.vl) {
            const next = round1(vl - Math.max(0, Number(checkCfg(id).decay) || 0));
            if (next <= 0) s.vl.delete(id);
            else s.vl.set(id, next);
        }
        // nothing left to remember (stateOf() makes a new one when needed)
        if (!s.vl.size && !Object.values(s.ex).some((until) => until > now)) state.delete(pid);
    }
}

// --- flagging ------------------------------------------------------------------------------------

/**
 * The player failed check `id`. Adds `weight` VL, records the flag, alerts staff (throttled) and
 * punishes at punishAt when the admin set a punishment - all deferred, so this is safe inside a
 * before-event. Returns true when the check's action is "block": the caller cancels the hit /
 * break / place, sets the player back or removes the item. A player who is not checked or is
 * exempt is never flagged (returns false).
 */
export function flag(player, id, detail = "", weight = 1) {
    try {
        const def = checks.get(id);
        if (!def || !isChecked(player, id)) return false;
        if (isExempt(player, GROUP_KIND[def.group] ?? "all")) return false;
        const cfg = checkCfg(id);
        const s = stateOf(player);
        const add = def.noVl ? 0 : Math.max(0, Number(weight) || 0);
        const vl = round1((s.vl.get(id) ?? 0) + add);
        if (!def.noVl) s.vl.set(id, vl);
        // Details can quote the player (a repeated line): no colour codes or line breaks of theirs
        // reach the alert, the flag list or the log.
        const text = String(detail ?? "")
            .replace(/§[\s\S]?/g, "")
            .replace(/[\r\n]+/g, " ")
            .slice(0, 60);
        const fresh = recordFlag(player, def, text, vl);
        if (fresh) notifyFlag(player, def, text, vl);
        if (!def.noVl && cfg.punish !== "none" && vl >= cfg.punishAt) punishLater(player, def);
        return cfg.action === "block";
    } catch (e) {
        warnThrottled(`ac.flag ${id}`, e);
        return false;
    }
}

// --- start-up ------------------------------------------------------------------------------------

function runInit(def) {
    if (typeof def.init !== "function") return;
    try {
        def.init();
    } catch (e) {
        console.warn(`[SkyGen] anti-cheat check "${def.id}" failed to start: ${e}\n${e?.stack ?? ""}`);
    }
}

/** Called once by anticheat/index.js after worldLoad. */
export function startAntiCheat() {
    if (started) return;
    started = true;
    data(); // load the stores now, never first inside a before-event
    startRecorder();
    every(DECAY_TICKS, "ac.decay", decayAll);
    // Respawning and changing dimension move the player in one step: never a movement flag.
    world.afterEvents.playerSpawn.subscribe((ev) => exempt(ev.player, "move", 60));
    world.afterEvents.playerDimensionChange.subscribe((ev) => exempt(ev.player, "move", 60));
    world.afterEvents.playerLeave.subscribe((ev) => {
        const s = state.get(ev.playerId);
        if (s && !s.vl.size) state.delete(ev.playerId);
        else if (s) s.ex = {};
    });
    for (const def of checks.values()) runInit(def);
}

/** Every player's VL back to 0 (exemptions stay). */
export function resetAllVl() {
    for (const s of state.values()) s.vl.clear();
}

/** Forget every player's VL and exemptions (tests). */
export function resetRuntime() {
    state.clear();
}

/** For the reset part and tests: forget a player's runtime state and their per-staff toggles. */
export function forgetPlayer(id) {
    state.delete(id);
    const d = data();
    delete d.off[id];
    delete d.t[id];
    store.save();
}
