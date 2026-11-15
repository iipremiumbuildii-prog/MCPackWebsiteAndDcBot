// bosses/slayers.js - boss kills PER BOSS, for the boss gates' "Top slayers" lists (bosses/gates_menu.js).
// payout.js credits a kill exactly where it adds the {bosskills} stat (the total stays there, unchanged):
// every player who is PAID for a fight - online, with at least MIN_SHARE of the damage - gets one kill of
// that boss here. Kept in one world Store so offline players stay on the lists:
//   { v: 1, b: { [bossId]: { [playerId]: { n: name, k: kills } } } }
// A boss's list is trimmed to its best MAX_ROWS players once it grows past that (a big server never
// outgrows the dynamic-property limit). /reset's "Boss slayer counts" part takes a player off every list.
import { Store } from "../core/db.js";
import { addResetPart } from "../core/reset.js";

const store = new Store("boss_slayers", () => ({ v: 1, b: {} }));

/** Rows kept per boss (only the top of a list is ever shown). */
export const MAX_ROWS = 200;

function listOf(bossId, create) {
    const data = store.data;
    data.b = data.b ?? {};
    if (!data.b[bossId] && create) data.b[bossId] = {};
    return data.b[bossId];
}

function sorted(rows) {
    return Object.entries(rows ?? {})
        .map(([id, r]) => ({ id, name: String(r?.n ?? "?"), kills: Math.max(0, Math.floor(Number(r?.k) || 0)) }))
        .filter((r) => r.kills > 0)
        .sort((a, b) => b.kills - a.kills || a.name.localeCompare(b.name));
}

function trim(bossId) {
    const rows = listOf(bossId, false);
    if (!rows || Object.keys(rows).length <= MAX_ROWS) return;
    const keep = new Set(sorted(rows).slice(0, MAX_ROWS).map((r) => r.id));
    for (const id of Object.keys(rows)) if (!keep.has(id)) delete rows[id];
}

/** One more kill of `bossId` for `player` (payout.js). Returns their new count. */
export function creditSlayer(player, bossId) {
    const rows = listOf(bossId, true);
    const row = (rows[player.id] ??= { n: player.name, k: 0 });
    row.n = player.name;
    row.k = Math.max(0, Math.floor(Number(row.k) || 0)) + 1;
    trim(bossId);
    store.save();
    return row.k;
}

/** How many of `bossId` this player (or player id) has slain. */
export function slayerKills(playerOrId, bossId) {
    const id = typeof playerOrId === "string" ? playerOrId : playerOrId?.id;
    return Math.max(0, Math.floor(Number(listOf(bossId, false)?.[id]?.k) || 0));
}

/** The best `count` slayers of a boss: [{ id, name, kills, rank }], most kills first. */
export function topSlayers(bossId, count = 10) {
    return sorted(listOf(bossId, false))
        .slice(0, count)
        .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Take a player off every boss's list (/reset). Returns true when they were on one. */
export function forgetSlayer(playerId) {
    let hit = false;
    for (const rows of Object.values(store.data.b ?? {})) {
        if (rows?.[playerId]) {
            delete rows[playerId];
            hit = true;
        }
    }
    if (hit) store.save();
    return hit;
}

addResetPart({ id: "bossslayers", label: "Boss slayer counts (gate lists)", world: (t) => forgetSlayer(t.id) });
