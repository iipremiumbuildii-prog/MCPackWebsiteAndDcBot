// anticheat/combat_geo.js - the geometry behind the combat checks (anticheat/combat.js): the target's
// hit box, eyes-to-box distance, how far off the crosshair a target was, and whether solid blocks stand
// between the attacker's eyes and every part of the target. Pure reads - safe inside a before-event.

const DEG = 180 / Math.PI;

// Blocks a ray may report although an attack passes them in game (slabs, stairs, fences, panes, doors,
// leaves, plants, small decorations, ...): treated as "not a wall", so the walls check stays quiet near
// them. Anything outside "minecraft:" (pack blocks with custom geometry) is never a wall either.
const NOT_A_WALL_RE = new RegExp(
    [
        "slab", "stairs", "fence", "_wall$", "pane", "door", "bars", "chain", "ladder", "lantern", "torch",
        "sign", "banner", "carpet", "snow_layer", "scaffolding", "leaves", "_bed$", ":bed$", "chest", "cake",
        "candle", "head", "skull", "pot", "anvil", "hopper", "cauldron", "brewing_stand", "enchanting_table",
        "lectern", "bell", "grindstone", "stonecutter", "campfire", "end_rod", "lightning_rod", "dripstone",
        "amethyst_cluster", "_bud$", "cactus", "dragon_egg", "conduit", "coral", "sea_pickle", "turtle_egg",
        "daylight_detector", "repeater", "comparator", "pressure_plate", "button", "lever", "rail", "farmland",
        "path", "soul_sand", "honey_block", ":mud$", "frame", "azalea", "dripleaf", "piston", "portal", "web",
        "vine", "lichen", "roots", "sculk_sensor", "sculk_shrieker", "trial_spawner", "vault", "heavy_core",
        "bamboo", "cocoa", "kelp", "seagrass", "sapling", "flower", "bush", "fungus", "mushroom$", "sprouts",
        "tripwire", "hook", "barrier", "light_block", "structure_void", "moss_carpet", "pale_hanging_moss",
    ].join("|"),
);

export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const len = (v) => Math.hypot(v.x, v.y, v.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const along = (o, d, t) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
const cellOf = (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const sameCell = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;

function unit(v) {
    const l = len(v);
    return l > 1e-9 ? { x: v.x / l, y: v.y / l, z: v.z / l } : undefined;
}

/** The entity's collision box { center, extent } (Entity.getAABB), or undefined when it cannot be read. */
export function hitbox(entity) {
    try {
        const box = entity.getAABB();
        const c = box?.center;
        const e = box?.extent;
        if (!c || !e || ![c.x, c.y, c.z, e.x, e.y, e.z].every(Number.isFinite)) return undefined;
        return { center: { ...c }, extent: { x: Math.abs(e.x), y: Math.abs(e.y), z: Math.abs(e.z) } };
    } catch {
        return undefined;
    }
}

/** The point of the box nearest to p. */
export function nearestPoint(p, box) {
    const c = box.center;
    const e = box.extent;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    return { x: clamp(p.x, c.x - e.x, c.x + e.x), y: clamp(p.y, c.y - e.y, c.y + e.y), z: clamp(p.z, c.z - e.z, c.z + e.z) };
}

/** Blocks from p to the nearest point of the box (0 inside it). */
export function distToBox(p, box) {
    return len(sub(nearestPoint(p, box), p));
}

/** Velocity in blocks per tick (Entity.getVelocity), zero when it cannot be read. */
export function velOf(entity) {
    try {
        const v = entity.getVelocity();
        if (v && [v.x, v.y, v.z].every(Number.isFinite)) return { x: v.x, y: v.y, z: v.z };
    } catch {
        // gone, or no motion to read
    }
    return { x: 0, y: 0, z: 0 };
}

/** Speed in blocks per tick (Entity.getVelocity), 0 when it cannot be read. */
export function speedOf(entity) {
    return len(velOf(entity));
}

/** The box moved by offset o. */
export function shiftBox(box, o) {
    return { center: { x: box.center.x + o.x, y: box.center.y + o.y, z: box.center.z + o.z }, extent: box.extent };
}

/** The box grown by g blocks on every side but the top and the bottom. */
export function growBox(box, g) {
    return { center: box.center, extent: { x: box.extent.x + g, y: box.extent.y, z: box.extent.z + g } };
}

export const add = (a, o) => ({ x: a.x + o.x, y: a.y + o.y, z: a.z + o.z });

/**
 * How many degrees the box lies outside the line of sight: the angle between the view direction and
 * the box centre, minus the angle the box itself covers (its bounding sphere seen from the eyes).
 * 0 when the eyes are inside that sphere. undefined when there is no view direction.
 */
export function offAimDegrees(eye, viewDir, box) {
    const dir = unit(viewDir ?? { x: 0, y: 0, z: 0 });
    if (!dir) return undefined;
    const v = sub(box.center, eye);
    const d = len(v);
    const r = len(box.extent);
    if (d <= r || d < 1e-6) return 0;
    const cos = Math.min(1, Math.max(-1, dot(dir, v) / d));
    return Math.max(0, Math.acos(cos) * DEG - Math.asin(r / d) * DEG);
}

/** Where the ray from o along unit d enters the box, or undefined when it misses (slab method). */
function rayEnters(o, d, box) {
    let t0 = 0;
    let t1 = Infinity;
    for (const k of ["x", "y", "z"]) {
        const lo = box.center[k] - box.extent[k];
        const hi = box.center[k] + box.extent[k];
        if (Math.abs(d[k]) < 1e-9) {
            if (o[k] < lo || o[k] > hi) return undefined;
            continue;
        }
        let a = (lo - o[k]) / d[k];
        let b = (hi - o[k]) / d[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
        if (t0 > t1) return undefined;
    }
    return t0;
}

/** Would an attack pass this block? True for non-full shapes, pack blocks and anything not solid. */
function passable(block) {
    const id = String(block?.typeId ?? "");
    if (!id.startsWith("minecraft:") || NOT_A_WALL_RE.test(id)) return true;
    try {
        return block.isSolid === false; // beta Block.isSolid: a ladder or a fence is "not solid"
    } catch {
        return true;
    }
}

/**
 * The first full solid block on the straight line from `eye` to `pt`, or undefined when the line is
 * clear. A block holding either end (eyes in a block, a mob half inside a wall) never counts.
 */
function wallOnLine(dim, eye, pt) {
    const v = sub(pt, eye);
    const dist = len(v);
    if (dist < 0.3) return undefined;
    let hit;
    try {
        hit = dim.getBlockFromRay(eye, { x: v.x / dist, y: v.y / dist, z: v.z / dist }, { maxDistance: dist, includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
        return undefined;
    }
    const block = hit?.block;
    if (!block) return undefined;
    const at = block.location ?? { x: block.x, y: block.y, z: block.z };
    if (sameCell(at, cellOf(pt)) || sameCell(at, cellOf(eye))) return undefined;
    if (passable(block)) return undefined;
    return block.typeId;
}

/**
 * A full block that stands between the eyes and EVERY part of the target that could have been hit:
 * where the view ray enters the box, the box point nearest the eyes, its centre, near its top and
 * bottom, and its eight corners (pulled in a little). Returns that block's type id when every line is
 * blocked, else undefined. The first clear line ends it, so an honest hit costs one or two rays.
 */
export function wallBetween(dim, eye, viewDir, box) {
    const points = [];
    const dir = unit(viewDir ?? { x: 0, y: 0, z: 0 });
    if (dir) {
        const t = rayEnters(eye, dir, box);
        if (t !== undefined) points.push(along(eye, dir, t + 0.02));
    }
    const c = box.center;
    const e = { x: box.extent.x * 0.85, y: box.extent.y * 0.85, z: box.extent.z * 0.85 };
    points.push(nearestPoint(eye, { center: c, extent: e }), c, { x: c.x, y: c.y + e.y, z: c.z }, { x: c.x, y: c.y - e.y, z: c.z });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) points.push({ x: c.x + sx * e.x, y: c.y + sy * e.y, z: c.z + sz * e.z });
    let wall;
    for (const pt of points) {
        const w = wallOnLine(dim, eye, pt);
        if (!w) return undefined;
        wall ??= w;
    }
    return wall;
}

/**
 * Click rhythm: how far a run of click ticks is from a perfectly even metronome. For ticks n0..nk
 * (one per click, in order) this is the smallest "spread" max(n_i - i*P) - min(n_i - i*P) over every
 * period P. A machine clicking every P ticks, seen at whole ticks, always scores below 1 (only the
 * rounding to ticks is left); a human's timing drifts by whole ticks within a few seconds. The spread
 * is convex in P, so a ternary search finds the minimum.
 */
export function rhythmSpread(ticks) {
    const n = ticks.length;
    if (n < 3) return Infinity;
    const g = (p) => {
        let hi = -Infinity;
        let lo = Infinity;
        for (let i = 0; i < n; i++) {
            const r = ticks[i] - i * p;
            if (r > hi) hi = r;
            if (r < lo) lo = r;
        }
        return hi - lo;
    };
    let a = 0;
    let b = (ticks[n - 1] - ticks[0]) / (n - 1) + 2;
    for (let k = 0; k < 80; k++) {
        const m1 = a + (b - a) / 3;
        const m2 = b - (b - a) / 3;
        if (g(m1) <= g(m2)) b = m2;
        else a = m1;
    }
    return g((a + b) / 2);
}
