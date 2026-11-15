// world/warps.js — spawn, named warps, and the shared teleport warm-up that every teleport in the
// pack goes through (warps, spawn, plot home, tpa...). Player homes and /back were removed at the
// owner's request ("there are plots, nothing to explore").
import { system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { combatSecondsLeft, teleportBlocked, teleportBlockedMessage } from "./combat.js";
import { acExempt } from "../anticheat/movement_exempt.js";
// Runtime calls only - pvp/duels.js is on the other side of an import cycle through combat.js.
import { inDuel } from "../pvp/duels.js";

const store = new Store("warps", () => ({ spawn: undefined, warps: {}, warmupSeconds: 3, respawnAtSpawn: true }));
const data = () => store.data;

// ---------------------------------------------------------------------------------------------
// Spawn / warps storage. A warp is { name, dim, pos, rot }. (A short-lived "warp details"
// upgrade - icon, description, order, hidden, lock, own warm-up - was removed at the owner's
// request; a record saved with those fields still works, the extra fields are simply ignored.)
// ---------------------------------------------------------------------------------------------

export function getSpawn() {
    return data().spawn;
}

export function setSpawn(dimId, pos, rot) {
    data().spawn = { dim: dimId, pos: { ...pos }, rot: { ...rot } };
    store.save();
}

// Every stored warp NAME (server/cmenus_edit.js relies on names, not records).
export function listWarps() {
    return Object.values(data().warps).map((w) => w.name);
}

export function getWarp(name) {
    return data().warps[String(name).toLowerCase()];
}

export function setWarp(name, dimId, pos, rot) {
    data().warps[name.toLowerCase()] = { name, dim: dimId, pos: { ...pos }, rot: { ...rot } };
    store.save();
}

export function deleteWarp(name) {
    const key = String(name).toLowerCase();
    if (!data().warps[key]) return false;
    delete data().warps[key];
    store.save();
    return true;
}

// ---------------------------------------------------------------------------------------------
// Teleport warm-up: default 3s, cancelled by moving or changing dimension, skipped for admins,
// refused (and cancelled mid-count) while teleportBlocked() — the combat tag, but only when the
// combatTeleportBlock rule is live. Runs on a short interval rather than one timer per request so
// a player who logs off mid-warmup is cleaned up for free by the world.getAllPlayers() scan.
// ---------------------------------------------------------------------------------------------

const pending = new Map(); // player.id -> { start, dim, deadline, dest, label, opts }

// requestTeleport's optional `opts`:
//   anyCombat: refused (and cancelled mid-count) by ANY combat tag, whatever combatTeleportBlock
//              says - plots/nearplot.js: "only if you are not in combat".
//   done(arrived): told once how the request ended - true when the player was moved, false when it
//              was refused, cancelled, or replaced by a newer request. Not told when they log off.
//   still():   asked on every pass of the warm-up, the last time right before the move: false
//              cancels it quietly (done(false) - the caller says why). plots/nearplot.js: the plot
//              the trip is for moved or is no longer theirs, or they died.
function combatBlock(player, opts) {
    return opts?.anyCombat ? combatSecondsLeft(player) : teleportBlocked(player);
}

function stillWanted(opts) {
    try {
        return opts?.still ? !!opts.still() : true;
    } catch (e) {
        warnThrottled("warps.still", e);
        return false;
    }
}

function settle(opts, arrived) {
    try {
        opts?.done?.(arrived);
    } catch (e) {
        warnThrottled("warps.done", e);
    }
}

function applyTeleport(player, dest) {
    acExempt(player, "move", 40); // a warp / spawn / plot home a few blocks away: not a movement cheat
    player.teleport(dest.pos, { dimension: world.getDimension(dest.dim), rotation: dest.rot });
}

/**
 * Straight to spawn, no warm-up (a /reset sends the player back to the start). With no spawn set,
 * the world's default spawn - its Y is 32767 when the game means "the surface", so it is clamped.
 */
export function teleportToSpawn(player) {
    const spawn = getSpawn();
    if (spawn) return applyTeleport(player, spawn);
    const dimension = world.getDimension("minecraft:overworld");
    const pos = { ...world.getDefaultSpawnLocation() };
    const range = dimension.heightRange;
    pos.y = Math.min(Math.max(pos.y, range.min + 1), range.max - 1);
    acExempt(player, "move", 40); // sent to spawn: not a movement cheat
    player.teleport(pos, { dimension });
}

// ---------------------------------------------------------------------------------------------
// Void landing guard. A warp (or plot home) whose island was mined away while the owner was offline is a
// void death and a whole inventory gone. The blocks CANNOT be read before the teleport - the
// destination chunk is not loaded yet, and getBlock() answers undefined there - so the check runs a
// few ticks afterwards, once the chunk is in, and pulls the player back to where they started.
// ---------------------------------------------------------------------------------------------

const RESCUE_DELAY = 10; // ticks: about half a second of falling, ~2 blocks

// Is there anything at all to land on below this point? Unknown (unloaded / out of range) counts as
// yes: this may only ever cancel a teleport it is sure about.
function groundBelow(dimension, location) {
    const range = dimension.heightRange;
    const x = Math.floor(location.x);
    const z = Math.floor(location.z);
    for (let y = Math.min(Math.floor(location.y), range.max - 1); y >= range.min; y--) {
        let block;
        try {
            block = dimension.getBlock({ x, y, z });
        } catch {
            return true; // outside the height range: not something to judge
        }
        if (!block) return true; // chunk gone again
        if (!block.isAir) return true;
    }
    return false;
}

function rescueFromVoid(player, from, label) {
    system.runTimeout(
        safe("warps.rescue", () => {
            if (!player.isValid) return;
            if (groundBelow(player.dimension, player.location)) return;
            acExempt(player, "move", 40); // pulled back from the void: not a movement cheat
            player.teleport(from.pos, { dimension: world.getDimension(from.dim), rotation: from.rot });
            err(player, `There is nothing left to stand on at ${label} — you were brought back.`);
        }),
        RESCUE_DELAY,
    );
}

function finishTeleport(player, dest, label) {
    const from = { dim: player.dimension.id, pos: { ...player.location }, rot: { ...player.getRotation() } };
    applyTeleport(player, dest);
    ok(player, `Teleported to ${label}.`);
    rescueFromVoid(player, from, label);
}

export function requestTeleport(player, dest, label, opts) {
    const refuse = (text) => {
        err(player, text);
        settle(opts, false);
    };
    if (!dest) return refuse("That destination is not set.");
    if (inDuel(player)) return refuse("You cannot teleport during a duel.");
    const blockedFor = combatBlock(player, opts);
    if (blockedFor > 0) return refuse(teleportBlockedMessage(blockedFor));
    const seconds = data().warmupSeconds;
    if (isAdmin(player) || seconds <= 0) {
        finishTeleport(player, dest, label);
        return settle(opts, true);
    }
    settle(pending.get(player.id)?.opts, false); // replaced by this one
    pending.set(player.id, {
        start: { ...player.location },
        dim: player.dimension.id,
        deadline: system.currentTick + seconds * 20,
        dest,
        label,
        opts,
    });
    info(player, `Teleporting to ${label} in ${seconds}s. Don't move.`);
}

function moved(a, b) {
    return Math.abs(a.x - b.x) > 0.3 || Math.abs(a.y - b.y) > 0.3 || Math.abs(a.z - b.z) > 0.3;
}

every(5, "warps.warmup", () => {
    for (const player of world.getAllPlayers()) {
        const p = pending.get(player.id);
        if (!p) continue;
        if (player.dimension.id !== p.dim || moved(player.location, p.start)) {
            pending.delete(player.id);
            err(player, "Teleport cancelled - you moved.");
            settle(p.opts, false);
            continue;
        }
        // Getting hit mid-count has to cancel it, or the warm-up would be a free escape.
        const blockedFor = combatBlock(player, p.opts);
        if (blockedFor > 0) {
            pending.delete(player.id);
            err(player, teleportBlockedMessage(blockedFor));
            settle(p.opts, false);
            continue;
        }
        if (!stillWanted(p.opts)) {
            pending.delete(player.id);
            settle(p.opts, false);
            continue;
        }
        if (system.currentTick >= p.deadline) {
            pending.delete(player.id);
            finishTeleport(player, p.dest, p.label);
            settle(p.opts, true);
        }
    }
});

world.beforeEvents.playerLeave.subscribe((ev) => pending.delete(ev.player.id));

// First join goes to spawn; every later respawn does too when respawnAtSpawn is on.
world.afterEvents.playerSpawn.subscribe(
    safe("warps.spawn", (ev) => {
        const { player, initialSpawn } = ev;
        // A duellist who died (or left mid-duel and came back) is put back in pvp/duels.js - do not
        // drag them to world spawn first.
        if (inDuel(player)) return;
        const spawn = getSpawn();
        if (initialSpawn) {
            if (!getPlayerData(player, "seenSpawn", false)) {
                setPlayerData(player, "seenSpawn", true);
                if (spawn) applyTeleport(player, spawn);
            }
            return;
        }
        if (data().respawnAtSpawn && spawn) applyTeleport(player, spawn);
    }),
);

// ---------------------------------------------------------------------------------------------
// Player menus
// ---------------------------------------------------------------------------------------------

export function openWarpsPlayerMenu(player, back) {
    const warps = listWarps().map(getWarp);
    return menu(player, {
        title: "Warps",
        body: warps.length ? "§7Tap a warp to teleport." : "§7No warps have been set.",
        buttons: warps.map((w) => ({ text: w.name, run: () => requestTeleport(player, w, w.name) })),
        back,
    });
}

export const warpsPlayerMenu = { text: "Warps", icon: "textures/items/ender_pearl", open: openWarpsPlayerMenu };

// ---------------------------------------------------------------------------------------------
// Admin menu
// ---------------------------------------------------------------------------------------------

export function openWarpsAdmin(player, back) {
    const s = data();
    return menu(player, {
        title: "Warps & Spawn",
        body: `§7Spawn: §f${s.spawn ? "set" : "not set"}\n§7Warps: §f${Object.keys(s.warps).length}`,
        buttons: [
            {
                text: "Set Spawn Here",
                run: () => {
                    setSpawn(player.dimension.id, player.location, player.getRotation());
                    ok(player, "Spawn set.");
                    return openWarpsAdmin(player, back);
                },
            },
            { text: "Warps", run: () => openWarpList(player, back) },
            { text: "Settings", run: () => openWarpSettings(player, back) },
        ],
        back,
    });
}

function openWarpList(player, back) {
    const names = listWarps();
    return menu(player, {
        title: "Warps",
        body: names.length ? "" : "§7No warps yet.",
        buttons: [
            { text: "§aCreate warp here", run: () => createWarpHere(player, back) },
            ...names.map((n) => ({
                text: n,
                run: () =>
                    menu(player, {
                        title: n,
                        buttons: [
                            { text: "Teleport", run: () => requestTeleport(player, getWarp(n), n) },
                            {
                                text: "§cDelete",
                                run: () => {
                                    deleteWarp(n);
                                    ok(player, "Warp deleted.");
                                    return openWarpList(player, back);
                                },
                            },
                        ],
                        back: () => openWarpList(player, back),
                    }),
            })),
        ],
        back,
    });
}

async function createWarpHere(player, back) {
    const res = await modal(player, { title: "New Warp", fields: [{ key: "name", type: "text", label: "Name" }] });
    if (!res?.name) return openWarpList(player, back);
    setWarp(res.name, player.dimension.id, player.location, player.getRotation());
    ok(player, `Warp "${res.name}" created.`);
    return openWarpList(player, back);
}

async function openWarpSettings(player, back) {
    const s = data();
    const res = await modal(player, {
        title: "Warp Settings",
        fields: [
            { key: "warmupSeconds", type: "slider", label: "Teleport warm-up (seconds)", min: 0, max: 30, value: s.warmupSeconds },
            { key: "respawnAtSpawn", type: "toggle", label: "Respawn at spawn after death", value: s.respawnAtSpawn },
        ],
    });
    if (!res) return back();
    s.warmupSeconds = res.warmupSeconds;
    s.respawnAtSpawn = res.respawnAtSpawn;
    store.save();
    ok(player, "Warp settings saved.");
    return back();
}

export const warpsAdminMenu = { text: "Warps & Spawn", icon: "textures/items/ender_pearl", open: openWarpsAdmin };
