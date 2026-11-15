// core/reset.js - resetting a player back to a new one (the owner: "reset a player's stats, rank, plot,
// team, everything"). Every module that keeps per-player data registers how to wipe it with
// addResetPart(); staff/reset.js (/reset and its screen) picks the parts and calls resetPlayer().
//
// A part is { id, label, on?, order?, world?(target), player?(player) }:
//   label   what the reset screen's toggle says ("Money", "Plots"...). `on: false` = unticked by default.
//   order   lower runs first (default 50) - e.g. a team is left before the plots are cleared.
//   world   clears what the module keeps in WORLD storage for this player (Stores keyed by player id
//           or name). Runs at once, online or not. target = { id, name, player } - player is the online
//           Player, or undefined.
//   player  clears what lives ON the player: dynamic properties, tags, inventory, effects. Runs at once
//           when they are online, otherwise at their next spawn (a pending reset is kept for them).
// Either function may be missing. A part that throws is reported; the others still run.
import { world } from "@minecraft/server";
import { Store } from "./db.js";
import { warnThrottled } from "./events.js";
import { setMoney } from "./money.js";
import { settings } from "./settings.js";
import { dropBoardRow, resetStats } from "./stats.js";

const parts = [];

export function addResetPart(part) {
    if (!part?.id || typeof part.label !== "string") throw new Error("addResetPart needs an id and a label");
    if (parts.some((p) => p.id === part.id)) throw new Error(`reset part "${part.id}" is registered twice`);
    parts.push({ on: true, order: 50, ...part });
}

/** Every registered part, in the order they run: [{ id, label, on, order, hasWorld, hasPlayer }]. */
export function resetParts() {
    return [...parts]
        .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
        .map((p) => ({ id: p.id, label: p.label, on: p.on !== false, order: p.order, hasWorld: !!p.world, hasPlayer: !!p.player }));
}

// { [playerId]: { n: name, parts: [part ids with a player() step], t: ms } } - resets that wait for the
// player's next spawn because they were offline.
const pending = new Store("player_resets", () => ({}));

export function pendingReset(playerId) {
    return pending.data[playerId];
}

function run(label, fn, out) {
    try {
        fn();
        return true;
    } catch (e) {
        warnThrottled(`reset.${label}`, e);
        out.failed.push({ label, error: String(e?.message ?? e) });
        return false;
    }
}

function byIds(ids) {
    const want = new Set(ids);
    return parts.filter((p) => want.has(p.id)).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
}

/**
 * Reset one player. target = { id, name, player? } (player: online Player, if they are). `ids` = the part
 * ids to run (default: every part that is on by default). Returns { done: [labels], failed: [{label,
 * error}], pendingParts: [labels] } - pendingParts wait for the player's next spawn.
 */
export function resetPlayer(target, ids = resetParts().filter((p) => p.on).map((p) => p.id)) {
    const out = { done: [], failed: [], pendingParts: [] };
    if (!target?.id) throw new Error("resetPlayer needs the player's id");
    const player = target.player?.isValid ? target.player : world.getAllPlayers().find((p) => p.id === target.id);
    const t = { id: target.id, name: target.name ?? player?.name ?? "?", player };
    const later = [];
    for (const part of byIds(ids)) {
        let ok = true;
        if (part.world) ok = run(part.label, () => part.world(t), out) && ok;
        if (part.player) {
            if (player) ok = run(part.label, () => part.player(player), out) && ok;
            else later.push(part);
        }
        if (ok && (part.world || player)) out.done.push(part.label);
    }
    if (later.length) {
        const prev = pending.data[t.id];
        const all = new Set([...(prev?.parts ?? []), ...later.map((p) => p.id)]);
        pending.data[t.id] = { n: t.name, parts: [...all], t: Date.now() };
        pending.flush(); // at once: a crash before a batched save would lose the player half
        out.pendingParts = later.map((p) => p.label);
    }
    return out;
}

/** The waiting half of an offline reset, run on the player's spawn. Returns the summary, or undefined. */
export function runPendingReset(player) {
    const entry = pending.data[player.id];
    if (!entry) return undefined;
    delete pending.data[player.id];
    pending.flush();
    const out = { done: [], failed: [], pendingParts: [] };
    for (const part of byIds(entry.parts ?? [])) {
        if (part.player && run(part.label, () => part.player(player), out)) out.done.push(part.label);
    }
    return out;
}

// --- the core parts: stats and money ----------------------------------------------------------------

addResetPart({
    id: "stats",
    label: "Stats (mined, kills, playtime...)",
    order: 89, // before Money: dropping the leaderboard row after it would hide the new balance
    world: (t) => dropBoardRow(t.id), // off every leaderboard at once
    player: (p) => resetStats(p),
});

addResetPart({
    id: "money",
    label: "Money (back to the starting balance)",
    order: 90,
    player: (p) => setMoney(p, settings().startingBalance, "reset"),
});

// Subscribed at import time on purpose: main.js imports this file before any feature module, so an
// offline player's pending reset runs BEFORE every other spawn handler - the starter kit, the
// first-join spawn and the join cutscene then see a new player on that same join, instead of one
// join later (after the inventory wipe had already taken the kit).
world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;
    const out = runPendingReset(ev.player);
    if (out?.done.length) ev.player.sendMessage("§e[SkyGen] §7An admin reset your progress - you start again from the beginning.");
});
