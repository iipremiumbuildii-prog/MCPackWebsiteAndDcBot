import { system, world } from "@minecraft/server";
import { loadJSON } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { getModule, getModules } from "../core/modules.js";
import { getMoney } from "../core/money.js";
import { settings } from "../core/settings.js";
import { getStat, topOf } from "../core/stats.js";
import { duration, moneyNum, prettyId } from "../core/util.js";
// Every file below is already evaluated before hud/index.js in main.js's import graph (eco pulls
// in ranks -> teams -> combat, sell -> regions), except social/daily.js and social/bank.js, which
// have no top-level work beyond a lazy Store and one interval. This file is deliberately NOT
// imported by hud/hud.js: that file loads very early (world/combat.js imports it), and importing
// these from there would move other modules' event subscriptions ahead of where they load today.
import { getBoosterSeconds } from "../eco/boosters.js";
import { DEFAULT_RANKS, getRank } from "../eco/ranks.js";
import { getBank } from "../social/bank.js";
import { currentStreak, dailySettings, timeUntilReady } from "../social/daily.js";
import { getTeam } from "../social/teams.js";
import { regionAt } from "../world/regions.js";
import { BY_KEY, SCORE_KEY } from "./catalog.js";
import { textPx } from "./font.js";

// How one placeholder value is worked out. Nothing here runs unless a line on the board uses that
// placeholder (render.js resolves tokens one at a time, lazily), and anything read twice for the
// same player in one render is remembered in the render context.

// One render of one player's board.
//   players - the render pass's player list, so {online} never asks the engine for it again
//   tick    - read once here; everything below that needs "now" uses it
export function newContext(player, players) {
    return { player, players, tick: system.currentTick, memo: new Map(), mods: new Map() };
}

// --------------------------------------------------------------------------------- shared values

// Values that are the same for every player at a given tick ({online}, {clock}, an objective
// handle) are worked out once per tick, however many boards are drawn in that pass.
let sharedTick = -1;
const sharedValues = new Map();

function shared(c, key, fn) {
    if (c.tick !== sharedTick) {
        sharedTick = c.tick;
        sharedValues.clear();
    }
    if (!sharedValues.has(key)) sharedValues.set(key, fn());
    return sharedValues.get(key);
}

function onlinePlayers(c) {
    return c.players ?? shared(c, "players", () => world.getAllPlayers());
}

function onlineIds(c) {
    return shared(c, "onlineIds", () => new Set(onlinePlayers(c).map((p) => p.id)));
}

// Sorting the whole leaderboard is the most expensive read on this list, so the answer is kept
// for 20 seconds rather than recomputed for every player on every pass.
const RICHEST_TTL = 400;
let richest = { until: -1, name: "none", value: 0 };

function richestRow(c) {
    if (c.tick >= richest.until) {
        const top = topOf("money", 1)[0];
        richest = { until: c.tick + RICHEST_TTL, name: top?.name ?? "none", value: top?.value ?? 0 };
    }
    return richest;
}

// eco/ranks.js does not export the ladder itself, only DEFAULT_RANKS and getRank(). The ladder is
// read (never written) from the same stored document the rank module saves, and re-read every ten
// seconds so an admin's edits show up. If eco ever exports a nextRank(), use that instead.
const LADDER_TTL = 200;
let ladder = { until: -1, list: DEFAULT_RANKS };

function rankLadder(c) {
    if (c.tick >= ladder.until) {
        const doc = loadJSON("eco_ranks", undefined);
        const list = Array.isArray(doc?.list) && doc.list.length ? doc.list : DEFAULT_RANKS;
        ladder = { until: c.tick + LADDER_TTL, list };
    }
    return ladder.list;
}

function nextRank(c) {
    return memo(c, "#nextrank", () => {
        const list = rankLadder(c);
        const i = list.findIndex((r) => r.id === getRank(c.player).id);
        return i >= 0 ? list[i + 1] : undefined;
    });
}

// ------------------------------------------------------------------------------ per-render values

function memo(c, key, fn) {
    if (!c.memo.has(key)) c.memo.set(key, fn());
    return c.memo.get(key);
}

const stat = (c, key) => getStat(c.player, key);
const loc = (c) => memo(c, "#loc", () => c.player.location);
const team = (c) => memo(c, "#team", () => getTeam(c.player));
const health = (c) => memo(c, "#health", () => c.player.getComponent("minecraft:health"));

// "$1,250" style numbers without the sign, matching how eco's hud shows {money}.
export function fmtNum(n) {
    const v = Number(n) || 0;
    return moneyNum(v); // "1,250", "1,250.50" when there are cents, "3.42M" from a million up
}

function kdr(kills, deaths) {
    return deaths > 0 ? (kills / deaths).toFixed(2) : String(kills);
}

// {killsshort} {deathsshort} {kdshort}: the numbers for kills, deaths and KD on one line,
// "§6K §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}" -> "K 12 D 4 KD 3.00". The line is an
// ordinary template, so its colours, bold and {?} work like any other line's. The panel
// (RP/ui/hud_screen.json) is as wide as its widest line. The line is capped at 119px in the game
// font (hud/font.js) - the old default board's width, set by its 20-dash separator: the labels K,
// D, KD and the five spaces take 49px, which leaves 71px for the three numbers (checked up to 100
// million kills in harness/tests/scenario.hud.test.mjs). The board is thinner now (13-dash
// separators, 78px); at everyday numbers the line is 67px ("K 0 D 0 KD 0") to 87px ("K 12 D 4 KD
// 3.00"), about as wide as the IG line, and only big counts take it towards the cap. Shortening
// earlier would cut KD's decimals at ordinary counts, so the cap stays where it was.
const KD_NUMBERS_PX = 71;

// The widest the three numbers get together (70px, 13 characters, also counting bold) - what the
// once-per-world merge in hud/index.js measures a K/D line with. The test sweep checks it.
export const KD_WIDEST = Object.freeze({ killsshort: "1000", deathsshort: "10.0K", kdshort: "0.10" });

const KD_TOKEN = /\{(killsshort|deathsshort|kdshort)\}/g;

// A K/D line with its three numbers filled in from `values` (kdShort() or KD_WIDEST).
export function fillKd(text, values) {
    return String(text).replace(KD_TOKEN, (all, key) => values[key]);
}

// 12345 -> "12.3K", 1234567 -> "1.23M": three digits, like money's compact(), but cut instead of
// rounded, so 99,999 is "99.9K" and never the wider "100.0K".
const UNITS = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
];

function short(v) {
    for (const [size, unit] of UNITS) {
        if (v < size) continue;
        const places = v < size * 10 ? 2 : v < size * 100 ? 1 : 0;
        const digits = String(Math.floor(v / (size / 10 ** places)));
        return (places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits) + unit;
    }
    return String(Math.floor(v));
}

// As {kills} and {deaths} show a count, up to 9999; shortened from 10,000.
const shortCount = (v) => (v < 10000 ? String(v) : short(v));

// KD exactly as {kdr} shows it first; with fewer decimals (cut) only when the three numbers would
// not fit, which takes tens of thousands of kills.
function kdForms(kills, deaths) {
    if (deaths === 0) return [shortCount(kills)];
    const r = kills / deaths;
    if (r >= 1000) return [short(r), short(r).replace(/\.\d+/, "")]; // "3.33K", then "3K"
    return [r.toFixed(2), (Math.floor((kills * 10) / deaths) / 10).toFixed(1), String(Math.floor(r))];
}

// The three numbers, worked out together because KD gets whatever room kills and deaths leave.
// No kills and no deaths gives "0", "0", "0", so a {?} K/D line hides like any other.
export function kdShort(kills, deaths) {
    const kn = Math.max(0, Math.floor(Number(kills) || 0));
    const dn = Math.max(0, Math.floor(Number(deaths) || 0));
    const k = shortCount(kn);
    const d = shortCount(dn);
    const forms = kdForms(kn, dn);
    const room = KD_NUMBERS_PX - textPx(k) - textPx(d);
    const r = forms.find((f) => textPx(f) <= room) ?? forms[forms.length - 1];
    return { killsshort: k, deathsshort: d, kdshort: r };
}

const kdParts = (c) => memo(c, "#kd", () => kdShort(stat(c, "kills"), stat(c, "deaths")));

const pad2 = (n) => String(n).padStart(2, "0");

const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
const COMPASS = ["S", "SW", "W", "NW", "N", "NE", "E", "SE"]; // yaw 0 faces south (+z), 90 west

function facing(yaw) {
    const norm = ((yaw % 360) + 360) % 360;
    return COMPASS[Math.round(norm / 45) % 8];
}

// Day clock 0 is sunrise, 06:00; one in-game hour is 1000 ticks.
function clock(time) {
    return `${pad2((Math.floor(time / 1000) + 6) % 24)}:${pad2(Math.floor(((time % 1000) * 60) / 1000))}`;
}

function zoneName(c) {
    const region = regionAt(c.player.dimension, { x: Math.floor(loc(c).x), y: Math.floor(loc(c).y), z: Math.floor(loc(c).z) });
    if (!region) return "none";
    return region.name.startsWith("plot_") ? `Plot #${region.name.slice(5)}` : region.name;
}

// Placeholders worked out here. The ones a module supplies (catalog.js `mod`) come from that
// module's own hud() instead, so their formatting stays exactly what it always was.
const RESOLVE = {
    server: () => settings().serverName,
    currency: () => settings().currency,

    player: (c) => c.player.name,
    rankprefix: (c) => getRank(c.player).prefix.trim(),
    nextrank: (c) => nextRank(c)?.name ?? "none",
    nextrankcost: (c) => {
        const next = nextRank(c);
        return next ? fmtNum(next.cost) : "none";
    },
    health: (c) => Math.ceil(health(c)?.currentValue ?? 0),
    maxhealth: (c) => Math.round(health(c)?.effectiveMax ?? 0),
    level: (c) => c.player.level ?? 0,
    gamemode: (c) => String(c.player.getGameMode()),
    dimension: (c) => {
        const id = c.player.dimension.id;
        return DIM_NAMES[id] ?? prettyId(id);
    },
    facing: (c) => facing(c.player.getRotation().y),
    x: (c) => Math.floor(loc(c).x),
    y: (c) => Math.floor(loc(c).y),
    z: (c) => Math.floor(loc(c).z),
    xyz: (c) => `${Math.floor(loc(c).x)} ${Math.floor(loc(c).y)} ${Math.floor(loc(c).z)}`,
    zone: zoneName,
    playtime: (c) => duration(stat(c, "playtime")),
    joins: (c) => stat(c, "joins"),

    networth: (c) => fmtNum(getMoney(c.player) + getBank(c.player)),
    earned: (c) => fmtNum(stat(c, "earned")),
    sold: (c) => stat(c, "sold"),
    boostertime: (c) => {
        const s = getBoosterSeconds(c.player);
        return s > 0 ? duration(s) : "none";
    },
    daily: (c) => {
        if (!dailySettings().enabled) return "off";
        const wait = timeUntilReady(c.player);
        return wait > 0 ? duration(Math.ceil(wait / 1000)) : "Ready";
    },
    dailystreak: (c) => currentStreak(c.player) ?? 0,

    kills: (c) => stat(c, "kills"),
    deaths: (c) => stat(c, "deaths"),
    kdr: (c) => kdr(stat(c, "kills"), stat(c, "deaths")),
    killsshort: (c) => kdParts(c).killsshort,
    deathsshort: (c) => kdParts(c).deathsshort,
    kdshort: (c) => kdParts(c).kdshort,
    streak: (c) => stat(c, "streak"),
    beststreak: (c) => stat(c, "bestStreak"),
    duelwins: (c) => stat(c, "duelWins"),
    duellosses: (c) => stat(c, "duelLosses"),
    duels: (c) => `${stat(c, "duelWins")}W ${stat(c, "duelLosses")}L`,
    bosskills: (c) => stat(c, "bosskills"),
    mined: (c) => stat(c, "mined"),

    teamtag: (c) => team(c)?.tag ?? "none",
    teamonline: (c) => {
        const t = team(c);
        if (!t) return 0;
        const ids = onlineIds(c);
        return t.members.filter((m) => m.id !== c.player.id && ids.has(m.id)).length;
    },

    // Vanished staff (staff/config.js sets "sg:vanish") are not counted. The flag is read directly
    // so the HUD does not have to import the staff module.
    online: (c) => shared(c, "visibleOnline", () => onlinePlayers(c).filter((p) => p.getDynamicProperty("sg:vanish") !== true).length),
    clock: (c) => shared(c, "clock", () => clock(world.getTimeOfDay())),
    day: (c) => shared(c, "day", () => world.getDay()),
    date: () => {
        const d = new Date();
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    },
    time: () => {
        const d = new Date();
        return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    },
    richest: (c) => richestRow(c).name,
    richestmoney: (c) => fmtNum(richestRow(c).value),
};

// ------------------------------------------------------------------------------- module hud values

// A module's hud() runs at most once per render, and only when the board uses one of its values.
function modValues(c, id) {
    if (c.mods.has(id)) return c.mods.get(id);
    let values = null;
    const mod = getModule(id);
    if (mod?.hud) {
        try {
            values = mod.hud(c.player) ?? null;
        } catch (e) {
            warnThrottled(`hud.values.${id}`, e);
        }
    }
    c.mods.set(id, values);
    return values;
}

// Placeholders the catalogue does not know (a module added a hud value later) are found by asking
// each module once; the owner is remembered so later renders ask only that module. A name nobody
// supplies is not asked about again for ten seconds - its {text} simply stays on the line.
const learnedOwner = new Map(); // key -> module id
const missingUntil = new Map(); // key -> tick
const MISSING_TTL = 200;

function probe(c, key) {
    const owner = learnedOwner.get(key);
    if (owner) {
        const v = modValues(c, owner)?.[key];
        if (v !== undefined) return v;
        learnedOwner.delete(key);
    }
    const until = missingUntil.get(key);
    if (until !== undefined && c.tick < until) return undefined;
    for (const mod of getModules()) {
        if (!mod.hud) continue;
        const values = modValues(c, mod.id);
        if (values && values[key] !== undefined) {
            learnedOwner.set(key, mod.id);
            return values[key];
        }
    }
    missingUntil.set(key, c.tick + MISSING_TTL);
    return undefined;
}

// ------------------------------------------------------------------------------ scoreboard scores

function objective(c, id) {
    return shared(c, `obj:${id}`, () => {
        const obj = world.scoreboard.getObjective(id);
        return obj && obj.isValid ? obj : null;
    });
}

// {score:<objective>}: "" when the objective does not exist (so a typo is visible on the board),
// "0" when it exists but this player has no score on it yet.
function score(c, id) {
    const name = String(id ?? "").trim();
    if (!name) return "";
    const obj = objective(c, name);
    if (!obj) return "";
    try {
        return obj.getScore(c.player) ?? 0;
    } catch {
        // A player with no scoreboard identity yet has no score on anything - that is a 0, not an error.
        return 0;
    }
}

// ------------------------------------------------------------------------------------ public API

// The value for one {key} or {key:arg}, or undefined to leave the token on the line untouched.
// {onlinelist} / {onlinelist:N} - everyone online, one name per line BELOW the line it is on (so
// "Online: {online}{onlinelist}" reads "Online: 5" with the names under it). Vanished staff are left
// out; at most N names (default 8, 1-20), then "+K more". The only placeholder that adds lines.
export const ONLINE_LIST_KEY = "onlinelist";

function onlineList(c, arg) {
    const n = Math.floor(Number(arg));
    const max = Number.isFinite(n) && n > 0 ? Math.min(20, n) : 8;
    return shared(c, `onlinelist:${max}`, () => {
        const names = onlinePlayers(c)
            .filter((p) => p.getDynamicProperty("sg:vanish") !== true)
            .map((p) => p.name)
            .sort((a, b) => a.localeCompare(b));
        const rows = names.slice(0, max).map((name) => `§7 • §f${name}`);
        if (names.length > max) rows.push(`§8 +${names.length - max} more`);
        return rows.length ? `\n${rows.join("\n")}` : "none";
    });
}

export function resolve(c, key, arg) {
    const memoKey = arg === undefined ? key : `${key}:${arg}`;
    if (c.memo.has(memoKey)) return c.memo.get(memoKey);
    let value;
    try {
        if (key === SCORE_KEY && arg !== undefined) value = score(c, arg);
        else if (key === ONLINE_LIST_KEY) value = onlineList(c, arg);
        else if (arg !== undefined) value = undefined;
        else if (RESOLVE[key]) value = RESOLVE[key](c);
        else {
            const owner = BY_KEY.get(key)?.mod;
            const own = owner ? modValues(c, owner)?.[key] : undefined;
            value = own !== undefined ? own : probe(c, key);
        }
    } catch (e) {
        warnThrottled(`hud.value.${key}`, e); // one bad value must not blank the whole board
        value = "?";
    }
    c.memo.set(memoKey, value);
    return value;
}

// {server} and {currency} are the same for everyone and never make a line "have a value".
export function isFixed(key) {
    return BY_KEY.get(key)?.fixed === true;
}

// Keys this file works out itself (the rest come from module hud values) - used by the tests.
export const RESOLVED_HERE = Object.keys(RESOLVE);

// The placeholders above whose value is the same for every viewer: none of them reads c.player.
// A floating display (world/floating_render.js) is one name tag that everybody reads, so these are
// the only catalogue values it can show; it resolves them with newContext(undefined, players).
// Anything added to RESOLVE that reads c.player must NOT be listed here.
export const GLOBAL_KEYS = Object.freeze(["server", "currency", "online", "onlinelist", "clock", "day", "date", "time", "richest", "richestmoney"]);
