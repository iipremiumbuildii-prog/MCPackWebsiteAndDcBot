// plots/wipe.js — the two owner-only buttons that destroy a build.
//
//   Abandon Plot  = RESET TO EMPTY. The plot stays its holder's (or the team's) and stays placed;
//                   every gen goes back to its owner as an egg, the cell goes back to the space's
//                   unclaimed state (restore.js; no state = air + the starter template), container
//                   contents are DESTROYED (fillBlocks never drops them), the upgrade rings the
//                   plot paid for are built again, and the empty plot is saved over the old build.
//                   Nothing is ever put back from an older save, so nothing can come out of it twice.
//   Delete Forever = the same wipe of the world (when it is placed), then the save is deleted and
//                   the space handed back. An unloaded plot's parked gens become eggs too.
//
// Order inside a job, all in one tick for the gens: the manifest's gen snapshot is emptied and
// flushed, the gens leave the world and storage (flushed), and only then are the eggs owed. The
// blocks are restored on the following ticks, one fillBlocks or structure per tick like every job.
import { gensSummary, liveGens, oweEggs, takeLiveGens } from "./eggs.js";
import { areaBox, isCellSlot, slabsOf, volumeHasBlocks } from "./cells.js";
import { busyFor, dimensionOf, isBusy, queueJob, slotLoaded } from "./jobs.js";
import { displayName, isExtraKey, isPlotOwner, ownerNameOf, plotKeyOf } from "./keys.js";
import { restoreSteps } from "./restore.js";
import { deleteSave, ensureManifest, flushSaves, hasSave, manifestOf, takeParkedGens, writeGeneration } from "./saves.js";
import { captureGens } from "./saves_gens.js";
import { buildUpgradeRing } from "./upgrade_build.js";
import { baseArea, cfg, clearHolder, plotName, slotOf, touch } from "./plots.js";

const SURVEY_BUDGET = 8192; // blocks read per tick while counting

function fail(error) {
    return { ok: false, error };
}

// Refused only because the plot's chunks are not loaded: plots/nearplot.js takes the owner there.
function far(error = "You are too far from your plot for the game to read its blocks.") {
    return { ...fail(error), far: true };
}

/** The owner-only gate, shared by both actions: -> { key, slot } or { error }. */
function ownerGate(player) {
    const key = plotKeyOf(player.id);
    if (!isPlotOwner(player.id, key)) return { error: `Only the team owner (§f${ownerNameOf(key)}§c) can do that.` };
    const slot = slotOf(key);
    if (busyFor(key) || (slot && (isBusy(slot.id) || slot.reserved))) return { error: "Your plot is busy — try again in a moment." };
    return { key, slot };
}

// ---------------------------------------------------------------------------------------------
// Survey: exactly what a reset would destroy in the build area. Empty slabs are skipped.
// ---------------------------------------------------------------------------------------------

function* surveySteps(slot) {
    const dim = dimensionOf(slot);
    if (!dim || !slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    let blocks = 0;
    let containers = 0;
    let items = 0;
    let budget = 0;
    const layer = (slot.max.x - slot.min.x + 1) * (slot.max.z - slot.min.z + 1);
    for (const s of slabsOf({ min: slot.min, max: slot.max }, dim)) {
        if (isCellSlot(slot) && !volumeHasBlocks(dim, s.from, s.to)) continue;
        for (let y = s.from.y; y <= s.to.y; y++) {
            // (the slab is clipped to the world: getBlock throws outside it)
            for (let x = slot.min.x; x <= slot.max.x; x++) {
                for (let z = slot.min.z; z <= slot.max.z; z++) {
                    const b = dim.getBlock({ x, y, z });
                    if (!b) return { ok: false, reason: "unloaded" };
                    if (b.isAir) continue;
                    blocks++;
                    const inv = b.getComponent("minecraft:inventory")?.container;
                    if (!inv) continue;
                    containers++;
                    for (let i = 0; i < inv.size; i++) items += inv.getItem(i)?.amount ?? 0;
                }
            }
            budget += layer;
            if (budget >= SURVEY_BUDGET) {
                budget = 0;
                yield;
            }
        }
    }
    const gens = gensSummary(liveGens(slot).map((g) => g.rec));
    return { ok: true, blocks, containers, items, gens };
}

/** Count what Abandon would wipe; `done(survey)` runs when the count is finished. */
export function requestSurvey(player, done) {
    const gate = ownerGate(player);
    if (gate.error) return fail(gate.error);
    if (!gate.slot) return fail("Your plot is packed away. TP to Plot first, so what it holds can be counted and wiped.");
    if (!slotLoaded(gate.slot)) return far();
    return queueJob("plots.job.survey", gate.slot, gate.key, surveySteps(gate.slot), done);
}

// ---------------------------------------------------------------------------------------------
// The wipe itself
// ---------------------------------------------------------------------------------------------

// Players out first (a void world has nothing under the build), then the gens, then the blocks.
function* wipeWorld(slot, key, why) {
    const dim = dimensionOf(slot);
    if (!dim) return { ok: false, reason: "dimension" };
    if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    const parked = takeParkedGens(key); // also empties an autosave snapshot, so it can never come back
    const eggs = oweEggs([...takeLiveGens(slot), ...parked]);
    const restored = yield* restoreSteps(slot, why);
    if (!restored.ok) return { ...restored, eggs };
    return { ok: true, eggs, dim };
}

// The rings the plot paid for, built again on the restored ground (the region never shrank): upgrade
// i grows the base (level-0) ground from level i to i + 1, so it ends as deep as the plot's level.
function* rebuildRings(slot, dim) {
    const level = slot.level ?? 0;
    if (!isCellSlot(slot) || level < 1) return;
    let box = areaBox(slot, baseArea(slot));
    for (let i = 0; i < level; i++) {
        const res = buildUpgradeRing(dim, box, slot.groundY, i);
        if (!res.ok) return;
        box = res.box;
        yield;
    }
}

function* resetSteps(slot, key) {
    const wiped = yield* wipeWorld(slot, key, `§e${plotName(slot)}§7 is being reset to empty, so you were sent to spawn.`);
    if (!wiped.ok) return wiped;
    yield* rebuildRings(slot, wiped.dim);
    slot.home = undefined; // the old home may be standing on nothing now
    slot.clean = false; // it is somebody's plot, not the unclaimed state
    touch();
    // The save becomes the empty plot: from here on there is no older build to load.
    const saved = yield* writeGeneration(slot, wiped.dim, { includeEntities: cfg().saveEntities !== false });
    if (!saved.ok) return { ok: false, reason: "error", error: saved.error, eggs: wiped.eggs };
    captureGens(slot, { remove: false });
    slot.lastSave = Date.now();
    slot.dirty = false;
    touch();
    return { ok: true, eggs: wiped.eggs };
}

function* deleteLoadedSteps(slot, key) {
    const wiped = yield* wipeWorld(slot, key, `§e${plotName(slot)}§7 was deleted, so you were sent to spawn.`);
    if (!wiped.ok) return wiped;
    slot.clean = true;
    clearHolder(slot);
    deleteSave(key);
    return { ok: true, eggs: wiped.eggs };
}

/** Abandon Plot (owner only, plot placed): reset it to an empty plot. */
export function requestReset(player, done) {
    const gate = ownerGate(player);
    if (gate.error) return fail(gate.error);
    if (!gate.slot) return fail("Your plot is packed away. TP to Plot first.");
    if (!slotLoaded(gate.slot)) return far();
    ensureManifest(gate.key, displayName(gate.key, player.name));
    return queueJob("plots.job.reset", gate.slot, gate.key, resetSteps(gate.slot, gate.key), done);
}

/** What Delete Forever would take: gens (placed or parked) and whether there is a build at all. */
export function deleteSummary(player) {
    const key = plotKeyOf(player.id);
    const slot = slotOf(key);
    const m = manifestOf(key);
    const records = slot ? liveGens(slot).map((g) => g.rec) : m?.gensLive ? [] : (m?.gens ?? []).map((g) => g.r);
    return { key, slot, exists: !!slot || hasSave(key), savedAt: m?.savedAt, gens: gensSummary(records) };
}

/**
 * Delete Plot Forever (owner only; the caller asked twice). A placed plot is wiped by a job and
 * `done` reports; a packed-away one is deleted right here. -> { ok, queued?, eggs? } | { ok, error }
 */
export function requestDeleteForever(player, done) {
    const gate = ownerGate(player);
    if (gate.error) return fail(gate.error);
    const { key, slot } = gate;
    if (slot) {
        if (!slotLoaded(slot)) return far("You are too far from your plot for the game to read its blocks. TP to Plot first.");
        const res = queueJob("plots.job.delete", slot, key, deleteLoadedSteps(slot, key), done);
        return res.ok ? { ok: true, queued: true } : res;
    }
    if (!hasSave(key) && !manifestOf(key)) return fail("You have no plot to delete.");
    const eggs = oweEggs(takeParkedGens(key));
    deleteSave(key);
    flushSaves();
    done?.({ ok: true, eggs });
    return { ok: true, eggs };
}

/** Delete an extra saved plot kept for this player from a disbanded team (packed away only). */
export function deleteExtraForever(player, key) {
    const m = manifestOf(key);
    if (!isExtraKey(key) || !m || m.heir !== player.id) return fail("That plot is not kept for you.");
    if (slotOf(key) || busyFor(key)) return fail("That plot is still being packed away — try again in a moment.");
    const eggs = oweEggs(takeParkedGens(key));
    deleteSave(key);
    return { ok: true, eggs };
}
