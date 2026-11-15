// anticheat/movement_env.js - what is around a player's body, for the movement checks
// (anticheat/movement.js). Every lookup is a handful of Dimension.getBlock calls and runs only when a
// check is about to flag, or once per landing / cell change - never a sweep of the world.
//
// The "reasons" a block gives a player to move oddly (ANTICHEAT_CONTRACT.md safety list): water and
// lava, cobweb, powder snow, scaffolding, honey (slow slide down its side), slime and beds (bounce),
// bubble columns, ladders / vines (climbing), hay (soft landing), berry bushes (slow), ice and soul
// sand (fast). A check that finds any of these near the body does not flag.
import { isBossGateType } from "../bosses/gate_ids.js";

// Partial or passable blocks the engine may still call "solid": the body may legally overlap them
// (a slab under a player standing on it, a chest, a carpet). Block.isSolid is the engine's own answer
// (2.11 beta); this list only ever turns a "solid" into "not solid", so a block missing from it can
// at worst be a missed phase flag, never a false one... except a passable block the engine calls
// solid, which is why the list is generous.
const PARTIAL =
    /slab|stairs|carpet|snow_layer|^minecraft:snow$|trapdoor|door|fence|wall|pane|bars|bed$|chest|cake|candle|repeater|comparator|pressure_plate|rail|daylight|campfire|lectern|stonecutter|sculk_sensor|sculk_shrieker|sculk_vein|end_portal|portal|enchanting_table|hopper|cauldron|composter|anvil|grindstone|bell|scaffolding|conduit|lantern|chain|brewing_stand|flower_pot|skull|head|sea_pickle|turtle_egg|frog|amethyst_cluster|_bud$|dripstone|azalea|dripleaf|cactus|sign|banner|ladder|vine|button|lever|torch|rod|dirt_path|grass_path|farmland|soul_sand|mud$|honey_block|decorated_pot|heavy_core|web|powder_snow|bush|sapling|flower|tulip|grass$|fern|kelp|seagrass|coral|mushroom$|fungus|roots|sprouts|pickle|lichen|moss_carpet|hanging_moss|petals|leaf_litter|wildflowers|piston|moving_block|bamboo$|sugar_cane|crop|wheat|carrots|potatoes|beetroot|stem|cocoa|nether_wart|sweet_berry|pitcher|torchflower|spore_blossom|hanging_roots|tripwire|string|redstone_wire|frame|structure_void|light_block|barrier_air|bubble_column|fire|water|lava|shelf|copper_golem|lily_pad|cobweb|resin_clump|creaking/;

const WATER = /^minecraft:(?:flowing_)?water$/;
const LAVA = /^minecraft:(?:flowing_)?lava$/;
// block id -> the reason tag it gives (first match wins)
/** @type {Array<[RegExp, string]>} */
const TAGS = [
    [/water$|bubble_column|kelp|seagrass/, "water"],
    [/lava$/, "lava"],
    [/web/, "web"],
    [/powder_snow/, "powder"],
    [/scaffolding/, "scaffold"],
    [/honey_block/, "honey"],
    [/slime/, "slime"],
    [/bed$/, "bed"],
    [/hay_block/, "hay"],
    [/sweet_berry_bush/, "berry"],
    [/ladder|vine|cave_vines|weeping|twisting/, "climb"],
    [/ice$/, "ice"],
    [/soul_sand|soul_soil/, "soul"],
    [/piston|moving_block/, "piston"],
];
/** Tags that explain odd vertical movement (hovering, slow falls, bounces, high rises). */
export const VERTICAL_REASONS = ["water", "lava", "web", "powder", "scaffold", "honey", "slime", "bed", "berry", "climb", "piston"];
/** Tags that make a landing soft (no or little fall damage). */
export const SOFT_LANDING = ["water", "lava", "web", "powder", "scaffold", "honey", "slime", "bed", "hay", "berry", "climb"];
/** Tags that explain a fast horizontal speed. */
export const FAST_GROUND = ["ice", "soul", "piston", "slime"];

const HALF = 0.4; // the player hitbox is 0.6 wide; 0.4 also catches a block the side is touching

export function cellAt(dimension, x, y, z) {
    try {
        return dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    } catch {
        return undefined; // outside the height range, or an unloaded chunk
    }
}

export function tagOf(typeId) {
    if (!typeId || typeId === "minecraft:air") return undefined;
    for (const [re, tag] of TAGS) if (re.test(typeId)) return tag;
    return undefined;
}

export function isLiquidId(typeId) {
    return WATER.test(typeId ?? "") || LAVA.test(typeId ?? "");
}

// The pack's 486 gen blocks (BP/blocks/genblocks) are ALL minecraft:geometry.full_block with the
// default full collision, whatever they look like ("sg:genblock_oak_door", "..._cobblestone_wall"):
// the partial-block names above must not let a player walk through them.
const FULL_CUBE = /^sg:genblock_/;

/** A block the body can never legally be inside: the engine says solid and it is a full cube. */
export function isSolidCell(block) {
    if (!block || block.isAir || block.isLiquid) return false;
    if (block.isSolid !== true) return false; // the 2.11 beta property; absent = never flag
    return FULL_CUBE.test(block.typeId) || !PARTIAL.test(block.typeId);
}

// The columns the hitbox (plus a little) covers: 1 to 4 of them.
function columns(loc) {
    const xs = [...new Set([Math.floor(loc.x - HALF), Math.floor(loc.x + HALF)])];
    const zs = [...new Set([Math.floor(loc.z - HALF), Math.floor(loc.z + HALF)])];
    const out = [];
    for (const x of xs) for (const z of zs) out.push([x, z]);
    return out;
}

/**
 * The reason tags of every block the body touches, from one block under the feet to the head
 * (at most 4 columns x 4 rows). Set of tag strings.
 */
export function envAround(dimension, loc) {
    const tags = new Set();
    const y0 = Math.floor(loc.y - 1);
    const y1 = Math.floor(loc.y + 1.8);
    for (const [x, z] of columns(loc)) {
        for (let y = y0; y <= y1; y++) {
            const tag = tagOf(cellAt(dimension, x, y, z)?.typeId);
            if (tag) tags.add(tag);
        }
    }
    return tags;
}

export function hasAny(tags, list) {
    for (const t of list) if (tags.has(t)) return true;
    return false;
}

/** Tags of the blocks right under the feet (ice, soul sand, slime, bed ...). */
export function groundTags(player, loc) {
    const tags = new Set();
    const dimension = player.dimension;
    for (const [x, z] of columns(loc)) {
        for (const dy of [0.01, 0.6]) {
            const tag = tagOf(cellAt(dimension, x, loc.y - dy, z)?.typeId);
            if (tag) tags.add(tag);
        }
    }
    return tags;
}

/** Tags of the block under the middle of the feet (2 lookups at most) - the cheap probe the speed check runs. */
export function underFeetTags(dimension, loc) {
    const tags = new Set();
    for (const dy of [0.01, 0.6]) {
        const b = cellAt(dimension, loc.x, loc.y - dy, loc.z);
        const tag = tagOf(b?.typeId);
        if (tag) tags.add(tag);
        if (b && !b.isAir) break; // the block the feet rest on
    }
    return tags;
}

/**
 * Is there anything under the feet a player could be standing on: any block that is not air and not
 * a liquid, just under the hitbox or up to 0.6 below it (a fence or wall top is 1.5 high).
 */
export function supported(dimension, loc) {
    for (const [x, z] of columns(loc)) {
        for (const dy of [0.05, 0.6]) {
            const b = cellAt(dimension, x, loc.y - dy, z);
            if (b === undefined) return true; // unloaded: never call it air
            if (!b.isAir && !b.isLiquid) return true;
        }
    }
    return false;
}

/** Feet at or above a liquid's surface with only liquid under them (walking on water / lava). */
export function onLiquidSurface(dimension, loc) {
    const below = cellAt(dimension, loc.x, loc.y - 0.1, loc.z);
    if (!below || !isLiquidId(below.typeId)) return false;
    const feet = cellAt(dimension, loc.x, loc.y + 0.3, loc.z);
    return !!feet && feet.isAir; // the feet are not in the liquid, and not on a lily pad / block
}

/** Is any part of the body in lava (no isInLava on the API, unlike isInWater). */
export function inLava(dimension, loc) {
    for (const dy of [0.1, 0.9]) {
        const b = cellAt(dimension, loc.x, loc.y + dy, loc.z);
        if (b && LAVA.test(b.typeId)) return true;
    }
    return false;
}

const RIDES = /boat|minecart|shulker|horse|donkey|mule|camel|llama|strider|pig/;
// What a player can stand on, as [how far above its origin its top can be, half its width] (an
// entity's origin is the bottom middle of its collision box).
// - The boss gates (BP/entities/boss_gates: is_collidable, 3 - 5.9 wide, 4.25 - 5.5 high).
// - An adult happy ghast: a 4 x 4 x 4 box a passenger can walk around on.
// - Boats, minecarts, shulkers and the smaller rides: within 2.5 below the feet.
const GATE = { top: 5.6, half: 3.0 };
const GHAST = { top: 4.2, half: 2.1 };
const SMALL = { top: 2.5, half: 2.1 };
function standOn(typeId) {
    if (isBossGateType(typeId)) return GATE;
    if (typeId === "minecraft:happy_ghast") return GHAST;
    return RIDES.test(typeId ?? "") ? SMALL : undefined;
}

/** An entity under the feet the player may be standing on (a boss gate, a happy ghast, a boat ...). */
export function entityUnder(player, loc) {
    try {
        // One query reaches a gate's origin 5.6 below the feet and 3.4 out on both axes.
        const centre = { x: loc.x, y: loc.y - 3, z: loc.z };
        for (const e of player.dimension.getEntities({ location: centre, maxDistance: 7 })) {
            if (e.id === player.id) continue;
            const s = standOn(e.typeId);
            if (!s) continue;
            const l = e.location;
            const below = loc.y - l.y;
            if (below < -0.1 || below > s.top) continue;
            if (Math.abs(l.x - loc.x) <= s.half + 0.4 && Math.abs(l.z - loc.z) <= s.half + 0.4) return true;
        }
    } catch {
        return true; // cannot tell: never flag on a guess
    }
    return false;
}

/** Effect amplifiers that matter for movement (-1 = not active). */
export function moveEffects(player) {
    const out = { speed: -1, jump: -1, levitation: -1, slowFalling: -1, resistance: -1 };
    let list = [];
    try {
        list = player.getEffects();
    } catch {
        return out;
    }
    for (const e of list) {
        const id = String(e?.typeId ?? "").replace(/^minecraft:/, "");
        const amp = Number(e?.amplifier) || 0;
        if (id === "speed") out.speed = amp;
        else if (id === "jump_boost") out.jump = amp;
        else if (id === "levitation") out.levitation = amp;
        else if (id === "slow_falling") out.slowFalling = amp;
        else if (id === "resistance") out.resistance = amp;
    }
    return out;
}

export function isRiding(player) {
    try {
        return !!player.getComponent("minecraft:riding");
    } catch {
        return false;
    }
}

/** The short name of a block for a flag line ("stone", "oak_planks"). */
export function shortId(typeId) {
    return String(typeId ?? "?").replace(/^minecraft:/, "");
}
