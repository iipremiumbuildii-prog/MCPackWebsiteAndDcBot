// world/floating_place.js — where a floating display goes. Nothing is ever typed as coordinates:
// a display goes where the admin stands, or on the block face they are looking at.
import { faceOffset } from "../core/util.js";

export const LOOK_RANGE = 32;

const modes = new Map(); // player id -> "stand" | "look" (a per-session preference, not saved)

export function placeMode(player) {
    return modes.get(player.id) ?? "stand";
}

export function togglePlaceMode(player) {
    modes.set(player.id, placeMode(player) === "look" ? "stand" : "look");
}

export function placeLabel(mode) {
    return mode === "look" ? "Target block" : "Where I stand";
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

// { dim, pos } for a new or moved display, or { error } when "look" finds no block.
//   stand: exactly where the admin's feet are (the text rises from there);
//   look:  centred in the space in front of the face they look at - on top of the block for its
//          top face, which is the usual case ("put it on that block").
export function spotFor(player, mode = placeMode(player)) {
    const dim = player.dimension.id;
    if (mode === "look") {
        const hit = player.getBlockFromViewDirection({ maxDistance: LOOK_RANGE });
        if (!hit) return { error: `Look at a block within ${LOOK_RANGE} blocks, or switch Placement to "Where I stand".` };
        const b = hit.block.location;
        const o = faceOffset(hit.face);
        return { dim, pos: { x: b.x + o.x + 0.5, y: b.y + o.y, z: b.z + o.z + 0.5 } };
    }
    const l = player.location;
    return { dim, pos: { x: round2(l.x), y: round2(l.y), z: round2(l.z) } };
}

const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };

export function dimName(id) {
    return DIM_NAMES[id] ?? id;
}

// Blocks from the player to the display; Infinity in another dimension.
export function distanceTo(player, def) {
    if (player.dimension.id !== def.dim) return Infinity;
    const l = player.location;
    return Math.hypot(l.x - def.pos.x, l.y - def.pos.y, l.z - def.pos.z);
}

export function distanceText(player, def) {
    const d = distanceTo(player, def);
    return d === Infinity ? "other dimension" : `${Math.round(d)} blocks away`;
}

export function posText(pos) {
    return `${Math.floor(pos.x)} ${Math.round(pos.y * 100) / 100} ${Math.floor(pos.z)}`;
}
