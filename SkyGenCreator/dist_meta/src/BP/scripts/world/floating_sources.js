// world/floating_sources.js — what a floating leaderboard can rank, how its numbers look, and the
// scoreboard-objective side (sorting any objective, turning participants into readable names).
import { ScoreboardIdentityType, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { fmtMoney } from "../core/money.js";
import { commas, compact, duration, prettyId } from "../core/util.js";
import { stripCodes } from "../hud/render.js";

// ------------------------------------------------------------------------------------ sources

// The stats ones are core/stats.js board keys (offline players included; "networth" is written
// there by floating_render.js); "gens" is gens/storage.js's owner counts; "bounty" is
// pvp/bounties.js; "obj:<id>" is any scoreboard objective in the world.
export const SOURCES = [
    { id: "money", label: "Money", fmt: "money" },
    { id: "networth", label: "Net Worth", fmt: "money" },
    { id: "kills", label: "Kills" },
    { id: "deaths", label: "Deaths" },
    { id: "mined", label: "Blocks Mined" },
    { id: "playtime", label: "Playtime", fmt: "time" },
    { id: "bestStreak", label: "Best Streak" },
    { id: "earned", label: "Money Earned", fmt: "money" },
    { id: "gens", label: "Gens Owned" },
    { id: "duelWins", label: "Duel Wins" },
    { id: "bounty", label: "Bounties", fmt: "money" },
];
export const OBJ = "obj:";
const BY_SOURCE = new Map(SOURCES.map((s) => [s.id, s]));

export function isObjectiveSource(key) {
    return typeof key === "string" && key.startsWith(OBJ) && key.length > OBJ.length;
}

export function validSource(key) {
    return BY_SOURCE.has(key) || isObjectiveSource(key);
}

export function sourceLabel(key) {
    const s = BY_SOURCE.get(key);
    if (s) return s.label;
    if (!isObjectiveSource(key)) return String(key);
    const id = key.slice(OBJ.length);
    const obj = world.scoreboard.getObjective(id);
    return (obj?.isValid ? stripCodes(obj.displayName || id) : id) || id;
}

// ------------------------------------------------------------------------------ value formats

export const FORMATS = [
    { id: "auto", name: "Auto (money as money, playtime as time)" },
    { id: "commas", name: "Full number: 1,234,567" },
    { id: "compact", name: "Short: 1.2M" },
    { id: "money", name: "Money: $1,234" },
];

export function formatValue(value, format, key) {
    const fmt = !format || format === "auto" ? BY_SOURCE.get(key)?.fmt ?? "commas" : format;
    const v = Number(value) || 0;
    if (fmt === "money") return fmtMoney(v);
    if (fmt === "time") return duration(v);
    if (fmt === "compact") return compact(v);
    return commas(v);
}

// --------------------------------------------------------------------- scoreboard participants

// An OFFLINE player's scoreboard identity reports a localisation key as its displayName, not the
// name. Names are therefore remembered (identity id -> name) while players are online, so a board
// still reads "Steve" after Steve logs off. Keys carry an "i" so the object keeps insertion order
// (integer-like keys would be sorted numerically) and the oldest names are the first forgotten.
const names = new Store("floating_names", () => ({}));
const NAME_MEMORY = 500;
const LEARN_EVERY = 100;
const OFFLINE_KEY = /^commands\./;
let learnedAt = -Infinity;

function learnNames(tick) {
    if (tick - learnedAt < LEARN_EVERY) return;
    learnedAt = tick;
    const known = names.data;
    let changed = false;
    for (const p of world.getAllPlayers()) {
        const sid = p.scoreboardIdentity;
        if (!sid) continue; // never had a score on anything yet
        const key = `i${sid.id}`;
        if (known[key] === p.name) continue;
        delete known[key];
        known[key] = p.name;
        changed = true;
    }
    const keys = Object.keys(known);
    for (let i = 0; i < keys.length - NAME_MEMORY; i++) {
        delete known[keys[i]];
        changed = true;
    }
    if (changed) names.save();
}

function entityOf(identity) {
    try {
        return identity.getEntity?.();
    } catch {
        return undefined; // the entity is gone or not loaded - the remembered name covers that
    }
}

// A readable name for one participant: players by name (online, or remembered from when they
// were), fake players by their own name, other entities by name tag or type.
export function participantName(identity) {
    const type = identity?.type;
    if (type === ScoreboardIdentityType.Player) {
        const ent = /** @type {any} */ (entityOf(identity));
        if (ent && typeof ent.name === "string") return ent.name;
        const known = names.data[`i${identity.id}`];
        if (known) return known;
        const shown = String(identity.displayName ?? "");
        return !shown || OFFLINE_KEY.test(shown) ? "(offline player)" : shown;
    }
    if (type === ScoreboardIdentityType.Entity) {
        const ent = entityOf(identity);
        if (ent) return ent.nameTag || prettyId(ent.typeId);
    }
    return String(identity?.displayName ?? "?");
}

// Rows of an objective, highest score first (lowest first when `asc`); null when the objective
// does not exist. Only the rows that make the board have their names worked out.
export function objectiveRows(id, asc, tick, max) {
    const obj = world.scoreboard.getObjective(id);
    if (!obj || !obj.isValid) return null;
    learnNames(tick);
    const all = obj.getScores().map((s) => ({ who: s.participant, value: s.score }));
    all.sort(asc ? (a, b) => a.value - b.value : (a, b) => b.value - a.value);
    return all.slice(0, max).map((r) => ({ name: participantName(r.who), value: r.value }));
}
