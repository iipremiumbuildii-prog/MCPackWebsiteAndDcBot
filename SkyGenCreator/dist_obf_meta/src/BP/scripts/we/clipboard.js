import { StructureMirrorAxis, StructureRotation, StructureSaveMode, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { addVec, floorVec, subVec } from "../core/util.js";
import { getSelection } from "./selection.js";
import {
    captureRegion,
    deleteCapture,
    placeCapture,
    rotatedSize,
    safeDelete,
    SCHEM_PREFIX,
    sizeOf,
    transformAnchor,
} from "./struct.js";

// Copy / paste on top of structures, so a paste is one native call that keeps chest contents,
// signs and block states. Paste is relative to where the player stood when copying, exactly like
// desktop WorldEdit: copy a house from its doorstep and it pastes from your doorstep.

const clips = new Map(); // playerId -> clip
const schemStore = new Store("we_schems", () => ({}));

function schems() {
    return schemStore.data;
}

export function getClip(player) {
    return clips.get(player.id);
}

function setClip(player, clip) {
    const old = clips.get(player.id);
    if (old && !old.persistent) deleteCapture(old.cap);
    clips.set(player.id, clip);
}

export function dropClip(playerId) {
    const old = clips.get(playerId);
    if (old && !old.persistent) deleteCapture(old.cap);
    clips.delete(playerId);
}

function rotationEnum(deg) {
    if (deg === 90) return StructureRotation.Rotate90;
    if (deg === 180) return StructureRotation.Rotate180;
    if (deg === 270) return StructureRotation.Rotate270;
    return StructureRotation.None;
}

function mirrorEnum(mx, mz) {
    if (mx && mz) return StructureMirrorAxis.XZ;
    if (mx) return StructureMirrorAxis.X;
    if (mz) return StructureMirrorAxis.Z;
    return StructureMirrorAxis.None;
}

export function clipTransform(clip) {
    return { rotation: rotationEnum(clip.rot), mirror: mirrorEnum(clip.mx, clip.mz) };
}

export function describeClip(clip) {
    if (!clip) return "§7Clipboard is empty.";
    const s = clip.size;
    const bits = [];
    if (clip.rot) bits.push(`rotated ${clip.rot}°`);
    if (clip.mx) bits.push("flipped x");
    if (clip.mz) bits.push("flipped z");
    if (clip.name) bits.push(`schematic "${clip.name}"`);
    return `§7${s.x} x ${s.y} x ${s.z} §8= §f${s.x * s.y * s.z}§7 blocks${bits.length ? ` §8(${bits.join(", ")})` : ""}`;
}

/** Copy the current selection. Throws with a reason; nothing is changed in the world. */
export function copySelection(player) {
    const sel = getSelection(player);
    if (!sel) throw new Error("Select two corners first with the wand.");
    const cap = captureRegion(sel.dimension, sel.min, sel.max, "clip");
    const clip = {
        cap,
        size: sizeOf(sel.min, sel.max),
        // where the region sat relative to the player's feet, so paste lands the same way round
        offset: subVec(sel.min, floorVec(player.location)),
        dimId: sel.dimension.id,
        rot: 0,
        mx: false,
        mz: false,
        persistent: false,
    };
    setClip(player, clip);
    return clip;
}

/** Where a paste would land for this player right now. */
export function pasteBounds(player, clip) {
    const { rotation, mirror } = clipTransform(clip);
    const size = rotatedSize(clip.size, rotation);
    const anchor = transformAnchor(clip.offset, clip.size, rotation, mirror);
    const origin = addVec(floorVec(player.location), anchor);
    return { origin, size, min: origin, max: { x: origin.x + size.x - 1, y: origin.y + size.y - 1, z: origin.z + size.z - 1 } };
}

/** Native paste - one structureManager.place per tile. */
export function placeClip(clip, dimension, origin) {
    placeCapture(clip.cap, dimension, origin, clipTransform(clip));
}

/**
 * Per-block paste that leaves existing blocks where the clipboard holds air. Rotation is not
 * supported here: Structure.getBlockPermutation hands back the unrotated block, and turning a
 * staircase by hand would need a full state table.
 */
export function* pasteSkipAir(session, clip, origin) {
    for (const tile of clip.cap.tiles) {
        const structure = world.structureManager.get(tile.id);
        if (!structure) continue;
        for (let x = 0; x < tile.size.x; x++) {
            for (let y = 0; y < tile.size.y; y++) {
                for (let z = 0; z < tile.size.z; z++) {
                    if (session.canceled) return;
                    let perm;
                    try {
                        perm = structure.getBlockPermutation({ x, y, z });
                    } catch {
                        perm = undefined;
                    }
                    if (!perm || perm.type.id === "minecraft:air") {
                        // Walking over air still costs time, so it has to charge the per-tick
                        // budget: a mostly-empty clipboard used to run the whole loop in one tick.
                        session.visited++;
                        session.since++;
                        if (session.due()) yield;
                        continue;
                    }
                    session.setBlock(
                        { x: origin.x + tile.off.x + x, y: origin.y + tile.off.y + y, z: origin.z + tile.off.z + z },
                        perm,
                    );
                    if (session.due()) yield;
                }
            }
        }
    }
}

export function rotateClip(player, degrees) {
    const clip = clips.get(player.id);
    if (!clip) throw new Error("Nothing copied yet - use §f/copy§c first.");
    const step = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
    clip.rot = (clip.rot + step) % 360;
    return clip;
}

export function flipClip(player, axis) {
    const clip = clips.get(player.id);
    if (!clip) throw new Error("Nothing copied yet - use §f/copy§c first.");
    // The mirror is applied before the rotation, so a flip asked for after a quarter turn has to
    // be expressed in the un-rotated frame or it would flip the wrong way.
    let a = String(axis).toLowerCase();
    if (clip.rot === 90 || clip.rot === 270) a = a === "x" ? "z" : "x";
    if (a === "x") clip.mx = !clip.mx;
    else clip.mz = !clip.mz;
    return clip;
}

// ---------------------------------------------------------------------------------------------
// Schematics (World save mode - they survive a reload and can be stamped again and again)
// ---------------------------------------------------------------------------------------------

export function schemName(raw) {
    // Structure ids are namespace:name, so the name is kept to letters, digits and underscores.
    const name = String(raw ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (!name) throw new Error("Give the schematic a name, like §fmy_island§c.");
    if (name.length > 32) throw new Error("That name is too long (32 characters max).");
    return name;
}

export function listSchems() {
    return Object.keys(schems()).sort();
}

export function schemInfo(name) {
    return schems()[name];
}

export function saveSchem(player, rawName) {
    const clip = clips.get(player.id);
    if (!clip) throw new Error("Nothing copied yet - select an area and use §f/copy§c first.");
    const name = schemName(rawName);
    deleteSchem(name);
    const base = `${SCHEM_PREFIX}${name}`;
    const tiles = [];
    try {
        for (let i = 0; i < clip.cap.tiles.length; i++) {
            const src = world.structureManager.get(clip.cap.tiles[i].id);
            if (!src) throw new Error("The copied blocks are no longer in memory - copy again.");
            src.saveAs(`${base}_${i}`, StructureSaveMode.World);
            tiles.push({ off: clip.cap.tiles[i].off, size: clip.cap.tiles[i].size });
        }
    } catch (e) {
        for (let i = 0; i < tiles.length; i++) safeDelete(`${base}_${i}`);
        throw e;
    }
    schems()[name] = { size: clip.size, offset: clip.offset, tiles, blocks: clip.size.x * clip.size.y * clip.size.z };
    // Write the index now rather than letting Store batch it: the blocks are already saved with the
    // world, so a crash or a /reload in the next two seconds would leave structures that nothing can
    // ever list, load or delete.
    schemStore.flush();
    return name;
}

export function loadSchem(player, rawName) {
    const name = schemName(rawName);
    const info = schems()[name];
    if (!info) throw new Error(`There is no schematic called "${name}". Try §f/schem list§c.`);
    const base = `${SCHEM_PREFIX}${name}`;
    const tiles = info.tiles.map((t, i) => ({ id: `${base}_${i}`, off: t.off, size: t.size }));
    if (!world.structureManager.get(tiles[0]?.id ?? "")) {
        throw new Error(`The blocks for "${name}" are missing from this world. Save it again.`);
    }
    const clip = {
        cap: { id: base, dimId: player.dimension.id, size: info.size, tiles, persistent: true },
        size: info.size,
        offset: info.offset ?? { x: 0, y: 0, z: 0 },
        dimId: player.dimension.id,
        rot: 0,
        mx: false,
        mz: false,
        persistent: true,
        name,
    };
    setClip(player, clip);
    return clip;
}

export function deleteSchem(rawName) {
    const name = schemName(rawName);
    const info = schems()[name];
    if (!info) return false;
    const base = `${SCHEM_PREFIX}${name}`;
    for (let i = 0; i < info.tiles.length; i++) safeDelete(`${base}_${i}`);
    delete schems()[name];
    schemStore.flush(); // same reason as saveSchem: never let the index and the structures disagree
    return true;
}

export function clipBlocks(clip) {
    return clip.size.x * clip.size.y * clip.size.z;
}
