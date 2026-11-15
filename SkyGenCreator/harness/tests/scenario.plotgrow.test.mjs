// Plot upgrades: the ground each upgrade builds and the price (plots/upgrade_build.js). Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotgrow.test.mjs
// (scenario.plotupgrade is a different suite: loading worlds saved before team plots.)
//
// A plot is built in the mock exactly as agreed with plot-core: grass groundY-4..groundY, allow at
// groundY-5, and a green concrete edge ring of the same depth; each upgrade makes it 1 deeper (level
// L: allow at groundY-5-L, deny under the edge). Covered: one upgrade (24 wide, old
// edge now grass, new edge green the full depth on deny, new grass ring, nothing above the ground or
// outside the new box touched, a chest sunk in the old edge kept), a second one (28), upgrading
// all the way to 64 and the refusal there, the refusal in an unloaded chunk (nothing changed,
// then works once loaded), bad input, ground near the world floor (it deepens only down to the
// floor, every upgrade still widens), and the admin-editable price ladder; a plot that is not
// square (6x10 grows by its longer side to 60x64 in 14, and nextUpgrade - what the menu shows -
// agrees with the builder at every step); growGround from the base ground out to a bigger region
// (a width no run of upgrades reaches, off-centre, a side that does not move) and its refusals.
// NOT covered: the plot menu, charging money and growing the region - plot-core wires those.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

__harness.setBasePhase("normal"); // unit-testing one plots file directly - the world has loaded

const up = await import("../../BP/scripts/plots/upgrade_build.js");
const { cfg, setCfg } = await import("../../BP/scripts/plots/plots.js");
const dim = __harness.dimension();

const GY = 64;
const GRASS = "minecraft:grass_block";
const EDGE = "minecraft:green_concrete";
const ALLOW = "minecraft:allow";
const AIR = "minecraft:air";

const typeAt = (x, y, z) => dim.getBlock({ x, y, z }).typeId;

/** A `width` x `depth` build-area box centred in the 64x64 cell whose corner is (cx, cz). */
function centredBox(cx, cz, width, depth = width) {
    const ox = Math.floor((64 - width) / 2);
    const oz = Math.floor((64 - depth) / 2);
    return { min: { x: cx + ox, y: GY - 4, z: cz + oz }, max: { x: cx + ox + width - 1, y: GY + 10, z: cz + oz + depth - 1 } };
}

/** A `width` x `depth` plot centred in the 64x64 cell whose corner is (cx, cz), ground built. */
function makePlot(cx, cz, width, depth = width) {
    const box = centredBox(cx, cz, width, depth);
    for (let x = box.min.x; x <= box.max.x; x++) {
        for (let z = box.min.z; z <= box.max.z; z++) {
            const edge = x === box.min.x || x === box.max.x || z === box.min.z || z === box.max.z;
            dim.setBlockType({ x, y: GY - 5, z }, ALLOW);
            for (let y = GY - 4; y <= GY; y++) dim.setBlockType({ x, y, z }, edge ? EDGE : GRASS);
        }
    }
    return box;
}

const widthOf = (box) => box.max.x - box.min.x + 1;
const depthOf = (box) => box.max.z - box.min.z + 1;

/** Every column on the ring `k` blocks in from the box's outline. */
function ringCols(box, k = 0) {
    const x0 = box.min.x + k, x1 = box.max.x - k, z0 = box.min.z + k, z1 = box.max.z - k;
    const out = [];
    for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) out.push({ x, z });
    }
    return out;
}

/**
 * At upgrade `level` the column is `block` at groundY-4-level..groundY, allow (deny under the edge)
 * at groundY-5-level, and air right under that - the owner: "Ground 1 layer thicker" per upgrade.
 */
function assertColumn(c, block, why, skip = new Set(), level = 0) {
    for (let y = GY - 4 - level; y <= GY; y++) {
        if (skip.has(`${c.x},${y},${c.z}`)) continue;
        assert.equal(typeAt(c.x, y, c.z), block, `${why} at ${c.x},${y},${c.z}`);
    }
    const fy = GY - 5 - level;
    const floor = block === EDGE ? "minecraft:deny" : ALLOW; // deny only under the edge
    assert.equal(typeAt(c.x, fy, c.z), floor, `${why}: ${floor} under it at ${c.x},${fy},${c.z}`);
    assert.equal(typeAt(c.x, fy - 1, c.z), AIR, `${why}: nothing under the allow at ${c.x},${fy - 1},${c.z}`);
}

const snapshot = () => [...dim.__blocks].map(([k, p]) => `${k}=${p.typeId}`).sort().join("|");

test("exports and defaults", () => {
    assert.equal(up.UPGRADE_STEP, 2);
    assert.deepEqual({ ...up.UPGRADE_CFG_DEFAULTS }, { upgradeBasePrice: 29644, upgradeGrowth: 1.9 }); // the owner: $500M in total from 6x6 to 64x64
    { let sum = 0; for (let n = 0; n < up.maxUpgrades(6); n++) sum += Math.round(29644 * 1.9 ** n); assert.ok(Math.abs(sum - 500_000_000) < 1000, `6 -> 64 costs ${sum}`); }
    setCfg("upgradeBasePrice", 25000); // the ladder tests below were written for $25,000
    setCfg("upgradeGrowth", 1.6); // the ladder tests below were written for x1.6
    assert.equal(up.maxUpgrades(20), 11, "20 -> 64 in 11 steps of 4");
    assert.equal(up.maxUpgrades(21), 11, "10 steps to 61, then 1 a side to 63 (an odd width never passes 64)");
    assert.equal(up.maxUpgrades(60), 1);
    assert.equal(up.maxUpgrades(62), 1, "the short last step: 62 -> 64");
    assert.equal(up.maxUpgrades(63), 0);
    assert.equal(up.maxUpgrades(64), 0);
    assert.equal(up.maxUpgrades(80), 0);
    assert.equal(up.maxUpgrades("x"), 0);
});

test("the price rises steeply from $25,000 x1.6, and an admin can change both numbers", () => {
    setCfg("upgradeGrowth", 1.6); // this ladder was written for $25,000 x1.6 (the shipped default is $29,644 x1.9)
    setCfg("upgradeBasePrice", 25000);
    assert.equal(up.upgradeCost(0), 25000);
    assert.equal(up.upgradeCost(1), 40000);
    assert.equal(up.upgradeCost(2), 64000);
    const ladder = [];
    for (let i = 0; i < up.maxUpgrades(20); i++) ladder.push(up.upgradeCost(i));
    for (let i = 1; i < ladder.length; i++) assert.ok(ladder[i] > ladder[i - 1] * 1.5, `step ${i}: ${ladder.join(", ")}`);
    assert.ok(ladder.every(Number.isInteger), "whole dollars");
    assert.ok(ladder.at(-1) > 2_000_000, `the last upgrade is dear: ${ladder.at(-1)}`);
    assert.equal(up.upgradeCost(-3), 25000, "a bad level counts as 0");

    setCfg("upgradeBasePrice", 1000);
    setCfg("upgradeGrowth", 2);
    assert.equal(up.upgradeCost(0), 1000);
    assert.equal(up.upgradeCost(3), 8000);
    setCfg("upgradeGrowth", "3"); // a text field's value
    assert.equal(up.upgradeCost(2), 9000);
    setCfg("upgradeGrowth", 0.5); // would make upgrades cheaper: not allowed, default used
    assert.equal(up.upgradeCost(1), 1900); // back to the shipped default x1.9
    setCfg("upgradeBasePrice", "abc");
    assert.equal(up.upgradeCost(0), 29644, "a bad value: the shipped default");
    setCfg("upgradeGrowth", 1e9);
    assert.ok(up.upgradeCost(40) <= 9e13, "never above the money limit");
    for (const [k, v] of Object.entries(up.UPGRADE_CFG_DEFAULTS)) setCfg(k, v);
    assert.equal(cfg().upgradeBasePrice, 29644);
    assert.equal(up.upgradeCost(1), 56324, "the shipped defaults: $29,644 x1.9");
});

test("one upgrade: 20 -> 24 and 1 deeper (allow at groundY-6, then groundY-7 after a 2nd), old edge grass, new edge green, nothing else touched", () => {
    const box = makePlot(1024, 1024, 20);
    const old = { min: { ...box.min }, max: { ...box.max } };
    // Things that must survive: a build on the old edge, something standing where the new ring
    // goes (above the ground), a chest sunk into the old edge, a block in the interior ground.
    const onEdge = { x: old.min.x + 3, y: GY + 1, z: old.min.z };
    const inRingAbove = { x: old.min.x - 1, y: GY + 1, z: old.min.z + 5 };
    const inRingHigh = { x: old.max.x + 2, y: GY + 3, z: old.min.z + 7 };
    const sunk = { x: old.max.x, y: GY - 1, z: old.min.z + 9 };
    const interior = { x: old.min.x + 6, y: GY - 2, z: old.min.z + 6 };
    dim.setBlockType(onEdge, "minecraft:gold_block");
    dim.setBlockType(inRingAbove, "minecraft:stone");
    dim.setBlockType(inRingHigh, "minecraft:oak_planks");
    dim.setBlockType(sunk, "minecraft:chest");
    dim.setBlockType(interior, "minecraft:diamond_block");

    const res = up.buildUpgradeRing(dim, box, GY);
    assert.equal(res.ok, true, res.error);
    assert.equal(widthOf(res.box), 24);
    assert.equal(depthOf(res.box), 24);
    assert.deepEqual(res.box.min, { x: old.min.x - 2, y: old.min.y, z: old.min.z - 2 });
    assert.deepEqual(res.box.max, { x: old.max.x + 2, y: old.max.y, z: old.max.z + 2 });
    assert.deepEqual(box, old, "the caller's box is not mutated");

    const keep = new Set([`${sunk.x},${sunk.y},${sunk.z}`, `${interior.x},${interior.y},${interior.z}`]);
    for (const c of ringCols(old)) assertColumn(c, GRASS, "old edge is plain ground now", keep, 1);
    for (const c of ringCols(res.box, 1)) assertColumn(c, GRASS, "new inner ring is grass", undefined, 1);
    for (const c of ringCols(res.box, 0)) assertColumn(c, EDGE, "new outer ring is the green edge", undefined, 1);
    assert.equal(ringCols(res.box, 0).length, 4 * 23);
    // The owner: "Ground 1 layer thicker" - the WHOLE plot, old area included, is 1 deeper now.
    assertGround(res.box, "level 1 everywhere", keep, 1);
    const mid = { x: old.min.x + 10, z: old.min.z + 10 };
    assert.equal(typeAt(mid.x, GY - 5, mid.z), GRASS, "the old allow layer is grass now");
    assert.equal(typeAt(mid.x, GY - 6, mid.z), ALLOW, "level 1: the allow floor at groundY-6");
    assert.equal(typeAt(old.min.x, GY - 5, old.min.z + 4), GRASS, "the old deny under the old edge is grass (inside now)");
    assert.equal(typeAt(res.box.min.x, GY - 5, res.box.min.z + 4), EDGE, "the new edge is green concrete there");
    assert.equal(typeAt(res.box.min.x, GY - 6, res.box.min.z + 4), "minecraft:deny", "level 1: deny under the edge at groundY-6");

    assert.equal(typeAt(sunk.x, sunk.y, sunk.z), "minecraft:chest", "what a player sank into the edge stays");
    assert.equal(typeAt(onEdge.x, onEdge.y, onEdge.z), "minecraft:gold_block");
    assert.equal(typeAt(inRingAbove.x, inRingAbove.y, inRingAbove.z), "minecraft:stone", "above the new ground: left alone");
    assert.equal(typeAt(inRingHigh.x, inRingHigh.y, inRingHigh.z), "minecraft:oak_planks");
    assert.equal(typeAt(interior.x, interior.y, interior.z), "minecraft:diamond_block", "interior ground untouched");
    for (const c of ringCols(res.box, 0)) {
        if (c.x === inRingAbove.x && c.z === inRingAbove.z) continue;
        assert.equal(typeAt(c.x, GY + 1, c.z), AIR, `above the new edge at ${c.x},${c.z}`);
    }
    assertOutside(res.box, "outside the new box", 1);

    const again = up.buildUpgradeRing(dim, res.box, GY, 1);
    assert.equal(again.ok, true, again.error);
    assert.equal(widthOf(again.box), 28, "a second upgrade gives 28");
    for (const c of ringCols(res.box, 0)) assertColumn(c, GRASS, "the 24 edge is grass after the 2nd upgrade", undefined, 2);
    for (const c of ringCols(again.box, 1)) assertColumn(c, GRASS, "2nd upgrade inner ring", undefined, 2);
    for (const c of ringCols(again.box, 0)) assertColumn(c, EDGE, "2nd upgrade edge", undefined, 2);
    assertGround(again.box, "level 2 everywhere", keep, 2);
    assert.equal(typeAt(mid.x, GY - 7, mid.z), ALLOW, "level 2: the allow floor at groundY-7");
    assert.equal(typeAt(again.box.max.x, GY - 7, again.box.min.z + 4), "minecraft:deny", "level 2: deny under the edge at groundY-7");
    assert.equal(typeAt(sunk.x, sunk.y, sunk.z), "minecraft:chest", "the sunk chest still stays");
    assert.ok(up.upgradeCost(1) > up.upgradeCost(0), "and it cost more than the first");
});

test("upgrading all the way: exactly maxUpgrades(20) steps reach 64, then it refuses and changes nothing", () => {
    let box = makePlot(2048, 1024, 20);
    let n = 0;
    // Every fill stays inside the engine's per-call budget, however deep the ground gets.
    const realFill = dim.fillBlocks;
    let biggest = 0;
    dim.fillBlocks = function (v, ...rest) {
        biggest = Math.max(biggest, (v.to.x - v.from.x + 1) * (v.to.y - v.from.y + 1) * (v.to.z - v.from.z + 1));
        return realFill.call(this, v, ...rest);
    };
    for (;;) {
        const res = up.buildUpgradeRing(dim, box, GY, n);
        if (!res.ok) {
            assert.match(res.error, /as big as it can get/);
            break;
        }
        box = res.box;
        n++;
        assert.ok(n <= 20, "runaway");
    }
    assert.equal(n, up.maxUpgrades(20));
    assert.equal(widthOf(box), 64);
    assert.equal(box.min.x, 2048, "the full plot fills its cell exactly");
    assert.equal(box.max.z, 1024 + 63);
    for (const c of ringCols(box, 0)) assertColumn(c, EDGE, "64 edge", undefined, n);
    for (const c of ringCols(box, 2)) assertColumn(c, GRASS, "old edges inside are grass", undefined, n);
    assertGround(box, `64 wide at level ${n}`, undefined, n);

    const before = snapshot();
    assert.equal(up.buildUpgradeRing(dim, box, GY, n).ok, false);
    assert.equal(snapshot(), before, "a refusal at 64 changes nothing");

    // The same 64x64 laid out from the base ground in ONE go at level 15: deep strips are split.
    const deep = up.growGround(dim, makePlot(0, 4096, 6), centredBox(0, 4096, 64), GY, 0, 15);
    assert.equal(deep.ok, true, deep.error);
    assertGround(centredBox(0, 4096, 64), "6 -> 64 at level 15 in one go", undefined, 15);
    dim.fillBlocks = realFill;
    assert.ok(biggest > 0 && biggest <= 32768, `the biggest fill was ${biggest} blocks`);

    const b62 = makePlot(3072, 1024, 62);
    const before62 = snapshot();
    // The owner's max is exactly 64x64: from 62 the last upgrade adds 1 a side, then nothing more.
    const r62 = up.buildUpgradeRing(dim, b62, GY);
    assert.equal(r62.ok, true, "62 -> 64 with a 1-block last ring");
    assert.equal(r62.box.max.x - r62.box.min.x + 1, 64);
    assert.equal(r62.box.max.z - r62.box.min.z + 1, 64);
    assert.notEqual(snapshot(), before62, "that last ring was built");
    assertGround(r62.box, "62 -> 64, level 1", undefined, 1);
    const at64 = snapshot();
    assert.equal(up.buildUpgradeRing(dim, r62.box, GY, 1).ok, false, "never past 64");
    assert.equal(snapshot(), at64, "a refusal at 64 changes nothing");
});

test("an unloaded chunk under the new ring: refused with nothing changed; fine once loaded", () => {
    // The old box starts one block past a chunk line, so only the NEW ring reaches chunk 199.
    const box = { min: { x: 3201, y: GY - 4, z: 3210 }, max: { x: 3220, y: GY + 10, z: 3229 } };
    for (let x = box.min.x; x <= box.max.x; x++) {
        for (let z = box.min.z; z <= box.max.z; z++) {
            const edge = x === box.min.x || x === box.max.x || z === box.min.z || z === box.max.z;
            dim.setBlockType({ x, y: GY - 5, z }, ALLOW);
            for (let y = GY - 4; y <= GY; y++) dim.setBlockType({ x, y, z }, edge ? EDGE : GRASS);
        }
    }
    assert.ok(dim.getBlock({ x: box.min.x, y: GY, z: box.min.z }), "the old box itself is loaded");
    __harness.markUnloaded(dim.id, 199, Math.floor(3210 / 16));
    assert.equal(dim.getBlock({ x: 3199, y: GY, z: 3215 }), undefined, "the new ring's chunk is unloaded");
    assert.ok(dim.getBlock({ x: 3200, y: GY, z: 3215 }), "the next chunk is not");
    const before = snapshot();
    const res = up.buildUpgradeRing(dim, box, GY);
    assert.equal(res.ok, false);
    assert.match(res.error, /too far from your plot/);
    assert.equal(snapshot(), before, "nothing changed, not even in the loaded chunks");
    assert.equal(typeAt(box.min.x, GY, box.min.z + 3), EDGE, "old edge still brown");

    __harness.markLoaded(dim.id, 199, Math.floor(3210 / 16));
    const ok = up.buildUpgradeRing(dim, box, GY);
    assert.equal(ok.ok, true, ok.error);
    assert.equal(widthOf(ok.box), 24);
    for (const c of ringCols(ok.box, 0)) assertColumn(c, EDGE, "edge after the chunk loaded", undefined, 1);
});

test("a plot that is not square grows on both axes until its LONGER side is 64; nextUpgrade agrees with the builder at every step", () => {
    assert.deepEqual(up.nextUpgrade(centredBox(0, 0, 6)), { w: 6, d: 6, ring: 2, nextW: 10, nextD: 10, left: 15 });
    assert.deepEqual(up.nextUpgrade(centredBox(0, 0, 10, 6)), { w: 10, d: 6, ring: 2, nextW: 14, nextD: 10, left: 14 }, "not 10x10 -> 14x14");
    assert.deepEqual(up.nextUpgrade(centredBox(0, 0, 62)), { w: 62, d: 62, ring: 1, nextW: 64, nextD: 64, left: 1 });
    assert.deepEqual(up.nextUpgrade(centredBox(0, 0, 60, 64)), { w: 60, d: 64, ring: 0, nextW: 60, nextD: 64, left: 0 });
    assert.equal(up.nextUpgrade(undefined), undefined);

    let box = makePlot(4096, 1024, 6, 10);
    const first = up.nextUpgrade(box);
    assert.deepEqual(first, { w: 6, d: 10, ring: 2, nextW: 10, nextD: 14, left: 14 }, "14 upgrades, not maxUpgrades(6) = 15");
    let n = 0;
    for (;;) {
        const plan = up.nextUpgrade(box);
        const res = up.buildUpgradeRing(dim, box, GY, n);
        if (!res.ok) {
            assert.deepEqual([plan.ring, plan.left], [0, 0], "the menu offers nothing more either");
            assert.match(res.error, /already as big as it can get \(60x64\)/, "the refusal names the plot's real size");
            break;
        }
        assert.equal(plan.left, first.left - n, `upgrade ${n + 1}: upgrades left`);
        assert.deepEqual([widthOf(res.box), depthOf(res.box)], [plan.nextW, plan.nextD], `upgrade ${n + 1}: the size the menu shows`);
        box = res.box;
        n++;
        assert.ok(n <= 20, "runaway");
    }
    assert.equal(n, first.left);
    assert.deepEqual([widthOf(box), depthOf(box)], [60, 64], "6x10 ends at 60x64");
    for (const c of ringCols(box, 0)) assertColumn(c, EDGE, "the 60x64 edge", undefined, n);
    for (const c of ringCols(box, 1)) assertColumn(c, GRASS, "inside the edge", undefined, n);
});

/** Every column of `to` at `level`: green on its outline, grass inside, on allow/deny, air under (skip: "x,y,z"). */
function assertGround(to, why, skip, level = 0) {
    for (let k = 0; 2 * k < Math.min(widthOf(to), depthOf(to)); k++) {
        for (const c of ringCols(to, k)) assertColumn(c, k === 0 ? EDGE : GRASS, `${why}, ring ${k}`, skip, level);
    }
    assertOutside(to, why, level);
}

/**
 * The owner: "the outer layer around where the concrete is, it should be deny blocks" - one ring just
 * outside the edge, allow level up to the surface (none once the plot is 64 wide: that ring would be
 * in the next cell); nothing further out.
 */
function assertOutside(to, why, level = 0) {
    const deny = false; // the owner: deny only under the edge, never outside it
    const r1 = { min: { x: to.min.x - 1, z: to.min.z - 1 }, max: { x: to.max.x + 1, z: to.max.z + 1 } };
    for (const c of ringCols(r1)) {
        for (let y = GY - 6 - level; y <= GY + 1; y++) {
            const want = deny && y >= GY - 5 && y <= GY ? "minecraft:deny" : AIR;
            assert.equal(typeAt(c.x, y, c.z), want, `${why}: the deny ring at ${c.x},${y},${c.z}`);
        }
    }
    const r2 = { min: { x: to.min.x - 2, z: to.min.z - 2 }, max: { x: to.max.x + 2, z: to.max.z + 2 } };
    for (const c of ringCols(r2)) {
        for (let y = GY - 6 - level; y <= GY + 1; y++) assert.equal(typeAt(c.x, y, c.z), AIR, `${why}: nothing further out at ${c.x},${y},${c.z}`);
    }
}

test("growGround: the base ground laid out to any bigger build area in one go - a width no run of upgrades reaches, or off-centre", () => {
    // Abandon of a plot migrated at 20 wide on a base of 6: 14 more is not a run of 4-wide rings.
    const base = makePlot(4096, 2048, 6);
    const interior = { x: base.min.x + 2, y: GY - 2, z: base.min.z + 2 };
    const sunk = { x: base.min.x, y: GY - 1, z: base.min.z + 3 };
    const above = { x: base.min.x - 3, y: GY + 1, z: base.min.z };
    dim.setBlockType(interior, "minecraft:diamond_block");
    dim.setBlockType(sunk, "minecraft:chest");
    dim.setBlockType(above, "minecraft:stone");
    const region = centredBox(4096, 2048, 20);
    const res = up.growGround(dim, base, region, GY);
    assert.equal(res.ok, true, res.error);
    assert.deepEqual(res.box, region);
    assertGround(region, "6 -> 20", new Set([`${interior.x},${interior.y},${interior.z}`, `${sunk.x},${sunk.y},${sunk.z}`]));
    assert.equal(typeAt(interior.x, interior.y, interior.z), "minecraft:diamond_block", "the old ground inside is left alone");
    assert.equal(typeAt(sunk.x, sunk.y, sunk.z), "minecraft:chest", "and so is what was sunk into the old edge");
    assert.equal(typeAt(above.x, above.y, above.z), "minecraft:stone", "nothing above the ground is touched");

    // Off-centre and uneven, one side not moving at all: its old edge IS the new edge and stays.
    const b2 = makePlot(4096, 3072, 6);
    const to2 = { min: { x: b2.min.x, y: b2.min.y, z: b2.min.z - 3 }, max: { x: b2.max.x + 15, y: b2.max.y, z: b2.max.z + 4 } };
    const r2 = up.growGround(dim, b2, to2, GY);
    assert.equal(r2.ok, true, r2.error);
    assert.deepEqual([widthOf(r2.box), depthOf(r2.box)], [21, 13]);
    assertGround(to2, "6x6 -> 21x13 off-centre");

    // Nothing to do, and every refusal: nothing changed.
    const before = snapshot();
    assert.equal(up.growGround(dim, to2, to2, GY).ok, true, "the same box: nothing to build");
    const smaller = up.growGround(dim, region, centredBox(4096, 2048, 10), GY);
    assert.equal(smaller.ok, false, "a smaller box (a base raised above the plot's width) is refused");
    assert.match(smaller.error, /A 10x10 build area cannot hold the 20x20 ground/);
    const huge = { min: { x: region.min.x - 30, y: 0, z: region.min.z }, max: { x: region.max.x + 30, y: 0, z: region.max.z } };
    assert.match(up.growGround(dim, region, huge, GY).error, /cannot be bigger than 64x64 \(asked for 80x20\)/);
    assert.equal(up.growGround(undefined, base, region, GY).ok, false);
    assert.equal(up.growGround(dim, base, { min: { x: 0.5, z: 0 }, max: { x: 9, z: 9 } }, GY).ok, false);
    assert.equal(up.growGround(dim, base, centredBox(4096, 2048, 24), "high").ok, false);
    assert.match(up.growGround(dim, to2, to2, GY, 2, 1).error, /never gets shallower/);
    assert.equal(snapshot(), before, "no refusal changed a block");

    // The same box, only deeper (level 0 -> 2): the whole area 2 deeper.
    const r3 = up.growGround(dim, to2, to2, GY, 0, 2);
    assert.equal(r3.ok, true, r3.error);
    assertGround(to2, "21x13 deepened to level 2", undefined, 2);
});

test("layDenyRing lays the deny under the edge at the plot's level: groundY-5-level", () => {
    const box = centredBox(5120, 1024, 10);
    assert.equal(up.floorY(GY), GY - 5);
    assert.equal(up.floorY(GY, 2), GY - 7);
    assert.equal(up.layDenyRing(dim, box, GY).ok, true);
    assert.equal(typeAt(box.min.x, GY - 5, box.min.z), "minecraft:deny", "level 0: groundY-5, as before");
    assert.equal(up.layDenyRing(dim, box, GY, 3).ok, true);
    assert.equal(typeAt(box.max.x, GY - 8, box.max.z), "minecraft:deny", "level 3: groundY-8");
    assert.equal(typeAt(box.min.x + 2, GY - 8, box.min.z + 2), AIR, "only under the edge");
});

test("bad input is refused without touching anything", () => {
    const before = snapshot();
    const box = { min: { x: 5000, y: 60, z: 5000 }, max: { x: 5019, y: 70, z: 5019 } };
    assert.equal(up.buildUpgradeRing(undefined, box, GY).ok, false);
    assert.equal(up.buildUpgradeRing(dim, undefined, GY).ok, false);
    assert.equal(up.buildUpgradeRing(dim, { min: { x: 1.5, z: 0 }, max: { x: 9, z: 9 } }, GY).ok, false);
    assert.equal(up.buildUpgradeRing(dim, box, "high").ok, false);
    assert.equal(up.buildUpgradeRing(dim, box, -62).ok, false, "even the level-0 allow layer (groundY-5) would be under the world");
    assert.equal(up.buildUpgradeRing(dim, box, 330).ok, false, "above the world");
    assert.equal(up.buildUpgradeRing(dim, box, 320).ok, false, "y 320 is past the build limit (heightRange.max is exclusive)");
    assert.equal(snapshot(), before);
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

// The owner's world: a space placed on ground near the bottom of the world (groundY -57, before
// placement asked for room under every upgrade). Upgrading there used to be refused, or to lay
// fills under y -64 that the engine refuses. The ground gets deeper only down to the world floor;
// later upgrades still widen, at that depth.
test("on ground near the world floor the ground deepens only to the floor, and every upgrade still widens", () => {
    const LOW = -57;
    const floor = dim.heightRange.min;
    const cx = 6144;
    const cz = 1024;
    const ox = 29; // a 6x6 area centred in its cell
    let box = { min: { x: cx + ox, y: floor, z: cz + ox }, max: { x: cx + ox + 5, y: 319, z: cz + ox + 5 } };
    for (let x = box.min.x; x <= box.max.x; x++) {
        for (let z = box.min.z; z <= box.max.z; z++) {
            const edge = x === box.min.x || x === box.max.x || z === box.min.z || z === box.max.z;
            dim.setBlockType({ x, y: LOW - 5, z }, edge ? "minecraft:deny" : ALLOW);
            for (let y = LOW - 4; y <= LOW; y++) dim.setBlockType({ x, y, z }, edge ? EDGE : GRASS);
        }
    }
    __harness.clearWarnings();
    for (let level = 0; level < 15; level++) {
        const res = up.buildUpgradeRing(dim, box, LOW, level);
        assert.equal(res.ok, true, `level ${level} -> ${level + 1}: ${res.error}`);
        box = res.box;
    }
    assert.equal(widthOf(box), 64, "all 15 upgrades: 64 wide");
    const mid = { x: box.min.x + 32, z: box.min.z + 32 };
    assert.equal(typeAt(mid.x, floor, mid.z), ALLOW, "the allow layer stopped at the world floor (y -64)");
    for (let y = floor + 1; y <= LOW; y++) assert.equal(typeAt(mid.x, y, mid.z), GRASS, `ground all the way down at y ${y}`);
    assert.equal(typeAt(box.min.x, floor, box.min.z + 5), "minecraft:deny", "deny under the edge, at the floor");
    assert.equal(typeAt(box.min.x, LOW, box.min.z + 5), EDGE, "the new edge is green concrete");
    assert.equal(up.layDenyRing(dim, box, LOW, 15).ok, true, "a claim's deny ring at level 15 lands on the floor too");
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.deepEqual(__harness.getWarnings().filter((w) => /upgrade|deny/.test(w)), [], "no fill failed half-way");
});

await run();
