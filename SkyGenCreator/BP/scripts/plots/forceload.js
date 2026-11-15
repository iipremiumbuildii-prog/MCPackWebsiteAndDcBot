// plots/forceload.js — "before you leave it will save your plot then unload it", even when nobody
// is standing near the plot any more.
//
// Saving needs the space's chunks loaded (createFromWorld refuses anything else), and the
// earliest a save can run is the tick after the leave: createFromWorld is /*NO-READONLY*/, and
// beforeEvents.playerLeave is read-only. When the chunks are already gone by then, this file
// loads them on purpose with a temporary TICKING AREA over the space:
//     tickingarea add <min> <max> sgplot_<space id> true
// waits until jobs.js slotLoaded() says the blocks are readable, queues the normal unload job
// (save, THEN clear - nothing is ever cleared before a successful save), and removes the area
// when that job has finished, whatever its outcome.
//
// Bedrock allows 10 ticking areas per world, and some may be the admins' own, so at most
// MAX_AREAS of ours exist at once; the rest wait in line. A command that fails (the list is
// full, or anything else) and chunks that do not arrive within LOAD_TIMEOUT both end the same
// way: the area is removed and the plot stays "pending", exactly as before this file existed -
// protected, untouched, and tried again later.
//
// Never leave one behind: every name is written to a Store (and flushed) BEFORE the add command,
// and deleted from it only after the remove command; init() removes every name still listed, so
// an area outlives neither a crash nor a restart.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { clipToWorld, workBox } from "./cells.js";
import { isBusy, queueUnload, slotLoaded } from "./jobs.js";
import { getPlot } from "./plots.js";

export const AREA_PREFIX = "sgplot_";
export const MAX_AREAS = 4;
export const LOAD_TIMEOUT = 600; // 30 s for the chunks to arrive
export const RETRY_TICKS = 3600; // after a failure, wait 3 minutes before trying that plot again
const SWEEP_TICKS = 10;

const store = new Store("plotforce", () => ({ areas: {} })); // area name -> dimension id

const active = new Map(); // space id -> { name, dimId, since, queued, done }
const waiting = []; // [{ id, done }], first come first served
const holds = new Map(); // space id -> { name, dimId, until } (HOLDS, below)
// "<space id>|<plot key>" -> tick of the last attempt that did not work. Keyed by the plot too, so
// one plot's bad luck never delays the next plot placed in the same space.
const failedAt = new Map();

function failKey(slot) {
    return `${slot.id}|${slot.ownerId}`;
}

export function areaName(slot) {
    return `${AREA_PREFIX}${slot.id}`;
}

function run(dimId, cmd) {
    return world.getDimension(dimId).runCommand(cmd);
}

// `forget`: drop the name from the list even when the remove command fails - right when the area
// is known not to exist (its add failed) and at init (one last try). Otherwise a failed remove
// keeps the name listed, and the next start tries again.
function removeArea(name, dimId, forget = false) {
    let gone = true;
    try {
        run(dimId, `tickingarea remove ${name}`);
    } catch (e) {
        gone = false;
        if (!forget) warnThrottled("plots.force.remove", e);
    }
    if (!gone && !forget) return;
    delete store.data.areas[name];
    store.flush();
}

/** Is this space being loaded (or waiting to be) so it can be packed away? */
export function isForcing(slotId) {
    return active.has(slotId) || waiting.some((w) => w.id === slotId);
}

/**
 * Load this placed space's chunks with a ticking area, then save + clear it (jobs.js unload).
 * `done(result)` gets the unload job's result, or { ok: false, reason } when it never ran.
 * Returns false when it was not accepted (already running, or tried too recently).
 */
export function requestForcedUnload(slot, done) {
    if (!slot?.ownerId || isForcing(slot.id)) return false;
    const last = failedAt.get(failKey(slot));
    if (last !== undefined && system.currentTick - last < RETRY_TICKS) return false;
    waiting.push({ id: slot.id, done });
    pump();
    return true;
}

// A ticking area over the space's whole cell (that is what gets saved): -> undefined, or the error.
function addArea(name, slot) {
    store.data.areas[name] = slot.dim;
    store.flush(); // listed BEFORE it can exist
    try {
        const { min, max } = clipToWorld(workBox(slot), slot.dim) ?? workBox(slot);
        run(slot.dim, `tickingarea add ${min.x} ${min.y} ${min.z} ${max.x} ${max.y} ${max.z} ${name} true`);
        return undefined;
    } catch (e) {
        // Most likely the world's 10 ticking areas are all taken.
        warnThrottled("plots.force.add", e);
        removeArea(name, slot.dim, true); // in case it was made after all
        return e;
    }
}

function start(w) {
    const slot = getPlot(w.id);
    if (!slot?.ownerId || !slot.pending) return; // freed, or its people came back, meanwhile
    const name = areaName(slot);
    const failed = addArea(name, slot);
    if (failed) {
        // Stay pending; try again later.
        failedAt.set(failKey(slot), system.currentTick);
        w.done?.({ ok: false, reason: "tickingarea", error: `${failed}` });
        return;
    }
    active.set(slot.id, { name, dimId: slot.dim, since: system.currentTick, queued: false, done: w.done, fkey: failKey(slot) });
}

function pump() {
    while (active.size + holds.size < MAX_AREAS && waiting.length) start(waiting.shift());
}

// ---------------------------------------------------------------------------------------------
// HOLDS (plots/nearplot.js). A script can only read blocks in a loaded and TICKING chunk (the
// typings' words for getBlock), and the simulation distance is 4 chunks by default: from TP to
// Plot's landing on the edge of a big plot, the far corners of its 64x64 cell are further than
// that. A player standing on their plot that still cannot be read gets a short-lived area over the
// cell, kept `ticks` and for as long as a job runs on the space, then removed. Same Store (init()
// clears one a crash left behind), same MAX_AREAS budget as the unloads, a name of its own.
// ---------------------------------------------------------------------------------------------

/** Keep this placed space's cell loaded for at least `ticks`. -> false when no area could be had. */
export function holdLoaded(slot, ticks) {
    if (!slot) return false;
    const held = holds.get(slot.id);
    if (held) {
        held.until = Math.max(held.until, system.currentTick + ticks);
        return true;
    }
    if (active.has(slot.id)) return true; // an unload's area is over it already
    if (active.size + holds.size >= MAX_AREAS) return false;
    const name = `${AREA_PREFIX}hold_${slot.id}`;
    if (addArea(name, slot)) return false;
    holds.set(slot.id, { name, dimId: slot.dim, until: system.currentTick + ticks });
    return true;
}

function sweepHolds(now) {
    for (const [id, h] of [...holds]) {
        if (now <= h.until || isBusy(id)) continue;
        holds.delete(id);
        removeArea(h.name, h.dimId);
    }
}

function finish(id, entry, result) {
    if (active.get(id) !== entry) return;
    active.delete(id);
    removeArea(entry.name, entry.dimId);
    if (result.ok) failedAt.delete(entry.fkey);
    else failedAt.set(entry.fkey, system.currentTick);
    try {
        entry.done?.(result);
    } catch (e) {
        warnThrottled("plots.force.done", e);
    }
    pump();
}

function sweep() {
    const now = system.currentTick;
    for (const [id, entry] of [...active]) {
        if (entry.queued) continue; // the unload job is running; its callback finishes this
        const slot = getPlot(id);
        // Freed some other way (an admin), or its people came back: the area is no longer needed.
        if (!slot?.ownerId || !slot.pending) {
            active.delete(id);
            removeArea(entry.name, entry.dimId);
            continue;
        }
        if (slotLoaded(slot) && !isBusy(slot.id)) {
            entry.queued = true;
            const res = queueUnload(slot, (out) => finish(id, entry, out));
            if (!res.ok) entry.queued = false; // something else got there first; look again next pass
            continue;
        }
        if (now - entry.since > LOAD_TIMEOUT) finish(id, entry, { ok: false, reason: "unloaded" });
    }
    sweepHolds(now);
    pump();
}

export function initForceLoad() {
    // Areas a crash or a restart left behind: nothing of ours is running yet, so all of them go.
    for (const [name, dimId] of Object.entries(store.data.areas)) removeArea(name, dimId, true);
    every(SWEEP_TICKS, "plots.force", sweep);
}

/** For the admin storage screen and the tests. */
export function forceStatus() {
    return { active: active.size, waiting: waiting.length, holds: holds.size, areas: Object.keys(store.data.areas) };
}
