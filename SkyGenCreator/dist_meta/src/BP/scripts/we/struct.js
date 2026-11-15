import { StructureMirrorAxis, StructureRotation, StructureSaveMode, world } from "@minecraft/server";
import { addVec, subVec } from "../core/util.js";

// Everything that has to remember a chunk of world - undo snapshots, the clipboard, schematics -
// goes through structures. They are native, keep block states and container contents, and cost
// almost nothing compared with reading a million blocks from script.
//
// A structure may not exceed 64 x 384 x 64, so a region is cut into tiles and each tile remembers
// where it sat inside the region. Ids look like:
//   sgwe:undo_<n>_<tile>    sgwe:redo_<n>_<tile>    sgwe:clip_<n>_<tile>   (Memory, lost on reload)
//   sgwe:schem_<name>_<tile>                                              (World, saved with the map)

export const ID_PREFIX = "sgwe:";
export const SCHEM_PREFIX = "sgwe:schem_";

const TILE = { x: 64, y: 384, z: 64 };
let counter = 0;

export function sizeOf(min, max) {
    return { x: max.x - min.x + 1, y: max.y - min.y + 1, z: max.z - min.z + 1 };
}

export function volumeOf(min, max) {
    const s = sizeOf(min, max);
    return s.x * s.y * s.z;
}

export function tilesOfRegion(min, max) {
    const out = [];
    for (let x = min.x; x <= max.x; x += TILE.x) {
        for (let y = min.y; y <= max.y; y += TILE.y) {
            for (let z = min.z; z <= max.z; z += TILE.z) {
                const from = { x, y, z };
                const to = {
                    x: Math.min(x + TILE.x - 1, max.x),
                    y: Math.min(y + TILE.y - 1, max.y),
                    z: Math.min(z + TILE.z - 1, max.z),
                };
                out.push({ from, to, off: subVec(from, min), size: sizeOf(from, to) });
            }
        }
    }
    return out;
}

export function safeDelete(id) {
    try {
        world.structureManager.delete(id);
    } catch {
        // already gone - deleting is always best effort
    }
}

/**
 * Copy a region into structures. Throws if the game refuses (out of memory, unloaded chunks);
 * callers must treat that as "do not touch the world".
 * @returns {{ id: string, dimId: string, min: any, max: any, size: any, tiles: any[], persistent: boolean }}
 */
export function captureRegion(dimension, min, max, kind, saveMode = StructureSaveMode.Memory, baseId) {
    const id = baseId ?? `${ID_PREFIX}${kind}_${counter++}_${system_now()}`;
    const tiles = [];
    try {
        const parts = tilesOfRegion(min, max);
        for (let i = 0; i < parts.length; i++) {
            const t = parts[i];
            const sid = `${id}_${i}`;
            safeDelete(sid);
            world.structureManager.createFromWorld(sid, dimension, t.from, t.to, {
                saveMode,
                includeEntities: false,
            });
            tiles.push({ id: sid, off: t.off, size: t.size });
        }
    } catch (e) {
        for (const t of tiles) safeDelete(t.id);
        throw e;
    }
    return {
        id,
        dimId: dimension.id,
        min: { ...min },
        max: { ...max },
        size: sizeOf(min, max),
        tiles,
        persistent: saveMode === StructureSaveMode.World,
    };
}

function system_now() {
    // Date.now is allowed in scripts and only used to keep ids unique across reloads.
    return Date.now().toString(36);
}

export function deleteCapture(cap) {
    if (!cap) return;
    for (const t of cap.tiles) safeDelete(t.id);
}

export function rotatedSize(size, rotation) {
    const swapped = rotation === StructureRotation.Rotate90 || rotation === StructureRotation.Rotate270;
    return { x: swapped ? size.z : size.x, y: size.y, z: swapped ? size.x : size.z };
}

// Where a tile lands inside the transformed region. The game rotates each structure about its own
// placement corner, so the tile offsets have to be rotated by hand or the tiles land on top of
// each other. Mirror is applied first, then rotation - the same order used for the offsets below.
export function transformOffset(regionSize, off, tileSize, rotation, mirror) {
    let x = off.x;
    let z = off.z;
    if (mirror === StructureMirrorAxis.X || mirror === StructureMirrorAxis.XZ) {
        x = regionSize.x - (x + tileSize.x);
    }
    if (mirror === StructureMirrorAxis.Z || mirror === StructureMirrorAxis.XZ) {
        z = regionSize.z - (z + tileSize.z);
    }
    if (rotation === StructureRotation.Rotate90) return { x: regionSize.z - (z + tileSize.z), y: off.y, z: x };
    if (rotation === StructureRotation.Rotate180) {
        return { x: regionSize.x - (x + tileSize.x), y: off.y, z: regionSize.z - (z + tileSize.z) };
    }
    if (rotation === StructureRotation.Rotate270) return { x: z, y: off.y, z: regionSize.x - (x + tileSize.x) };
    return { x, y: off.y, z };
}

// The same transform for a box hanging off the paste origin (the clipboard's own offset from the
// player), where the pivot is the origin itself rather than a region corner.
export function transformAnchor(off, size, rotation, mirror) {
    let x = off.x;
    let z = off.z;
    if (mirror === StructureMirrorAxis.X || mirror === StructureMirrorAxis.XZ) x = -(x + size.x);
    if (mirror === StructureMirrorAxis.Z || mirror === StructureMirrorAxis.XZ) z = -(z + size.z);
    if (rotation === StructureRotation.Rotate90) return { x: -(z + size.z), y: off.y, z: x };
    if (rotation === StructureRotation.Rotate180) return { x: -(x + size.x), y: off.y, z: -(z + size.z) };
    if (rotation === StructureRotation.Rotate270) return { x: z, y: off.y, z: -(x + size.x) };
    return { x, y: off.y, z };
}

/**
 * Stamp a capture back into the world with its min corner at `origin`.
 * @param {any} cap
 * @param {import("@minecraft/server").Dimension} dimension
 */
export function placeCapture(cap, dimension, origin, options = {}) {
    const rotation = options.rotation ?? StructureRotation.None;
    const mirror = options.mirror ?? StructureMirrorAxis.None;
    for (const t of cap.tiles) {
        const off = transformOffset(cap.size, t.off, t.size, rotation, mirror);
        world.structureManager.place(t.id, dimension, addVec(origin, off), {
            rotation,
            mirror,
            includeEntities: false,
        });
    }
}

// Leftover World-mode structures from a crash mid-edit. Schematics are deliberately kept.
export function cleanupLeftovers() {
    let removed = 0;
    let ids = [];
    try {
        ids = world.structureManager.getWorldStructureIds();
    } catch {
        return 0;
    }
    for (const id of ids) {
        if (!id.startsWith(ID_PREFIX) || id.startsWith(SCHEM_PREFIX)) continue;
        safeDelete(id);
        removed++;
    }
    return removed;
}
