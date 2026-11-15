// plots/states.js — what a FREE space looks like, so a released plot can be put back. Two
// UNCLAIMED STATES per space, each saved separately by an admin (Admin > Plots, and each plot's
// own config screen), and restored in this order when a claimed plot is released:
//   (a) CELL   the whole 64x64 cell as it looks with nobody on it, groundY-6 up to the build limit
//              - sgplotfree:<space id>_g<gen>_<n>
//   (b) AREA   just the plot's own BASE area in the middle of the cell (same height), as a fresh
//              unclaimed plot looks (grass, border...) - sgplotfree:<space id>a_g<gen>_<n>
// One structure per 64-high slab that has any block in it, cut to the layers that do; only the
// part inside the world's height is captured (cells.js), offsets counting from the box's corner.
// A space with only (a) uses (a); with neither, the fallback is today's: the build area to air,
// then the starter TEMPLATE (per plot size, also what legacy spaces use).
//
// Written like a plot save, by GENERATION: the new structures first, the Store flushed, only then
// the old generation deleted - a crash leaves one complete state. Blocks only (no entities): a
// starting state with mobs baked in would breed copies.
import { StructureSaveMode, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { safeDelete } from "../we/struct.js";
import { captureSlabsSteps, placeTilesSteps } from "./blockops.js";
import { areaBox, cellBox, isCellSlot, sizeOfBox, tilesIn, validArea } from "./cells.js";
import { presetOf } from "./presets.js";
import { baseArea, listPlots, sizeKey, sizeOfSlot } from "./plots.js";

export const TEMPLATE_PREFIX = "sgplot:tpl_";
export const FREE_PREFIX = "sgplotfree:";
export const STATE_KINDS = ["cell", "area"];

const tplStore = new Store("plottpl", () => ({}));
// space id -> { gen, tiles, size, groundY, cell, area?, savedAt }
const stores = { cell: new Store("plotfree", () => ({})), area: new Store("plotfreearea", () => ({})) };

// ---------------------------------------------------------------------------------------------
// Unclaimed states
// ---------------------------------------------------------------------------------------------

export function freeTileId(spaceId, gen, index, kind = "cell") {
    return `${FREE_PREFIX}${spaceId}${kind === "area" ? "a" : ""}_g${gen}_${index}`;
}

function stateIds(spaceId, st, kind) {
    const out = [];
    for (let i = 0; i < Math.max(1, st?.tiles?.length ?? 0); i++) out.push(freeTileId(spaceId, st.gen, i, kind));
    return out;
}

/** The space's unclaimed state of this kind, or undefined (none saved, or saved for another cell). */
export function freeStateOf(slot, kind = "cell") {
    const st = stores[kind]?.data[slot?.id];
    if (!st?.gen || !isCellSlot(slot)) return undefined;
    if (st.groundY !== slot.groundY || st.cell?.x !== slot.cell.x || st.cell?.z !== slot.cell.z) return undefined;
    return st;
}

export function hasFreeState(slot, kind = "cell") {
    return !!freeStateOf(slot, kind);
}

/** Where a saved state goes: the whole cell, or the plot area it was saved from. */
export function stateBox(slot, st, kind) {
    if (kind !== "area") return cellBox(slot);
    return areaBox(slot, validArea(st?.area) ?? baseArea(slot));
}

/**
 * Capture the free space as its unclaimed state of this kind: the whole cell, or the base plot
 * area in its middle. One structure call per tick; slabs with no block at all are skipped
 * (restoring them just clears them). The world is only READ.
 * @returns {any} { ok, slabs } | { ok: false, error }
 */
export function* captureFreeState(slot, dimension, kind = "cell") {
    if (!isCellSlot(slot)) return { ok: false, error: "that space is closer than 64 blocks to another one (legacy)" };
    const store = stores[kind];
    if (!store) return { ok: false, error: `unknown state "${kind}"` };
    const old = store.data[slot.id];
    const gen = (old?.gen ?? 0) + 1;
    const area = kind === "area" ? baseArea(slot) : undefined;
    const box = kind === "area" ? areaBox(slot, area) : cellBox(slot);
    const written = [];
    try {
        yield* captureSlabsSteps(dimension, box, (n) => freeTileId(slot.id, gen, n, kind), false, written);
    } catch (e) {
        for (const w of written) safeDelete(w.id);
        warnThrottled("plots.captureFreeState", e);
        return { ok: false, error: `${e}` };
    }
    store.data[slot.id] = {
        gen,
        tiles: written.map((w) => ({ off: w.off, size: w.size })),
        size: sizeOfBox(box),
        groundY: slot.groundY,
        cell: { ...slot.cell },
        area,
        savedAt: Date.now(),
    };
    store.flush(); // points at the new generation before the old one goes
    if (old?.gen) for (const id of stateIds(slot.id, old, kind)) safeDelete(id);
    return { ok: true, slabs: written.length };
}

/** Forget a space's unclaimed state(s): one kind, or both (a deleted space). */
export function deleteFreeState(spaceId, kind) {
    let gone = false;
    for (const k of kind ? [kind] : STATE_KINDS) {
        const store = stores[k];
        const st = store?.data[spaceId];
        if (!st) continue;
        if (st.gen) for (const id of stateIds(spaceId, st, k)) safeDelete(id);
        delete store.data[spaceId];
        store.flush();
        gone = true;
    }
    return gone;
}

/** Spaces (cell spaces only) with neither a preset (presets.js) nor an unclaimed CELL state saved. */
export function spacesWithoutState() {
    return listPlots().filter((s) => isCellSlot(s) && !freeStateOf(s) && !presetOf(s));
}

// ---------------------------------------------------------------------------------------------
// Templates: one shared starting box per plot size (the fallback)
// ---------------------------------------------------------------------------------------------

function templates() {
    return tplStore.data;
}

export function templateFor(size) {
    return templates()[sizeKey(size)];
}

function templateId(key, index) {
    return `${TEMPLATE_PREFIX}${key}_${index}`;
}

/** Capture a box as THE starting state for every space of its size. `box` defaults to the slot. */
export function captureTemplate(slot, dimension, box = slot) {
    const size = sizeOfSlot(box);
    const key = sizeKey(size);
    const parts = tilesIn(box, dimension); // what is inside the world; offsets from box.min
    if (!parts.length) return { ok: false, error: "that box is outside the world's height" };
    const written = [];
    try {
        for (let i = 0; i < parts.length; i++) {
            const id = templateId(key, i);
            safeDelete(id);
            world.structureManager.createFromWorld(id, dimension, parts[i].from, parts[i].to, {
                saveMode: StructureSaveMode.World,
                includeEntities: false, // a starting state with mobs baked in would breed copies
            });
            written.push(id);
        }
    } catch (e) {
        for (const id of written) safeDelete(id);
        return { ok: false, error: `${e}` };
    }
    templates()[key] = { size, tiles: parts.map((t) => ({ off: t.off, size: t.size })), savedAt: Date.now() };
    tplStore.save();
    return { ok: true, size };
}

export function deleteTemplate(size) {
    const key = sizeKey(size);
    const tpl = templates()[key];
    if (!tpl) return false;
    for (let i = 0; i < tpl.tiles.length; i++) safeDelete(templateId(key, i));
    delete templates()[key];
    tplStore.save();
    return true;
}

/**
 * Stamp the template of `size` with its min corner at `at`, if one exists: what fits the world's
 * height there (a space near the build limit gets the bottom of it). One yield per tile.
 */
export function* placeTemplateAt(size, at, dimension) {
    const key = sizeKey(size);
    const tpl = templates()[key];
    if (!tpl) return { ok: true, placed: 0 };
    return yield* placeTilesSteps(dimension, at, tpl.tiles, (i) => templateId(key, i), false);
}

/** A legacy space's template: its own box. */
export function* placeTemplate(slot, dimension) {
    return yield* placeTemplateAt(sizeOfSlot(slot), slot.min, dimension);
}

export function templateCount() {
    return Object.keys(templates()).length;
}

// ---------------------------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------------------------

/** Every sgplot:tpl_ id still in use (saves.js keeps them out of its orphan sweep). */
export function templateIds() {
    const out = new Set();
    for (const [key, tpl] of Object.entries(templates())) {
        for (let i = 0; i < tpl.tiles.length; i++) out.add(templateId(key, i));
    }
    return out;
}

/** Drop the states of spaces that no longer exist and sgplotfree: structures nothing points at. */
export function initStates(ids) {
    const alive = new Set(listPlots().map((s) => String(s.id)));
    const wanted = new Set();
    for (const kind of STATE_KINDS) {
        for (const key of Object.keys(stores[kind].data)) if (!alive.has(String(key))) deleteFreeState(key, kind);
        for (const [key, st] of Object.entries(stores[kind].data)) if (st.gen) for (const id of stateIds(key, st, kind)) wanted.add(id);
    }
    let removed = 0;
    for (const id of ids) {
        if (!id.startsWith(FREE_PREFIX) || wanted.has(id)) continue;
        safeDelete(id);
        removed++;
    }
    return removed;
}
