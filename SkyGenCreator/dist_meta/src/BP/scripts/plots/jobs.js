// plots/jobs.js — every block-moving operation (save / restore / load / move / unclaimed state)
// goes through one queue: at most ONE job is advanced per tick, and a job yields between native
// calls, so a plot moving never costs more than one structure call or one fillBlocks in a tick.
//
// A plot's saved volume is its whole 64x64 cell up to the build limit (cells.js), cut into 64-high
// slabs; a slab with nothing in it costs a containsBlock and no tick. A leave of a typical plot
// (ground plus a build under 64 high) takes about a dozen ticks: one structure per non-empty slab
// to save it, then 8 fills + 1 place per slab that has blocks to restore the unclaimed state.
//
// Chunks must be loaded to save or clear. createFromWorld, place, fillBlocks, containsBlock and
// getBlock all need them, so every job probes the space first and NEVER treats "could not save" as
// "saved": the blocks in the world are always the newest version of a loaded plot, and a space
// that cannot be saved stays occupied and pending.
import { every, warnThrottled } from "../core/events.js";
import { dimensionOf, slotLoaded } from "./blockops.js";
import { placeSaveSteps, restoreSteps } from "./restore.js";
import { flushSaves, manifestOf, writeGeneration } from "./saves.js";
import { captureGens } from "./saves_gens.js";
import { captureFreeState } from "./states.js";
import { cfg, clearHolder, plotName, setHolder, touch } from "./plots.js";

export {
    airSteps,
    dimensionOf,
    evacuate,
    fillBoxes,
    removeEntities,
    slotLoaded,
    spawnDest,
} from "./blockops.js";

const queue = [];
let active;
let ticker;

// ---------------------------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------------------------

function enqueue(job) {
    queue.push(job);
    return { ok: true, queued: queue.length + (active ? 1 : 0) };
}

const finishedListeners = []; // fn(slotIds) after every job - labels.js follows loads and unloads

export function onJobFinished(fn) {
    if (typeof fn === "function") finishedListeners.push(fn);
}

function finish(job, result) {
    active = undefined;
    try {
        job.done?.(result ?? { ok: true });
    } catch (e) {
        warnThrottled(`${job.label}.done`, e);
    }
    for (const fn of finishedListeners) {
        try {
            fn(job.slots);
        } catch (e) {
            warnThrottled(`${job.label}.finished`, e);
        }
    }
}

function step() {
    if (!active) active = queue.shift();
    if (!active) return;
    let res;
    try {
        res = active.gen.next();
    } catch (e) {
        warnThrottled(active.label, e);
        const job = active;
        finish(job, { ok: false, error: `${e}` });
        return;
    }
    if (res.done) finish(active, res.value);
}

export function initJobs() {
    if (ticker !== undefined) return;
    ticker = every(1, "plots.jobs", step);
}

/** True while an operation is queued or running for this space. */
export function isBusy(slotId) {
    if (active?.slots.includes(slotId)) return true;
    return queue.some((j) => j.slots.includes(slotId));
}

export function busyFor(playerId) {
    if (active?.playerId === playerId) return true;
    return queue.some((j) => j.playerId === playerId);
}

export function jobCount() {
    return queue.length + (active ? 1 : 0);
}

// ---------------------------------------------------------------------------------------------
// The steps a job is built from
// ---------------------------------------------------------------------------------------------

function* saveSteps(slot, { park }) {
    const dim = dimensionOf(slot);
    if (!dim) return { ok: false, reason: "dimension" };
    if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    const res = yield* writeGeneration(slot, dim, { includeEntities: cfg().saveEntities !== false });
    if (!res.ok) return { ok: false, reason: "error", error: res.error };
    captureGens(slot, { remove: !!park });
    slot.lastSave = Date.now();
    slot.dirty = false;
    touch();
    return { ok: true };
}

// `playerId` is the PLOT KEY being loaded (a player id, or "team:<id>" - see keys.js).
function* loadSteps(slot, playerId, playerName) {
    const m = manifestOf(playerId);
    const placed = yield* placeSaveSteps(slot, m);
    if (!placed.ok) return placed;
    setHolder(slot, playerId, playerName, m?.trusted ?? [], placed.home);
    slot.clean = false;
    slot.lastSave = m?.savedAt || Date.now();
    slot.reserved = undefined;
    if (m) {
        m.slot = slot.id;
        flushSaves();
    }
    touch();
    return { ok: true, fresh: !m?.gen };
}

function* unloadSteps(slot, { park = true } = {}) {
    // A save that already succeeded is never repeated: re-saving a half-restored space would
    // overwrite the good generation with rubble.
    if (!slot.savedForUnload) {
        const saved = yield* saveSteps(slot, { park });
        if (!saved.ok) return saved;
        slot.savedForUnload = true;
        touch();
    }
    const cleared = yield* restoreSteps(slot);
    if (!cleared.ok) return cleared;
    const m = manifestOf(slot.ownerId);
    if (m) {
        m.slot = undefined;
        flushSaves();
    }
    clearHolder(slot);
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Public operations
// ---------------------------------------------------------------------------------------------

function busyError(slot) {
    return { ok: false, error: `${plotName(slot)} is busy — try again in a moment.` };
}

export function queueLoad(slot, playerId, playerName, done) {
    if (isBusy(slot.id)) return busyError(slot);
    return enqueue({ label: "plots.job.load", slots: [slot.id], playerId, gen: loadSteps(slot, playerId, playerName), done });
}

export function queueSave(slot, done) {
    if (isBusy(slot.id)) return busyError(slot);
    return enqueue({ label: "plots.job.save", slots: [slot.id], playerId: slot.ownerId, gen: saveSteps(slot, { park: false }), done });
}

export function queueUnload(slot, done) {
    if (isBusy(slot.id)) return busyError(slot);
    return enqueue({ label: "plots.job.unload", slots: [slot.id], playerId: slot.ownerId, gen: unloadSteps(slot), done });
}

/** Save + restore the old space, then load into the new one — one job, so nothing interleaves. */
export function queueMove(from, to, playerId, playerName, done) {
    if (isBusy(from.id) || isBusy(to.id)) {
        return { ok: false, error: "One of those spaces is busy — try again in a moment." };
    }
    function* move() {
        const off = yield* unloadSteps(from);
        if (!off.ok) return off;
        return yield* loadSteps(to, playerId, playerName);
    }
    return enqueue({ label: "plots.job.move", slots: [from.id, to.id], playerId, gen: move(), done });
}

/**
 * Any other block-moving job (plots/wipe.js): same queue, same one-job-per-space rule.
 * `playerId` is the plot key the job works for, so busyFor() sees it.
 */
export function queueJob(label, slot, playerId, gen, done) {
    if (isBusy(slot.id)) return busyError(slot);
    return enqueue({ label, slots: [slot.id], playerId, gen, done });
}

/** Admin: put a free space back to its unclaimed state (or, without one, the template). */
export function queueClear(slot, done) {
    if (isBusy(slot.id)) return busyError(slot);
    return enqueue({ label: "plots.job.clear", slots: [slot.id], gen: restoreSteps(slot), done });
}

/** Admin: capture a FREE space as its unclaimed state: "cell" (the whole cell) or "area" (the plot area). */
export function queueCaptureState(slot, done, kind = "cell") {
    if (isBusy(slot.id)) return busyError(slot);
    if (slot.ownerId || slot.reserved) return { ok: false, error: `${plotName(slot)} is not free.` };
    function* capture() {
        const dim = dimensionOf(slot);
        if (!dim) return { ok: false, reason: "dimension" };
        if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
        const res = yield* captureFreeState(slot, dim, kind);
        if (!res.ok) return { ok: false, reason: "error", error: res.error };
        slot.clean = true; // the world IS the unclaimed state now
        touch();
        return res;
    }
    return enqueue({ label: "plots.job.state", slots: [slot.id], gen: capture(), done });
}
