// bosses/spot.js - where a summoned boss appears (bosses/summon.js). A spot is the centre of `size` x `size`
// block columns 1-3 blocks from the player (the farthest that fits first), `height` free blocks tall:
//   - "sealed" (a statue that never moves): free blocks at the player's level straight ahead, or else the
//     player's own feet;
//   - "ground" (a boss that walks, the Colossus): solid ground under EVERY column, at the player's level, a
//     step up or a step down - never over the void, stuck in a slot or at the player's feet;
//   - "hover" (a boss that flies, the Wraith): free blocks at the player's level or up to 2 above it, with
//     something (ground, a plant, water) under at least ONE column no more than HOVER_GROUND blocks down -
//     it floats, so a ledge or a one-wide walkway is fine, the open void is not.
// Ground and hover look in front of the player first, then to the right, the left and behind, so the edge
// of a small island still finds its middle. "Free" is air, water or thin cover a boss is never stuck in
// (grass, flowers, carpet, snow layers...) - never lava. The player's level allows for the game's float
// position (65 can read as 64.99999) and for standing on a slab, a path or farmland.
// The columns are counted in whole blocks from the player's own block, the same way in every direction:
// `d` blocks ahead means d-1 free blocks between the player's block and the boss's nearest column, so a
// spot never covers the player (nor touches their body) and is never further out facing +X/+Z than -X/-Z.
// The blocks between the player and the spot must be free at the boss's lower two levels too, so a boss
// never appears on the far side of a wall.

export const SPAWN_AHEAD = [3, 2, 1]; // blocks from the player, first free spot wins
export const HOVER_GROUND = 6; // a hovering boss needs something under it within this many blocks
const LEVELS = { ground: [0, 1, -1], hover: [0, 1, 2] };
const FEET_EPSILON = 1e-3;

// Thin cover with no collision (or a boss-proof one): counts as free space, never as ground.
const SOFT =
    /^minecraft:(short_grass|tall_grass|fern|large_fern|short_dry_grass|tall_dry_grass|deadbush|bush|firefly_bush|snow_layer|leaf_litter|pink_petals|wildflowers|[a-z_]*carpet|[a-z_]*sapling|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|sunflower|lilac|rose_bush|peony|red_mushroom|brown_mushroom|torch|soul_torch|vine|glow_lichen|seagrass|tall_seagrass)$/;

export function blockAt(dimension, pos) {
    try {
        return dimension.getBlock(pos);
    } catch {
        return undefined; // outside the height range
    }
}

function isSoft(block) {
    try {
        return SOFT.test(block.typeId);
    } catch {
        return false;
    }
}

function isLava(block) {
    try {
        return /lava$/.test(block.typeId);
    } catch {
        return false;
    }
}

export function isOpen(block) {
    return !!block && (block.isAir || (block.isLiquid && !isLava(block)) || isSoft(block));
}

export function isGround(block) {
    return !!block && !block.isAir && !block.isLiquid && !isSoft(block);
}

function clear(dim, x0, z0, n, y, height) {
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            for (let h = 0; h < height; h++) if (!isOpen(blockAt(dim, { x: x0 + i, y: y + h, z: z0 + j }))) return false;
        }
    }
    return true;
}

function grounded(dim, x0, z0, n, y) {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!isGround(blockAt(dim, { x: x0 + i, y: y - 1, z: z0 + j }))) return false;
    return true;
}

// Anything but air (or the world's edge) under at least one column, within `depth` blocks.
function floored(dim, x0, z0, n, y, depth) {
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            for (let k = 1; k <= depth; k++) {
                const b = blockAt(dim, { x: x0 + i, y: y - k, z: z0 + j });
                if (b && !b.isAir) return true;
            }
        }
    }
    return false;
}

/** The player's horizontal look direction, then right, left and behind it (unit vectors {dx, dz}). */
function directions(player) {
    const dir = player.getViewDirection?.() ?? { x: 0, y: 0, z: 1 };
    const len = Math.hypot(dir.x, dir.z);
    const dx = len > 1e-6 ? dir.x / len : 0;
    const dz = len > 1e-6 ? dir.z / len : 1;
    return [
        { dx, dz },
        { dx: -dz, dz: dx },
        { dx: dz, dz: -dx },
        { dx: -dx, dz: -dz },
    ];
}

/**
 * A spot for a boss `height` blocks tall on `size` x `size` columns: { x, y, z } (x/z the centre of the
 * columns, y the bottom block), or undefined when nothing fits (ground and hover only - a sealed boss falls
 * back to the player's feet). `mode`: "sealed" (default, also false), "ground" (also true: the old strict
 * flag) or "hover". See the file comment for what each one needs.
 */
/**
 * The first column (x0, z0) of an n x n footprint `d` blocks from the player along `dir`, counted from the
 * player's own block. An axis the direction really moves along starts at the d-th block out and grows
 * away from the player; the other axis is centred on the player. Symmetric in every direction.
 */
export function footprint(loc, dir, d, n) {
    const axis = (p, u) => {
        const o = Math.round(u * d);
        const b = Math.floor(p);
        if (o > 0) return b + o;
        if (o < 0) return b + o - (n - 1);
        return Math.round(p - n / 2);
    };
    return [axis(loc.x, dir.dx), axis(loc.z, dir.dz)];
}

// The player's body (0.6 wide) inside the footprint's columns?
function touchesPlayer(loc, x0, z0, n) {
    const r = 0.3;
    return loc.x + r > x0 && loc.x - r < x0 + n && loc.z + r > z0 && loc.z - r < z0 + n;
}

// Free blocks between the player's block and the spot, at the boss's lower two levels: no wall in between.
function inReach(dim, loc, dir, d, yy) {
    const px = Math.floor(loc.x);
    const pz = Math.floor(loc.z);
    for (let k = 1; k < d; k++) {
        const x = px + Math.round(dir.dx * k);
        const z = pz + Math.round(dir.dz * k);
        if (x === px && z === pz) continue;
        for (let h = 0; h < 2; h++) if (!isOpen(blockAt(dim, { x, y: yy + h, z }))) return false;
    }
    return true;
}

export function spawnSpot(player, height = 2, size = 1, mode = "sealed") {
    const kind = mode === true ? "ground" : mode === "hover" || mode === "ground" ? mode : "sealed";
    const loc = player.location;
    const dim = player.dimension;
    const y = Math.floor(loc.y + FEET_EPSILON);
    const n = Math.max(1, Math.floor(size));
    const dirs = directions(player);
    // a footprint `d` out along `dir` at level yy that is clear, clear of the player and not behind a wall
    const usable = (dir, d, yy) => {
        const [x0, z0] = footprint(loc, dir, d, n);
        if (touchesPlayer(loc, x0, z0, n) || !clear(dim, x0, z0, n, yy, height) || !inReach(dim, loc, dir, d, yy)) return undefined;
        return [x0, z0];
    };
    if (kind === "sealed") {
        for (const d of SPAWN_AHEAD) {
            const at = usable(dirs[0], d, y);
            if (at) return { x: at[0] + n / 2, y, z: at[1] + n / 2 };
        }
        return { x: loc.x, y: loc.y, z: loc.z };
    }
    for (const dir of dirs) {
        for (const lift of LEVELS[kind]) {
            const yy = y + lift;
            for (const d of SPAWN_AHEAD) {
                const at = usable(dir, d, yy);
                if (!at) continue;
                const [x0, z0] = at;
                if (kind === "ground" ? grounded(dim, x0, z0, n, yy) : floored(dim, x0, z0, n, yy, HOVER_GROUND)) {
                    return { x: x0 + n / 2, y: yy, z: z0 + n / 2 };
                }
            }
        }
    }
    return undefined;
}
