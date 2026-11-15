// staff/players.js - the known-players register: everyone who has ever joined this world, with
// first join, last seen, playtime, last location and a few last-known values (balance, rank, staff)
// so a player card still says something useful - and bans still work by name - while they are away.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { getMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { getStat } from "../core/stats.js";
import { DIM_IDS, dimIndex } from "../core/util.js";
import { getRank } from "../eco/ranks.js";
import { isStaff, onlineById, onlineByName } from "./config.js";

// id -> { n, first, last, pt, loc: [dim, x, y, z], bal, rank, staff, joins, bans }
const store = new Store("staff_players", () => ({}));
// A row is ~170 bytes of JSON; past this the rows not seen for longest are dropped. Bans, warnings
// and notes live in their own stores and are not affected by the pruning.
const MAX_ROWS = 4000;

const DIM_NAMES = ["Overworld", "Nether", "End"];

export function rankName(player) {
    try {
        return getRank(player).name;
    } catch (e) {
        warnThrottled("staff.rank", e);
        return undefined;
    }
}

// Refresh a row from a live player. `event` is "join", "leave" or undefined (periodic refresh).
// "leave" runs inside the read-only playerLeave before-event, so it only reads the player - and
// skips the stats and rank lookups: core/stats.js has just dropped that player's cache entry in
// the same event, and reading a stat would put it straight back for a player who is gone.
export function touchPlayer(player, event) {
    const now = Date.now();
    const rows = store.data;
    const r = (rows[player.id] ??= { n: player.name, first: now, last: now, pt: 0, joins: 0, bans: 0 });
    r.n = player.name;
    r.last = now;
    const l = player.location;
    r.loc = [dimIndex(player.dimension), Math.floor(l.x), Math.floor(l.y), Math.floor(l.z)];
    r.bal = getMoney(player);
    r.staff = isStaff(player);
    if (event !== "leave") {
        r.pt = getStat(player, "playtime");
        r.rank = rankName(player);
    }
    if (event === "join") r.joins = (r.joins ?? 0) + 1;
    store.save();
    if (event === "join") pruneKnown();
    return r;
}

export function refreshOnline() {
    for (const p of world.getAllPlayers()) touchPlayer(p);
}

function pruneKnown() {
    const ids = Object.keys(store.data);
    if (ids.length <= MAX_ROWS) return;
    const online = new Set(world.getAllPlayers().map((p) => p.id));
    const oldest = ids.filter((id) => !online.has(id)).sort((a, b) => store.data[a].last - store.data[b].last);
    for (const id of oldest.slice(0, ids.length - MAX_ROWS)) delete store.data[id];
    store.save();
}

export function getKnown(id) {
    const r = id ? store.data[id] : undefined;
    return r ? { id, ...r } : undefined;
}

export function knownCount() {
    return Object.keys(store.data).length;
}

// Exact name (any case); the most recently seen one if a name was used by more than one account.
export function findKnownByName(name) {
    const low = String(name ?? "").trim().toLowerCase();
    let best;
    for (const [id, r] of Object.entries(store.data)) {
        if (r.n.toLowerCase() !== low) continue;
        if (!best || r.last > best.last) best = { id, ...r };
    }
    return best;
}

// Part of a name -> matching rows, exact matches first, then prefix matches, then by last seen.
export function searchKnown(query, limit = 30) {
    const q = String(query ?? "").trim().toLowerCase();
    if (!q) return [];
    const score = (n) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
    return Object.entries(store.data)
        .filter(([, r]) => r.n.toLowerCase().includes(q))
        .map(([id, r]) => ({ id, ...r }))
        .sort((a, b) => score(a.n.toLowerCase()) - score(b.n.toLowerCase()) || b.last - a.last)
        .slice(0, limit);
}

export function bumpBans(id) {
    const r = store.data[id];
    if (!r) return;
    r.bans = (r.bans ?? 0) + 1;
    store.save();
}

// Resolve a typed name to { id?, name }: the online player first, then the register. A name
// nobody with that name ever used comes back without an id.
export function resolveName(name) {
    const online = onlineByName(name);
    if (online) return { id: online.id, name: online.name, known: true };
    const row = findKnownByName(name);
    if (row) return { id: row.id, name: row.n, known: true };
    return { id: undefined, name: String(name).trim(), known: false };
}

// Moderators may not punish staff; admins may act on anyone but themselves. The console (no actor)
// is trusted. Offline players are judged by whether they were staff when last seen.
export function protectionError(actor, target) {
    if (actor && target.id && actor.id === target.id) return "You cannot do that to yourself.";
    if (!actor || isAdmin(actor)) return undefined;
    const online = target.id ? onlineById(target.id) : onlineByName(target.name);
    const staff = online ? isStaff(online) : !!(target.id && store.data[target.id]?.staff);
    return staff ? "Only an admin can do that to a staff member." : undefined;
}

export function locText(loc) {
    if (!loc) return "unknown";
    return `${DIM_NAMES[loc[0]] ?? "?"} ${loc[1]}, ${loc[2]}, ${loc[3]}`;
}

export function locDimension(loc) {
    return world.getDimension(DIM_IDS[loc?.[0]] ?? DIM_IDS[0]);
}

export function locOf(player) {
    const l = player.location;
    return [dimIndex(player.dimension), Math.floor(l.x), Math.floor(l.y), Math.floor(l.z)];
}
