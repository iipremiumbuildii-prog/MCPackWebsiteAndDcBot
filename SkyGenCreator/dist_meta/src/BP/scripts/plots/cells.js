// plots/cells.js — the geometry of a plot CELL. Pure arithmetic plus two read-only probes; no
// Store, no other plots file (plots.js imports this one).
//
// Every plot space owns a 64x64 cell centred on it, from 7 layers below the plot's ground
// (groundY-6) up to the world's build limit: the unclaimed state and presets cover all of it. The
// BUILD AREA - the protected region, slot.min/max - is the plot's current width centred in the
// cell, over the same height, and a player's save is just that (saveBoxOf). The ground (agreed
// with upgrade_build.js): the surface is groundY, grass groundY-4..groundY, an allow layer at
// groundY-5, and the saved volume starts one below that. Every UPGRADE makes the ground one deeper:
// at level L the build area (region and save) starts at groundY-6-L (bottomOf(groundY, L)); the
// cell and the unclaimed states stay at groundY-6.
//
// THE WORLD'S HEIGHT. These boxes are the plot's FRAME (saves, homes and gens count from their
// corners), so they are pure arithmetic and may reach under the world floor: a space on low ground
// at a high level asks for ground below y -64. No native call may: the engine refuses a structure
// or fill with one block outside the world ("Invalid structure bounds"). So everything that touches
// blocks clips to worldSpan() - slabsOf(box, dim), tilesIn(), clipToWorld() - and the ground simply
// stops at the floor there. heightRange.max is EXCLUSIVE (the overworld is -64..320: 319 is its top).
//
// A space laid out before cells existed, closer than 64 blocks to another one, is LEGACY: its
// cell would overlap a neighbour's, so it keeps the old fixed box (slot.min/max as it was made),
// the old box saves and the template clear. Admin > Plots says so and asks for a re-layout.
import { BlockVolume, world } from "@minecraft/server";

export const CELL = 64;
export const GROUND_DEPTH = 7; // groundY .. groundY-6 is the plot's ground block column
export const SLAB = 64; // one structure (and one tick) per 64-high slab of a cell

/**
 * The blocks a dimension has, as inclusive Ys: { min, top }. `where` is a Dimension, a dimension
 * id or a span already. heightRange.max is exclusive, so top = max - 1.
 */
export function worldSpan(where) {
    if (Number.isFinite(where?.min) && Number.isFinite(where?.top)) return where;
    try {
        const dim = typeof where === "string" ? world.getDimension(where) : where;
        const r = dim?.heightRange;
        if (Number.isFinite(r?.min) && Number.isFinite(r?.max) && r.max > r.min) return { min: r.min, top: r.max - 1 };
    } catch {
        // an unknown dimension: the overworld's numbers below
    }
    return { min: -64, top: 319 };
}

/** The top block (inclusive) of a dimension: heightRange.max is exclusive. */
export function topOf(dimId) {
    return worldSpan(dimId).top;
}

/** The part of `box` inside the world's height (x and z as they are), or undefined if none is. */
export function clipToWorld(box, where) {
    const span = worldSpan(where);
    const y0 = Math.max(box.min.y, span.min);
    const y1 = Math.min(box.max.y, span.top);
    return y0 > y1 ? undefined : { min: { ...box.min, y: y0 }, max: { ...box.max, y: y1 } };
}

/** The bottom of a plot at this upgrade level (0 = the cell's own bottom, groundY-6). */
export function bottomOf(groundY, level = 0) {
    return groundY - (GROUND_DEPTH - 1) - levelOf(level);
}

/** A sane upgrade level (missing / junk = 0). */
export function levelOf(level) {
    const n = Math.floor(Number(level));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Does this space use a cell (as opposed to the old fixed box)? */
export function isCellSlot(slot) {
    return !!slot?.cell && !slot.legacy && Number.isFinite(slot.groundY);
}

/** The cell's full volume: 64x64, groundY-6 .. build limit. */
export function cellBox(slot) {
    const y0 = bottomOf(slot.groundY);
    return {
        min: { x: slot.cell.x, y: y0, z: slot.cell.z },
        max: { x: slot.cell.x + CELL - 1, y: Math.max(y0, topOf(slot.dim)), z: slot.cell.z + CELL - 1 },
    };
}

/** What the jobs save, clear and restore: the cell, or a legacy space's own box. */
export function workBox(slot) {
    return isCellSlot(slot) ? cellBox(slot) : { min: { ...slot.min }, max: { ...slot.max } };
}

export function sizeOfBox(box) {
    return { x: box.max.x - box.min.x + 1, y: box.max.y - box.min.y + 1, z: box.max.z - box.min.z + 1 };
}

/** A build area of w x d centred in a cell: offsets from the cell's min corner. */
export function centredArea(w, d) {
    const cw = Math.max(1, Math.min(CELL, Math.floor(w)));
    const cd = Math.max(1, Math.min(CELL, Math.floor(d)));
    return { x0: Math.floor((CELL - cw) / 2), z0: Math.floor((CELL - cd) / 2), w: cw, d: cd };
}

/** The build area of a cell space as offsets in its cell (what a save carries). */
export function areaOf(slot) {
    return {
        x0: slot.min.x - slot.cell.x,
        z0: slot.min.z - slot.cell.z,
        w: slot.max.x - slot.min.x + 1,
        d: slot.max.z - slot.min.z + 1,
    };
}

/** A sane area (inside the cell) or undefined. */
export function validArea(a) {
    if (!a || ![a.x0, a.z0, a.w, a.d].every(Number.isInteger)) return undefined;
    if (a.w < 1 || a.d < 1 || a.x0 < 0 || a.z0 < 0 || a.x0 + a.w > CELL || a.z0 + a.d > CELL) return undefined;
    return { x0: a.x0, z0: a.z0, w: a.w, d: a.d };
}

/** The build-area box for an area in this slot's cell, at upgrade `level` (groundY-6-level up). */
export function areaBox(slot, area, level = 0) {
    const y0 = bottomOf(slot.groundY, level);
    const min = { x: slot.cell.x + area.x0, y: y0, z: slot.cell.z + area.z0 };
    return { min, max: { x: min.x + area.w - 1, y: Math.max(y0, topOf(slot.dim)), z: min.z + area.d - 1 } };
}

/** What a player's save holds: a cell space's current build area (groundY-6-level .. build limit), or a legacy box. */
export function saveBoxOf(slot) {
    return isCellSlot(slot) ? areaBox(slot, areaOf(slot), slot.level) : workBox(slot);
}

/** The cell plus the deeper ground under it at the space's level (what a release must reach). */
export function reachBox(slot) {
    const box = workBox(slot);
    if (isCellSlot(slot)) box.min.y = Math.min(box.min.y, bottomOf(slot.groundY, slot.level), slot.min.y);
    return box;
}

/** The cell (min corner) a space placed on this ground block gets: centred on it. */
export function cellAround(pos) {
    return { x: Math.floor(pos.x) - CELL / 2, z: Math.floor(pos.z) - CELL / 2 };
}

/** Do two spaces' cells share any column? (Cells span the whole height, so only x/z count.) */
export function cellsOverlap(a, b) {
    if (a.dim !== b.dim || !a.cell || !b.cell) return false;
    return Math.abs(a.cell.x - b.cell.x) < CELL && Math.abs(a.cell.z - b.cell.z) < CELL;
}

/**
 * 64-high slabs of a box, bottom first, aligned to box.min. Each fits one structure (64x384x64 at
 * most). With `where` (a Dimension, dimension id or span) every slab is clipped to the world's
 * height and a slab wholly outside it is left out; `off` stays relative to box.min either way.
 */
export function slabsOf(box, where) {
    const span = where === undefined ? undefined : worldSpan(where);
    const out = [];
    for (let y = box.min.y; y <= box.max.y; y += SLAB) {
        const y0 = span ? Math.max(y, span.min) : y;
        const y1 = span ? Math.min(y + SLAB - 1, box.max.y, span.top) : Math.min(y + SLAB - 1, box.max.y);
        if (y0 > y1) continue;
        const from = { x: box.min.x, y: y0, z: box.min.z };
        const to = { x: box.max.x, y: y1, z: box.max.z };
        out.push({ from, to, off: { x: 0, y: y0 - box.min.y, z: 0 }, size: sizeOfBox({ min: from, max: to }) });
    }
    return out;
}

/** Structure-sized tiles (64x384x64) of the part of `box` inside the world; `off` from box.min. */
export function tilesIn(box, where) {
    const b = clipToWorld(box, where);
    if (!b) return [];
    const out = [];
    for (let x = b.min.x; x <= b.max.x; x += 64) {
        for (let y = b.min.y; y <= b.max.y; y += 384) {
            for (let z = b.min.z; z <= b.max.z; z += 64) {
                const from = { x, y, z };
                const to = { x: Math.min(x + 63, b.max.x), y: Math.min(y + 383, b.max.y), z: Math.min(z + 63, b.max.z) };
                out.push({ from, to, off: { x: x - box.min.x, y: y - box.min.y, z: z - box.min.z }, size: sizeOfBox({ min: from, max: to }) });
            }
        }
    }
    return out;
}

// The non-player entities standing in from..to (the engine's own `volume` edge is not documented).
function* entitiesIn(dimension, from, to) {
    const size = { x: to.x - from.x + 1, y: to.y - from.y + 1, z: to.z - from.z + 1 };
    for (const e of dimension.getEntities({ location: { ...from }, volume: size })) {
        if (e.typeId === "minecraft:player") continue;
        const l = e.location;
        if (l.x >= from.x && l.x < to.x + 1 && l.y >= from.y && l.y < to.y + 1 && l.z >= from.z && l.z < to.z + 1) yield e;
    }
}

/**
 * Is there anything in this volume worth saving or clearing: a block that is not air, or an
 * entity that is not a player? One native call for the blocks. Throws when a chunk is unloaded -
 * callers treat that exactly like a failed structure call.
 */
export function volumeHasContent(dimension, from, to) {
    if (dimension.containsBlock(new BlockVolume(from, to), { excludeTypes: ["minecraft:air"] }, false)) return true;
    for (const _e of entitiesIn(dimension, from, to)) return true;
    return false;
}

/**
 * The lowest and highest layer of from..to (an in-world volume) holding a block that is not air -
 * and, with `entities`, a non-player entity: { lo, hi }, or undefined when it is empty. A binary
 * search, about a dozen containsBlock calls. Saved tiles are cut to this, so a save's height is its
 * build's real height and it fits every space where the build itself fits.
 */
export function contentSpan(dimension, from, to, entities = false) {
    let lo;
    let hi;
    if (volumeHasBlocks(dimension, from, to)) {
        let a = from.y;
        let b = to.y;
        while (a < b) {
            const m = Math.floor((a + b) / 2);
            if (volumeHasBlocks(dimension, from, { ...to, y: m })) b = m;
            else a = m + 1;
        }
        lo = a;
        b = to.y;
        while (a < b) {
            const m = Math.ceil((a + b) / 2);
            if (volumeHasBlocks(dimension, { ...from, y: m }, to)) a = m;
            else b = m - 1;
        }
        hi = a;
    }
    if (entities) {
        for (const e of entitiesIn(dimension, from, to)) {
            const y = Math.floor(e.location.y);
            lo = lo === undefined ? y : Math.min(lo, y);
            hi = hi === undefined ? y : Math.max(hi, y);
        }
    }
    return lo === undefined ? undefined : { lo, hi };
}

/** Only blocks (for clearing: entities are removed separately). */
export function volumeHasBlocks(dimension, from, to) {
    return dimension.containsBlock(new BlockVolume(from, to), { excludeTypes: ["minecraft:air"] }, false);
}
