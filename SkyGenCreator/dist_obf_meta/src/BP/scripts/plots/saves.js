// plots/saves.js — the portable plot itself: persistent structures per PLOT KEY (a player id, or
// "team:<id>" for a team plot - see keys.js), plus the manifest that says which generation is
// current, where its home is, who it trusts, its rules, its build area and which gens are parked.
//
// THE SAVE IS THE PLAYER'S AREA (m.fmt === "area"): the space's current BUILD AREA only - its width
// after upgrades, centred in the cell - from groundY-6-level up to the build limit, one structure
// per 64-high slab that has anything in it, cut to the layers that do (empty slabs are not stored:
// loading clears them). It carries the build area (m.area: offsets in the cell, m.level: upgrades),
// so the width travels with it; the rest of the cell is the space's unclaimed state (presets.js /
// states.js). m.y0 is the save's bottom relative to its ground (groundY-6-level = -6-level): tile
// offsets count from there, and a load puts that bottom at the new space's groundY + y0. A save
// without y0 was written before it existed, when an area save always started at groundY-6
// (restore.js saveFloor). Only the part inside the world is captured: on low ground the deeper
// ground stops at the world floor (cells.js). Two older formats still load (restore.js): a
// full-cell save (m.fmt === "cell", the whole 64x64 cell) and the OLD fixed 20x15x20 box (no fmt).
// The next save of either stores just the area.
//
// NEVER LOSE A SAVE. Structure ids must be unique, so a save is written by GENERATION:
//   1. write   sgplot:<sid>_g<N+1>_<tile>   (StructureSaveMode.World — survives a restart)
//   2. update the manifest in the Store and flush it
//   3. only then delete generation N
// A crash at any point leaves at least one complete generation on disk. Ids that no manifest
// references are swept up on init(). Gens: saves_gens.js. Templates and unclaimed states: states.js.
import { StructureSaveMode, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { safeDelete } from "../we/struct.js";
import { captureSlabsSteps, placeTilesSteps } from "./blockops.js";
import { areaOf, isCellSlot, saveBoxOf, sizeOfBox, tilesIn } from "./cells.js";
import { cfg } from "./plots.js";
import { initPresets, PRESET_PREFIX } from "./presets.js";
import { initStates, templateCount, templateIds } from "./states.js";

export const SAVE_PREFIX = "sgplot:";

const saveStore = new Store("plotsaves", () => ({}));

let parkedCounts; // ownerId -> parked gens, rebuilt lazily (see parkedGensOf)

function saves() {
    return saveStore.data;
}

/** Write the manifests out now rather than in two seconds: a save must survive a crash. */
export function flushSaves() {
    parkedCounts = undefined;
    saveStore.flush();
}

export function manifestOf(playerId) {
    return saves()[playerId];
}

export function hasSave(playerId) {
    const m = manifestOf(playerId);
    return !!m && !!m.gen;
}

export function allManifests() {
    return Object.values(saves());
}

/** Is this an old FULL-CELL save (the whole 64x64 cell, from before saves were just the area)? */
export function isCellSave(m) {
    return m?.fmt === "cell";
}

/** Is this an AREA save (the player's build area only - every save made now)? */
export function isAreaSave(m) {
    return m?.fmt === "area";
}

// Structure ids are namespace:name, so a player id (numeric, often negative) is folded to
// [a-z0-9_] and kept in the manifest. The suffix loop makes a collision between two folded ids
// impossible rather than merely unlikely.
function makeSid(playerId) {
    const base = String(playerId).toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 24) || "p";
    const taken = new Set(allManifests().map((m) => m.sid));
    if (!taken.has(base)) return base;
    for (let i = 2; i < 1000; i++) {
        if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
    }
    return `${base}_${Date.now().toString(36)}`;
}

export function ensureManifest(playerId, playerName) {
    let m = saves()[playerId];
    if (!m) {
        m = {
            id: playerId,
            sid: makeSid(playerId),
            name: playerName,
            gen: 0,
            size: undefined,
            tiles: [],
            trusted: [],
            home: undefined,
            gens: [],
            created: Date.now(),
            savedAt: 0,
            slot: undefined,
            // Stamped when the plot is new, so an admin changing the defaults later does not
            // quietly change the rules of plots that already exist. No PvP rule: PvP is on while
            // the plot is open and off while it is closed (keys.js rulesOf).
            rules: { visitors: cfg().defaultVisitors !== false },
        };
        saves()[playerId] = m;
        flushSaves();
    }
    if (playerName && m.name !== playerName) m.name = playerName;
    return m;
}

/** The structure id of tile `index` of the manifest's CURRENT generation. */
export function genTileId(m, index, gen = m.gen) {
    return `${SAVE_PREFIX}${m.sid}_g${gen}_${index}`;
}

function generationIds(m, gen) {
    const count = Math.max(1, m.tiles?.length ?? 1);
    const out = [];
    for (let i = 0; i < count; i++) out.push(genTileId(m, i, gen));
    return out;
}

// ---------------------------------------------------------------------------------------------
// Writing a generation
// ---------------------------------------------------------------------------------------------

/**
 * Capture the blocks (and, when saveEntities is on, the entities) of the space's saved volume -
 * its build area (saveBoxOf), or a legacy space's box - into a new generation. One `yield` per structure, so
 * the caller spreads the work over ticks. Empty cell slabs cost a few containsBlock and no tick.
 * Only the part inside the world's height is captured (offsets still count from the box's corner).
 * The world is only ever READ here — a failure leaves both the world and the old save untouched.
 * @returns {any} { ok: true, gen } | { ok: false, error }
 */
export function* writeGeneration(slot, dimension, { includeEntities = true } = {}) {
    const m = ensureManifest(slot.ownerId, slot.ownerName);
    const cell = isCellSlot(slot);
    const box = saveBoxOf(slot); // the plot's frame: on low ground it can reach under the world
    const nextGen = (m.gen ?? 0) + 1;
    const written = [];
    try {
        if (cell) yield* captureSlabsSteps(dimension, box, (n) => genTileId(m, n, nextGen), includeEntities, written);
        else {
            for (const t of tilesIn(box, dimension)) {
                const id = genTileId(m, written.length, nextGen);
                safeDelete(id); // a half-written generation from an earlier crash
                world.structureManager.createFromWorld(id, dimension, t.from, t.to, {
                    saveMode: StructureSaveMode.World,
                    includeEntities,
                });
                written.push({ id, off: t.off, size: t.size });
                yield;
            }
        }
    } catch (e) {
        for (const w of written) safeDelete(w.id);
        warnThrottled("plots.writeGeneration", e);
        return { ok: false, error: `${e}` };
    }
    const oldIds = m.gen ? generationIds(m, m.gen) : [];
    m.gen = nextGen;
    m.tiles = written.map((w) => ({ off: w.off, size: w.size }));
    m.size = sizeOfBox(box);
    if (cell) {
        m.fmt = "area";
        m.area = areaOf(slot);
        m.level = slot.level ?? 0;
        m.y0 = box.min.y - slot.groundY; // where the tiles count from: -6-level under the ground
        m.homeAt = "cell"; // a cell space keeps its home relative to the cell's corner
    } else {
        delete m.fmt;
        delete m.area;
        delete m.y0;
        delete m.homeAt;
    }
    m.trusted = (slot.trusted ?? []).map((t) => ({ id: t.id, name: t.name }));
    m.home = slot.home ? { ...slot.home } : undefined;
    m.savedAt = Date.now();
    m.name = slot.ownerName ?? m.name;
    flushSaves(); // the manifest must point at the NEW generation before the old one goes
    yield;
    for (const id of oldIds) safeDelete(id);
    return { ok: true, gen: nextGen };
}

/** Stamp an OLD-format generation with its min corner at `origin` (what fits the world). One yield per tile. */
export function* placeGeneration(m, origin, dimension) {
    if (!m?.gen) return { ok: true, placed: 0 };
    return yield* placeTilesSteps(dimension, origin, m.tiles, (i) => genTileId(m, i), true);
}

/**
 * Move a manifest to another key (the structures are named by its sid, so nothing is copied).
 * The caller has checked that nothing is running on either key and that `toKey` holds no build.
 */
export function moveManifest(fromKey, toKey) {
    const m = saves()[fromKey];
    if (!m) return undefined;
    const old = saves()[toKey];
    if (old?.paid) m.paid = true; // an empty record at the target only ever carries the paid flag
    delete saves()[fromKey];
    m.id = toKey;
    saves()[toKey] = m;
    flushSaves();
    return m;
}

/** Swap the manifests of two keys in one write (either side may be missing). */
export function swapManifests(a, b) {
    const ma = saves()[a];
    const mb = saves()[b];
    delete saves()[a];
    delete saves()[b];
    if (ma) {
        ma.id = b;
        saves()[b] = ma;
    }
    if (mb) {
        mb.id = a;
        saves()[a] = mb;
    }
    flushSaves();
}

/**
 * Take the PARKED gen records out of a manifest (an unloaded plot's gens) so the caller can hand
 * them back as eggs. Written out before it returns: a crash afterwards can lose them, never
 * leave them both parked and handed out. A live autosave snapshot is not parked and is dropped.
 */
export function takeParkedGens(key) {
    const m = saves()[key];
    if (!m) return [];
    const parked = m.gensLive ? [] : (m.gens ?? []).map((g) => g.r);
    m.gens = [];
    m.gensLive = false;
    flushSaves();
    return parked;
}

/** Wipe a player's saved plot for good. Returns the number of structures removed. */
export function deleteSave(playerId) {
    const m = saves()[playerId];
    if (!m) return 0;
    let removed = 0;
    // Tile counts differ between generations; only the current one's is known, so a generous
    // bound catches older leftovers too (safeDelete of a missing id is a no-op).
    const count = Math.max(8, m.tiles?.length ?? 1);
    for (let gen = 1; gen <= (m.gen ?? 0); gen++) {
        for (let i = 0; i < count; i++) {
            safeDelete(genTileId(m, i, gen));
            if (gen === m.gen && i < Math.max(1, m.tiles?.length ?? 1)) removed++;
        }
    }
    delete saves()[playerId];
    flushSaves();
    return removed;
}

/**
 * How many gens this player has parked in an unloaded plot. gens/registry.js adds this to its own
 * count so unloading is not a way around the gen limit (late-bound: gens must not import plots).
 */
export function parkedGensOf(playerId) {
    if (!parkedCounts) {
        parkedCounts = new Map();
        for (const m of allManifests()) {
            if (m.gensLive) continue; // an autosave snapshot of gens that are still in the world
            for (const g of m.gens ?? []) {
                const owner = g.r?.o;
                if (!owner) continue;
                parkedCounts.set(owner, (parkedCounts.get(owner) ?? 0) + 1);
            }
        }
    }
    return parkedCounts.get(playerId) ?? 0;
}

// ---------------------------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------------------------

/** Every structure id this module still needs. Anything else under sgplot: is an orphan. */
function wantedIds() {
    const wanted = templateIds();
    for (const m of allManifests()) {
        if (m.gen) for (const id of generationIds(m, m.gen)) wanted.add(id);
    }
    return wanted;
}

export function initSaves() {
    saves(); // force the manifests in before anything asks for a count
    parkedCounts = undefined;
    let ids = [];
    try {
        ids = world.structureManager.getWorldStructureIds();
    } catch (e) {
        warnThrottled("plots.initSaves", e);
        return 0;
    }
    const wanted = wantedIds();
    let removed = 0;
    for (const id of ids) {
        if (!id.startsWith(SAVE_PREFIX) || wanted.has(id)) continue;
        safeDelete(id);
        removed++;
    }
    removed += initStates(ids);
    removed += initPresets(ids);
    if (removed) console.warn(`[SkyGen] plots: removed ${removed} orphaned plot structure(s).`);
    return removed;
}

export function storageOverview() {
    let structures = 0;
    try {
        structures = world.structureManager
            .getWorldStructureIds()
            .filter((id) => id.startsWith(SAVE_PREFIX) || id.startsWith("sgplotfree:") || id.startsWith(PRESET_PREFIX)).length;
    } catch {
        structures = -1; // unreadable; the caller prints "?" rather than a lie
    }
    const list = allManifests();
    const withBlocks = list.filter((m) => m.gen);
    const blocks = withBlocks.reduce((n, m) => n + (m.tiles ?? []).reduce((k, t) => k + t.size.x * t.size.y * t.size.z, 0), 0);
    return {
        players: list.length,
        saved: withBlocks.length,
        structures,
        templates: templateCount(),
        blocks,
        // Only gens that are really out of the world - an autosave snapshot is not "parked".
        parked: list.reduce((n, m) => n + (m.gensLive ? 0 : (m.gens?.length ?? 0)), 0),
        oldFormat: withBlocks.filter((m) => !isAreaSave(m)).length,
    };
}
