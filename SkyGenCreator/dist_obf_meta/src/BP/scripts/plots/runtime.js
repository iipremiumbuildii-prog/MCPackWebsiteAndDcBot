// plots/runtime.js — the plot's life while the server runs: the entry notice, dirty tracking,
// autosave, visitors on closed plots, pending unloads, join and leave.
//
// A plot stays placed while ANYBODY who uses it is online (for a team plot: any member). When the
// last of them leaves the game it is saved and the space is cleared and freed for someone else.
// playerLeave's BEFORE event is read-only (and createFromWorld is /*NO-READONLY*/), so the save
// runs from the AFTER event, the next tick - the earliest the API allows - keyed by id (the team
// lookup is by id too). A plot whose chunks have unloaded by then is loaded on purpose with a
// temporary ticking area (forceload.js), then saved and cleared; the owner is told on their next
// join. The same happens right after the world opens for plots left placed when it was closed.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { info } from "../core/ui.js";
// Runtime calls only, like world/warps.js: pvp/duels.js sits in an import cycle with combat.js.
import { inDuel } from "../pvp/duels.js";
import { inCombat } from "../world/combat.js";
import { firstFreePlot, goToPlot, plotsEnabled, requestLoad } from "./claim.js";
import { deliverEggs } from "./eggs.js";
import { isForcing, requestForcedUnload } from "./forceload.js";
import { isBusy, queueSave, queueUnload, slotLoaded, spawnDest } from "./jobs.js";
import { displayName, holderOnline, isTeamKey, membersOf, plotKeyOf, roleOn } from "./keys.js";
import { refreshLabel } from "./labels.js";
import { closedLeftMs, fmtLeft } from "./lock.js";
import { initPlotGuards } from "./protect.js";
import { hasSave } from "./saves.js";
import { payOwedRefunds } from "./upgrade_plot.js";
import { cfg, inBox, listPlots, plotAt, plotName, renameRegionOwner, slotOf, syncAllPvp, touch } from "./plots.js";
import { acExempt } from "../anticheat/movement_exempt.js";

const currentPlot = new Map(); // player.id -> space id they are standing in, 0 = none
const turnedAway = new Map(); // player.id -> tick of the last "closed to visitors" message
// playerId -> "own" | "team": their plot was saved and put away while they were offline.
const awayNotices = new Store("plotaway", () => ({}));

function noticeFor(slot, player) {
    if (!slot.ownerId) {
        const price = Math.max(0, slot.price ?? 0);
        const cost = price > 0 ? `§f${fmtMoney(price)}` : "§afree";
        return `§e${plotName(slot)} §8— §afree§8, ${cost} §8— §f/plot§8 to place yours`;
    }
    const role = roleOn(slot, player.id);
    if (role === "member") return `§e${plotName(slot)} §8— §a${isTeamKey(slot.ownerId) ? "your team's plot" : "your plot"}`;
    const name = displayName(slot.ownerId, slot.ownerName);
    if (role === "trusted") return `§e${plotName(slot)} §8— §f${name}§7's plot §8(trusted)`;
    // Every plot is open; the owner may have paid to close it (lock.js): look only, then.
    const left = closedLeftMs(slot.ownerId);
    if (left) return `§7Visiting §f${name}§7's plot §8— §cClosed for ${fmtLeft(left)}§7 - look, don't touch`;
    return `§7Visiting §f${name}§7's plot - look, don't touch`;
}

/** Stored names follow a player who renames themselves, including on the region's owner list. */
export function refreshNames(player) {
    let changed = false;
    for (const slot of listPlots()) {
        if (slot.ownerId === player.id && slot.ownerName !== player.name) {
            slot.ownerName = player.name;
            renameRegionOwner(slot, player.id, player.name);
            changed = true;
        }
        for (const t of slot.trusted ?? []) {
            if (t.id === player.id && t.name !== player.name) {
                t.name = player.name;
                renameRegionOwner(slot, player.id, player.name);
                changed = true;
            }
        }
    }
    if (changed) touch();
}

/** A reset (plots/reset.js): no "your plot was put away" notice waits for this player any more. */
export function forgetAway(playerId) {
    currentPlot.delete(playerId);
    if (!(playerId in awayNotices.data)) return false;
    delete awayNotices.data[playerId];
    awayNotices.save();
    return true;
}

/** Everybody offline who uses this plot hears on their next join that it was put away. */
function noteAway(key) {
    const online = new Set(world.getAllPlayers().map((p) => p.id));
    let changed = false;
    for (const m of membersOf(key)) {
        if (online.has(m.id)) continue;
        awayNotices.data[m.id] = isTeamKey(key) ? "team" : "own";
        changed = true;
    }
    if (changed) awayNotices.save();
}

function unloadDone(slot, key) {
    return (out) => {
        if (out.ok) {
            noteAway(key);
            refreshLabel(slot);
        } else if (slot.ownerId) {
            slot.pending = true; // not saved: stays placed and protected, tried again later
            touch();
            warnThrottled("plots.packAway", out.error ?? out.reason);
        }
    };
}

/**
 * Save + clear + free a space nobody who uses it is online for. Loaded: right now. Chunks gone:
 * a ticking area brings them back first. Busy, or the ticking area is refused: pending, and the
 * pending sweep tries again.
 */
export function packAway(slot) {
    const key = slot.ownerId;
    slot.pending = true; // until it is saved; also what forceload.js checks it is still wanted
    touch();
    if (isBusy(slot.id) || isForcing(slot.id)) return;
    if (slotLoaded(slot)) {
        queueUnload(slot, unloadDone(slot, key));
        return;
    }
    requestForcedUnload(slot, unloadDone(slot, key));
}

function handleLeave(playerId) {
    // Their plot (the team's, while they are in one), and their own if it is still out being put
    // away - each goes only if nobody else who uses it is still online.
    for (const key of new Set([plotKeyOf(playerId), playerId])) {
        const slot = slotOf(key);
        if (slot && !holderOnline(key, playerId)) packAway(slot);
    }
}

// Every plot takes visitors - a CLOSED one (lock.js) only stops them using anything. Only when the
// admin turns plot visiting off for the whole server is anyone who is not one of a plot's people,
// not trusted and not an admin sent to spawn - never just outside, which in a sky world may be the
// void. Never while they are in combat or a duel: running onto a plot must not be a free escape to
// spawn. They stay a visitor (no building, no containers, no gens) and are sent off once the tag
// runs out.
function turnAway(player, slot) {
    if (inCombat(player) || inDuel(player)) return;
    const dest = spawnDest();
    if (dest.dim === slot.dim && inBox(slot, { x: Math.floor(dest.pos.x), y: Math.floor(dest.pos.y), z: Math.floor(dest.pos.z) })) return;
    try {
        acExempt(player, "move", 40); // turned away from a closed plot: not a movement cheat
        player.teleport(dest.pos, { dimension: world.getDimension(dest.dim), rotation: dest.rot });
    } catch (e) {
        warnThrottled("plots.turnAway", e);
        return;
    }
    const now = system.currentTick;
    if (now - (turnedAway.get(player.id) ?? -1000) < 40) return;
    turnedAway.set(player.id, now);
    info(player, "Plot visiting is turned off on this server, so you were sent to spawn.");
}

function onJoin(player) {
    refreshNames(player);
    deliverEggs(player.id); // gens from a plot wiped while they were away
    payOwedRefunds(player); // upgrades that could not be built while they were away
    const away = awayNotices.data[player.id];
    if (away) {
        delete awayNotices.data[player.id];
        awayNotices.save();
        info(
            player,
            `${away === "team" ? "Your team's plot" : "Your plot"} was saved and put away while you were gone. ` +
                "Use §f/plot§7 (Claim a Plot, or TP to Plot) to place it again.",
        );
    }
    const key = plotKeyOf(player.id);
    const slot = slotOf(key);
    if (slot) {
        // They (or a teammate) came back before the pending sweep got to it: keep it where it is.
        if (slot.pending) {
            slot.pending = false;
            touch();
        }
        return;
    }
    if (!hasSave(key)) {
        if (isTeamKey(key) && hasSave(player.id)) info(player, "Your own plot is saved and put away while you are in a team.");
        return;
    }
    const whose = isTeamKey(key) ? "Your team's plot" : "Your plot";
    if (cfg().autoLoadOnJoin) {
        const free = firstFreePlot(key); // one this plot fits (a full-cell save needs a cell space)
        if (free) {
            const res = requestLoad(player, free, (out) => {
                if (out.ok && player.isValid) goToPlot(player, free);
            });
            if (res.ok) return info(player, `Placing ${whose.toLowerCase()} in §e${plotName(free)}§7…`);
        }
        return info(player, `Every plot space is taken. Use §f/plot list§7 to see who holds what.`);
    }
    if (!away) info(player, `${whose} is saved. Use §f/plot§7 to place it in a free space.`);
}

function noticeSweep() {
    if (!plotsEnabled()) return;
    for (const player of world.getAllPlayers()) {
        const slot = plotAt(player.dimension, player.location);
        const id = slot?.id ?? 0;
        // Anyone standing inside an occupied space may have changed it: only dirty spaces
        // are worth the cost of an autosave.
        if (slot?.ownerId && !slot.dirty) {
            slot.dirty = true;
            touch();
        }
        if (slot?.ownerId && cfg().visitsEnabled === false && roleOn(slot, player.id) === "visitor" && !isAdmin(player)) {
            turnAway(player, slot);
            continue;
        }
        const was = currentPlot.get(player.id);
        if (was === id) continue;
        currentPlot.set(player.id, id);
        if (slot) player.onScreenDisplay.setActionBar(noticeFor(slot, player));
        // Walking out of your own plot is the one moment the chunks are certainly loaded.
        if (was) {
            const left = listPlots().find((s) => s.id === was);
            if (left && left.ownerId === plotKeyOf(player.id) && left.dirty && !left.pending && !isBusy(left.id)) {
                queueSave(left);
            }
        }
    }
}

function autosaveSweep() {
    const seconds = Math.max(15, Math.floor(cfg().autosaveSeconds ?? 120));
    const now = Date.now();
    for (const slot of listPlots()) {
        if (!slot.ownerId || slot.pending || !slot.dirty || isBusy(slot.id)) continue;
        if (now - (slot.lastSave ?? 0) < seconds * 1000) continue;
        if (!slotLoaded(slot)) continue; // not an error: it is simply out of reach right now
        queueSave(slot);
    }
}

// A space whose people are all gone stays occupied and protected until it can be saved: loaded
// chunks are saved and cleared straight away, unloaded ones through a ticking area (forceload.js),
// and a refused or timed-out ticking area is simply tried again on a later pass. Nothing is ever
// cleared before a successful save. A placed plot nobody who uses it is online for (a player who
// joined a team, a team whose last member left it, a plot left placed when the world closed) is
// caught here too.
function pendingSweep() {
    for (const slot of listPlots()) {
        if (!slot.ownerId || slot.reserved || isBusy(slot.id) || isForcing(slot.id)) continue;
        const online = holderOnline(slot.ownerId);
        if (online) {
            if (slot.pending) {
                slot.pending = false;
                touch();
            }
            continue;
        }
        if (!slot.pending) {
            slot.pending = true;
            touch();
        }
        if (!slotLoaded(slot)) {
            requestForcedUnload(slot, unloadDone(slot, slot.ownerId));
            continue;
        }
        queueUnload(slot, unloadDone(slot, slot.ownerId));
    }
}

export function initPlotRuntime() {
    initPlotGuards();
    // The scoreboard owns the title channel, so plot notices go to the action bar — and only when
    // the space under the player changes, so it does not fight the HUD every tick.
    every(10, "plots.notice", noticeSweep);
    every(100, "plots.autosave", autosaveSweep);
    every(100, "plots.pending", pendingSweep);
    // PvP is off only while a plot is closed (keys.js rulesOf): closing and "Open Now" switch the
    // region flag at once, this puts it back on within a second of a closing simply running out.
    // The first pass also clears the pvp:false an older version left on every open plot's region.
    syncAllPvp();
    every(20, "plots.pvp", syncAllPvp);

    // Every space whose people are not online goes pending at startup: the server may have been
    // stopped with plots placed, and those builds must be saved and handed back.
    for (const slot of listPlots()) {
        slot.reserved = undefined;
        slot.savedForUnload = false;
        if (slot.ownerId && !holderOnline(slot.ownerId)) slot.pending = true;
    }
    touch();

    world.afterEvents.playerSpawn.subscribe(
        safe("plots.spawn", (ev) => {
            if (!ev.initialSpawn) return refreshNames(ev.player);
            onJoin(ev.player);
        }),
    );

    // The after event does the work on the next tick, when the player is certainly gone from
    // getAllPlayers() (holderOnline also skips their id, to be sure).
    world.afterEvents.playerLeave.subscribe((ev) => {
        currentPlot.delete(ev.playerId);
        turnedAway.delete(ev.playerId);
        system.run(() => handleLeave(ev.playerId));
    });
}
