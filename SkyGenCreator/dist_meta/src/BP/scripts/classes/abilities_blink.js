// classes/abilities_blink.js - the blink primitive: a short, SAFE teleport where the player looks.
//   * The view ray stops at the first block that is not open (air, water, grass, flowers, torches),
//     so a blink never passes through a wall, a floor or into an unloaded chunk.
//   * From the farthest clear point back towards the player, each spot must have two open cells for
//     the body and real ground at most DROP blocks below (never lava, fire, magma, cactus, a portal
//     ...), inside the dimension's height range. No ground = the void: not a landing.
//   * The teleport itself is tryTeleport(..., { checkForBlocks: true }), so the engine refuses any
//     spot that would still put the player inside a block. Nothing safe = no blink, no cooldown.
import { acExempt } from "../anticheat/movement_exempt.js";
import { warnThrottled } from "../core/events.js";

const STEP = 0.25; // ray march step, blocks
const DROP = 4; // how far below the aimed spot the landing may be
const EYE = 1.62; // eye height above the feet (standing)

const OPEN =
    /^minecraft:(?:air|water|flowing_water|short_grass|tall_grass|grass|fern|large_fern|dead_bush|seagrass|tall_seagrass|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]*tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pink_petals|[a-z_]*torch|vine|glow_lichen)$/;
const WATER = /^minecraft:(?:water|flowing_water)$/;
const HAZARD =
    /^minecraft:(?:lava|flowing_lava|fire|soul_fire|magma|cactus|sweet_berry_bush|powder_snow|wither_rose|web|campfire|soul_campfire|pointed_dripstone|portal|end_portal|end_gateway)$/;

function cell(dimension, x, y, z) {
    const r = dimension.heightRange;
    if (y < r.min || y > r.max) return undefined;
    try {
        return dimension.getBlock({ x, y, z });
    } catch {
        return undefined; // unloaded or out of the world: never a place to be
    }
}

function open(block) {
    if (!block || HAZARD.test(block.typeId)) return false;
    return block.isAir || OPEN.test(block.typeId);
}

function isGround(block) {
    if (!block || block.isAir || HAZARD.test(block.typeId)) return false;
    return WATER.test(block.typeId) || !OPEN.test(block.typeId);
}

// The feet height a body may stand at, starting at y0 and dropping at most DROP, or undefined.
function landing(dimension, x, y0, z) {
    const r = dimension.heightRange;
    for (let y = y0; y >= y0 - DROP; y--) {
        if (y - 1 < r.min || y + 1 > r.max) return undefined;
        if (!open(cell(dimension, x, y, z)) || !open(cell(dimension, x, y + 1, z))) return undefined;
        const below = cell(dimension, x, y - 1, z);
        if (!below || HAZARD.test(below.typeId)) return undefined;
        if (isGround(below)) return y;
    }
    return undefined;
}

function unit(v) {
    const len = Math.hypot(v.x, v.y, v.z);
    return len < 1e-6 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function along(from, dir, t) {
    return { x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t };
}

/** Safe blink destinations, farthest first (block-centred feet positions). */
export function blinkSpots(player, distance) {
    const dimension = player.dimension;
    const eye = player.getHeadLocation();
    const dir = unit(player.getViewDirection());
    let reach = 0;
    for (let t = STEP; t <= distance + 1e-9; t += STEP) {
        const p = along(eye, dir, t);
        if (!open(cell(dimension, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))) break;
        reach = t;
    }
    const spots = [];
    const seen = new Set();
    const here = `${Math.floor(player.location.x)},${Math.floor(player.location.z)}`;
    for (let t = reach; t >= 1; t -= 0.5) {
        const p = along(eye, dir, t);
        const x = Math.floor(p.x);
        const z = Math.floor(p.z);
        if (`${x},${z}` === here) continue; // not a blink
        const y0 = Math.floor(p.y - EYE + 0.01);
        const y = landing(dimension, x, y0, z) ?? landing(dimension, x, y0 + 1, z);
        if (y === undefined) continue;
        const key = `${x},${y},${z}`;
        if (seen.has(key)) continue;
        seen.add(key);
        spots.push({ x: x + 0.5, y, z: z + 0.5 });
    }
    return spots;
}

function sparkle(dimension, at) {
    try {
        dimension.spawnParticle("minecraft:endrod", { x: at.x, y: at.y + 1, z: at.z });
    } catch {
        // decoration only
    }
}

export function blink(player, s) {
    const dimension = player.dimension;
    const from = { ...player.location };
    for (const dest of blinkSpots(player, s.distance)) {
        let moved = false;
        try {
            moved = player.tryTeleport(dest, { checkForBlocks: true, keepVelocity: false });
        } catch (e) {
            warnThrottled("classes.ability.blink", e);
        }
        if (!moved) continue;
        acExempt(player, "move", 20); // a short teleport: not a speed / blink hack
        sparkle(dimension, from);
        sparkle(dimension, dest);
        return true;
    }
    return "No safe spot ahead.";
}
