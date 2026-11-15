// Plot spaces at the EXTREMES of the world's height. The owner, 1.26.52: "[SkyGen] The plot could
// not be changed: InvalidArgumentError: Invalid value passed to argument [2]. Invalid structure
// bounds. Block volume contains blocks that are outside of the world bounds." - a Save of a level-3
// plot on ground at y -57, whose saved volume started at groundY-6-level = y -66, under the world.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotbounds.test.mjs
//
// The mock refuses what the engine refuses: a structure (createFromWorld / place) or a fill with
// one block outside y -64..319 (heightRange -64..320, max exclusive). Spaces below the placement
// rule are made the way the admin tool made them before it (the owner's is at y -57). Covered: the
// mock's rule; the owner's level-3 plot at y -57 saving, leaving, coming back block for block and
// moving to y 64 and back; a level-15 save from before saves knew their bottom loading at its own
// ground (not 15 lower); all 15 upgrades on ground at y -55 (the ground stops at the floor) and a
// leave + claim after; a level-15 plot from y 64 moved to y -57 (the ground that fits); a build
// too tall for a higher space refused before anything changes, and one that fits going to y 300;
// presets and unclaimed states captured on low ground and stamped on high ground and back;
// Abandon and Delete Forever at level 3 on y -57; placement asking for room for every upgrade; an
// upgrade leaving no deny inside the plot (a plot upgraded before the ground got deeper, and one
// whose ground stopped at the floor then moved up); the NETHER at its real 0..127 (this file makes
// the mock's nether refuse anything outside that): 15 upgrades at y 21, a build to the ceiling, a
// tall overworld preset cut at the ceiling without touching what is under the cell.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { BlockVolume, StructureSaveMode, world } from "../mock/server.js";
import { __harness, boot, dim, join, loadPack } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods, { baseWidth: 0 }); // the shipped 6x6 base area: 15 upgrades to 64
const { plots, claim, saves, grid } = mods;
const presets = await import("../../BP/scripts/plots/presets.js");
const jobs = await import("../../BP/scripts/plots/jobs.js");
const wipe = await import("../../BP/scripts/plots/wipe.js");
const upgradePlot = await import("../../BP/scripts/plots/upgrade_plot.js");
const restore = await import("../../BP/scripts/plots/restore.js");
const SPAWN = { x: 20000, y: 65, z: 20000 };
mods.warps.setSpawn(dim().id, SPAWN, { x: 0, y: 0 });
plots.setCfg("autosaveSeconds", 1e9);

const FLOOR = -64;
const TOP = 319;
const GRASS = "minecraft:grass_block";
const type = (x, y, z) => dim().getBlock({ x, y, z })?.typeId;
const fill = (a, b, block) => dim().fillBlocks(new BlockVolume(a, b), block);
let nextX = 100000;

/** A space as the admin tool placed them before placement asked for room under every upgrade. */
function oldSpace(g) {
    const box = grid.spaceBoundsAt({ x: nextX, y: g, z: 100000 }, dim().id);
    nextX += 128;
    const res = plots.createPlot(dim().id, box.min, box.max, 0, 1, { cell: box.cell, groundY: g });
    assert.ok(res.ok, res.error);
    return lay(res.plot);
}
/** A space placed by the admin tool today. */
function newSpace(g) {
    const res = grid.createSpaceAt(dim(), { x: nextX, y: g, z: 100000 }, 0);
    nextX += 128;
    assert.ok(res.ok, res.error);
    return lay(res.plot);
}
/** The void-flat look: grass groundY-4..groundY over allow (as deep as the world goes), nothing else. */
function lay(slot) {
    const g = slot.groundY;
    const c = slot.cell;
    if (g - 5 >= FLOOR) fill({ x: c.x, y: g - 5, z: c.z }, { x: c.x + 63, y: g - 5, z: c.z + 63 }, "minecraft:allow");
    fill({ x: c.x, y: Math.max(FLOOR, g - 4), z: c.z }, { x: c.x + 63, y: g, z: c.z + 63 }, GRASS);
    slot.clean = true; // what it looks like now is its unclaimed state
    return slot;
}
const mid = (slot) => ({ x: slot.cell.x + 32, z: slot.cell.z + 32 });

/** Run a plot request to the end: -> the job's result (or the refusal). */
function finish(start) {
    let out;
    const res = start((r) => (out = r));
    if (res && res.ok === false) return res;
    for (let i = 0; i < 4000 && out === undefined; i++) __harness.runTicks(1);
    return out ?? { ok: false, error: "the job never finished" };
}
function drive(gen) {
    let r = gen.next();
    for (let i = 0; i < 10000 && !r.done; i++) r = gen.next();
    return r.value;
}
const okJob = (res, what) => assert.equal(res.ok, true, `${what}: ${res.error ?? res.reason} ${res.ok === false ? claim.loadError(res) : ""}`);

/** The plot's blocks relative to its area's corner and its ground (deny left out: a load lays it). */
function snap(slot, d = dim()) {
    const out = [];
    for (const [k, p] of d.__blocks) {
        const [x, y, z] = k.split(",").map(Number);
        if (x < slot.min.x || x > slot.max.x || z < slot.min.z || z > slot.max.z || p.typeId === "minecraft:deny") continue;
        out.push(`${x - slot.min.x},${y - slot.groundY},${z - slot.min.z}=${p.typeId}`);
    }
    return out.sort().join("|");
}
/** Every tile of a save lands inside the world in this space (nothing a native call would refuse). */
function tilesInWorld(m, slot) {
    const o = restore.saveOrigin(m, slot);
    return m.tiles.every((t) => o.y + t.off.y >= FLOOR && o.y + t.off.y + t.size.y - 1 <= TOP);
}

const J = join("l0oJ0RDANo0l");
const O = join("IPremiumBuildsI");
for (const p of [J, O]) p.location = { ...SPAWN };
let S2;

test("the mock refuses what the engine refuses: one block outside y -64..319 (heightRange max is exclusive)", () => {
    const d = dim();
    assert.deepEqual(d.heightRange, { min: -64, max: 320 });
    assert.equal(d.getBlock({ x: 0, y: 319, z: 0 })?.typeId, "minecraft:air");
    assert.throws(() => d.getBlock({ x: 0, y: 320, z: 0 }));
    const text = /^InvalidArgumentError: Invalid value passed to argument \[2\]\. Invalid structure bounds\. Block volume contains blocks that are outside of the world bounds\.$/;
    assert.throws(() => world.structureManager.createFromWorld("sgtest:low", d, { x: -9, y: -66, z: -8 }, { x: 8, y: -3, z: 9 }, { saveMode: StructureSaveMode.Memory }), (e) => text.test(String(e)));
    assert.throws(() => world.structureManager.createFromWorld("sgtest:high", d, { x: 0, y: 300, z: 0 }, { x: 3, y: 320, z: 3 }, { saveMode: StructureSaveMode.Memory }), /argument \[3\]/);
    const s = world.structureManager.createFromWorld("sgtest:ok", d, { x: 0, y: -64, z: 0 }, { x: 3, y: -1, z: 3 }, { saveMode: StructureSaveMode.Memory });
    assert.throws(() => world.structureManager.place(s, d, { x: 0, y: -65, z: 0 }), (e) => text.test(String(e)));
    assert.throws(() => world.structureManager.place(s, d, { x: 0, y: 257, z: 0 }), (e) => text.test(String(e)), "reaches y 320");
    world.structureManager.place(s, d, { x: 0, y: 256, z: 0 }); // exactly up to 319
    assert.throws(() => d.fillBlocks(new BlockVolume({ x: 0, y: -65, z: 0 }, { x: 1, y: -60, z: 1 }), "minecraft:stone"));
});

test("the owner's plot: level 3 on ground y -57 saves, leaves, comes back block for block, moves to y 64 and back", () => {
    const S = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(J, S, done)), "J claims S");
    // Upgraded 3 times back when upgrades did not deepen the ground: region still from groundY-6.
    plots.setBuildArea(S, { x0: 23, z0: 23, w: 18, d: 18 }, 3);
    S.min.y = -63;
    Object.assign(saves.ensureManifest(J.id, J.name), { area: { x0: 23, z0: 23, w: 18, d: 18 }, level: 3 });
    const c = mid(S);
    dim().setBlockType({ x: c.x, y: -64, z: c.z }, "minecraft:obsidian"); // dug down to the world floor
    for (let y = -56; y <= -17; y++) dim().setBlockType({ x: c.x + 3, y, z: c.z }, "minecraft:stone");
    dim().setBlockType({ x: c.x, y: -56, z: c.z }, "minecraft:gold_block");
    const before = snap(S);

    okJob(finish((done) => claim.requestSaveNow(J, done)), "Save Now (the owner's failing button)");
    const m = saves.manifestOf(J.id);
    assert.equal(m.y0, -9, "the save's bottom is groundY-6-level");
    assert.ok(tilesInWorld(m, S), JSON.stringify(m.tiles));
    assert.equal(m.tiles[0].off.y, 2, "captured from the world floor: 2 layers of the frame are under it");

    okJob(finish((done) => claim.requestUnload(J, done)), "Leave");
    assert.equal(type(c.x, -56, c.z), "minecraft:air", "packed away");
    assert.equal(type(c.x, -64, c.z), "minecraft:air", "the deeper ground went too");
    okJob(finish((done) => claim.requestLoad(J, S, done)), "claim S again");
    assert.equal(snap(S), before, "back exactly as it was");
    assert.ok(S.min.y >= FLOOR, `the region stays in the world: ${S.min.y}`);
    assert.equal(type(S.min.x, FLOOR, S.min.z + 4), "minecraft:deny", "the deny ring at the floor, under the edge");

    const T = newSpace(64);
    okJob(finish((done) => claim.requestLoad(J, T, done)), "move to a space at y 64");
    assert.equal(snap(T), before, "the same plot on higher ground");
    assert.equal(type(mid(T).x, 57, mid(T).z), "minecraft:obsidian", "7 under the ground there too");
    S2 = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(J, S2, done)), "move back to y -57");
    assert.equal(snap(S2), before, "and back again");
});

test("a level-15 save from before saves knew their bottom (groundY-6) loads at its own ground, not 15 lower", () => {
    const m = saves.ensureManifest(O.id, O.name);
    const g = -57;
    fill({ x: 5000, y: g - 4, z: 5000 }, { x: 5063, y: g, z: 5063 }, GRASS);
    world.structureManager.createFromWorld(`sgplot:${m.sid}_g1_0`, dim(), { x: 5000, y: g - 6, z: 5000 }, { x: 5063, y: g + 57, z: 5063 }, { saveMode: StructureSaveMode.World });
    fill({ x: 5000, y: g - 4, z: 5000 }, { x: 5063, y: g, z: 5063 }, "minecraft:air");
    Object.assign(m, { gen: 1, fmt: "area", area: { x0: 0, z0: 0, w: 64, d: 64 }, level: 15, homeAt: "cell", tiles: [{ off: { x: 0, y: 0, z: 0 }, size: { x: 64, y: 64, z: 64 } }], size: { x: 64, y: TOP - (g - 6) + 1, z: 64 } });
    saves.flushSaves();
    assert.equal(restore.saveFloor(m), -6);

    const L = oldSpace(-57);
    fill({ x: L.cell.x, y: FLOOR, z: L.cell.z }, { x: L.cell.x + 63, y: 0, z: L.cell.z + 63 }, "minecraft:air");
    okJob(finish((done) => claim.requestLoad(O, L, done)), "claim a y -57 space");
    const c = mid(L);
    assert.deepEqual([type(c.x, -62, c.z), type(c.x, -61, c.z), type(c.x, -57, c.z)], ["minecraft:air", GRASS, GRASS], "grass at groundY-4..groundY");
    assert.equal(L.level, 15);
    assert.equal(L.min.y, FLOOR, "the level-15 region stops at the floor");
    okJob(finish((done) => claim.requestUnload(O, done)), "leave");
    assert.equal(saves.manifestOf(O.id).y0, -21, "saved again: the bottom is known now");
    const H = newSpace(64);
    fill({ x: H.cell.x, y: 40, z: H.cell.z }, { x: H.cell.x + 63, y: 70, z: H.cell.z + 63 }, "minecraft:air");
    okJob(finish((done) => claim.requestLoad(O, H, done)), "claim a y 64 space");
    const h = mid(H);
    assert.deepEqual([type(h.x, 59, h.z), type(h.x, 60, h.z), type(h.x, 64, h.z)], ["minecraft:air", GRASS, GRASS], "grass at 60..64");
});

test("all 15 upgrades on ground at y -55: the ground stops at the floor, and it saves, leaves and comes back", () => {
    const U = join("LowUpgrader");
    U.location = { ...SPAWN };
    const A = oldSpace(-55);
    okJob(finish((done) => claim.requestLoad(U, A, done)), "claim");
    mods.money.addMoney(U, 1e10, false);
    for (let i = 0; i < 15; i++) {
        const res = upgradePlot.requestUpgrade(U);
        assert.equal(res.ok, true, `upgrade ${i + 1}: ${res.error}`);
    }
    assert.deepEqual([A.level, A.max.x - A.min.x + 1, A.min.y], [15, 64, FLOOR]);
    const c = mid(A);
    assert.equal(type(c.x, FLOOR, c.z), "minecraft:allow", "the allow layer on the world floor");
    assert.equal(type(c.x, FLOOR + 1, c.z), GRASS);
    okJob(finish((done) => claim.requestSaveNow(U, done)), "save");
    const m = saves.manifestOf(U.id);
    assert.equal(m.y0, -21);
    assert.ok(tilesInWorld(m, A));
    okJob(finish((done) => claim.requestUnload(U, done)), "leave");
    assert.equal(type(c.x, FLOOR, c.z), "minecraft:air", "released: nothing under groundY-6");
    okJob(finish((done) => claim.requestLoad(U, A, done)), "claim again");
    assert.deepEqual([type(c.x, FLOOR, c.z), type(c.x, -60, c.z), type(c.x, -55, c.z)], ["minecraft:allow", GRASS, GRASS]);
});

test("a level-15 plot from y 64 moved to y -57 brings the ground that fits; nothing refused, nothing thrown", () => {
    const V = join("DeepMover");
    V.location = { ...SPAWN };
    const H = newSpace(64);
    okJob(finish((done) => claim.requestLoad(V, H, done)), "claim at y 64");
    mods.money.addMoney(V, 1e10, false);
    for (let i = 0; i < 15; i++) assert.equal(upgradePlot.requestUpgrade(V).ok, true);
    const h = mid(H);
    assert.equal(type(h.x, 44, h.z), "minecraft:allow", "the full depth at y 64: allow at groundY-20");
    dim().setBlockType({ x: h.x, y: 65, z: h.z }, "minecraft:gold_block");
    okJob(finish((done) => claim.requestUnload(V, done)), "leave");
    const L = oldSpace(-57);
    assert.equal(restore.saveMismatch(saves.manifestOf(V.id), L), undefined, "a low space takes it");
    okJob(finish((done) => claim.requestLoad(V, L, done)), "claim at y -57");
    const c = mid(L);
    assert.equal(type(c.x, -56, c.z), "minecraft:gold_block", "the build at its height over the ground");
    assert.deepEqual([type(c.x, FLOOR, c.z), type(c.x, -57, c.z)], [GRASS, GRASS], "the ground down to the floor");
    assert.equal(type(L.min.x, FLOOR, L.min.z + 4), "minecraft:deny", "the deny ring on the floor");
});

test("a build too tall for a higher space is refused before anything changes; a low one goes to y 300", () => {
    const W = join("TallTower");
    const X = join("LowHouse");
    for (const p of [W, X]) p.location = { ...SPAWN };
    const L = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(W, L, done)), "claim");
    const c = mid(L);
    for (let y = -56; y <= 300; y++) dim().setBlockType({ x: c.x, y, z: c.z }, "minecraft:stone");
    okJob(finish((done) => claim.requestUnload(W, done)), "leave");
    const H = newSpace(64);
    const m = saves.manifestOf(W.id);
    assert.equal(restore.saveMismatch(m, H), "height");
    assert.ok(!claim.claimablePlots(W.id).includes(H), "not offered");
    const res = claim.requestLoad(W, H, () => undefined);
    assert.equal(res.ok, false);
    assert.match(res.error, /too tall for that space/);
    assert.equal(plots.slotOf(W.id), undefined, "still packed away");
    const L2 = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(W, L2, done)), "a space at the same height takes it");
    assert.equal(type(mid(L2).x, 300, mid(L2).z), "minecraft:stone");

    const L3 = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(X, L3, done)), "claim");
    okJob(finish((done) => claim.requestUnload(X, done)), "leave");
    const high = newSpace(300);
    assert.equal(restore.saveMismatch(saves.manifestOf(X.id), high), undefined, "saved tiles hug the build: only its real height counts");
    okJob(finish((done) => claim.requestLoad(X, high, done)), "claim at y 300");
    const t = mid(high);
    assert.deepEqual([type(t.x, 296, t.z), type(t.x, 300, t.z), type(t.x, 301, t.z)], [GRASS, GRASS, "minecraft:air"]);
});

test("presets and unclaimed states: captured on low ground, stamped on high ground and back - what fits", () => {
    const P = oldSpace(-60); // its cell starts at y -66, under the world
    dim().setBlockType({ x: P.cell.x + 2, y: TOP, z: P.cell.z + 2 }, "minecraft:glowstone");
    const low = drive(presets.capturePreset(P, dim(), "Low"));
    assert.equal(low.ok, true, low.error);
    const high = newSpace(300);
    presets.setPresetOf(high, low.id);
    okJob(finish((done) => jobs.queueClear(high, done)), "stamp the low preset at y 300");
    const t = mid(high);
    assert.deepEqual([type(t.x, 296, t.z), type(t.x, 300, t.z)], [GRASS, GRASS], "its ground at the ground");
    assert.equal(type(high.cell.x + 2, TOP, high.cell.z + 2), "minecraft:air", "the part above the build limit is left out");

    const H = newSpace(64);
    dim().setBlockType({ x: H.cell.x + 2, y: 150, z: H.cell.z + 2 }, "minecraft:sea_lantern");
    const top = drive(presets.capturePreset(H, dim(), "High"));
    assert.equal(top.ok, true, top.error);
    const deep = oldSpace(-62); // cell from y -68: the preset's ground lands 4 under the floor
    presets.setPresetOf(deep, top.id);
    dim().setBlockType({ x: mid(deep).x, y: -59, z: mid(deep).z }, "minecraft:stone"); // cleared by the stamp
    okJob(finish((done) => jobs.queueClear(deep, done)), "stamp the y-64 preset at y -62");
    const d = mid(deep);
    assert.deepEqual([type(d.x, FLOOR, d.z), type(d.x, -62, d.z), type(d.x, -61, d.z), type(d.x, -59, d.z)], [GRASS, GRASS, "minecraft:air", "minecraft:air"]);
    assert.equal(type(deep.cell.x + 2, 150 - 64 - 62, deep.cell.z + 2), "minecraft:sea_lantern", "the rest of it where it belongs");

    presets.setPresetOf(P, undefined);
    okJob(finish((done) => jobs.queueCaptureState(P, done, "cell")), "capture P's unclaimed cell");
    dim().setBlockType({ x: mid(P).x, y: -50, z: mid(P).z }, "minecraft:stone");
    okJob(finish((done) => jobs.queueClear(P, done)), "put P back");
    assert.deepEqual([type(mid(P).x, -50, mid(P).z), type(mid(P).x, FLOOR, mid(P).z), type(P.cell.x + 2, TOP, P.cell.z + 2)], ["minecraft:air", GRASS, "minecraft:glowstone"]);
});

test("Abandon and Delete Forever of the level-3 plot on y -57", () => {
    assert.equal(plots.slotOf(J.id), S2);
    okJob(finish((done) => wipe.requestReset(J, done)), "Abandon");
    const m = saves.manifestOf(J.id);
    assert.deepEqual([m.y0, m.level], [-9, 3]);
    assert.ok(tilesInWorld(m, S2));
    assert.equal(type(mid(S2).x, -56, mid(S2).z), "minecraft:air", "the build is gone");
    okJob(finish((done) => wipe.requestDeleteForever(J, done)), "Delete Forever");
    assert.equal(saves.manifestOf(J.id), undefined);
    assert.equal(S2.ownerId, undefined);
});

test("placing a space asks for room under every upgrade and above the ground", () => {
    const at = (y) => grid.createSpaceAt(dim(), { x: (nextX += 128), y, z: 100000 }, 0);
    const low = at(-57);
    assert.equal(low.ok, false);
    assert.match(low.error, /too low.*15 upgrades.*y -78.*y -43 or higher/);
    assert.equal(at(-43).ok, true, "15 upgrades end on the floor");
    const high = at(310);
    assert.equal(high.ok, false);
    assert.match(high.error, /too high.*y 309 or lower/);
    assert.equal(at(309).ok, true);
});

test("an upgrade leaves no deny inside the plot: old-rule ground (deny at groundY-5), and ground that stopped at the floor moved up", () => {
    const denyInside = (s) => {
        const out = [];
        for (let x = s.min.x + 1; x < s.max.x; x++) {
            for (let z = s.min.z + 1; z < s.max.z; z++) {
                for (let y = Math.max(FLOOR, s.groundY - 30); y <= s.groundY; y++) if (type(x, y, z) === "minecraft:deny") out.push(`${x},${y},${z}`);
            }
        }
        return out;
    };
    const A = join("OldRuleUpgrader");
    const B = join("FloorThenUp");
    for (const p of [A, B]) {
        p.location = { ...SPAWN };
        mods.money.addMoney(p, 1e10, false);
    }
    // (a) the owner's plot as the old rule left it: level 3 (18 wide), deny at groundY-5 under its edge
    const S = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(A, S, done)), "claim");
    const area = { x0: 23, z0: 23, w: 18, d: 18 };
    plots.setBuildArea(S, area, 3);
    Object.assign(saves.ensureManifest(A.id, A.name), { area, level: 3 });
    const { min: a, max: b } = S;
    for (const [p, q] of [[{ x: a.x, z: a.z }, { x: b.x, z: a.z }], [{ x: a.x, z: b.z }, { x: b.x, z: b.z }], [{ x: a.x, z: a.z }, { x: a.x, z: b.z }], [{ x: b.x, z: a.z }, { x: b.x, z: b.z }]]) {
        fill({ ...p, y: -62 }, { ...q, y: -62 }, "minecraft:deny");
    }
    assert.equal(upgradePlot.requestUpgrade(A).ok, true);
    assert.deepEqual(denyInside(S), [], "the old edge's columns can be built on");
    // (b) three upgrades on y -57 stop at the floor; moved to y 64, that floor lands 1 above the new one
    const L = oldSpace(-57);
    okJob(finish((done) => claim.requestLoad(B, L, done)), "claim");
    for (let i = 0; i < 3; i++) assert.equal(upgradePlot.requestUpgrade(B).ok, true);
    okJob(finish((done) => claim.requestUnload(B, done)), "leave");
    const H = newSpace(64);
    okJob(finish((done) => claim.requestLoad(B, H, done)), "claim at y 64");
    assert.equal(upgradePlot.requestUpgrade(B).ok, true);
    assert.deepEqual(denyInside(H), []);
});

test("the nether (0..127): 15 upgrades at y 21, a build to the ceiling saves and comes back, a tall preset is cut at the ceiling", () => {
    const N = world.getDimension("minecraft:nether");
    // The mock gives every dimension the overworld's height; the game's nether is 0..127. Make this
    // one refuse what the game refuses there: block reads, fills and structures outside it.
    N.heightRange = { min: 0, max: 128 };
    const refused = [];
    const check = (what, ...ys) => {
        if (ys.every((y) => y >= 0 && y <= 127)) return;
        refused.push(`${what} ${ys.join("..")}`);
        throw new Error(`the nether has no y ${ys.join("..")}`);
    };
    for (const name of ["getBlock", "setBlockType"]) {
        const f = N[name];
        N[name] = (loc, ...rest) => (check(name, loc.y), f(loc, ...rest));
    }
    for (const name of ["fillBlocks", "containsBlock"]) {
        const f = N[name];
        N[name] = (v, ...rest) => (check(name, v.getMin().y, v.getMax().y), f(v, ...rest));
    }
    const sm = world.structureManager;
    const { createFromWorld, place } = sm;
    sm.createFromWorld = (id, d, p, q, o) => (d === N && check("createFromWorld", p.y, q.y), createFromWorld(id, d, p, q, o));
    sm.place = (s, d, at, o) => (d === N && check("place", at.y, at.y + (typeof s === "string" ? sm.get(s) : s).size.y - 1), place(s, d, at, o));
    const nt = (x, y, z) => N.getBlock({ x, y, z })?.typeId;
    const space = (g) => {
        const res = grid.createSpaceAt(N, { x: (nextX += 128), y: g, z: 100000 }, 0);
        assert.ok(res.ok, res.error);
        const c = res.plot.cell;
        N.fillBlocks(new BlockVolume({ x: c.x, y: g - 5, z: c.z }, { x: c.x + 63, y: g - 5, z: c.z + 63 }), "minecraft:allow");
        N.fillBlocks(new BlockVolume({ x: c.x, y: g - 4, z: c.z }, { x: c.x + 63, y: g, z: c.z + 63 }), GRASS);
        res.plot.clean = true;
        return res.plot;
    };
    try {
        assert.match(grid.createSpaceAt(N, { x: (nextX += 128), y: 20, z: 100000 }, 0).error ?? "", /y 21 or higher/);
        const P = join("NetherBuilder");
        P.location = { ...SPAWN };
        mods.money.addMoney(P, 1e10, false);
        const S = space(21);
        assert.equal(S.max.y, 127, "the cell's top is the nether's");
        okJob(finish((done) => claim.requestLoad(P, S, done)), "claim");
        for (let i = 0; i < 15; i++) assert.equal(upgradePlot.requestUpgrade(P).ok, true, `upgrade ${i + 1}`);
        assert.deepEqual([S.min.y, nt(mid(S).x, 1, mid(S).z)], [0, "minecraft:allow"]);
        for (let y = 22; y <= 127; y++) N.setBlockType({ x: mid(S).x, y, z: mid(S).z }, "minecraft:netherrack");
        const before = snap(S, N);
        okJob(finish((done) => claim.requestUnload(P, done)), "leave");
        okJob(finish((done) => claim.requestLoad(P, S, done)), "back");
        assert.equal(snap(S, N), before);

        const T = newSpace(64);
        for (let y = 65; y <= 200; y++) dim().setBlockType({ x: mid(T).x, y, z: mid(T).z }, "minecraft:quartz_block");
        const tower = drive(presets.capturePreset(T, dim(), "Tower"));
        assert.equal(tower.ok, true, tower.error);
        const U = space(100); // its cell starts at y 94
        const u = mid(U);
        N.setBlockType({ x: u.x, y: 80, z: u.z }, "minecraft:ancient_debris"); // under the cell: not the plot's
        presets.setPresetOf(U, tower.id);
        okJob(finish((done) => jobs.queueClear(U, done)), "stamp the tower");
        assert.deepEqual([nt(u.x, 80, u.z), nt(u.x, 100, u.z), nt(u.x, 127, u.z)], ["minecraft:ancient_debris", GRASS, "minecraft:quartz_block"]);
    } finally {
        Object.assign(sm, { createFromWorld, place });
    }
    assert.deepEqual(refused, []);
});

test("nothing ever asked the engine for a block outside the world", () => {
    const bad = __harness.getWarnings().filter((w) => /InvalidArgumentError|outside the height range|world bounds/.test(w));
    assert.deepEqual(bad, []);
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
