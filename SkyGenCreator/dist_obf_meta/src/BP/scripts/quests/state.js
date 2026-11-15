// quests/state.js - each player's quest and achievement progress, kept in their own dynamic
// property (it follows them and costs nothing while they are offline).
//
//   {
//     d: { k: "<daily period key>",  q: [entry] },   // today's quests
//     w: { k: "<weekly period key>", q: [entry] },   // this week's quests
//     o: { <templateId>: entry },                    // one-time quests
//     a: [achievementId],                            // unlocked achievements
//     ap: { <achievementId>: count },                // event-counted achievement progress
//   }
//   entry = { i: templateId, b?: stat baseline, p?: event count, c?: 1 claimed, n?: 1 told "done" }
//
// Block breaks and kills change this constantly, so it is cached and written in batches (every
// sweep, on leave and on shutdown) the same way core/stats.js handles its counters.
import { getPlayerData, setPlayerData } from "../core/db.js";
import { getStat } from "../core/stats.js";
import { countGens } from "../gens/registry.js";
import { REWARD_EARNED } from "./pay.js";

const KEY = "quests";
const cache = new Map(); // player.id -> state
const dirty = new Set();

function normalize(s) {
    const out = s && typeof s === "object" && !Array.isArray(s) ? s : {};
    if (!out.o || typeof out.o !== "object") out.o = {};
    if (!Array.isArray(out.a)) out.a = [];
    if (!out.ap || typeof out.ap !== "object") out.ap = {};
    return out;
}

export function questState(player) {
    let s = cache.get(player.id);
    if (!s) {
        s = normalize(getPlayerData(player, KEY, {}));
        cache.set(player.id, s);
    }
    return s;
}

export function markDirty(player) {
    dirty.add(player.id);
}

// Write now. Used before anything is handed out, so a crash can never pay the same thing twice.
export function flushState(player) {
    const s = cache.get(player.id);
    dirty.delete(player.id);
    if (s) setPlayerData(player, KEY, s);
}

export function flushDirty(players) {
    if (!dirty.size) return;
    for (const player of players) if (dirty.has(player.id)) flushState(player);
}

export function forgetState(playerId) {
    cache.delete(playerId);
    dirty.delete(playerId);
}

/** /reset (quests/reset.js): daily, weekly and one-time quests, claims and achievements, all gone. */
export function wipeState(player) {
    forgetState(player.id);
    setPlayerData(player, KEY, undefined);
}

// The counter a stat objective is measured on (playtime in seconds; objectives scale it).
export function rawStat(player, type) {
    switch (type) {
        case "mine":
            return getStat(player, "mined");
        case "sell":
            return getStat(player, "sold");
        case "earn":
            return Math.max(0, getStat(player, "earned") - getStat(player, REWARD_EARNED));
        case "kill_players":
            return getStat(player, "kills");
        case "playtime":
            return getStat(player, "playtime");
        case "gens":
            return countGens(player.id);
        default:
            return 0;
    }
}
