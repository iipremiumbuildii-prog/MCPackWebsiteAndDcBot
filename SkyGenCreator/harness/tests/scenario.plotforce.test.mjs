// "Before you leave it will save your plot then unload it" - even when its chunks are gone.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.plotforce.test.mjs
//
// Covered (plots/forceload.js + runtime.js): a leave with the space's chunks unloaded makes a
// sgplot_<id> ticking area, saves THEN clears once the chunks are in, removes the area, and the
// owner hears about it on their next join; at most MAX_AREAS of ours at once, the rest queued;
// the world's 10-area limit (the command throws) and chunks that never arrive both fall back to
// "pending" with nothing cleared and no area left behind, and are retried later; the owner coming
// back cancels it; a restart removes a stale area, and the startup sweep packs away a plot left
// placed while the world was closed right after it opens.
// The mock loads a ticking area's chunks 2 ticks after the command (setTickingAreaDelay); how long
// a real server takes is NOT known here - see the final report.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import {
    __harness,
    at,
    blocked,
    boot,
    dim,
    join,
    leave,
    loadPack,
    placeAndGo,
    rejoin,
    said,
    settle,
    typeAt,
} from "./plotlib.mjs";

let mods = await loadPack();
boot(mods);
mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
for (let i = 0; i < 8; i++) assert.ok(mods.grid.createSpaceAt(dim(), { x: 5000 + i * 128, y: 64, z: 5000 }, 0).ok);
const force = await import("../../BP/scripts/plots/forceload.js");
const stranger = join("Nosy");

// Exactly the chunks the space touches - never a neighbour's (the spaces here are 40 apart).
function chunksOf(slot) {
    const out = [];
    for (let cx = Math.floor(slot.min.x / 16); cx <= Math.floor(slot.max.x / 16); cx++) {
        for (let cz = Math.floor(slot.min.z / 16); cz <= Math.floor(slot.max.z / 16); cz++) out.push([cx, cz]);
    }
    return out;
}
function unload(slot) {
    for (const [cx, cz] of chunksOf(slot)) __harness.markUnloaded(dim().id, cx, cz);
    assert.equal(typeAt(slot, { x: 1, y: 1, z: 1 }), undefined, "the fixture's chunks must really be unloaded");
}
function reload(slot) {
    for (const [cx, cz] of chunksOf(slot)) __harness.markLoaded(dim().id, cx, cz);
}
const ours = () => __harness.tickingAreas().filter((a) => a.name.startsWith("sgplot_"));

/** A player with a placed plot holding one recognisable block, then the chunks go away. */
function builtAndUnloaded(name, block = "minecraft:gold_block") {
    const p = join(name);
    const slot = placeAndGo(mods, p);
    dim().setBlockType(at(slot, { x: 7, y: 6, z: 7 }), block);
    slot.dirty = true;
    p.location = { x: 0, y: 65, z: 0 };
    unload(slot);
    return { p, slot };
}

test("a leave with the chunks unloaded: ticking area, save, THEN clear, area removed, told on join", () => {
    const { p, slot } = builtAndUnloaded("Ann");
    const savedBefore = mods.saves.manifestOf(p.id)?.savedAt ?? 0;
    leave(p);
    __harness.runTicks(2);
    const areas = ours();
    assert.equal(areas.length, 1, "one ticking area for the space");
    assert.equal(areas[0].name, `sgplot_${slot.id}`);
    settle(60);
    assert.equal(slot.ownerId, undefined, "saved and cleared, the space is free");
    assert.ok(mods.saves.manifestOf(p.id).savedAt > savedBefore, "a new save was written first");
    assert.deepEqual(ours(), [], "the ticking area is gone");
    assert.deepEqual(force.forceStatus().areas, [], "and nothing is left on the to-remove list");
    reload(slot);
    assert.equal(typeAt(slot, { x: 7, y: 6, z: 7 }), "minecraft:air", "the build left the world");

    rejoin(p);
    assert.ok(said(p, /Your plot was saved and put away while you were gone/), p.messages.join(" | "));
    const back = placeAndGo(mods, p);
    assert.equal(typeAt(back, { x: 7, y: 6, z: 7 }), "minecraft:gold_block", "and it all comes back");
    leave(p);
    settle(60);
});

test("several at once: at most MAX_AREAS ticking areas of ours, the rest queued, all saved", () => {
    __harness.setTickingAreaDelay(20);
    const people = [];
    for (let i = 0; i < 6; i++) people.push(builtAndUnloaded(`Q${i}`));
    for (const { p } of people) leave(p);
    let most = 0;
    for (let t = 0; t < 300; t++) {
        __harness.runTicks(1);
        most = Math.max(most, ours().length);
    }
    assert.ok(most <= force.MAX_AREAS, `never more than ${force.MAX_AREAS} (saw ${most})`);
    assert.ok(most >= 2, "several were loaded side by side");
    for (const { slot } of people) assert.equal(slot.ownerId, undefined, "every one was saved and packed away");
    assert.deepEqual(ours(), []);
    for (const { p } of people) assert.ok(mods.saves.hasSave(p.id));
    for (const { slot } of people) reload(slot);
    __harness.setTickingAreaDelay(2);
});

test("the world's 10 ticking areas all taken: the command throws, the plot stays pending and protected", () => {
    for (let i = 0; i < 10; i++) dim().runCommand(`tickingarea add ${i * 100} 0 0 ${i * 100} 0 0 admin_area_${i}`);
    const { p, slot } = builtAndUnloaded("Full");
    leave(p);
    settle(120);
    assert.equal(slot.ownerId, p.id, "not saved, so not cleared");
    assert.equal(slot.pending, true);
    assert.deepEqual(ours(), [], "no area of ours was left behind");
    assert.deepEqual(force.forceStatus().areas, []);
    reload(slot);
    assert.equal(blocked(stranger, at(slot, { x: 5, y: 7, z: 5 })), true, "a pending space is still protected");
    unload(slot);

    for (let i = 0; i < 10; i++) dim().runCommand(`tickingarea remove admin_area_${i}`);
    settle(force.RETRY_TICKS + 200); // tried again later
    assert.equal(slot.ownerId, undefined, "once there is room it is saved and packed away");
    assert.deepEqual(ours(), []);
    reload(slot);
});

test("chunks that never arrive: after the timeout the area goes, the plot stays pending", () => {
    __harness.setTickingAreaDelay(Infinity);
    const { p, slot } = builtAndUnloaded("Slow");
    leave(p);
    settle(30);
    assert.equal(ours().length, 1);
    settle(force.LOAD_TIMEOUT + 40);
    assert.deepEqual(ours(), [], "removed at the timeout");
    assert.equal(slot.ownerId, p.id, "nothing cleared that was not saved");
    assert.equal(slot.pending, true);

    // Coming back while it waits keeps the plot where it is.
    rejoin(p);
    settle(120);
    assert.equal(slot.ownerId, p.id);
    assert.equal(slot.pending, false, "the owner is back: no longer waiting to be packed away");
    assert.deepEqual(ours(), []);
    reload(slot);
    leave(p);
    settle(60);
    assert.equal(slot.ownerId, undefined, "loaded chunks: saved and cleared straight away as before");
    __harness.setTickingAreaDelay(2);
});

test("a restart removes a stale ticking area, and the startup sweep saves a plot left placed", async () => {
    __harness.setTickingAreaDelay(Infinity);
    const { p, slot } = builtAndUnloaded("Host", "minecraft:emerald_block");
    leave(p);
    settle(30);
    assert.equal(ours().length, 1, "caught mid-way: the area exists when the world closes");

    __harness.fireShutdown();
    __harness.reloadScripts();
    __harness.setTickingAreaDelay(2);
    mods = await loadPack("?sgreload=2");
    boot(mods, { startup: false });
    assert.deepEqual(ours(), [], "init() removed the area the last run left behind");
    const slot2 = mods.plots.getPlot(slot.id);
    assert.equal(slot2.ownerId, p.id);
    settle(160); // the first pending sweep after the world opens
    assert.equal(slot2.ownerId, undefined, "saved and packed away right after the world opened");
    assert.deepEqual(ours(), []);
    reload(slot2);
    rejoin(p);
    assert.ok(said(p, /saved and put away while you were gone/), p.messages.join(" | "));
    const back = placeAndGo(mods, p);
    assert.equal(typeAt(back, { x: 7, y: 6, z: 7 }), "minecraft:emerald_block");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
