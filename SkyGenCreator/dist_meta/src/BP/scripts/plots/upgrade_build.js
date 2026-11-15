// plots/upgrade_build.js — the blocks and the price of a plot upgrade. No money, no saving, no
// region change here: the plot menu charges upgradeCost(), calls buildUpgradeRing(), and only on
// { ok: true } grows the space/region to the box it returns.
//
// THE GROUND (agreed with plots.js' owner): a plot's build area is a box centred in its 64x64
// cell; its surface is groundY. At upgrade LEVEL L every column of the build area is 5+L layers of
// ground (groundY-4-L..groundY) on one layer of minecraft:allow (groundY-5-L) - the owner: "Ground
// 1 layer thicker" per upgrade. The ground is grass, except the outermost 1-block ring of the build
// area - the plot's edge - which is green concrete for the same full depth, on deny (deny only
// under the edge). Level 0 is the old fixed ground: 5 deep, allow at groundY-5.
//
// ONE UPGRADE (level L -> L+1) grows the build area by UPGRADE_STEP (2) blocks on every side, so the
// width grows by 4, from the base width up to the cell's 64 (the last one adds only what is left:
// 62 -> 64 is 1 a side), and makes the whole plot's ground 1 deeper. A plot that is not square
// grows on both axes and stops when its LONGER side is 64 wide:
//   - the old allow/deny layer (groundY-5-L), over the whole new area, becomes ground: green
//     concrete under the new edge, grass everywhere else;
//   - a new allow layer goes 1 lower (groundY-6-L) under the whole new area, deny under the edge;
//   - the old edge's green concrete becomes grass (that ring is inside the plot now);
//   - the new inner ring becomes grass and the new outer ring the new edge, both the full new depth.
// Only those ground layers are written. Nothing above groundY is ever touched, so builds (and
// anything standing where the new ring goes) stay exactly as they are. In the old edge ONLY the
// green concrete is replaced: a chest or anything else a player sank into the edge survives.
// nextUpgrade() does the same sums for the plot menu, so the menu and the builder always agree.
//
// growGround() is the same job from any build area to any bigger one around it (off-centre, or a
// width no run of upgrades reaches): what Abandon needs to lay the ground back out to the plot's
// region after a reset put back the base-width ground.
//
// THE WORLD FLOOR: the ground gets deeper only as far as the world goes. On low ground the allow
// layer stops at the world's lowest block (heightRange.min) and later upgrades only widen - no
// fill ever reaches outside the world (the engine refuses it). grid.js keeps new spaces high
// enough for every upgrade; this is for spaces placed before that rule.
//
// A DENY left in the old edge's columns above the new floor goes too (turned to grass): a plot
// upgraded before the ground got deeper still has its deny ring at groundY-5, not at the floor
// its level implies, and a deny over the new allow would stop building in that ring for good.
//
// Refusals happen before the first block changes: bad input, wider than 64, ground outside the
// world's height (the level-0 allow layer under the floor, or the surface above the build limit),
// or any chunk the new ground touches not loaded. The fills themselves are idempotent, so if one
// ever throws half-way, running the same upgrade again finishes it (that refusal says partial:
// true, and upgrade_plot.js lays the deny ring of the level the plot is still at again).
//
// Call it from normal (not read-only) script context: a form callback or system.run - fillBlocks
// cannot run inside a before-event.
import { BlockVolume } from "@minecraft/server";
import { clamp, MONEY_LIMIT, roundMoney } from "../core/util.js";
import { cfg } from "./plots.js";

/** Blocks added on EACH side by one upgrade (the width grows by twice this). */
export const UPGRADE_STEP = 2;

const MAX_WIDTH = 64; // one plot cell
const DEPTH = 5; // ground layers at level 0: groundY-4..groundY (one more per upgrade level)
const MAX_LEVEL = 64; // far past any real plot (6 -> 64 is 15 upgrades); a sanity cap on bad input
const GRASS = "minecraft:grass_block";
const EDGE = "minecraft:green_concrete"; // the owner: "make it a green concrete outline instead"
const OLD_EDGES = [EDGE, "minecraft:brown_concrete"]; // plots edged before the switch still turn to grass
const DENY = "minecraft:deny";

// The owner: "not an entire outside perimeter just the last layer under the green concrete" - deny is
// the bottom layer (the allow level) under the plot's edge ring, and nowhere else.
function denyRing(to) {
    return frame(to, 1);
}
const FLOOR = "minecraft:allow";
// The engine's per-fillBlocks block budget (plots/jobs.js uses the same number). A fill deeper than
// that allows is split into layers (a 64x64 layer is 4096 blocks); see fillIn().
const FILL_LIMIT = 32768;

/** The allow/deny floor of a plot at this upgrade level: groundY-5-level. */
export function floorY(groundY, level = 0) {
    return groundY - DEPTH - levelOf(level);
}

function levelOf(level) {
    const n = Math.floor(Number(level));
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LEVEL) : 0;
}

// Admin-editable prices. These keys live in the plot settings store (plots.js cfg()/setCfg()),
// but their defaults are kept HERE, not in plots.js' CFG_DEFAULTS, and merged at read time: an
// unset or invalid stored value falls back to the default below. An admin screen can list these
// keys, show cfg()[key] ?? UPGRADE_CFG_DEFAULTS[key], and save with setCfg(key, number).
export const UPGRADE_CFG_DEFAULTS = Object.freeze({
    upgradeBasePrice: 29644, // $ for the first upgrade (level 0 -> 1): with x1.9, 6x6 -> 64x64 totals $500M (the owner)
    upgradeGrowth: 1.9, // each further upgrade costs this many times the one before (the owner: "a lot more" for the big sizes)
});

// Lowest value each setting may take; anything below (or not a number) uses the default.
const CFG_MIN = { upgradeBasePrice: 0, upgradeGrowth: 1 };

function setting(key) {
    const raw = cfg()[key];
    const v = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    return Number.isFinite(v) && v >= CFG_MIN[key] ? v : UPGRADE_CFG_DEFAULTS[key];
}

/** How many upgrades take a plot of this base width to the full 64 (0 if it is already there). */
export function maxUpgrades(baseWidth) {
    const w = Math.floor(Number(baseWidth));
    if (!Number.isFinite(w) || w < 1 || w >= MAX_WIDTH - 1) return 0;
    // full steps, plus one short last step to reach 64 (6 -> ... -> 62 -> 64 = 15)
    return Math.floor((MAX_WIDTH - w) / 2 / UPGRADE_STEP) + ((MAX_WIDTH - w) / 2 % UPGRADE_STEP >= 1 ? 1 : 0);
}

/**
 * The price of going from `level` upgrades to `level + 1`: base x growth^level, in whole dollars
 * (cents only for a price under $1), never above the money limit. $25,000, $40,000, $64,000, ...
 */
export function upgradeCost(level) {
    const n = Math.max(0, Math.floor(Number(level) || 0));
    const raw = setting("upgradeBasePrice") * setting("upgradeGrowth") ** n;
    if (!Number.isFinite(raw) || raw >= MONEY_LIMIT) return MONEY_LIMIT;
    return raw >= 1 ? Math.round(raw) : roundMoney(raw);
}

// ---------------------------------------------------------------------------------------------
// Rectangles on the x/z plane: { x0, z0, x1, z1 }, inclusive.
// ---------------------------------------------------------------------------------------------

function fail(error) {
    return { ok: false, error };
}

function rectOf(box) {
    const a = box?.min;
    const b = box?.max;
    if (![a?.x, a?.z, b?.x, b?.z].every(Number.isInteger)) return undefined;
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
}

function grow(r, n) {
    return { x0: r.x0 - n, z0: r.z0 - n, x1: r.x1 + n, z1: r.z1 + n };
}

function isEmpty(r) {
    return r.x0 > r.x1 || r.z0 > r.z1;
}

function contains(outer, inner) {
    return outer.x0 <= inner.x0 && outer.z0 <= inner.z0 && outer.x1 >= inner.x1 && outer.z1 >= inner.z1;
}

function intersect(a, b) {
    const r = { x0: Math.max(a.x0, b.x0), z0: Math.max(a.z0, b.z0), x1: Math.min(a.x1, b.x1), z1: Math.min(a.z1, b.z1) };
    return isEmpty(r) ? undefined : r;
}

/**
 * The part of `a` outside `b`, as up to 4 non-overlapping rectangles (north and south strips full
 * width, west and east strips between them).
 */
function minus(a, b) {
    if (isEmpty(a)) return [];
    const c = isEmpty(b) ? undefined : intersect(a, b);
    if (!c) return [a];
    return [
        { x0: a.x0, z0: a.z0, x1: a.x1, z1: c.z0 - 1 },
        { x0: a.x0, z0: c.z1 + 1, x1: a.x1, z1: a.z1 },
        { x0: a.x0, z0: c.z0, x1: c.x0 - 1, z1: c.z1 },
        { x0: c.x1 + 1, z0: c.z0, x1: a.x1, z1: c.z1 },
    ].filter((r) => !isEmpty(r));
}

/** The ring of `t` blocks just inside the rectangle's outline (the whole of a small one). */
function frame(r, t) {
    return minus(r, grow(r, -t));
}

function sizeText(r) {
    return `${r.x1 - r.x0 + 1}x${r.z1 - r.z0 + 1}`;
}

function heightRangeOf(dimension) {
    try {
        const r = dimension.heightRange;
        return Number.isFinite(r?.min) && Number.isFinite(r?.max) ? r : undefined;
    } catch {
        return undefined;
    }
}

// getBlock() is the only honest "is this chunk loaded" test (see jobs.js slotLoaded): probe one
// block in every chunk each rectangle reaches.
function chunksLoaded(dimension, rects, y) {
    const seen = new Set();
    for (const r of rects) {
        for (let cx = Math.floor(r.x0 / 16); cx <= Math.floor(r.x1 / 16); cx++) {
            for (let cz = Math.floor(r.z0 / 16); cz <= Math.floor(r.z1 / 16); cz++) {
                const key = `${cx},${cz}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const at = { x: clamp(cx * 16, r.x0, r.x1), y, z: clamp(cz * 16, r.z0, r.z1) };
                try {
                    if (!dimension.getBlock(at)) return false;
                } catch {
                    return false;
                }
            }
        }
    }
    return true;
}

function dimensionOk(dimension) {
    return !!dimension && typeof dimension.fillBlocks === "function" && typeof dimension.getBlock === "function";
}

// Blocks added on each side by the next upgrade of a w x d area: 2 while that fits under 64 on the
// LONGER side, then what is left, then 0.
function ringFor(w, d) {
    return Math.max(0, Math.min(UPGRADE_STEP, Math.floor((MAX_WIDTH - Math.max(w, d)) / 2)));
}

/**
 * What the next upgrade does to this build area ({ min, max }; x and z are used) - the sums
 * buildUpgradeRing makes, for the plot menu to show: { w, d, ring, nextW, nextD, left }, where
 * `left` counts the upgrades still possible (by the longer side). ring and left are 0 once it is
 * as big as it can get. undefined for a bad box.
 */
export function nextUpgrade(box) {
    const r = rectOf(box);
    if (!r) return undefined;
    const w = r.x1 - r.x0 + 1;
    const d = r.z1 - r.z0 + 1;
    const ring = ringFor(w, d);
    return { w, d, ring, nextW: w + 2 * ring, nextD: d + 2 * ring, left: ring ? maxUpgrades(Math.max(w, d)) : 0 };
}

/** One fillBlocks per slice of `r` from y0 to y1 that stays inside the engine's block budget. */
function fillIn(dimension, r, y0, y1, block, options) {
    const perLayer = (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1);
    const h = Math.max(1, Math.floor(FILL_LIMIT / perLayer));
    for (let y = y0; y <= y1; y += h) {
        dimension.fillBlocks(new BlockVolume({ x: r.x0, y, z: r.z0 }, { x: r.x1, y: Math.min(y1, y + h - 1), z: r.z1 }), block, options);
    }
}

/**
 * Lay the ground out from the `from` rectangle (ground at level `fromLevel`) to the bigger `to`
 * around it (level `toLevel`, never less), with groundY `top`. Checks everything first; ->
 * undefined when built, or the refusal.
 */
function layGround(dimension, from, to, top, fromLevel, toLevel) {
    const range = heightRangeOf(dimension);
    if (range && (floorY(top) < range.min || top > range.max - 1)) return fail("That plot's ground is outside the world's height limits.");
    const worldFloor = range ? range.min : -Infinity; // the ground stops here on low ground
    const oldBottom = Math.max(floorY(top, fromLevel), worldFloor); // the old allow layer
    const bottom = Math.max(floorY(top, toLevel), worldFloor); // the new one (the same when the depth does not change)

    // Allow under the new ground and the old edge (the whole new area when the ground gets deeper);
    // the old floor and anything down to the new one, inside the old area, turned to ground (edge
    // under the new edge, grass elsewhere); the new ground inside the new edge; the new edge
    // (where it is not the old edge already - a side that did not move keeps its own); the old
    // edge's green concrete turned to grass wherever it is inside the plot now; and last deny
    // under the new edge. `only`: replace just these block types (the rest is left as it is).
    const y0 = bottom + 1;
    const deeper = bottom < oldBottom;
    const inside = grow(to, -1);
    const edge = frame(to, 1);
    /** @type {{ rects: { x0: number, z0: number, x1: number, z1: number }[], y0: number, y1: number, block: string, only?: string[] }[]} */
    const plan = [
        { rects: deeper ? [to] : minus(to, grow(from, -1)), y0: bottom, y1: bottom, block: FLOOR, only: undefined },
        { rects: deeper ? [intersect(inside, from)].filter(Boolean) : [], y0, y1: oldBottom, block: GRASS, only: undefined },
        { rects: deeper ? edge.map((r) => intersect(r, from)).filter(Boolean) : [], y0, y1: oldBottom, block: EDGE, only: undefined },
        { rects: minus(inside, from), y0, y1: top, block: GRASS, only: undefined },
        { rects: edge.flatMap((r) => minus(r, from)), y0, y1: top, block: EDGE, only: undefined },
        { rects: isEmpty(inside) ? [] : frame(from, 1).map((r) => intersect(r, inside)).filter(Boolean), y0, y1: top, block: GRASS, only: [...OLD_EDGES, DENY] },
        { rects: denyRing(to), y0: bottom, y1: bottom, block: DENY, only: undefined },
    ];
    for (const step of plan) {
        for (const r of step.rects) {
            if ((r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1) > FILL_LIMIT) return fail("That plot is too big to upgrade in one go.");
        }
    }
    if (!chunksLoaded(dimension, [...plan[0].rects, ...plan[6].rects], top)) {
        return fail("You are too far from your plot for the game to build its new edge. TP to Plot first.");
    }

    try {
        for (const step of plan) {
            const options = step.only ? { blockFilter: { includeTypes: step.only } } : undefined;
            for (const r of step.rects) fillIn(dimension, r, step.y0, step.y1, step.block, options);
        }
    } catch (e) {
        console.warn(`[SkyGen] plots: upgrade ground failed half-way: ${e?.message ?? e}`);
        // partial: some fills ran - the caller lays the deny ring of the level the plot is still at
        return { ...fail("The new ground could not be finished. Try the upgrade again in a moment."), partial: true };
    }
    return undefined;
}

/**
 * Just the DENY layer under a build area's edge ring ({ min, max }; x and z are used), at the allow
 * level of a plot at this upgrade `level` (groundY-5-level, never under the world floor) - what a
 * claim lays under a player's loaded area.
 * @returns {{ ok: boolean, error?: string, rings?: number }}
 */
export function layDenyRing(dimension, box, groundY, level = 0) {
    if (!dimensionOk(dimension)) return fail("That plot's dimension is not available.");
    const r = rectOf(box);
    const top = Number(groundY);
    if (!r || !Number.isInteger(top)) return fail("That plot has no valid build area.");
    const rects = denyRing(r);
    const range = heightRangeOf(dimension);
    if (range && (top < range.min || top > range.max - 1)) return fail("That plot's ground is outside the world's height limits.");
    const y = Math.max(floorY(top, level), range ? range.min : -Infinity);
    try {
        for (const q of rects) dimension.fillBlocks(new BlockVolume({ x: q.x0, y, z: q.z0 }, { x: q.x1, y, z: q.z1 }), DENY);
    } catch (e) {
        console.warn(`[SkyGen] plots: deny ring failed: ${e?.message ?? e}`);
        return fail("The deny ring could not be laid.");
    }
    return { ok: true, rings: rects.length };
}

/** @typedef {{ min: { x: number, y: number, z: number }, max: { x: number, y: number, z: number } }} GroundBox */
/** @typedef {{ ok: boolean, error?: string, box?: GroundBox, partial?: boolean }} GroundResult */

/** @returns {GroundBox} */
function boxOf(r, yFrom) {
    return { min: { x: r.x0, y: yFrom.min.y, z: r.z0 }, max: { x: r.x1, y: yFrom.max.y, z: r.z1 } };
}

/**
 * Grow a plot's ground by one upgrade ring and one layer deeper. `box` is the current build area
 * ({ min, max }; only x and z are used), `groundY` its surface, `level` the plot's upgrade level
 * now (its ground is built to that depth; the result is level + 1's). -> { ok: true, box } with the
 * new, wider build area (y copied from `box`), or { ok: false, error } with nothing changed.
 * @returns {GroundResult}
 */
export function buildUpgradeRing(dimension, box, groundY, level = 0) {
    if (!dimensionOk(dimension)) return fail("That plot's dimension is not available.");
    const old = rectOf(box);
    if (!old) return fail("That plot has no valid build area.");
    const top = Number(groundY);
    if (!Number.isInteger(top)) return fail("That plot has no ground level.");
    // The owner: "the max the plot can get to is 64x64". 2 a side while that fits; the last upgrade
    // adds only what is left (62 -> 64 is 1 a side), so a 6x6 plot ends at exactly 64x64.
    const ring = ringFor(old.x1 - old.x0 + 1, old.z1 - old.z0 + 1);
    if (ring < 1) return fail(`Your plot is already as big as it can get (${sizeText(old)}).`);
    const next = grow(old, ring);
    const now = levelOf(level);
    const refused = layGround(dimension, old, next, top, now, now + 1);
    return refused ?? { ok: true, box: boxOf(next, box) };
}

/**
 * Lay a plot's ground out from the build area `fromBox` (ground at level `fromLevel`) to the
 * bigger `toBox` around it (any width up to 64 a side, need not be centred on it) at level
 * `toLevel` (default: the same depth; never shallower) - the same layers upgrades build, in one
 * go. Only x and z are used. -> { ok: true, box } (`toBox`'s rectangle, y copied from it), or
 * { ok: false, error } with nothing changed. Equal boxes at the same depth build nothing.
 * @returns {GroundResult}
 */
export function growGround(dimension, fromBox, toBox, groundY, fromLevel = 0, toLevel = fromLevel) {
    if (!dimensionOk(dimension)) return fail("That plot's dimension is not available.");
    const from = rectOf(fromBox);
    const to = rectOf(toBox);
    if (!from || !to) return fail("That plot has no valid build area.");
    const top = Number(groundY);
    if (!Number.isInteger(top)) return fail("That plot has no ground level.");
    if (!contains(to, from)) return fail(`A ${sizeText(to)} build area cannot hold the ${sizeText(from)} ground it grows from.`);
    if (to.x1 - to.x0 + 1 > MAX_WIDTH || to.z1 - to.z0 + 1 > MAX_WIDTH) {
        return fail(`A plot cannot be bigger than ${MAX_WIDTH}x${MAX_WIDTH} (asked for ${sizeText(to)}).`);
    }
    const a = levelOf(fromLevel);
    const b = levelOf(toLevel);
    if (b < a) return fail("A plot's ground never gets shallower.");
    if (contains(from, to) && a === b) return { ok: true, box: boxOf(to, toBox) };
    const refused = layGround(dimension, from, to, top, a, b);
    return refused ?? { ok: true, box: boxOf(to, toBox) };
}
