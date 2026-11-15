// gens/reset.js - the "Gens" part of /reset (core/reset.js): every gen the player owns goes, record
// AND block, so nothing is left standing that nobody owns. Placed gens, machines (droppers) and gens
// parked in a packed-away plot (plots/ hands in a remover - gens must not import plots) all count.
// One exception (the owner's rule): a gen standing on a plot that is KEPT - a team plot the team
// keeps, a friend's plot - stays and now belongs to that plot's owner (plots/ answers who, through
// setGenKeeper). Gen trust goes both ways: who they trusted, and every list that trusts them.
//
// The record always goes at once: the regrow sweep and every regrow timer look the record up first,
// so a gen without one is never regrown, never mined as a gen and never runs as a machine. A block
// that cannot be reached right now (its chunk is not loaded) is written down here and removed by a
// slow sweep as soon as its chunk is loaded - unless a new gen has been placed on that spot since.
// Only the gen's own block is ever removed (gens/actions.js clearBlock), never something built over it.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { addResetPart } from "../core/reset.js";
import { parsePosKey } from "../core/util.js";
import { clearBlock } from "./actions.js";
import { getGenType } from "./registry.js";
import { deleteGenByKey, dropTrustOf, flushShards, getGenByKey, gensOf, setGenOwner } from "./storage.js";

const SWEEP_TICKS = 100;
const PER_SWEEP = 50;

// posKey -> gen type id: a deleted gen whose block still has to be removed.
const leftovers = new Store("gens_reset_blocks", () => ({}));

let parkedRemover; // plots/: (ownerId) -> how many parked gen records it dropped or handed over
let keeperAt; // plots/: (ownerId, dimId, pos) -> { id, name } of whoever keeps a gen there, or undefined

/** plots/ registers how to drop a player's gens parked in packed-away plots (late-bound). */
export function setParkedGenRemover(fn) {
    parkedRemover = typeof fn === "function" ? fn : undefined;
}

/**
 * plots/ registers who keeps a reset player's gen standing on a plot that is NOT being wiped (a team
 * plot the team keeps, a friend's plot): that plot's owner. Anywhere else the gen is deleted.
 */
export function setGenKeeper(fn) {
    keeperAt = typeof fn === "function" ? fn : undefined;
}

// The block at a gen's spot: a Block, "unloaded" (try again later) or "never" (out of range).
function reach(dimId, pos) {
    let dimension;
    try {
        dimension = world.getDimension(dimId);
    } catch {
        return { state: "never" };
    }
    const range = dimension.heightRange;
    if (pos.y < range.min || pos.y >= range.max) return { state: "never" };
    try {
        const block = dimension.getBlock(pos);
        return block ? { state: "ok", dimension } : { state: "unloaded" };
    } catch {
        return { state: "unloaded" };
    }
}

/**
 * Delete every gen this player owns, except those standing on a plot that is kept: those now belong
 * to that plot's owner. -> { removed, given, cleared, later, parked }: records deleted, records handed
 * over, blocks removed now, blocks waiting for their chunk, parked records dropped or handed over.
 */
export function removeGensOf(ownerId) {
    const out = { removed: 0, given: 0, cleared: 0, later: 0, parked: 0 };
    let waiting = false;
    for (const g of gensOf(ownerId)) {
        const keep = keeperAt?.(ownerId, g.dimId, g.pos);
        if (keep && setGenOwner(g.key, keep.id, keep.name)) {
            out.given++;
            continue;
        }
        deleteGenByKey(g.key); // first: nothing regrows or runs it from here on
        out.removed++;
        const at = reach(g.dimId, g.pos);
        if (at.state === "ok") {
            if (clearBlock(at.dimension, g.pos, getGenType(g.rec.t))) out.cleared++;
        } else if (at.state === "unloaded") {
            leftovers.data[g.key] = g.rec.t;
            waiting = true;
            out.later++;
        }
    }
    flushShards();
    if (waiting) leftovers.flush();
    if (parkedRemover) out.parked = parkedRemover(ownerId);
    return out;
}

/** Spots whose gen block is still waiting for its chunk (tests, admin screens). */
export function pendingGenBlocks() {
    return Object.keys(leftovers.data);
}

function sweep() {
    const keys = Object.keys(leftovers.data);
    if (!keys.length) return;
    let changed = false;
    for (const key of keys.slice(0, PER_SWEEP)) {
        const typeId = leftovers.data[key];
        if (getGenByKey(key)) {
            // A new gen stands on this spot now - its block is not ours to remove.
            delete leftovers.data[key];
            changed = true;
            continue;
        }
        const { dimId, pos } = parsePosKey(key);
        const at = reach(dimId, pos);
        if (at.state === "unloaded") continue;
        if (at.state === "ok") {
            try {
                clearBlock(at.dimension, pos, getGenType(typeId));
            } catch (e) {
                warnThrottled("gens.reset.sweep", e);
            }
        }
        delete leftovers.data[key];
        changed = true;
    }
    if (changed) leftovers.save();
}

export function initGenReset() {
    every(SWEEP_TICKS, "gens.reset", sweep);
}

addResetPart({
    id: "gens",
    label: "Gens (removes every gen they own)",
    order: 30,
    world: (t) => {
        removeGensOf(t.id);
        dropTrustOf(t.id);
    },
});
