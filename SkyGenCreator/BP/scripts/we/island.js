import { clamp } from "../core/util.js";
import { resolveOr } from "./pattern.js";

// The floating sky island generator - the reason this add-on exists. The shape is driven entirely
// by deterministic value noise seeded from the island's own position, so the same spot always
// grows the same island and two islands side by side never look like copies of each other.
//
//   * the coastline has bays and headlands instead of being a circle,
//   * the grass rolls, domes towards the middle and slumps into a shoulder at the rim,
//   * bare patches of dirt and stone show through the turf,
//   * the underside is a rounded teardrop with hanging stalactite drips, not a cone,
//   * dirt is two to four deep, then stone with ore flecks and gravel pockets,
//   * the classic style gets the small oak every skyblock island starts with.

export const ISLAND_STYLES = ["classic", "stone", "desert", "snow", "nether", "end", "mushroom"];

// "id|fallback" keeps the palette working across the vanilla renames (grass -> grass_block, ...).
// `tree` is optional: { log, leaves } grows one small tree near the middle of the island.
const STYLES = {
    classic: {
        top: "grass_block|grass",
        sub: "dirt",
        bare: "coarse_dirt|dirt",
        stone: "stone",
        accent: "gravel",
        ores: ["coal_ore", "iron_ore"],
        tree: { log: "oak_log", leaves: "oak_leaves" },
    },
    stone: {
        top: "stone",
        sub: "cobblestone",
        bare: "andesite|cobblestone",
        stone: "stone",
        accent: "andesite|cobblestone",
        ores: ["coal_ore", "iron_ore"],
    },
    desert: {
        top: "sand",
        sub: "sand",
        bare: "sandstone",
        stone: "sandstone",
        accent: "smooth_sandstone|sandstone",
        ores: ["gold_ore"],
    },
    snow: {
        top: "snow_block|snow",
        sub: "dirt",
        bare: "packed_ice",
        stone: "stone",
        accent: "packed_ice",
        ores: ["coal_ore", "iron_ore"],
        tree: { log: "spruce_log", leaves: "spruce_leaves" },
    },
    nether: {
        top: "netherrack",
        sub: "netherrack",
        bare: "magma|netherrack",
        stone: "netherrack",
        accent: "magma|netherrack",
        ores: ["quartz_ore", "glowstone"],
    },
    end: { top: "end_stone", sub: "end_stone", bare: "obsidian", stone: "end_stone", accent: "obsidian", ores: ["purpur_block"] },
    mushroom: {
        top: "mycelium",
        sub: "dirt",
        bare: "podzol|dirt",
        stone: "stone",
        accent: "brown_mushroom_block",
        ores: ["red_mushroom_block"],
    },
};

function resolveEntry(spec) {
    const [id, fallback] = String(spec).split("|");
    return resolveOr(id, fallback ?? "stone");
}

export function islandPalette(style) {
    const def = STYLES[style] ?? STYLES.classic;
    return {
        top: resolveEntry(def.top),
        sub: resolveEntry(def.sub),
        bare: resolveEntry(def.bare ?? def.sub),
        stone: resolveEntry(def.stone),
        accent: resolveEntry(def.accent),
        ores: def.ores.map(resolveEntry),
        tree: def.tree ? { log: resolveEntry(def.tree.log), leaves: resolveEntry(def.tree.leaves) } : undefined,
    };
}

// ---------------------------------------------------------------------------------------------
// Deterministic value noise
// ---------------------------------------------------------------------------------------------

function hash2(x, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

function hash3(x, y, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 1103515245) ^ Math.imul(z | 0, 668265263);
    h = Math.imul(h ^ (seed | 0), 1274126177);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function noise2(x, z, freq, seed) {
    const xf = x * freq;
    const zf = z * freq;
    const x0 = Math.floor(xf);
    const z0 = Math.floor(zf);
    const tx = xf - x0;
    const tz = zf - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const a = hash2(x0, z0, seed);
    const b = hash2(x0 + 1, z0, seed);
    const c = hash2(x0, z0 + 1, seed);
    const d = hash2(x0 + 1, z0 + 1, seed);
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

// Signed noise in -1..1 WITH ITS SPREAD INTACT. Averaging octaves of 0..1 value noise pulls the
// result hard towards 0.5 (the mean of several samples), which is what made the first version of
// this generator produce a circular outline and a table-flat top however large the amplitudes
// looked in the source. The 1.9 gain puts the variance back; the clamp keeps the range honest.
function snoise(x, z, freq, seed, octaves = 2) {
    let total = 0;
    let amp = 1;
    let sum = 0;
    for (let i = 0; i < octaves; i++) {
        total += (noise2(x, z, freq * (1 << i), seed + i * 7919) - 0.5) * amp;
        sum += amp;
        amp *= 0.5;
    }
    return clamp((total / sum) * 2 * 1.9, -1, 1);
}

// ---------------------------------------------------------------------------------------------
// Shape
// ---------------------------------------------------------------------------------------------

/**
 * Work out every column of the island up front. Cheap (pure maths) and it gives the exact block
 * count and bounding box, which the engine needs before it is allowed to touch the world.
 * @returns {{ columns: any[], feature: any, min: any, max: any, count: number, palette: any, seed: number }}
 */
export function planIsland(center, radius, style) {
    const R = clamp(Math.floor(radius), 2, 128);
    const seed = (Math.imul(center.x | 0, 73856093) ^ Math.imul(center.z | 0, 19349663) ^ Math.imul(center.y | 0, 83492791)) | 0;
    const palette = islandPalette(style);
    const topAmp = clamp(R * 0.16, 1.5, 6);
    const shoulderDrop = 2 + R * 0.06;
    // Noise wavelengths are expressed as a fraction of the island, not as fixed block counts:
    // with a fixed frequency a radius-8 island fell inside a single wave of the coastline noise
    // and came out a perfect circle, while a radius-120 one came out shredded.
    const fLobe = 0.63 / R; // about four bays and headlands around the coast
    const fCrinkle = 2.5 / R; // the small ins and outs on top of them
    const fRoll = 1.25 / R; // hills and hollows on the surface
    const fRough = 2 / R; // how lumpy the underside is
    const fDrip = clamp(3.4 / R, 0.1, 0.4); // stalactites stay a few blocks apart at any size
    const columns = [];
    let count = 0;
    let min;
    let max;
    const reach = Math.ceil(R * 1.3) + 1;
    for (let dx = -reach; dx <= reach; dx++) {
        for (let dz = -reach; dz <= reach; dz++) {
            const dist = Math.sqrt(dx * dx + dz * dz);
            const x = center.x + dx;
            const z = center.z + dz;
            // coastline: one slow wave for bays and headlands, one quick one for the crinkle
            const lobe = snoise(x, z, fLobe, seed + 11, 2);
            const crinkle = snoise(x, z, fCrinkle, seed + 37, 2);
            const edge = R * (1 + 0.18 * lobe + 0.08 * crinkle);
            if (dist > edge) continue;
            const t = clamp(dist / edge, 0, 1);

            // surface: rolling ground, a gentle dome in the middle, then a slump into the rim so
            // the edge reads as land falling away rather than the lip of a plate
            const roll = snoise(x, z, fRoll, seed + 101, 2) * topAmp + snoise(x, z, fRoll * 2.7, seed + 211, 1) * topAmp * 0.3;
            const dome = (1 - t * t) * R * 0.14;
            const shoulder = t > 0.72 ? -Math.pow((t - 0.72) / 0.28, 1.6) * shoulderDrop : 0;
            const top = center.y + Math.round(roll + dome + shoulder);

            // underside: a rounded teardrop, gently roughened, with the odd long stalactite drip.
            // The roughness stays mild on purpose - at radius 16 a +/-40% swing cut the island
            // clean in half down the middle.
            const core = Math.pow(Math.max(0, 1 - t * t), 1);
            const rough = 0.86 + 0.24 * snoise(x, z, fRough, seed + 271, 2);
            const dripN = snoise(x, z, fDrip, seed + 613, 2);
            const drip = dripN > 0.45 && t < 0.8 ? Math.pow((dripN - 0.45) / 0.55, 2) * R * 0.5 : 0;
            const depth = Math.max(t > 0.9 ? 2 : 3, Math.round(core * R * 1.3 * rough + drip));

            const dirt = 2 + (snoise(x, z, 0.13, seed + 997, 1) > 0.15 ? 1 : 0) + (t < 0.35 ? 1 : 0);
            // small patches where the turf has worn through; never at the coast, so the island
            // always has a clean green rim the way a hand-built one does
            const bare = t < 0.85 && snoise(x, z, 0.24, seed + 1553, 2) > 0.7;
            columns.push({ x, z, top, depth, dirt, bare });
            count += depth;
            const lowY = top - depth + 1;
            if (!min) {
                min = { x, y: lowY, z };
                max = { x, y: top, z };
            } else {
                if (x < min.x) min.x = x;
                if (z < min.z) min.z = z;
                if (lowY < min.y) min.y = lowY;
                if (x > max.x) max.x = x;
                if (z > max.z) max.z = z;
                if (top > max.y) max.y = top;
            }
        }
    }
    if (!columns.length) throw new Error("That radius is too small to make an island.");

    const feature = planTree(columns, palette, R, seed);
    if (feature) {
        count += feature.blocks;
        // the canopy is the highest thing on the island, so the box has to reach it
        if (feature.top > max.y) max.y = feature.top;
        min.x = Math.min(min.x, feature.x - 2);
        max.x = Math.max(max.x, feature.x + 2);
        min.z = Math.min(min.z, feature.z - 2);
        max.z = Math.max(max.z, feature.z + 2);
    }
    return { columns, feature, min, max, count, palette, seed };
}

// One small tree, on a column well inside the coast so the canopy never hangs over the void.
// Deterministic: the same island always grows the same tree in the same place.
function planTree(columns, palette, R, seed) {
    if (!palette.tree || R < 6) return undefined;
    const inner = columns.filter((c) => c.depth > R * 0.5);
    const pool = inner.length ? inner : columns;
    const col = pool[Math.floor(hash2(seed, R, 4242) * pool.length) % pool.length];
    const trunk = 4 + Math.floor(hash2(col.x, col.z, seed) * 2); // 4 or 5
    // 2 rings of 5x5 with the corners off, then 3x3, then a 3x3 cap with the corners off
    const blocks = trunk + 2 * (25 - 4) + 9 + (9 - 4);
    return { x: col.x, z: col.z, base: col.top + 1, trunk, top: col.top + trunk + 2, blocks };
}

// ---------------------------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------------------------

/**
 * Lay the planned island down. `session` comes from ops.js; this is a generator so the engine can
 * spread it over ticks.
 */
export function* buildIsland(session, plan) {
    const { palette, seed } = plan;
    for (const col of plan.columns) {
        if (session.canceled) return;
        for (let layer = 0; layer < col.depth; layer++) {
            const y = col.top - layer;
            let perm;
            if (layer === 0) perm = col.bare ? palette.bare : palette.top;
            else if (layer <= col.dirt) perm = palette.sub;
            else {
                const r = hash3(col.x, y, col.z, seed);
                const nearBottom = layer > col.depth - 4;
                if (r < 0.014 && palette.ores.length) perm = palette.ores[Math.floor(r * 1000) % palette.ores.length];
                else if (r < (nearBottom ? 0.22 : 0.045)) perm = palette.accent;
                else perm = palette.stone;
            }
            session.setBlock({ x: col.x, y, z: col.z }, perm);
            if (session.due()) yield;
        }
    }
    if (plan.feature) yield* buildTree(session, plan.feature, plan.palette, seed);
}

function* buildTree(session, tree, palette, seed) {
    if (session.canceled || !palette.tree) return;
    const { log, leaves } = palette.tree;
    const topLog = tree.base + tree.trunk - 1;
    // canopy first, so the trunk overwrites any leaf that landed in its own column
    for (let i = 0; i < 4; i++) {
        const y = topLog - 1 + i;
        const r = i < 2 ? 2 : 1;
        for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
                const corner = Math.abs(dx) === r && Math.abs(dz) === r;
                // the outer rings and the very top lose their corners, which is the vanilla shape
                if (corner && (r === 2 || i === 3)) continue;
                if (corner && hash3(dx, i, dz, seed) < 0.4) continue;
                session.setBlock({ x: tree.x + dx, y, z: tree.z + dz }, leaves);
                if (session.due()) yield;
            }
        }
    }
    for (let i = 0; i < tree.trunk; i++) {
        session.setBlock({ x: tree.x, y: tree.base + i, z: tree.z }, log);
        if (session.due()) yield;
    }
}
