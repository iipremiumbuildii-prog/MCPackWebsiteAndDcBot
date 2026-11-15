import { BlockPermutation } from "@minecraft/server";
import { err } from "../core/ui.js";
import { addVec, clamp, floorVec } from "../core/util.js";
import { runEdit } from "./ops.js";
import { parseMask, parsePattern, resolveOr } from "./pattern.js";
import { getSelection, parseDirection, selectionOwner, selectionSize } from "./selection.js";
import { cuboidPoints, linePoints, shellPoints, spherePoints } from "./shapes.js";
import { captureRegion, deleteCapture, placeCapture, volumeOf } from "./struct.js";

// Operations that work on the current selection. Each one is a plain function so the slash command
// and the menu can share it; they all return true when an edit actually started.

let AIR;
function air() {
    if (!AIR) AIR = BlockPermutation.resolve("minecraft:air");
    return AIR;
}

function needSelection(player) {
    const sel = getSelection(player);
    if (!sel) {
        err(player, "Make a selection first: left click a block with the wand for corner 1, right click for corner 2.");
        return undefined;
    }
    return sel;
}

function bad(player, e) {
    err(player, String(e?.message ?? e));
    return false;
}

function readPattern(player, text) {
    return parsePattern(text, player);
}

export function doSet(player, text) {
    const sel = needSelection(player);
    if (!sel) return false;
    let pattern;
    try {
        pattern = readPattern(player, text);
    } catch (e) {
        return bad(player, e);
    }
    return runEdit(player, {
        label: "Set",
        dimension: sel.dimension,
        bounds: sel,
        estimate: volumeOf(sel.min, sel.max),
        plan: (s) =>
            pattern.single ? s.fillCuboid(sel.min, sel.max, pattern.single) : s.paintCuboid(sel.min, sel.max, pattern),
    });
}

export function doReplace(player, maskText, patternText) {
    const sel = needSelection(player);
    if (!sel) return false;
    let mask;
    let pattern;
    try {
        mask = parseMask(maskText);
        pattern = readPattern(player, patternText);
    } catch (e) {
        return bad(player, e);
    }
    return runEdit(player, {
        label: "Replace",
        dimension: sel.dimension,
        bounds: sel,
        estimate: volumeOf(sel.min, sel.max),
        plan: (s) =>
            pattern.single && mask.filter
                ? s.fillCuboid(sel.min, sel.max, pattern.single, mask.filter)
                : s.paintCuboid(sel.min, sel.max, pattern, mask),
    });
}

function* shellPlan(s, min, max, pattern, includeCaps) {
    if (pattern.single) {
        const perm = pattern.single;
        yield* s.fillCuboid({ x: min.x, y: min.y, z: min.z }, { x: min.x, y: max.y, z: max.z }, perm);
        yield* s.fillCuboid({ x: max.x, y: min.y, z: min.z }, { x: max.x, y: max.y, z: max.z }, perm);
        yield* s.fillCuboid({ x: min.x + 1, y: min.y, z: min.z }, { x: max.x - 1, y: max.y, z: min.z }, perm);
        yield* s.fillCuboid({ x: min.x + 1, y: min.y, z: max.z }, { x: max.x - 1, y: max.y, z: max.z }, perm);
        if (includeCaps) {
            yield* s.fillCuboid({ x: min.x, y: min.y, z: min.z }, { x: max.x, y: min.y, z: max.z }, perm);
            yield* s.fillCuboid({ x: min.x, y: max.y, z: min.z }, { x: max.x, y: max.y, z: max.z }, perm);
        }
        return;
    }
    yield* s.paintPoints(shellPoints(min, max, includeCaps), pattern);
}

function shellEstimate(min, max, includeCaps) {
    const sx = max.x - min.x + 1;
    const sy = max.y - min.y + 1;
    const sz = max.z - min.z + 1;
    const walls = 2 * sy * (sx + sz);
    return includeCaps ? walls + 2 * sx * sz : walls;
}

export function doShell(player, text, includeCaps) {
    const sel = needSelection(player);
    if (!sel) return false;
    let pattern;
    try {
        pattern = readPattern(player, text);
    } catch (e) {
        return bad(player, e);
    }
    return runEdit(player, {
        label: includeCaps ? "Faces" : "Walls",
        dimension: sel.dimension,
        bounds: sel,
        estimate: shellEstimate(sel.min, sel.max, includeCaps),
        plan: (s) => shellPlan(s, sel.min, sel.max, pattern, includeCaps),
    });
}

export function doHollow(player, thickness) {
    const sel = needSelection(player);
    if (!sel) return false;
    const t = Math.max(1, Math.floor(thickness || 1));
    const min = { x: sel.min.x + t, y: sel.min.y + t, z: sel.min.z + t };
    const max = { x: sel.max.x - t, y: sel.max.y - t, z: sel.max.z - t };
    if (min.x > max.x || min.y > max.y || min.z > max.z) {
        err(player, `A shell ${t} thick leaves nothing inside this selection.`);
        return false;
    }
    return runEdit(player, {
        label: "Hollow",
        dimension: sel.dimension,
        bounds: { min, max },
        estimate: volumeOf(min, max),
        plan: (s) => s.fillCuboid(min, max, air()),
    });
}

// Put a block on top of whatever is highest in each column - grass over a bare stone hill.
function* overlayPlan(s, sel, pattern) {
    for (let x = sel.min.x; x <= sel.max.x; x++) {
        for (let z = sel.min.z; z <= sel.max.z; z++) {
            if (s.canceled) return;
            let surface;
            for (let y = sel.max.y; y >= sel.min.y; y--) {
                const block = s.blockAt({ x, y, z });
                s.since++;
                if (block && !block.isAir) {
                    surface = y;
                    break;
                }
                if (s.due()) yield;
            }
            if (surface === undefined) continue;
            const y = clamp(surface + 1, s.minY, s.maxY);
            const above = s.blockAt({ x, y, z });
            if (above && above.isAir) s.setBlock({ x, y, z }, pattern.pick());
            if (s.due()) yield;
        }
    }
}

export function doOverlay(player, text) {
    const sel = needSelection(player);
    if (!sel) return false;
    let pattern;
    try {
        pattern = readPattern(player, text);
    } catch (e) {
        return bad(player, e);
    }
    const bounds = { min: sel.min, max: { x: sel.max.x, y: Math.min(sel.max.y + 1, sel.dimension.heightRange.max - 1), z: sel.max.z } };
    return runEdit(player, {
        label: "Overlay",
        dimension: sel.dimension,
        bounds,
        estimate: volumeOf(sel.min, sel.max),
        plan: (s) => overlayPlan(s, sel, pattern),
    });
}

export function doCenter(player, text) {
    const sel = needSelection(player);
    if (!sel) return false;
    let pattern;
    try {
        pattern = readPattern(player, text);
    } catch (e) {
        return bad(player, e);
    }
    const pick = (a, b) => [Math.floor((a + b) / 2), Math.ceil((a + b) / 2)];
    const xs = pick(sel.min.x, sel.max.x);
    const ys = pick(sel.min.y, sel.max.y);
    const zs = pick(sel.min.z, sel.max.z);
    const points = [];
    const seen = new Set();
    for (const x of xs) {
        for (const y of ys) {
            for (const z of zs) {
                const key = `${x},${y},${z}`;
                if (seen.has(key)) continue;
                seen.add(key);
                points.push({ x, y, z });
            }
        }
    }
    const bounds = { min: { x: xs[0], y: ys[0], z: zs[0] }, max: { x: xs[1], y: ys[1], z: zs[1] } };
    return runEdit(player, {
        label: "Center",
        dimension: sel.dimension,
        bounds,
        estimate: points.length,
        plan: (s) => s.paintPoints(points, pattern),
    });
}

function* drainPlan(s, points) {
    for (const pos of points) {
        if (s.canceled) return;
        const block = s.blockAt(pos);
        s.visited++;
        s.since++;
        if (block) {
            try {
                if (block.isLiquid) {
                    block.setPermutation(air());
                    s.changed++;
                } else if (block.isWaterlogged) {
                    block.setWaterlogged(false);
                    s.changed++;
                }
            } catch {
                s.skipped++;
            }
        }
        if (s.due()) yield;
    }
}

export function doDrain(player, radius) {
    let bounds;
    let points;
    let dimension = player.dimension;
    if (radius) {
        const r = clamp(Math.floor(radius), 1, 64);
        const c = floorVec(player.location);
        bounds = { min: { x: c.x - r, y: c.y - r, z: c.z - r }, max: { x: c.x + r, y: c.y + r, z: c.z + r } };
        points = () => spherePoints(c, r, r, r, false);
    } else {
        const sel = needSelection(player);
        if (!sel) return false;
        dimension = sel.dimension;
        bounds = sel;
        points = () => cuboidPoints(sel.min, sel.max);
    }
    return runEdit(player, {
        label: "Drain",
        dimension,
        bounds,
        estimate: volumeOf(bounds.min, bounds.max),
        plan: (s) => drainPlan(s, points()),
    });
}

// Turn whatever is in the selection back into grass / dirt / stone layers, per column.
function* naturalizePlan(s, sel) {
    const grass = resolveOr("grass_block", "grass");
    const dirt = resolveOr("dirt", "dirt");
    const stone = resolveOr("stone", "stone");
    for (let x = sel.min.x; x <= sel.max.x; x++) {
        for (let z = sel.min.z; z <= sel.max.z; z++) {
            if (s.canceled) return;
            let depth = 0;
            for (let y = sel.max.y; y >= sel.min.y; y--) {
                const pos = { x, y, z };
                const block = s.blockAt(pos);
                s.since++;
                if (!block || block.isAir || block.isLiquid) {
                    depth = 0;
                    if (s.due()) yield;
                    continue;
                }
                depth++;
                const perm = depth === 1 ? grass : depth <= 4 ? dirt : stone;
                s.setBlock(pos, perm);
                if (s.due()) yield;
            }
        }
    }
}

export function doNaturalize(player) {
    const sel = needSelection(player);
    if (!sel) return false;
    return runEdit(player, {
        label: "Naturalize",
        dimension: sel.dimension,
        bounds: sel,
        estimate: volumeOf(sel.min, sel.max),
        plan: (s) => naturalizePlan(s, sel),
    });
}

// stack / move both copy the selection into a structure first: native, and it keeps chests.
export function doStack(player, count, dirText) {
    const sel = needSelection(player);
    if (!sel) return false;
    const n = clamp(Math.floor(count || 1), 1, 256);
    let dir;
    try {
        dir = parseDirection(player, dirText);
        if (dir === "vert") throw new Error("§fvert§c is only for expand and contract.");
    } catch (e) {
        return bad(player, e);
    }
    const size = selectionSize(sel);
    const step = { x: dir.x * size.x, y: dir.y * size.y, z: dir.z * size.z };
    const last = { x: sel.min.x + step.x * n, y: sel.min.y + step.y * n, z: sel.min.z + step.z * n };
    const bounds = {
        min: { x: Math.min(sel.min.x, last.x), y: Math.min(sel.min.y, last.y), z: Math.min(sel.min.z, last.z) },
        max: {
            x: Math.max(sel.max.x, last.x + size.x - 1),
            y: Math.max(sel.max.y, last.y + size.y - 1),
            z: Math.max(sel.max.z, last.z + size.z - 1),
        },
    };
    let cap;
    try {
        cap = captureRegion(sel.dimension, sel.min, sel.max, "stack");
    } catch (e) {
        return bad(player, new Error(`Could not copy the selection: ${e?.message ?? e}`));
    }
    const started = runEdit(player, {
        label: `Stack x${n}`,
        dimension: sel.dimension,
        bounds,
        estimate: volumeOf(sel.min, sel.max) * n,
        plan: function* (s) {
            try {
                for (let i = 1; i <= n; i++) {
                    if (s.canceled) return;
                    placeCapture(cap, sel.dimension, {
                        x: sel.min.x + step.x * i,
                        y: sel.min.y + step.y * i,
                        z: sel.min.z + step.z * i,
                    });
                    s.changed += volumeOf(sel.min, sel.max);
                    s.visited = s.changed;
                    s.since = s.budget;
                    yield;
                }
            } finally {
                deleteCapture(cap);
            }
        },
    });
    if (!started) deleteCapture(cap);
    return started;
}

export function doMove(player, distance, dirText) {
    const sel = needSelection(player);
    if (!sel) return false;
    const n = clamp(Math.floor(distance || 1), 1, 512);
    let dir;
    try {
        dir = parseDirection(player, dirText);
        if (dir === "vert") throw new Error("§fvert§c is only for expand and contract.");
    } catch (e) {
        return bad(player, e);
    }
    const step = { x: dir.x * n, y: dir.y * n, z: dir.z * n };
    const destMin = addVec(sel.min, step);
    const destMax = addVec(sel.max, step);
    const bounds = {
        min: { x: Math.min(sel.min.x, destMin.x), y: Math.min(sel.min.y, destMin.y), z: Math.min(sel.min.z, destMin.z) },
        max: { x: Math.max(sel.max.x, destMax.x), y: Math.max(sel.max.y, destMax.y), z: Math.max(sel.max.z, destMax.z) },
    };
    let cap;
    try {
        cap = captureRegion(sel.dimension, sel.min, sel.max, "move");
    } catch (e) {
        return bad(player, new Error(`Could not copy the selection: ${e?.message ?? e}`));
    }
    const inside = (p) =>
        p.x >= destMin.x && p.x <= destMax.x && p.y >= destMin.y && p.y <= destMax.y && p.z >= destMin.z && p.z <= destMax.z;
    const started = runEdit(player, {
        label: `Move ${n}`,
        dimension: sel.dimension,
        bounds,
        estimate: volumeOf(sel.min, sel.max) * 2,
        plan: function* (s) {
            try {
                s.note = "The selection followed the blocks.";
                placeCapture(cap, sel.dimension, destMin);
                s.changed += volumeOf(sel.min, sel.max);
                s.since = s.budget;
                yield;
                // clear whatever the copy left behind, except where the destination now sits
                for (const pos of cuboidPoints(sel.min, sel.max)) {
                    if (s.canceled) return;
                    if (!inside(pos)) s.setBlock(pos, air());
                    if (s.due()) yield;
                }
            } finally {
                deleteCapture(cap);
            }
        },
    });
    if (started) {
        try {
            const own = selectionOwner(player.id);
            if (own) {
                own.a = destMin;
                own.b = destMax;
            }
        } catch {
            // selection bookkeeping only
        }
    } else {
        deleteCapture(cap);
    }
    return started;
}

export function doLine(player, text) {
    const own = selectionOwner(player.id);
    const sel = needSelection(player);
    if (!sel || !own?.a || !own?.b) return false;
    let pattern;
    try {
        pattern = readPattern(player, text);
    } catch (e) {
        return bad(player, e);
    }
    const length = Math.max(Math.abs(own.a.x - own.b.x), Math.abs(own.a.y - own.b.y), Math.abs(own.a.z - own.b.z)) + 1;
    return runEdit(player, {
        label: "Line",
        dimension: sel.dimension,
        bounds: sel,
        estimate: length,
        plan: (s) => s.paintPoints(linePoints(own.a, own.b), pattern),
    });
}
