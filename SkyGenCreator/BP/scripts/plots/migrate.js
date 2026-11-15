// plots/migrate.js — spaces from before cells existed, and the legacy check. Every space gets its
// 64x64 cell (cells.js); one whose cell would overlap another space's cell stays LEGACY (the old
// fixed box, old saves, the template clear) and Admin > Plots asks for a re-layout.
import { redefineRegion, getRegion } from "../world/regions.js";
import { bottomOf, CELL, cellsOverlap, isCellSlot, topOf, worldSpan } from "./cells.js";
import { cfg, listPlots, touch } from "./plots.js";

/** Spaces whose cells overlap another space's cell (they stay legacy). */
export function overlappingSpaces() {
    const list = listPlots().filter((s) => s.cell);
    const out = new Set();
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            if (!cellsOverlap(list[i], list[j])) continue;
            out.add(list[i]);
            out.add(list[j]);
        }
    }
    return out;
}

/**
 * Give every space its cell. A space from before cells gets the cell its box is centred in and a
 * ground level (the old "layers under the click"); then every space whose cell overlaps another
 * one is LEGACY (the old fixed box, unchanged), and every other one becomes a cell space: its
 * region runs from groundY-6 to the build limit at its old width. `canConvert(slot)` may hold a
 * space back (a job is running on it); it is converted on a later pass. Idempotent.
 * @param {(slot: any) => boolean} [canConvert]
 */
export function migrateCells(canConvert = (_slot) => true) {
    let changed = false;
    const below = Math.max(0, Math.floor(cfg().layersBelowClick ?? 0));
    for (const s of listPlots()) {
        if (s.cell) continue;
        const w = s.max.x - s.min.x + 1;
        const d = s.max.z - s.min.z + 1;
        s.cell = { x: s.min.x - Math.floor((CELL - w) / 2), z: s.min.z - Math.floor((CELL - d) / 2) };
        s.groundY = Math.min(s.min.y + below, s.max.y);
        s.level = 0;
        s.legacy = true; // until the pass below finds it clear of every neighbour
        changed = true;
    }
    const clash = overlappingSpaces();
    for (const s of listPlots()) {
        if (clash.has(s)) {
            if (!s.legacy) {
                s.legacy = true; // should never happen: placement refuses overlapping cells
                changed = true;
            }
            continue;
        }
        if (!s.legacy || !canConvert(s)) continue;
        const w = Math.min(CELL, s.max.x - s.min.x + 1);
        const d = Math.min(CELL, s.max.z - s.min.z + 1);
        s.legacy = false;
        const area = { x0: s.min.x - s.cell.x, z0: s.min.z - s.cell.z, w, d };
        // A placed plot's home was relative to the old box; a cell space's is relative to the cell.
        if (s.home) s.home = { x: s.home.x + area.x0, y: s.home.y + s.min.y - bottomOf(s.groundY), z: s.home.z + area.z0 };
        // The region never reaches under the world floor (an old box at the bottom of the world
        // gets a cell that would); the cell's frame (cells.js) still counts from groundY-6.
        s.min = { x: s.min.x, y: Math.max(bottomOf(s.groundY), worldSpan(s.dim).min), z: s.min.z };
        s.max = { x: s.cell.x + area.x0 + w - 1, y: Math.max(s.min.y, topOf(s.dim)), z: s.cell.z + area.z0 + d - 1 };
        if (getRegion(s.region)) redefineRegion(s.region, s.dim, s.min, s.max);
        changed = true;
    }
    if (changed) touch();
    return clash.size;
}

/** Legacy spaces (closer than 64 to another space), for the admin warning. */
export function legacySpaces() {
    return listPlots().filter((s) => !isCellSlot(s));
}
