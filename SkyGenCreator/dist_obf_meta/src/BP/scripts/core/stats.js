import { system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "./db.js";
import { every } from "./events.js";

// Per-player counters. Known keys: kills, deaths, streak, bestStreak, mined, sold, earned,
// playtime (seconds), joins, bosskills (bosses/payout.js). Any other key works too - modules may add their own.
const cache = new Map(); // player.id -> stats object
const dirty = new Set();

// Offline-safe snapshot used for leaderboards: { [playerId]: { n: name, money, kills, ... } }
const board = new Store("board", () => ({}));
const BOARD_KEYS = ["kills", "deaths", "mined", "bestStreak", "earned", "playtime", "bosskills"];
// Every leaderboard the pack can show, so pruning never drops a row somebody is looking at.
const RANKED_KEYS = [...BOARD_KEYS, "money"];
// One row is roughly 120 bytes of JSON. A world that has seen thousands of players would grow
// this document without limit until it blew past the dynamic-property size limit and every save
// started failing - taking the leaderboards down with it. Only the rows that can ever appear in
// a top-10 (plus everyone online) are worth keeping.
const BOARD_MAX_ROWS = 400;
const BOARD_KEEP_PER_KEY = 25;

function load(player) {
    let s = cache.get(player.id);
    if (!s) {
        s = getPlayerData(player, "stats", {});
        cache.set(player.id, s);
    }
    return s;
}

export function getStat(player, key) {
    return load(player)[key] ?? 0;
}

export function setStat(player, key, value) {
    load(player)[key] = value;
    dirty.add(player.id);
}

export function addStat(player, key, amount = 1) {
    const s = load(player);
    s[key] = (s[key] ?? 0) + amount;
    dirty.add(player.id);
    return s[key];
}

export function allStats(player) {
    return { ...load(player) };
}

export function resetStats(player) {
    cache.set(player.id, {});
    dirty.add(player.id);
}

// Record one leaderboard value for a player (money calls this; stat keys are synced automatically).
export function setBoardValue(player, key, value) {
    const row = (board.data[player.id] ??= { n: player.name });
    row.n = player.name;
    if (row[key] === value) return;
    row[key] = value;
    board.save();
}

// Top `count` rows for a key, offline players included: [{ name, value }]
export function topOf(key, count = 10) {
    return Object.values(board.data)
        .filter((r) => typeof r[key] === "number" && r[key] !== 0)
        .sort((a, b) => b[key] - a[key])
        .slice(0, count)
        .map((r) => ({ name: r.n, value: r[key] }));
}

// Number of stored leaderboard rows (diagnostics, and the pruning tests).
// A reset player's leaderboard row goes at once (core/reset.js), online or not.
export function dropBoardRow(playerId) {
    if (!board.data[playerId]) return false;
    delete board.data[playerId];
    board.save();
    return true;
}

export function boardSize() {
    return Object.keys(board.data).length;
}

// Keep the rows that could still show up on a leaderboard plus everyone currently online; drop
// the rest. Runs only once the board is over BOARD_MAX_ROWS, so a normal world never pays for it.
export function pruneBoard(onlineIds = []) {
    const rows = board.data;
    if (Object.keys(rows).length <= BOARD_MAX_ROWS) return 0;
    const keep = new Set(onlineIds);
    for (const key of RANKED_KEYS) {
        const ranked = Object.entries(rows)
            .filter(([, r]) => typeof r[key] === "number" && r[key] !== 0)
            .sort((a, b) => b[1][key] - a[1][key])
            .slice(0, BOARD_KEEP_PER_KEY);
        for (const [id] of ranked) keep.add(id);
    }
    let removed = 0;
    for (const id of Object.keys(rows)) {
        if (keep.has(id)) continue;
        delete rows[id];
        removed++;
    }
    if (removed) board.save();
    return removed;
}

function flushPlayer(player) {
    const s = cache.get(player.id);
    if (!s) return;
    setPlayerData(player, "stats", s);
    for (const k of BOARD_KEYS) if (s[k]) setBoardValue(player, k, s[k]);
}

function flushAllPlayers() {
    if (!dirty.size) return;
    for (const player of world.getAllPlayers()) {
        if (dirty.has(player.id)) flushPlayer(player);
    }
    dirty.clear();
}

export function initStats() {
    every(100, "stats.flush", flushAllPlayers);

    // The world closing is not a playerLeave for everyone, so without this the last few seconds of
    // kills, mined blocks and playtime are lost on every restart. (Balances are written the moment
    // they change, so money is never at risk here.)
    system.beforeEvents.shutdown.subscribe(() => {
        try {
            flushAllPlayers();
        } catch (e) {
            console.warn(`[SkyGen] stats shutdown flush failed: ${e}`);
        }
    });

    every(6000, "stats.prune", () => {
        const removed = pruneBoard(world.getAllPlayers().map((p) => p.id));
        if (removed) console.warn(`[SkyGen] leaderboard pruned: dropped ${removed} old rows`);
    });

    every(20, "stats.playtime", () => {
        for (const player of world.getAllPlayers()) addStat(player, "playtime", 1);
    });

    world.afterEvents.playerSpawn.subscribe((ev) => {
        if (ev.initialSpawn) addStat(ev.player, "joins", 1);
    });

    world.beforeEvents.playerLeave.subscribe((ev) => {
        try {
            flushPlayer(ev.player);
        } catch {
            // the periodic flush already holds anything older than five seconds
        }
        cache.delete(ev.player.id);
        dirty.delete(ev.player.id);
    });
}
