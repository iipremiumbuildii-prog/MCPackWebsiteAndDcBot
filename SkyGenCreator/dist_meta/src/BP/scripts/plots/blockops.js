// plots/blockops.js — the world-touching pieces every plot job is built from: is it loaded, who
// has to leave, which entities go, and the two tick-spread block operations (clear a volume to
// air, stamp saved structures into a volume). jobs.js re-exports the old names.
//
// PER TICK: one fillBlocks (at most FILL_LIMIT blocks) or one structure place per yield. A 64x64
// column is cut into 64-high slabs; a slab with nothing in it (one containsBlock) costs no tick.
//
// THE WORLD'S HEIGHT (cells.js): every fill and structure call here is clipped to it. A saved tile
// that would reach past the floor or the build limit where it lands gets the part that fits
// (placeTilesSteps / placePartSteps) instead of failing the whole job.
import { BlockVolume, StructureSaveMode, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { info } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { getSpawn } from "../world/warps.js";
import { safeDelete } from "../we/struct.js";
import { clipToWorld, contentSpan, sizeOfBox, slabsOf, volumeHasBlocks, workBox, worldSpan } from "./cells.js";
import { inBox } from "./plots.js";
import { acExempt } from "../anticheat/movement_exempt.js";

export const FILL_LIMIT = 32768; // the engine's own per-fillBlocks block budget

export function dimensionOf(slot) {
    try {
        return world.getDimension(slot.dim);
    } catch {
        return undefined;
    }
}

/**
 * Are this space's chunks loaded (its whole saved volume: the cell, or a legacy box)? getBlock()
 * is the only honest test the API offers; the four corners are probed.
 */
export function slotLoaded(slot) {
    const dim = dimensionOf(slot);
    if (!dim) return false;
    const box = workBox(slot);
    const range = dim.heightRange;
    const y = clamp(box.min.y, range.min, range.max - 1);
    const corners = [
        { x: box.min.x, z: box.min.z },
        { x: box.max.x, z: box.min.z },
        { x: box.min.x, z: box.max.z },
        { x: box.max.x, z: box.max.z },
        { x: Math.floor((box.min.x + box.max.x) / 2), z: Math.floor((box.min.z + box.max.z) / 2) },
    ];
    for (const c of corners) {
        try {
            if (!dim.getBlock({ x: c.x, y, z: c.z })) return false;
        } catch {
            return false; // outside the height range: treat as "cannot touch it"
        }
    }
    return true;
}

/** One above the highest block of this column, or undefined (unloaded, or void). */
function surfaceY(dim, pos) {
    try {
        const top = dim.getTopmostBlock({ x: Math.floor(pos.x), z: Math.floor(pos.z) });
        return top ? top.location.y + 1 : undefined;
    } catch {
        return undefined;
    }
}

/** Where a bystander is sent when the ground disappears under them (`ownY`: their own height). */
export function spawnDest(ownY) {
    const spawn = getSpawn();
    if (spawn) return { dim: spawn.dim, pos: { ...spawn.pos }, rot: { ...(spawn.rot ?? { x: 0, y: 0 }) } };
    const dim = world.getDimension("minecraft:overworld");
    const range = dim.heightRange;
    let pos = { x: 0, y: 64, z: 0 };
    try {
        pos = { ...world.getDefaultSpawnLocation() };
    } catch {
        // keep the fallback
    }
    // The world spawn's Y is 32767 when the game means "wherever the surface is": stand on that
    // surface, never at the build limit. Unloaded or void there: the player's own height, else 65.
    if (!(pos.y >= range.min && pos.y < range.max)) pos.y = surfaceY(dim, pos) ?? (Number.isFinite(ownY) ? Math.floor(ownY) : 65);
    pos.y = clamp(pos.y, range.min + 1, range.max - 1);
    return { dim: "minecraft:overworld", pos, rot: { x: 0, y: 0 } };
}

/** Everyone standing in the space's cell (or `box`) goes to spawn (it is about to change). */
export function evacuate(slot, why, box = workBox(slot)) {
    let moved = 0;
    for (const player of world.getAllPlayers()) {
        if (player.dimension.id !== slot.dim) continue;
        const p = player.location;
        if (!inBox(box, { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) })) continue;
        const dest = spawnDest(p.y);
        try {
            acExempt(player, "move", 40); // moved out of a plot that is about to change: not a movement cheat
            player.teleport(dest.pos, { dimension: world.getDimension(dest.dim), rotation: dest.rot });
            info(player, why);
            moved++;
        } catch (e) {
            warnThrottled("plots.evacuate", e);
        }
    }
    return moved;
}

// Nothing may exist both in the world and in the save, so every non-player entity inside the
// saved volume goes when the space is cleared.
export function removeEntities(slot, whole = workBox(slot)) {
    const dim = dimensionOf(slot);
    if (!dim) return 0;
    const box = clipToWorld(whole, dim); // the query stays inside the world too
    if (!box) return 0;
    let removed = 0;
    try {
        for (const e of dim.getEntities({ location: { ...box.min }, volume: sizeOfBox(box) })) {
            if (e.typeId === "minecraft:player") continue;
            // The engine's exact edge handling for `volume` is not documented, so the box test is
            // repeated here: an entity one block outside the space must not be deleted.
            const l = e.location;
            if (!inBox(box, { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) })) continue;
            try {
                e.remove();
                removed++;
            } catch {
                // a despawning entity is already gone; nothing to do
            }
        }
    } catch (e) {
        warnThrottled("plots.removeEntities", e);
    }
    return removed;
}

/** Sub-boxes of a box ({ min, max }; a space works too), each within the per-fill budget. */
export function fillBoxes(box) {
    const size = sizeOfBox(box);
    const out = [];
    const layer = size.x * size.z;
    const yStep = Math.max(1, Math.floor(FILL_LIMIT / layer));
    const xStep = layer > FILL_LIMIT ? Math.max(1, Math.floor(FILL_LIMIT / size.z)) : size.x;
    for (let y = box.min.y; y <= box.max.y; y += yStep) {
        for (let x = box.min.x; x <= box.max.x; x += xStep) {
            out.push({
                from: { x, y, z: box.min.z },
                to: { x: Math.min(x + xStep - 1, box.max.x), y: Math.min(y + yStep - 1, box.max.y), z: box.max.z },
            });
        }
    }
    return out;
}

/** Air over the in-world part of a box, one fillBlocks per tick (a plain box: no slab skipping). */
export function* airSteps(dim, box) {
    const inWorld = clipToWorld(box, dim);
    if (!inWorld) return;
    for (const f of fillBoxes(inWorld)) {
        dim.fillBlocks(new BlockVolume(f.from, f.to), "minecraft:air");
        yield;
    }
}

/** Air over every 64-high slab of `box` (in the world) that has a block in it; empty slabs cost no tick. */
export function* clearSlabSteps(dim, box) {
    let cleared = 0;
    for (const s of slabsOf(box, dim)) {
        if (!volumeHasBlocks(dim, s.from, s.to)) continue;
        yield* airSteps(dim, { min: s.from, max: s.to });
        cleared++;
    }
    return cleared;
}

/**
 * Capture the in-world part of `box` as World structures: one per 64-high slab that holds
 * anything, cut to the layers that do (contentSpan). `idOf(n)` names the n-th one; each is pushed
 * to `written` ({ id, off from box.min, size }) as it is made, so a caller that catches a throw
 * can delete them. One yield per structure. Throws whatever createFromWorld throws.
 */
export function* captureSlabsSteps(dim, box, idOf, includeEntities, written = []) {
    for (const s of slabsOf(box, dim)) {
        const c = contentSpan(dim, s.from, s.to, includeEntities);
        if (!c) continue;
        const from = { ...s.from, y: c.lo };
        const to = { ...s.to, y: c.hi };
        const id = idOf(written.length);
        safeDelete(id); // a half-written generation from an earlier crash
        world.structureManager.createFromWorld(id, dim, from, to, { saveMode: StructureSaveMode.World, includeEntities });
        written.push({ id, off: { x: from.x - box.min.x, y: from.y - box.min.y, z: from.z - box.min.z }, size: sizeOfBox({ min: from, max: to }) });
        yield;
    }
    return written;
}

/**
 * Make `box` exactly what these structures hold: every slab (in the world) with a block in it is
 * cleared to air first, then each tile is placed at `origin` (default box.min) + its offset.
 * `tiles` are [{ off, size }], `idOf(i)` names tile i. Whatever no tile covers ends up as air.
 * @returns {any} { ok, placed, cut } | { ok: false, error }
 */
export function* stampSteps(dim, box, tiles, idOf, includeEntities, origin = box.min) {
    for (const s of slabsOf(box, dim)) {
        if (volumeHasBlocks(dim, s.from, s.to)) yield* airSteps(dim, { min: s.from, max: s.to });
    }
    return yield* placeTilesSteps(dim, origin, tiles, idOf, includeEntities);
}

/**
 * Place saved tiles ([{ off, size }], `idOf(i)` names tile i) at `origin` + their offsets. A tile
 * inside the world's height is one structure place. One that would reach past the floor or the
 * build limit there gets the part that fits (placePartSteps) and one wholly outside is left out:
 * a save or preset recorded where the ground was higher, or the world taller, loads what fits.
 * Cut tiles go first, because placing one borrows the layers next to it for a moment.
 * @returns {any} { ok, placed, cut } | { ok: false, error, placed }
 */
export function* placeTilesSteps(dim, origin, tiles, idOf, includeEntities) {
    const span = worldSpan(dim);
    const list = (tiles ?? []).map((t, i) => {
        const at = { x: origin.x + t.off.x, y: origin.y + t.off.y, z: origin.z + t.off.z };
        const hi = at.y + t.size.y - 1;
        return { i, at, size: t.size, fits: at.y >= span.min && hi <= span.top, none: hi < span.min || at.y > span.top };
    });
    list.sort((a, b) => Number(a.fits) - Number(b.fits) || a.at.y - b.at.y);
    let placed = 0;
    let cut = 0;
    for (const t of list) {
        if (t.none) {
            cut++;
            continue;
        }
        let layers = t.size.y;
        try {
            if (t.fits) {
                world.structureManager.place(idOf(t.i), dim, t.at, { includeEntities });
                yield;
            } else {
                layers = yield* placePartSteps(dim, idOf(t.i), t.at, t.size, span, includeEntities);
                cut++;
            }
        } catch (e) {
            warnThrottled("plots.stamp", e);
            return { ok: false, error: `${e}`, placed };
        }
        if (layers) placed++;
    }
    return { ok: true, placed, cut };
}

let partSeq = 0;

/**
 * The part of one tile that is inside the world, the tile's own place (`at`) reaching past the
 * floor (or the build limit) by some layers. place() refuses a structure with any block outside
 * the world and cannot place part of one, so: the tile goes in SHIFTED by those layers (up from
 * the floor, down from the limit), the layers that belong in the world are captured again from
 * there into a Memory structure (states, containers and entities kept) and placed where they
 * belong. The strip the shifted copy borrowed beside the tile's place is snapshotted first and
 * put back after (air when it held nothing). -> the layers placed (0: nothing fits).
 */
function* placePartSteps(dim, id, at, size, span, includeEntities) {
    const below = Math.max(0, span.min - at.y);
    const above = Math.max(0, at.y + size.y - 1 - span.top);
    const keep = size.y - below - above;
    if (keep < 1 || (below && above) || size.y > span.top - span.min + 1) return 0;
    const shift = below || -above;
    const shifted = { x: at.x, y: at.y + shift, z: at.z };
    const x1 = at.x + size.x - 1;
    const z1 = at.z + size.z - 1;
    const strip = below
        ? { min: { x: at.x, y: at.y + size.y, z: at.z }, max: { x: x1, y: at.y + size.y - 1 + below, z: z1 } }
        : { min: { x: at.x, y: at.y - above, z: at.z }, max: { x: x1, y: at.y - 1, z: z1 } };
    const shiftedBox = { min: shifted, max: { x: x1, y: shifted.y + size.y - 1, z: z1 } };
    const stripId = `sgplot:part_${partSeq++}`;
    const partId = `sgplot:part_${partSeq++}`;
    safeDelete(stripId); // left over from before a script reload
    safeDelete(partId);
    const had = volumeHasBlocks(dim, strip.min, strip.max);
    const before = includeEntities ? new Set(entityIdsIn(dim, shiftedBox)) : undefined;
    try {
        if (had) world.structureManager.createFromWorld(stripId, dim, strip.min, strip.max, { saveMode: StructureSaveMode.Memory, includeEntities: false });
        world.structureManager.place(id, dim, shifted, { includeEntities });
        yield;
        const from = { x: at.x, y: shifted.y + below, z: at.z };
        const to = { x: x1, y: shifted.y + below + keep - 1, z: z1 };
        world.structureManager.createFromWorld(partId, dim, from, to, { saveMode: StructureSaveMode.Memory, includeEntities });
        // The shifted copy's entities are in the part now (or belonged outside the world).
        if (before) removeEntitiesExcept(dim, shiftedBox, before);
        world.structureManager.place(partId, dim, { x: at.x, y: at.y + below, z: at.z }, { includeEntities });
        yield;
        if (had) {
            world.structureManager.place(stripId, dim, strip.min, { includeEntities: false });
            yield;
        } else {
            yield* airSteps(dim, strip);
        }
    } finally {
        safeDelete(stripId);
        safeDelete(partId);
    }
    return keep;
}

function entityIdsIn(dim, box) {
    return dim
        .getEntities({ location: { ...box.min }, volume: sizeOfBox(box) })
        .filter((e) => e.typeId !== "minecraft:player")
        .map((e) => e.id);
}

function removeEntitiesExcept(dim, box, keep) {
    for (const e of dim.getEntities({ location: { ...box.min }, volume: sizeOfBox(box) })) {
        if (e.typeId === "minecraft:player" || keep.has(e.id)) continue;
        try {
            e.remove();
        } catch {
            // already gone
        }
    }
}

/**
 * Do the tiles fit the box across (x and z, and not below its corner)? Their height is the
 * world's business: what reaches past it is cut where they land (placeTilesSteps).
 */
export function tilesFit(box, tiles) {
    const size = sizeOfBox(box);
    return (tiles ?? []).every((t) => t.off.x >= 0 && t.off.y >= 0 && t.off.z >= 0 && t.off.x + t.size.x <= size.x && t.off.z + t.size.z <= size.z);
}

/** The highest block these tiles reach placed from `origin` (-Infinity for none). */
export function tilesTop(origin, tiles) {
    return (tiles ?? []).reduce((top, t) => Math.max(top, origin.y + t.off.y + t.size.y - 1), -Infinity);
}
