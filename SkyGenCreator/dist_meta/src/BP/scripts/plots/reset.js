// plots/reset.js - the "Plots" part of /reset (core/reset.js). Runs after the team part (order 10),
// so by now the player is solo and plotKeyOf() is their own id. Wiped, for good:
//   - their SOLO plot: every saved generation (sgplot: structures) and the manifest (home, trust,
//     rules, the "paid" flag), plus any old team plot kept for them ("xtra:" keys they are heir of);
//   - a space it is placed in: the same wipe as Delete Forever (wipe.js) - players sent to spawn,
//     gens out, entities out, the cell restored to the space's UNCLAIMED STATE (restore.js; a space
//     without one: air + the starter template), the space freed - except that the
//     reset player's own gens are simply deleted instead of coming back as eggs. Gens other players
//     placed there (trusted friends) go back to THEIR owners as eggs, exactly like Abandon;
//   - a space whose chunks are not loaded is freed at once and its records dropped; the old build is
//     cleared as soon as the chunks are loaded (the sweep below), or by jobs.js before anyone loads
//     into it (a free space that is not "clean" is always cleared first). Freeing it also ends any
//     ticking area forceload.js holds for it (its sweep drops areas of spaces nobody holds);
//   - their name on other plots' trusted lists, eggs still owed to them, the "put away" notice.
// A TEAM plot stays with its team - unless the team part (order 10) just disbanded it because they
// were its last member: then it is on its way to them, so it is wiped too. teamsync.js may hand it
// over later (it waits while a job runs), so its manifest is marked `wipeFor`; the mark travels with
// the manifest through the re-key, and the sweep wipes it under whatever key it lands on.
// A plot with a job running is wiped when the job is done.
// Gens they placed on a plot that is KEPT (a team plot the team keeps, a friend's plot) now belong to
// that plot's owner - gens/reset.js asks keeperOf() through setGenKeeper.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { addResetPart } from "../core/reset.js";
import { setGenKeeper, setParkedGenRemover } from "../gens/reset.js";
import { deleteGenByKey, flushShards, gensInBox } from "../gens/storage.js";
import { forgetOwedEggs, oweEggs } from "./eggs.js";
import { workBox } from "./cells.js";
import { busyFor, isBusy, queueClear, queueJob, slotLoaded } from "./jobs.js";
import { isExtraKey, isTeamKey, membersOf, ownerIdOf, teamOfKey } from "./keys.js";
import { refreshLabel } from "./labels.js";
import { forgetAway } from "./runtime.js";
import { restoreSteps } from "./restore.js";
import { allManifests, deleteSave, flushSaves, manifestOf, takeParkedGens } from "./saves.js";
import { dropParkedGensOf } from "./saves_gens.js";
import { clearHolder, listPlots, plotAt, plotName, slotOf, syncRegionOwners, touch } from "./plots.js";

const SWEEP_TICKS = 100;

// plot key -> the reset player's id, while that plot still has to be wiped (a job was running on it,
// or the wipe job failed). Flushed, so a restart finishes it.
const waiting = new Store("plot_resets", () => ({}));

/** Is the plot with this key being wiped for this reset player (now, or once a job lets it)? */
function wipedFor(key, playerId) {
    return waiting.data[key] === playerId || manifestOf(key)?.wipeFor === playerId;
}

/**
 * Who keeps a reset player's gen on the plot with this key: its owner (the team's owner, the friend),
 * as { id, name }. Undefined - the gen is deleted - when there is no plot, the plot is theirs, or it
 * is being wiped for them.
 */
export function keeperOf(playerId, key) {
    if (!key || wipedFor(key, playerId)) return undefined;
    // A disbanded team's plot is on its way to its heir (teamsync.js).
    const orphan = isTeamKey(key) && !teamOfKey(key);
    const id = orphan ? (manifestOf(key)?.team?.ownerId ?? slotOf(key)?.heirId) : ownerIdOf(key);
    if (!id || id === playerId) return undefined;
    const online = world.getAllPlayers().find((p) => p.id === id);
    return { id, name: online?.name ?? membersOf(key).find((m) => m.id === id)?.name };
}

// A reset player's gens on placed and packed-away plots (gens/reset.js asks through these).
setGenKeeper((playerId, dimId, pos) => keeperOf(playerId, plotAt(dimId, pos)?.ownerId));
setParkedGenRemover((playerId) => dropParkedGensOf(playerId, (key) => keeperOf(playerId, key)));

/** Every plot key that is this player's alone: their own, and old team plots kept for them. */
function keysOf(playerId) {
    const keys = [playerId];
    for (const m of allManifests()) if (isExtraKey(m.id) && m.heir === playerId) keys.push(m.id);
    return keys;
}

// A team plot whose team is gone and whose heir is this player: teamsync.js hands it to them.
function orphanedTo(playerId) {
    const out = [];
    for (const m of allManifests()) {
        if (!isTeamKey(m.id) || teamOfKey(m.id)) continue;
        const heir = m.team?.ownerId ?? slotOf(m.id)?.heirId;
        if (heir === playerId) out.push(m);
    }
    return out;
}

// The gen records inside a space go at once. The reset player's are simply gone; anybody else's go
// back to their owner as eggs (the blocks are wiped with the rest of the space).
function takeGens(slot, ownerId) {
    const box = workBox(slot);
    const found = gensInBox(slot.dim, box.min, box.max);
    for (const g of found) deleteGenByKey(g.key);
    flushShards();
    oweEggs(found.map((g) => g.rec).filter((r) => r.o !== ownerId));
    return found.length;
}

// The save goes for good: structures, manifest, and the gens parked in it (other owners' as eggs).
function dropSave(key, ownerId) {
    oweEggs(takeParkedGens(key).filter((r) => r?.o && r.o !== ownerId));
    deleteSave(key);
}

function* wipeSteps(slot, key, ownerId) {
    if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    takeGens(slot, ownerId);
    const restored = yield* restoreSteps(slot, `§e${plotName(slot)}§7 was reset by an admin, so you were sent to spawn.`);
    if (!restored.ok) return restored;
    slot.clean = true;
    delete slot.resetWipe;
    clearHolder(slot);
    dropSave(key, ownerId);
    return { ok: true };
}

// Chunks not loaded: free the space now, clear its blocks later (see the header).
function releaseUnloaded(slot, key, ownerId) {
    takeGens(slot, ownerId);
    slot.clean = false;
    slot.resetWipe = true;
    clearHolder(slot);
    refreshLabel(slot);
    dropSave(key, ownerId);
}

function done(key) {
    if (!(key in waiting.data)) return;
    delete waiting.data[key];
    waiting.flush();
}

/** Try to wipe one plot key now. A plot with a job running waits for the next sweep. */
function attempt(key) {
    const ownerId = waiting.data[key];
    if (!ownerId) return;
    const slot = slotOf(key);
    if (busyFor(key) || (slot && (isBusy(slot.id) || slot.reserved))) return;
    if (slot && slotLoaded(slot)) {
        queueJob("plots.job.resetplayer", slot, key, wipeSteps(slot, key, ownerId), (out) => {
            if (out?.ok) done(key); // otherwise the sweep tries again
        });
        return;
    }
    if (slot) releaseUnloaded(slot, key, ownerId);
    else dropSave(key, ownerId);
    done(key);
}

/** Their name comes off every trusted list: placed spaces (and their regions) and saved plots. */
function dropTrustIn(playerId) {
    let spaces = false;
    for (const slot of listPlots()) {
        const list = slot.trusted ?? [];
        if (!list.some((x) => x.id === playerId)) continue;
        slot.trusted = list.filter((x) => x.id !== playerId);
        syncRegionOwners(slot);
        spaces = true;
    }
    if (spaces) touch();
    let saved = false;
    for (const m of allManifests()) {
        const list = m.trusted ?? [];
        if (!list.some((x) => x.id === playerId)) continue;
        m.trusted = list.filter((x) => x.id !== playerId);
        saved = true;
    }
    if (saved) flushSaves();
}

export function resetPlotsOf(playerId) {
    const keys = keysOf(playerId);
    const orphans = orphanedTo(playerId);
    for (const m of orphans) {
        m.wipeFor = playerId; // travels with the manifest if teamsync.js re-keys it first
        keys.push(m.id);
    }
    if (orphans.length) flushSaves();
    for (const key of keys) waiting.data[key] = playerId;
    waiting.flush();
    for (const key of keys) attempt(key);
    dropTrustIn(playerId);
    forgetOwedEggs(playerId);
    forgetAway(playerId);
}

/** Plot keys still waiting to be wiped (tests). */
export function pendingPlotResets() {
    return Object.keys(waiting.data);
}

function sweep() {
    // A marked plot that teamsync.js re-keyed since (to the player, or to an "xtra:" key for them).
    let added = false;
    for (const m of allManifests()) {
        if (!m.wipeFor || waiting.data[m.id] === m.wipeFor) continue;
        waiting.data[m.id] = m.wipeFor;
        added = true;
    }
    if (added) waiting.flush();
    for (const key of Object.keys(waiting.data)) attempt(key);
    for (const slot of listPlots()) {
        if (!slot.resetWipe) continue;
        if (slot.ownerId) {
            // Somebody loaded into it: jobs.js cleared the old build first.
            delete slot.resetWipe;
            touch();
            continue;
        }
        if (slot.reserved || isBusy(slot.id) || !slotLoaded(slot)) continue;
        queueClear(slot, (out) => {
            if (!out?.ok) return;
            delete slot.resetWipe;
            touch();
        });
    }
}

export function initPlotReset() {
    every(SWEEP_TICKS, "plots.reset", sweep);
}

addResetPart({
    id: "plots",
    label: "Plots",
    order: 20,
    world: (t) => resetPlotsOf(t.id),
});
