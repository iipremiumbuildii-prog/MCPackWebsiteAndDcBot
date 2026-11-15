// plots/grid.js — where a plot space goes. Every space owns a 64x64 CELL centred on it (cells.js),
// so all of this is arithmetic on one cell: one from a clicked block, or a whole field of them
// tiled across an area at a 64-block pitch - cells never overlap. The build area starts at the
// configured base width, centred in the cell. Nothing here needs coordinates typed by hand.
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { areaBox, bottomOf, CELL, cellAround, cellsOverlap } from "./cells.js";
import { baseArea, boxesOverlap, cfg, createPlot, listPlots, newField, plotName, plotSize } from "./plots.js";
import { maxUpgrades } from "./upgrade_build.js";

// A field is built in one synchronous pass, so the count has to stay sane: 500 spaces is already
// 500 regions for every regionAt() to walk past.
export const MAX_GRID_PLOTS = 500;

/** A would-be cell space: its cell, ground level and starting build area. */
function cellSpace(dimId, cell, groundY) {
    const box = areaBox({ dim: dimId, cell, groundY }, baseArea());
    return { min: box.min, max: box.max, cell, groundY, dim: dimId };
}

/**
 * The space a click on `pos` would create: a 64x64 cell centred on the block, the clicked block
 * as ground level (the saved volume starts 6 below it and runs to the build limit), and the base
 * width's build area centred in the cell (for width 20 that is x-10 .. x+9).
 * @param {any} pos
 * @param {string} [dimId]
 */
export function spaceBoundsAt(pos, dimId = "minecraft:overworld") {
    return cellSpace(dimId, cellAround(pos), Math.floor(pos.y));
}

/** The first existing space this box's cell (or, for a plain box, the box) would overlap. */
export function overlapsExisting(dimId, box) {
    const id = typeof dimId === "string" ? dimId : dimId.id;
    if (box.cell) {
        const probe = { dim: id, cell: box.cell };
        return listPlots().find((s) => s.dim === id && (cellsOverlap(s, probe) || boxesOverlap(s, box)));
    }
    return listPlots().find((s) => s.dim === id && boxesOverlap(s, box));
}

/**
 * Why a space cannot go here (undefined = it can). A cell space's ground (groundY) must leave room
 * for the plot's DEEPEST ground - every upgrade makes it one layer deeper, down to
 * groundY-6-maxUpgrades - above the world floor, and for the starter box above it under the build
 * limit. (Spaces placed before this rule still work: their ground stops at the floor, cells.js.)
 */
export function heightProblem(dimension, box) {
    const range = dimension.heightRange;
    const top = range.max - 1; // heightRange.max is exclusive
    if (box.groundY === undefined) {
        if (box.min.y < range.min) return `it would reach ${range.min - box.min.y} block(s) below the world floor (y ${range.min})`;
        if (box.max.y > top) return `it would reach ${box.max.y - top} block(s) above the world ceiling (y ${top})`;
        return undefined;
    }
    const g = box.groundY;
    const size = plotSize();
    const upgrades = maxUpgrades(Math.max(size.x, size.z));
    const deepest = bottomOf(g, upgrades);
    if (deepest < range.min) {
        const need = g + range.min - deepest;
        return upgrades
            ? `its ground is too low. Each of its ${upgrades} upgrades makes the ground 1 deeper, down to y ${deepest}, under the world floor (y ${range.min}). Use ground at y ${need} or higher`
            : `its ground would reach ${range.min - deepest} block(s) below the world floor (y ${range.min})`;
    }
    const above = Math.max(2, size.y - Math.max(0, Math.floor(cfg().layersBelowClick ?? 0)) - 1); // the starter box above the ground
    if (g + above > top) return `its ground is too high: the plot needs ${above} blocks above it, under the build limit (y ${top}). Use ground at y ${top - above} or lower`;
    return undefined;
}

/** Validate a box and turn it into a space. `field` names it "Plots <field> #n" (1 = single spaces). */
export function createSpaceBox(dimension, box, price, field = 1) {
    const bad = heightProblem(dimension, box);
    if (bad) return { ok: false, error: `That plot space does not fit here: ${bad}.` };
    const clash = overlapsExisting(dimension.id, box);
    if (clash) return { ok: false, error: `Its 64x64 cell would overlap ${plotName(clash)}. Stand further away.` };
    const cell = box.cell ? { cell: box.cell, groundY: box.groundY } : undefined;
    const res = createPlot(dimension.id, box.min, box.max, price, field, cell);
    if (res.ok) markCorners(res.plot);
    return res;
}

/** One space centred on the block the admin clicked. */
export function createSpaceAt(dimension, pos, price) {
    return createSpaceBox(dimension, spaceBoundsAt(pos, dimension.id), price);
}

/**
 * Tile an area (two corners) with plot cells at a 64-block pitch: every space's own 64x64 cell,
 * side by side; the road is the part of each cell outside its build area. Ground level is corner
 * A's y — the same meaning a single click has. `_gap` is accepted for old callers and ignored.
 * @returns {any} { ok, countX, countZ, count, boxes } or { ok: false, error }
 */
export function areaPlan(a, b, _gap, dimId = "minecraft:overworld") {
    const size = plotSize();
    const min = { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z) };
    const max = { x: Math.max(a.x, b.x), z: Math.max(a.z, b.z) };
    const spanX = max.x - min.x + 1;
    const spanZ = max.z - min.z + 1;
    const countX = Math.floor(spanX / CELL);
    const countZ = Math.floor(spanZ / CELL);
    if (countX < 1 || countZ < 1) {
        return { ok: false, error: `Your area is ${spanX}x${spanZ}, too small for even one ${CELL}x${CELL} plot cell.` };
    }
    const count = countX * countZ;
    if (count > MAX_GRID_PLOTS) {
        return {
            ok: false,
            error: `That would make ${count} spaces (${countX}x${countZ}). The limit is ${MAX_GRID_PLOTS} — use a smaller area.`,
        };
    }
    const groundY = Math.floor(a.y);
    const boxes = [];
    for (let gz = 0; gz < countZ; gz++) {
        for (let gx = 0; gx < countX; gx++) {
            boxes.push(cellSpace(dimId, { x: min.x + gx * CELL, z: min.z + gz * CELL }, groundY));
        }
    }
    return { ok: true, countX, countZ, count, boxes, size, gap: 0, pitch: CELL, groundY };
}

/**
 * Create every space of a plan. Spaces that would overlap something existing are SKIPPED rather
 * than failing the whole field — an admin filling an area next to an older one wants the rest.
 */
export function createArea(dimension, a, b, gap, price) {
    const plan = areaPlan(a, b, gap, dimension.id);
    if (!plan.ok) return plan;
    const created = [];
    let skipped = 0;
    let field; // taken on the first space that fits, so a fill that makes nothing uses no field
    for (const box of plan.boxes) {
        if (overlapsExisting(dimension.id, box) || heightProblem(dimension, box)) {
            skipped++;
            continue;
        }
        field ??= newField();
        const res = createSpaceBox(dimension, box, price, field);
        if (res.ok) created.push(res.plot);
        else skipped++;
    }
    if (!created.length) {
        const why = heightProblem(dimension, plan.boxes[0]); // one ground level for the whole field
        return { ok: false, error: why ? `No plot space fits there: ${why}.` : "Every space in that area overlapped something or did not fit." };
    }
    return { ok: true, plots: created, skipped, countX: plan.countX, countZ: plan.countZ };
}

/** /plotadmin grid: the same thing from a WorldEdit selection. */
export function createFromSelection(sel, gap, price) {
    return createArea(sel.dimension, { x: sel.min.x, y: sel.min.y, z: sel.min.z }, { x: sel.max.x, y: sel.min.y, z: sel.max.z }, gap, price);
}

// Optional nicety: drop the admin's chosen block on each space's four corners, on top of whatever
// is already there. Off by default (cfg().cornerBlock === "").
export function markCorners(slot, blockId = cfg().cornerBlock) {
    if (!blockId) return 0;
    let dimension;
    try {
        dimension = world.getDimension(slot.dim);
    } catch (e) {
        warnThrottled("plots.corners.dim", e);
        return 0;
    }
    const corners = [
        { x: slot.min.x, z: slot.min.z },
        { x: slot.max.x, z: slot.min.z },
        { x: slot.min.x, z: slot.max.z },
        { x: slot.max.x, z: slot.max.z },
    ];
    let placed = 0;
    for (const c of corners) {
        try {
            const top = dimension.getTopmostBlock(c, slot.min.y);
            const y = top ? top.location.y + 1 : slot.min.y;
            if (y > slot.max.y) continue;
            dimension.setBlockType({ x: c.x, y, z: c.z }, blockId);
            placed++;
        } catch (e) {
            // an unloaded chunk or a block id the admin typed wrong; the space itself is fine
            warnThrottled("plots.corners", e);
        }
    }
    return placed;
}
