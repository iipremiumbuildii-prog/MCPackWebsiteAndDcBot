// plots/presets.js — NAMED UNCLAIMED STATES ("presets"). An admin saves how a FREE space's whole
// 64x64 cell looks (groundY-6 up to the build limit) under a name, e.g. "Default", and points any
// number of spaces at it (the Plot Selection Wand, plotwand.js). A released space with a preset is
// put back to it over its whole cell (restore.js). A space with no preset keeps its own two saved
// states (states.js) and, failing those, the template - so nothing that worked before changes.
//
// Stored like every plot structure, by GENERATION: the new slabs first, the Store flushed, only
// then the old generation deleted. One structure per 64-high slab with a block in it, cut to the
// layers that do; empty slabs are not stored (restoring clears them). Blocks only: a state with
// mobs baked in would breed. A preset fits every cell space: whatever of it would land outside
// the world's height there (a cell on high ground) is left out when it is stamped (blockops.js).
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { safeDelete } from "../we/struct.js";
import { captureSlabsSteps, tilesFit } from "./blockops.js";
import { cellBox, isCellSlot, sizeOfBox } from "./cells.js";
import { listPlots, touch } from "./plots.js";

export const PRESET_PREFIX = "sgplotpre:";
export const NAME_MAX = 24;

// list: preset id -> { name, gen, tiles: [{ off, size }], size, savedAt }
const store = new Store("plotpresets", () => ({ next: 1, list: {} }));

function data() {
    const d = store.data;
    if (!d.list) d.list = {};
    if (!Number.isInteger(d.next)) d.next = 1;
    return d;
}

export function presetTileId(id, gen, index) {
    return `${PRESET_PREFIX}p${id}_g${gen}_${index}`;
}

function tileIds(id, p) {
    const out = [];
    for (let i = 0; i < Math.max(1, p?.tiles?.length ?? 0); i++) out.push(presetTileId(id, p.gen, i));
    return out;
}

/** A preset name as typed: colour codes out, trimmed, at most NAME_MAX characters. */
export function cleanName(name) {
    return String(name ?? "").replace(/§./g, "").trim().slice(0, NAME_MAX);
}

/** Every saved preset, by name: [{ id, name, gen, tiles, size, savedAt }]. */
export function listPresets() {
    return Object.entries(data().list)
        .filter(([, p]) => p?.gen)
        .map(([id, p]) => ({ ...p, id }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function getPreset(id) {
    if (id === undefined || id === null) return undefined;
    const p = data().list[String(id)];
    return p?.gen ? { ...p, id: String(id) } : undefined;
}

export function presetByName(name) {
    const want = cleanName(name).toLowerCase();
    return listPresets().find((p) => p.name.toLowerCase() === want);
}

/** Can this preset go into this space's cell (a cell space, and not taller than its cell)? */
export function presetFits(slot, preset) {
    return !!preset && isCellSlot(slot) && tilesFit(cellBox(slot), preset.tiles);
}

/** The preset a released space goes back to, or undefined (none set, deleted, or does not fit). */
export function presetOf(slot) {
    if (slot?.preset === undefined) return undefined;
    const p = getPreset(slot.preset);
    return presetFits(slot, p) ? p : undefined;
}

export function spacesUsing(id) {
    return listPlots().filter((s) => s.preset !== undefined && String(s.preset) === String(id));
}

/** Point a space at a preset (undefined: back to its own saved states). The blocks are not touched. */
export function setPresetOf(slot, id) {
    if (id === undefined) delete slot.preset;
    else slot.preset = String(id);
    touch();
}

/**
 * Capture the free space's whole cell as the preset `name` (a new one, or a new generation of the
 * one with that name). One structure call per yield; the world is only READ.
 * @returns {any} { ok, id, name, slabs, updated } | { ok: false, error }
 */
export function* capturePreset(slot, dimension, name) {
    if (!isCellSlot(slot)) return { ok: false, error: "that space is closer than 64 blocks to another one (legacy)" };
    const clean = cleanName(name);
    if (!clean) return { ok: false, error: "a preset needs a name" };
    const d = data();
    const old = presetByName(clean);
    const id = old ? old.id : String(d.next);
    const gen = (old?.gen ?? 0) + 1;
    const box = cellBox(slot);
    const written = [];
    try {
        yield* captureSlabsSteps(dimension, box, (n) => presetTileId(id, gen, n), false, written);
    } catch (e) {
        for (const w of written) safeDelete(w.id);
        warnThrottled("plots.capturePreset", e);
        return { ok: false, error: `${e}` };
    }
    if (!old) d.next += 1;
    const kept = old ? old.name : clean; // an update keeps the name as first written
    const tiles = written.map((w) => ({ off: w.off, size: w.size }));
    d.list[id] = { name: kept, gen, tiles, size: sizeOfBox(box), savedAt: Date.now() };
    store.flush(); // points at the new generation before the old one goes
    if (old) for (const tid of tileIds(id, old)) safeDelete(tid);
    return { ok: true, id, name: kept, slabs: written.length, updated: !!old };
}

/** Delete a preset; the spaces that used it go back to their own saved states. -> spaces unset */
export function deletePreset(id) {
    const p = getPreset(id);
    if (!p) return -1;
    const users = spacesUsing(p.id);
    for (const s of users) delete s.preset;
    if (users.length) touch();
    delete data().list[p.id];
    store.flush();
    for (const tid of tileIds(p.id, p)) safeDelete(tid);
    return users.length;
}

/** Startup: sgplotpre: structures no preset points at go. -> how many were removed */
export function initPresets(ids) {
    const wanted = new Set();
    for (const p of listPresets()) for (const tid of tileIds(p.id, p)) wanted.add(tid);
    let removed = 0;
    for (const tid of ids) {
        if (!tid.startsWith(PRESET_PREFIX) || wanted.has(tid)) continue;
        safeDelete(tid);
        removed++;
    }
    return removed;
}
