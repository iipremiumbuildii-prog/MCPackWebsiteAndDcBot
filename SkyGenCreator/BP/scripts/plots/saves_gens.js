// plots/saves_gens.js — gens travel with the plot. Every gen record inside the saved volume (the
// whole cell, or a legacy space's box) is kept in the manifest as a RELATIVE position:
//   m.gensAt === "cell"   relative to the cell's min corner (every save made since cells exist)
//   otherwise             relative to the old box's min corner (an old-format save)
// The caller that places a plot passes the matching origin (loads.js originOf()).
import { world } from "@minecraft/server";
import { clearBlock } from "../gens/actions.js";
import { accrue, resetAccrual } from "../gens/levels.js";
import { getGenType } from "../gens/registry.js";
import { deleteGenByKey, gensInBox, setGen } from "../gens/storage.js";
import { isCellSlot, reachBox, saveBoxOf, workBox } from "./cells.js";
import { allManifests, ensureManifest, flushSaves } from "./saves.js";

/**
 * Snapshot every gen record inside the saved volume into the manifest as RELATIVE positions.
 * `remove` (a save made to unload) also takes them out of gens storage, so they stop counting as
 * placed in the world — parkedGensOf() puts them back into the per-player total.
 */
export function captureGens(slot, { remove }) {
    const box = saveBoxOf(slot); // only what the save holds: the build area
    const o = workBox(slot).min; // positions stay relative to the cell's corner
    const found = gensInBox(slot.dim, box.min, box.max);
    const m = ensureManifest(slot.ownerId, slot.ownerName);
    // Bank whatever the auto miners produced up to this moment, then park the records. Time spent
    // inside the box must not pay - restoreGens() re-stamps the clock on the way back out.
    for (const g of found) accrue(g.rec, g.key);
    m.gens = found.map((g) => ({
        p: { x: g.pos.x - o.x, y: g.pos.y - o.y, z: g.pos.z - o.z },
        r: g.rec,
    }));
    if (isCellSlot(slot)) m.gensAt = "cell";
    else delete m.gensAt;
    // An autosave (remove: false) snapshots gens that are STILL STANDING in the world, so they are
    // already in gens storage and must not be counted a second time as parked.
    m.gensLive = !remove;
    if (remove) {
        for (const g of found) deleteGenByKey(g.key);
    }
    flushSaves();
    return m.gens.length;
}

/**
 * A reset player's gens in any saved plot. `keeperFor(key)` says who keeps the plot with that key
 * ({ id, name }, or undefined when it is being wiped or is theirs): on a kept plot the gen stays and
 * now belongs to that owner. Otherwise it leaves the manifest; its block is still inside the saved
 * structure, so where it stands is kept in `m.dead` and restoreGens() removes that block the next
 * time the plot is placed. A live autosave snapshot needs no dead list: those gens stand in the
 * world, where gens/reset.js deals with them.
 */
export function dropParkedGensOf(ownerId, keeperFor) {
    let n = 0;
    for (const m of allManifests()) {
        const list = m.gens ?? [];
        if (!list.some((g) => g.r?.o === ownerId)) continue;
        const keeper = keeperFor?.(m.id);
        if (keeper) {
            for (const g of list) {
                if (g.r?.o !== ownerId) continue;
                g.r.o = keeper.id;
                g.r.n = keeper.name;
                n++;
            }
            continue;
        }
        const keep = list.filter((g) => g.r?.o !== ownerId);
        if (!m.gensLive) {
            m.dead = m.dead ?? [];
            for (const g of list) if (g.r?.o === ownerId) m.dead.push({ p: g.p, t: g.r.t });
        }
        n += list.length - keep.length;
        m.gens = keep;
    }
    if (n) flushSaves();
    return n;
}

// The blocks of gens that were dropped while their plot was packed away (dropParkedGensOf). Only
// the gen's own block goes (clearBlock), never something built over it.
function clearDeadGens(m, slot, origin) {
    if (!m?.dead?.length) return 0;
    const dim = world.getDimension(slot.dim);
    for (const d of m.dead) {
        clearBlock(dim, { x: origin.x + d.p.x, y: origin.y + d.p.y, z: origin.z + d.p.z }, getGenType(d.t));
    }
    const n = m.dead.length;
    delete m.dead;
    flushSaves();
    return n;
}

/** Put the parked gens back at their new absolute positions (`origin`: see the header). */
export function restoreGens(m, slot, origin = slot.min) {
    if (m) m.gensLive = false;
    clearDeadGens(m, slot, origin);
    if (!m?.gens?.length) return 0;
    for (const g of m.gens) {
        // A gen in an unloaded plot produces nothing: the auto miner's clock starts again from now
        // rather than crediting however long the plot sat in its box.
        resetAccrual(g.r);
        setGen(slot.dim, { x: origin.x + g.p.x, y: origin.y + g.p.y, z: origin.z + g.p.z }, g.r);
    }
    const n = m.gens.length;
    m.gens = []; // they are in the world again; the next save re-snapshots them
    flushSaves();
    return n;
}

/** Drop the gen records still inside a space's cell or deeper ground (public gens, or a failed park). */
export function dropGensIn(slot) {
    const box = reachBox(slot);
    const found = gensInBox(slot.dim, box.min, box.max);
    for (const g of found) deleteGenByKey(g.key);
    return found.length;
}
