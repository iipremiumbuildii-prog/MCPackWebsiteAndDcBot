// crates/labels.js - one floating label above every crate block.
//
// Each label is this module's own sg:hologram entity, found again by its tags rather than by a
// remembered reference, so a /kill, a chunk unload, a script reload or a restart all end the same
// way: the next sweep finds it, or spawns exactly one.
//   "sgcrate"              every crate label (what the sweep queries)
//   "sgcrate:<crate id>"   which crate it belongs to
//   "sgcb:<d,x,y,z>"       which block it floats over (a crate can have several blocks)
// world/floating_sync.js owns the other sg:hologram entities and leaves "sgcrate" ones alone.
//
// A spin at a crate block adds its own line under that block's label while it plays (spin.js), so
// two players opening the same crate at once each get a line and never write over each other. The
// lines live only in memory: a reload mid-spin leaves nothing behind, because the next sweep writes
// the plain label back.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { clamp, DIM_IDS, parsePosKey, posKey } from "../core/util.js";
import { allCrateBlocks, crateIdAt, getCrate, keysForSale } from "./store.js";

export const LABEL_ENTITY = "sg:hologram";
export const LABEL_TAG = "sgcrate";
const CRATE_TAG = "sgcrate:";
const BLOCK_TAG = "sgcb:";
const SWEEP_EVERY = 20;
// A chunk's entities can arrive a moment after its blocks: a label must still be missing this long
// (chunk loaded) before one is spawned, or a freshly loaded chunk would get a second one.
const RESPAWN_GRACE = 40;

// More spins than this at one block at once play on the opener's action bar only.
export const MAX_SPIN_LINES = 4;

const missingSince = new Map(); // block key -> tick its label was first seen missing
const spinLines = new Map(); // block key -> Map(line id -> text)
let lineSeq = 0;

function howToOpen(crate) {
    if (crate.openWith === "code") return "§7Use it to enter a §6code";
    if (crate.openWith === "either") return "§7Use a §6key§7 or enter a §6code";
    return "§7Use a §6key§7 to open";
}

/** The crate's own label (no spin lines). */
export function labelText(crate) {
    const name = `${crate.colour}§l${crate.name}§r`;
    if (crate.comingSoon) return `${name} §7(Coming Soon)`;
    const lines = [name, howToOpen(crate)];
    if (keysForSale(crate)) lines.push(`§7Keys: §a${fmtMoney(crate.keyPrice)}§7 each`);
    return lines.join("\n");
}

/** What the label over one block shows right now: the crate's label plus one line per spin. */
function composedText(key, crate) {
    const extra = spinLines.get(key);
    const base = labelText(crate);
    return extra?.size ? `${base}\n${[...extra.values()].join("\n")}` : base;
}

function labelPos(pos) {
    return { x: pos.x + 0.5, y: pos.y + 1.3, z: pos.z + 0.5 };
}

// getBlock() is undefined in an unloaded chunk (and throws outside the height range, hence the clamp).
function isLoaded(dim, pos) {
    const r = dim.heightRange;
    return dim.getBlock({ x: pos.x, y: clamp(pos.y, r.min, r.max), z: pos.z }) !== undefined;
}

function blockKeyOf(ent) {
    for (const tag of ent.getTags()) if (tag.startsWith(BLOCK_TAG)) return tag.slice(BLOCK_TAG.length);
    return undefined;
}

function removeEntity(ent) {
    try {
        ent.remove();
    } catch (e) {
        warnThrottled("crates.label.remove", e);
    }
}

function spawnLabel(dim, key, pos, crate) {
    try {
        const ent = dim.spawnEntity(LABEL_ENTITY, labelPos(pos));
        ent.addTag(LABEL_TAG);
        ent.addTag(CRATE_TAG + crate.id);
        ent.addTag(BLOCK_TAG + key);
        ent.nameTag = composedText(key, crate);
        return ent;
    } catch (e) {
        warnThrottled("crates.label.spawn", e);
        return undefined;
    }
}

function dist2(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

// One label that already exists: keep the nearest, remove the rest, put its text and place right.
function tidy(ents, key, pos, crate) {
    const want = labelPos(pos);
    const sorted = [...ents].sort((a, b) => dist2(a.location, want) - dist2(b.location, want));
    for (const extra of sorted.slice(1)) removeEntity(extra);
    const keep = sorted[0];
    const text = composedText(key, crate);
    if (keep.nameTag !== text) keep.nameTag = text;
    if (dist2(keep.location, want) > 0.04) keep.teleport(want);
    return keep;
}

function labelsIn(dim) {
    return dim.getEntities({ type: LABEL_ENTITY, tags: [LABEL_TAG] });
}

function sweepDimension(dimId, blocks, now, spawnNow) {
    const dim = world.getDimension(dimId);
    const wanted = new Map(blocks.filter((b) => b.dimId === dimId).map((b) => [b.key, b]));
    const found = new Map(); // block key -> entities
    for (const ent of labelsIn(dim)) {
        const key = blockKeyOf(ent);
        // Every label this module spawns carries its block tag; anything without one was not made
        // here, and is left alone like floating_sync.js leaves ours alone.
        if (key === undefined) continue;
        const b = wanted.get(key);
        // No longer a crate block, or the block now belongs to another crate: gone.
        if (!b || !ent.hasTag(CRATE_TAG + b.crateId)) {
            removeEntity(ent);
            continue;
        }
        const list = found.get(key);
        if (list) list.push(ent);
        else found.set(key, [ent]);
    }
    for (const b of wanted.values()) {
        const crate = getCrate(b.crateId);
        if (!crate) continue;
        if (!isLoaded(dim, b.pos)) {
            missingSince.delete(b.key);
            continue;
        }
        const ents = found.get(b.key);
        if (ents) {
            tidy(ents, b.key, b.pos, crate);
            missingSince.delete(b.key);
            continue;
        }
        const since = missingSince.get(b.key) ?? now;
        missingSince.set(b.key, since);
        if (spawnNow || now - since >= RESPAWN_GRACE) {
            if (spawnLabel(dim, b.key, b.pos, crate)) missingSince.delete(b.key);
        }
    }
}

/** Look at every crate label now. `spawnNow` skips the grace (an admin just made the block). */
export function syncLabels(spawnNow = false) {
    const blocks = allCrateBlocks();
    const now = system.currentTick;
    for (const dimId of DIM_IDS) {
        try {
            sweepDimension(dimId, blocks, now, spawnNow);
        } catch (e) {
            warnThrottled(`crates.labels.${dimId}`, e);
        }
    }
}

/** Put a label over one block right away (after "make this block a crate"). */
export function placeLabel(dimension, pos) {
    const key = posKey(dimension, pos);
    removeLabels(dimension, pos);
    const { dimId } = parsePosKey(key);
    const b = allCrateBlocks().find((x) => x.key === key);
    const crate = b && getCrate(b.crateId);
    if (!crate) return undefined;
    missingSince.delete(key);
    return spawnLabel(world.getDimension(dimId), key, b.pos, crate);
}

/** Take down the loaded labels of one block (after "stop using this block"). */
export function removeLabels(dimension, pos) {
    const key = posKey(dimension, pos);
    missingSince.delete(key);
    for (const ent of dimension.getEntities({ type: LABEL_ENTITY, tags: [LABEL_TAG, BLOCK_TAG + key] })) removeEntity(ent);
}

/** Take down every loaded label of a deleted crate; unloaded ones go when their chunk loads. */
export function removeCrateLabels(crate) {
    for (const key of crate.blocks) {
        const { dimId, pos } = parsePosKey(key);
        try {
            removeLabels(world.getDimension(dimId), pos);
        } catch (e) {
            warnThrottled("crates.labels.remove", e);
        }
    }
}

// --- spin lines -----------------------------------------------------------------------------------

// Rewrite the loaded label(s) of one block now (a spin frame cannot wait for the next sweep).
function refresh(line) {
    try {
        const id = crateIdAt(line.dimension, line.pos);
        const crate = id && getCrate(id);
        if (!crate) return;
        const text = composedText(line.key, crate);
        for (const ent of line.dimension.getEntities({ type: LABEL_ENTITY, tags: [LABEL_TAG, BLOCK_TAG + line.key] })) {
            if (ent.nameTag !== text) ent.nameTag = text;
        }
    } catch (e) {
        warnThrottled("crates.label.spin", e);
    }
}

/**
 * Give a spin its own line under the label of the crate block `at` ({ dimension, location }).
 * Returns a handle for setSpinLine / removeSpinLine, or undefined when that block already shows
 * MAX_SPIN_LINES spins (the caller then plays that spin on the action bar only).
 */
export function addSpinLine(at, text) {
    const pos = { x: Math.floor(at.location.x), y: Math.floor(at.location.y), z: Math.floor(at.location.z) };
    const key = posKey(at.dimension, pos);
    const lines = spinLines.get(key) ?? new Map();
    if (lines.size >= MAX_SPIN_LINES) return undefined;
    spinLines.set(key, lines);
    const line = { id: ++lineSeq, key, dimension: at.dimension, pos };
    lines.set(line.id, String(text));
    refresh(line);
    return line;
}

export function setSpinLine(line, text) {
    const lines = line && spinLines.get(line.key);
    if (!lines?.has(line.id)) return;
    lines.set(line.id, String(text));
    refresh(line);
}

/** Take a spin's line away; the label is the crate's own text again once the last one goes. */
export function removeSpinLine(line) {
    const lines = line && spinLines.get(line.key);
    if (!lines?.delete(line.id)) return;
    if (!lines.size) spinLines.delete(line.key);
    refresh(line);
}

/** The spin lines under one block's label right now. */
export function spinLinesAt(dimension, pos) {
    return [...(spinLines.get(posKey(dimension, pos))?.values() ?? [])];
}

export function startLabels() {
    syncLabels();
    every(SWEEP_EVERY, "crates.labels", () => syncLabels());
}
