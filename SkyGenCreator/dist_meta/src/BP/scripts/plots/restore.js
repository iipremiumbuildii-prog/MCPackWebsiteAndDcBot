// plots/restore.js — putting a space back and putting a plot into it (the block half of jobs.js).
//
//   restoreSteps   RELEASE: the space goes back to its unclaimed state. With a PRESET
//                  (presets.js) that is stamped over the whole cell. Without one, its own
//                  UNCLAIMED STATES (states.js): (a) the unclaimed cell over the whole cell, then
//                  (b) the unclaimed plot area on top, in the middle - each slab with a block in it
//                  is cleared, then the state's slabs are placed. No (a): the build area is cleared
//                  instead; no (a) and no (b): the old behaviour, the build area cleared and the
//                  size template stamped. A legacy space: its box + template. Then an upgraded
//                  plot's deeper ground (groundY-7 .. groundY-6-level) goes to air over the whole
//                  cell: a free space has nothing below groundY-6.
//   placeSaveSteps LOAD: an AREA save (every save made now) goes onto the space as it is (its
//                  unclaimed state; restored first if needed): the player's area centred in the
//                  cell, the region set to its width, the deny ring laid 1 outside its edge. An old
//                  full-cell save is stamped over the whole cell; an OLD box save is centred in the
//                  cell at the matching ground level, at its old width; no save = the space as it
//                  is, at the base width.
//
// THE WORLD'S HEIGHT: an area save lands with its bottom at groundY + saveFloor(m). Ground that
// would land under the world floor (a deep plot moved to low ground) is left out - the ground
// stops at the floor; a build that would stick out above the build limit is refused before
// anything changes ("height"), so nothing of a player's build is ever cut off. Presets, unclaimed
// states and templates load whatever fits.
import { GROUND_DEPTH, isCellSlot, areaBox, bottomOf, cellBox, centredArea, reachBox, topOf, validArea } from "./cells.js";
import { airSteps, clearSlabSteps, dimensionOf, evacuate, removeEntities, slotLoaded, stampSteps, tilesFit, tilesTop } from "./blockops.js";
import { presetOf, presetTileId } from "./presets.js";
import { genTileId, isAreaSave, isCellSave, placeGeneration } from "./saves.js";
import { dropGensIn, restoreGens } from "./saves_gens.js";
import { freeStateOf, freeTileId, placeTemplate, placeTemplateAt, stateBox } from "./states.js";
import { layDenyRing } from "./upgrade_build.js";
import { baseArea, cfg, plotName, plotSize, setBuildArea, touch } from "./plots.js";

/** Where an area save sits in a cell: its saved offsets (always centred), else centred. */
export function saveArea(m) {
    return validArea(m?.area) ?? centredArea(m?.size?.x ?? 1, m?.size?.z ?? 1);
}

/**
 * An area save's bottom relative to its ground: m.y0 (-6-level, every save since it is written),
 * else -6 - an area save written before y0 existed always started at groundY-6, whatever its level.
 */
export function saveFloor(m) {
    return Number.isInteger(m?.y0) ? m.y0 : -(GROUND_DEPTH - 1);
}

/** How many layers deeper than level 0 an area save's ground is (0 for one from before y0). */
export function saveDepth(m) {
    return Math.max(0, -saveFloor(m) - (GROUND_DEPTH - 1));
}

/** Where the tile offsets of an area or full-cell save count from in this cell space. */
export function saveOrigin(m, slot) {
    if (isCellSave(m)) return cellBox(slot).min;
    const a = saveArea(m);
    return { x: slot.cell.x + a.x0, y: slot.groundY + saveFloor(m), z: slot.cell.z + a.z0 };
}

/** Where an old fixed box sits in this cell space: centred, its ground at the space's ground. */
export function boxOriginIn(slot, size) {
    const below = Math.max(0, Math.floor(cfg().layersBelowClick ?? 0));
    const a = centredArea(size.x, size.z);
    return { x: slot.cell.x + a.x0, y: Math.max(bottomOf(slot.groundY), slot.groundY - below), z: slot.cell.z + a.z0 };
}

/**
 * Put the space back to how it looks while nobody holds it. Players inside go to spawn, entities
 * and gen records inside go. -> { ok, state?, template? } | { ok: false, reason, error? }
 */
export function* restoreSteps(slot, why) {
    const dim = dimensionOf(slot);
    if (!dim) return { ok: false, reason: "dimension" };
    if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    const reach = reachBox(slot); // the cell plus an upgraded plot's deeper ground
    evacuate(slot, why ?? `§e${plotName(slot)}§7 is being cleared, so you were sent to spawn.`, reach);
    removeEntities(slot, reach);
    dropGensIn(slot);
    yield;
    let out;
    if (!isCellSlot(slot)) {
        yield* airSteps(dim, slot);
        const tpl = yield* placeTemplate(slot, dim);
        out = { ok: true, template: tpl.placed > 0 };
    } else if (presetOf(slot)) {
        // The space's preset, over the whole cell.
        const p = presetOf(slot);
        const res = yield* stampSteps(dim, cellBox(slot), p.tiles, (i) => presetTileId(p.id, p.gen, i), false);
        if (!res.ok) return { ok: false, reason: "error", error: res.error };
        out = { ok: true, state: true, preset: p.name };
    } else {
        // (a) the unclaimed cell first, then (b) the unclaimed plot area on top, in the middle.
        const cellSt = freeStateOf(slot, "cell");
        const areaSt = freeStateOf(slot, "area");
        if (cellSt) {
            const res = yield* stampSteps(dim, cellBox(slot), cellSt.tiles, (i) => freeTileId(slot.id, cellSt.gen, i, "cell"), false);
            if (!res.ok) return { ok: false, reason: "error", error: res.error };
        } else {
            // No unclaimed cell: the old behaviour - the build area to air (then the area state or
            // the template below).
            yield* clearSlabSteps(dim, { min: { ...slot.min }, max: { ...slot.max } });
        }
        if (areaSt) {
            const box = stateBox(slot, areaSt, "area");
            const res = yield* stampSteps(dim, box, areaSt.tiles, (i) => freeTileId(slot.id, areaSt.gen, i, "area"), false);
            if (!res.ok) return { ok: false, reason: "error", error: res.error };
        }
        if (cellSt || areaSt) out = { ok: true, state: true, cell: !!cellSt, area: !!areaSt };
        else {
            const tpl = yield* placeTemplateAt(plotSize(), boxOriginIn(slot, plotSize()), dim);
            out = { ok: true, template: tpl.placed > 0 };
        }
    }
    if (isCellSlot(slot) && reach.min.y < bottomOf(slot.groundY)) {
        yield* clearSlabSteps(dim, { min: reach.min, max: { ...reach.max, y: bottomOf(slot.groundY) - 1 } });
    }
    slot.clean = true;
    if (!slot.ownerId && isCellSlot(slot)) setBuildArea(slot, baseArea(slot), 0); // nobody's: base width
    touch();
    return out;
}

/** A save's home in this space's frame (cell spaces: relative to the cell; legacy: the box). */
export function homeFor(m, slot, origin) {
    if (!m?.home) return undefined;
    if (!isCellSlot(slot) || m.homeAt === "cell") return { ...m.home };
    const cellMin = cellBox(slot).min;
    return { x: origin.x + m.home.x - cellMin.x, y: origin.y + m.home.y - cellMin.y, z: origin.z + m.home.z - cellMin.z };
}

/**
 * Can this save go into this space at all? -> undefined, or the reason: "cell" (needs a cell
 * space), "size" (not the right width) or "height" (its build would stick out above the build
 * limit there - a space on lower ground takes it).
 */
export function saveMismatch(m, slot) {
    if (!m?.gen) return undefined;
    if (isAreaSave(m) || isCellSave(m)) {
        if (!isCellSlot(slot)) return "cell";
        const box = isAreaSave(m) ? areaBox(slot, saveArea(m), m.level) : cellBox(slot);
        if (!tilesFit(box, m.tiles)) return "size";
        return tilesTop(saveOrigin(m, slot), m.tiles) > topOf(slot.dim) ? "height" : undefined;
    }
    if (isCellSlot(slot)) {
        // an old box always fits across a cell; its top has to fit under the build limit
        return m.size && boxOriginIn(slot, m.size).y + m.size.y - 1 > topOf(slot.dim) ? "height" : undefined;
    }
    const s = { x: slot.max.x - slot.min.x + 1, y: slot.max.y - slot.min.y + 1, z: slot.max.z - slot.min.z + 1 };
    return m.size && m.size.x === s.x && m.size.y === s.y && m.size.z === s.z ? undefined : "size";
}

/**
 * Put the plot `m` (may be undefined: a brand new plot) into `slot`. The caller has checked
 * saveMismatch(). -> { ok, home } | { ok: false, reason, error? }
 */
export function* placeSaveSteps(slot, m) {
    const dim = dimensionOf(slot);
    if (!dim) return { ok: false, reason: "dimension" };
    if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
    const bad = saveMismatch(m, slot);
    if (bad) return { ok: false, reason: bad, size: m?.size };
    let origin = slot.min;
    if (m?.gen && isAreaSave(m)) {
        // The space is in its unclaimed state; only the player's area changes, slab by slab.
        if (!slot.clean) {
            const cleared = yield* restoreSteps(slot);
            if (!cleared.ok) return cleared;
        }
        const area = saveArea(m);
        const box = areaBox(slot, area, m.level); // groundY-6-level: its deeper ground too
        evacuate(slot, `§e${plotName(slot)}§7 is being loaded, so you were sent to spawn.`, box);
        removeEntities(slot, box);
        dropGensIn(slot);
        yield;
        // Tiles count from the save's own bottom (groundY + y0); what would land under the world
        // floor here is left out.
        const res = yield* stampSteps(dim, box, m.tiles, (i) => genTileId(m, i), true, saveOrigin(m, slot));
        if (!res.ok) return { ok: false, reason: "error", error: res.error };
        origin = cellBox(slot).min;
        setBuildArea(slot, area, m.level ?? 0);
        layDenyRing(dim, box, slot.groundY, saveDepth(m)); // under the saved ground's own floor; none at the full 64
    } else if (m?.gen && isCellSave(m)) {
        // The whole cell, exactly as saved: whatever is there now is cleared slab by slab.
        const box = cellBox(slot);
        evacuate(slot, `§e${plotName(slot)}§7 is being loaded, so you were sent to spawn.`);
        removeEntities(slot);
        dropGensIn(slot);
        yield;
        const res = yield* stampSteps(dim, box, m.tiles, (i) => genTileId(m, i), true);
        if (!res.ok) return { ok: false, reason: "error", error: res.error };
        origin = box.min;
        setBuildArea(slot, validArea(m.area) ?? baseArea(slot), m.level ?? 0);
    } else {
        if (!slot.clean) {
            const cleared = yield* restoreSteps(slot);
            if (!cleared.ok) return cleared;
        }
        if (m?.gen && isCellSlot(slot)) {
            origin = boxOriginIn(slot, m.size);
            const box = { min: origin, max: { x: origin.x + m.size.x - 1, y: origin.y + m.size.y - 1, z: origin.z + m.size.z - 1 } };
            yield* airSteps(dim, box);
            const placed = yield* placeGeneration(m, origin, dim);
            if (!placed.ok) return { ok: false, reason: "error", error: placed.error };
            setBuildArea(slot, centredArea(m.size.x, m.size.z), 0); // its old width
            layDenyRing(dim, slot, slot.groundY);
        } else if (m?.gen) {
            const placed = yield* placeGeneration(m, slot.min, dim); // legacy space, legacy save
            if (!placed.ok) return { ok: false, reason: "error", error: placed.error };
        } else if (isCellSlot(slot)) {
            setBuildArea(slot, baseArea(slot), 0); // a brand new plot: the space as it is
        }
    }
    if (m?.gen) restoreGens(m, slot, m.gensAt === "cell" && isCellSlot(slot) ? cellBox(slot).min : origin);
    return { ok: true, home: homeFor(m, slot, origin) };
}

/** Where the build area of a cell space would be at this area and level (for the upgrade and tests). */
export function buildBoxOf(slot, area, level = slot.level) {
    return areaBox(slot, area, level);
}
