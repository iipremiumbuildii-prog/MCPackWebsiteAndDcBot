import { err, info } from "../core/ui.js";
import { clamp, floorVec } from "../core/util.js";
import { buildIsland, ISLAND_STYLES, planIsland } from "./island.js";
import { runEdit } from "./ops.js";
import { parsePattern } from "./pattern.js";
import { cylCount, cylPoints, discCount, discPoints, pyramidCount, pyramidPoints, sphereCount, spherePoints } from "./shapes.js";

// Shapes are built at the player's own position, which is how you start a world that is nothing
// but sky: stand in the void, drop a platform, then grow an island out of it.

function bad(player, e) {
    err(player, String(e?.message ?? e));
    return false;
}

function feet(player) {
    return floorVec(player.location);
}

function boxAround(center, rx, ry, rz) {
    return {
        min: { x: center.x - rx, y: center.y - ry, z: center.z - rz },
        max: { x: center.x + rx, y: center.y + ry, z: center.z + rz },
    };
}

export function doSphere(player, patternText, radius, hollow) {
    let pattern;
    try {
        pattern = parsePattern(patternText, player);
    } catch (e) {
        return bad(player, e);
    }
    const r = clamp(Math.floor(radius || 0), 1, 128);
    const center = feet(player);
    return runEdit(player, {
        label: hollow ? "Hollow sphere" : "Sphere",
        bounds: boxAround(center, r, r, r),
        estimate: sphereCount(r, r, r, hollow),
        plan: (s) => s.paintPoints(spherePoints(center, r, r, r, hollow), pattern),
    });
}

export function doCyl(player, patternText, radius, height, hollow) {
    let pattern;
    try {
        pattern = parsePattern(patternText, player);
    } catch (e) {
        return bad(player, e);
    }
    const r = clamp(Math.floor(radius || 0), 1, 128);
    const h = clamp(Math.floor(height || 1), 1, 384);
    const base = feet(player);
    return runEdit(player, {
        label: hollow ? "Hollow cylinder" : "Cylinder",
        bounds: { min: { x: base.x - r, y: base.y, z: base.z - r }, max: { x: base.x + r, y: base.y + h - 1, z: base.z + r } },
        estimate: cylCount(r, h, hollow),
        plan: (s) => s.paintPoints(cylPoints(base, r, h, hollow), pattern),
    });
}

export function doPyramid(player, patternText, size, hollow) {
    let pattern;
    try {
        pattern = parsePattern(patternText, player);
    } catch (e) {
        return bad(player, e);
    }
    const n = clamp(Math.floor(size || 0), 1, 128);
    const base = feet(player);
    return runEdit(player, {
        label: hollow ? "Hollow pyramid" : "Pyramid",
        bounds: {
            min: { x: base.x - n + 1, y: base.y, z: base.z - n + 1 },
            max: { x: base.x + n - 1, y: base.y + n - 1, z: base.z + n - 1 },
        },
        estimate: pyramidCount(n, hollow),
        plan: (s) => s.paintPoints(pyramidPoints(base, n, hollow), pattern),
    });
}

export function doPlatform(player, patternText, radius) {
    let pattern;
    try {
        pattern = parsePattern(patternText, player);
    } catch (e) {
        return bad(player, e);
    }
    const r = clamp(Math.floor(radius || 0), 1, 128);
    const base = feet(player);
    const center = { x: base.x, y: base.y - 1, z: base.z };
    return runEdit(player, {
        label: "Platform",
        bounds: boxAround(center, r, 0, r),
        estimate: discCount(r),
        plan: (s) => s.paintPoints(discPoints(center, r), pattern),
    });
}

export function doIsland(player, radius, style) {
    const r = clamp(Math.floor(radius || 0), 2, 128);
    const chosen = ISLAND_STYLES.includes(String(style)) ? String(style) : "classic";
    const base = feet(player);
    // The island grows downwards from the block under your feet, so you can stand on the result.
    const center = { x: base.x, y: base.y - 1, z: base.z };
    let plan;
    try {
        plan = planIsland(center, r, chosen);
    } catch (e) {
        return bad(player, e);
    }
    const started = runEdit(player, {
        label: `Island (${chosen})`,
        bounds: { min: plan.min, max: plan.max },
        estimate: plan.count,
        plan: (s) => buildIsland(s, plan),
    });
    if (started) {
        info(player, `§7Growing a §f${chosen}§7 island, radius §f${r}§7 - about §f${plan.count}§7 blocks.`);
    }
    return started;
}
