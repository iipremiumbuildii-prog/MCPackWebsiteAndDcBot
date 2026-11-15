// PRESETS (named unclaimed states), the PLOT SELECTION WAND, and saves that are just the player's
// AREA. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotwand.test.mjs
//
// Covered: Admin > Plots hands out the wand; sneak + use in the air -> "Save new preset from this
// plot" (the whole cell under a name); tapping blocks toggles spaces with a chat line and an
// outline; "Apply preset" assigns it and restores the FREE ones at once; Select all / Clear; a
// leave saving only the build area (at its upgraded width) and putting the preset back over the
// whole cell; a claim loading that area centred at its width with the deny ring outside it; an
// OLD full-cell save still loading; a level-2 plot's deeper ground (down to groundY-8) kept through
// a leave and a claim, and a release leaving nothing below groundY-6; updating, deleting (a used
// one only after a confirm) presets; evacuation with no /setspawn never lands at the build limit.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { BlockVolume, StructureSaveMode, world } from "../mock/server.js";
import { __harness, __uiHarness, boot, dim, flush, ItemStack, join, leave, loadPack, plain, settle, tapBlock } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods, { baseWidth: 0 }); // the shipped 6x6 base area
const { plots, claim, saves, grid } = mods;
const presets = await import("../../BP/scripts/plots/presets.js");
const wand = await import("../../BP/scripts/plots/plotwand.js");
const admin = await import("../../BP/scripts/plots/admin.js");
const adminPlot = await import("../../BP/scripts/plots/admin_plot.js");
const states = await import("../../BP/scripts/plots/states.js");
const upgradePlot = await import("../../BP/scripts/plots/upgrade_plot.js");
const { getRegion } = await import("../../BP/scripts/world/regions.js");
const blockops = await import("../../BP/scripts/plots/blockops.js");

// No /setspawn yet: the world spawn's Y is 32767 ("the surface"), which must never become the
// build limit - the surface at its x/z, else (unloaded / void) the player's own height, else 65.
const noSpawn = mods.warps.getSpawn();
const realDefault = world.getDefaultSpawnLocation;
world.getDefaultSpawnLocation = () => ({ x: 90001, y: 32767, z: 90001 });
dim().setBlockType({ x: 90001, y: 70, z: 90001 }, "minecraft:stone");
const surfaceDest = blockops.spawnDest(40);
world.getDefaultSpawnLocation = () => ({ x: 90005, y: 32767, z: 90005 }); // an empty column
const voidDests = [blockops.spawnDest(40.7), blockops.spawnDest()];
world.getDefaultSpawnLocation = realDefault;

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
const TOP = dim().heightRange.max - 1;
const G = 64;
const WAND = wand.PLOT_WAND_ID;

const type = (pos) => dim().getBlock(pos)?.typeId;
const cellAt = (slot, off) => ({ x: slot.cell.x + off.x, y: slot.groundY - 6 + off.y, z: slot.cell.z + off.z });
const mid = (slot) => ({ x: slot.cell.x + 32, y: slot.groundY, z: slot.cell.z + 32 });
const width = (slot) => slot.max.x - slot.min.x + 1;
const ROAD = { x: 2, y: 7, z: 2 }; // a lamp on the road, outside every build area
const SKY = { x: 40, y: 150, z: 40 }; // a marker two slabs up, outside the base area

/** How the preset looks: stone ground round the middle, a road lamp, a sky marker, a grass area. */
function dress(slot) {
    const d = dim();
    for (let x = slot.cell.x + 16; x < slot.cell.x + 48; x++) for (let z = slot.cell.z + 16; z < slot.cell.z + 48; z++) d.setBlockType({ x, y: G, z }, "minecraft:stone");
    for (let x = slot.min.x; x <= slot.max.x; x++) for (let z = slot.min.z; z <= slot.max.z; z++) d.setBlockType({ x, y: G, z }, "minecraft:grass_block");
    d.setBlockType(cellAt(slot, ROAD), "minecraft:sea_lantern");
    d.setBlockType(cellAt(slot, SKY), "minecraft:glowstone");
}
function hold(p, item) {
    p.getComponent("minecraft:inventory").container.setItem(0, item ? new ItemStack(item, 1) : undefined);
    p.selectedSlotIndex = 0;
}
const held = (p) => p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
function hasItem(p, id) {
    const c = p.getComponent("minecraft:inventory").container;
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) return true;
    return false;
}
/** Use the held item in the air (sneaking by default); the answers must be queued first. */
async function airUse(p, sneak = true) {
    p.isSneaking = sneak;
    const ev = __harness.fireBefore("itemUse", { source: p, itemStack: held(p) });
    p.isSneaking = false;
    __harness.runTicks(1);
    await flush();
    return ev.cancel === true;
}
function ticksUntil(cond, max = 400) {
    for (let i = 1; i <= max; i++) {
        __harness.runTicks(1);
        if (cond()) return i;
    }
    return Infinity;
}
const lastSaid = (p) => plain(p.messages[p.messages.length - 1] ?? "");

const adminP = join("Admin", { op: true });
let A;
let B;
let C;
let D;

test("Admin > Plots hands out the wand; sneak + use in the air -> Save new preset from this plot: the whole cell, by name", async () => {
    [A, B, C, D] = [0, 1, 2, 3].map((i) => {
        const res = grid.createSpaceAt(dim(), { x: 50000 + 64 * i, y: G, z: 50000 }, 0);
        assert.ok(res.ok, res.error);
        return res.plot;
    });
    dress(A);
    adminP.location = { x: A.cell.x + 3.5, y: G + 1, z: A.cell.z + 3.5 }; // on A's road: still A's cell
    __uiHarness.pick(adminP, "Plot Selection Wand\n§8pick plots for presets");
    __uiHarness.respond(adminP, { canceled: true });
    await admin.openPlotsAdmin(adminP, () => undefined);
    await flush();
    assert.ok(hasItem(adminP, WAND), adminP.messages.join(" | "));
    hold(adminP, WAND);
    __uiHarness.pick(adminP, "Save new preset\n§8from this plot");
    __uiHarness.respond(adminP, { formValues: ["Default"] });
    __uiHarness.respond(adminP, { canceled: true }); // the wand menu again
    assert.equal(await airUse(adminP), true, "the wand's use is cancelled");
    settle(20);
    const p = presets.presetByName("Default");
    assert.ok(p, adminP.messages.join(" | "));
    assert.equal(p.tiles.length, 2, "the ground slab and the sky slab; empty slabs are not stored");
    assert.deepEqual(p.size, { x: 64, y: TOP - (G - 6) + 1, z: 64 }, "the whole cell, groundY-6 to the build limit");
    assert.ok(__harness.structureIds().some((id) => id.startsWith(`sgplotpre:p${p.id}_g1_`)));
    assert.match(lastSaid(adminP), /Preset Default saved from/);
});

test("the wand: a tap in a cell toggles that space with a chat line, the selection is outlined, non-admins get nothing", () => {
    adminP.messages.length = 0;
    tapBlock(adminP, cellAt(B, { x: 3, y: 6, z: 3 }), held(adminP));
    assert.equal(lastSaid(adminP), `[SkyGen] ${plots.plotName(B)} selected (1 selected)`);
    tapBlock(adminP, cellAt(C, { x: 60, y: 8, z: 60 }), held(adminP)); // anywhere in the cell counts
    assert.equal(lastSaid(adminP), `[SkyGen] ${plots.plotName(C)} selected (2 selected)`);
    tapBlock(adminP, cellAt(B, { x: 40, y: 6, z: 9 }), held(adminP));
    assert.equal(lastSaid(adminP), `[SkyGen] ${plots.plotName(B)} deselected (1 selected)`);
    tapBlock(adminP, cellAt(B, { x: 40, y: 6, z: 9 }), held(adminP));
    const n = adminP.messages.length;
    tapBlock(adminP, { x: 0, y: 64, z: 0 }, held(adminP)); // no plot there
    assert.equal(adminP.messages.length, n, "outside every cell: nothing selected");
    assert.deepEqual(wand.selectedSpaces(adminP).map((s) => s.id).sort(), [B.id, C.id].sort());
    let drawn = 0;
    const real = adminP.spawnParticle;
    adminP.spawnParticle = () => drawn++;
    settle(12);
    adminP.spawnParticle = real;
    assert.ok(drawn >= 64, `the selected cells are outlined while the wand is held (${drawn} particles)`);
    const bob = join("Bob");
    hold(bob, WAND);
    assert.equal(tapBlock(bob, cellAt(B, { x: 3, y: 6, z: 3 }), held(bob)), false, "an ordinary item for a player");
    assert.equal(wand.selectedSpaces(bob).length, 0);
});

test("Apply preset Default to 2 selected plots: assigned, and the FREE ones are put back to it at once", async () => {
    dim().setBlockType(cellAt(B, { x: 30, y: 20, z: 30 }), "minecraft:obsidian"); // junk to be cleared
    settle(5); // past the last tap, so the next use counts as "in the air"
    __uiHarness.pick(adminP, "Apply preset Default\n§8to 2 selected plot(s)");
    __uiHarness.respond(adminP, { canceled: true });
    await airUse(adminP);
    settle(80);
    const p = presets.presetByName("Default");
    assert.equal(B.preset, p.id);
    assert.equal(C.preset, p.id);
    assert.equal(A.preset, undefined, "not selected: A keeps its own states");
    for (const s of [B, C]) {
        assert.equal(type(cellAt(s, ROAD)), "minecraft:sea_lantern");
        assert.equal(type(cellAt(s, SKY)), "minecraft:glowstone");
        assert.equal(type(mid(s)), "minecraft:grass_block");
    }
    assert.equal(type(cellAt(B, { x: 30, y: 20, z: 30 })), "minecraft:air");
    assert.ok(adminP.messages.some((m) => /Preset Default is restored on 2 free plot\(s\)/.test(plain(m))), adminP.messages.join(" | "));
    assert.match(plain(adminPlot.plotConfigBody(B)), /Preset: Default/);
    assert.ok(!states.spacesWithoutState().includes(B), "a preset counts as an unclaimed state");
    // Select all, then clear.
    __uiHarness.pick(adminP, "Select all");
    __uiHarness.respond(adminP, { canceled: true });
    await airUse(adminP);
    assert.equal(wand.selectedSpaces(adminP).length, plots.listPlots().length);
    __uiHarness.pick(adminP, "Clear selection");
    __uiHarness.respond(adminP, { canceled: true });
    await airUse(adminP);
    assert.equal(wand.selectedSpaces(adminP).length, 0);
});

let pia;
test("a leave saves only the player's AREA (at its upgraded width), then the preset goes back over the whole cell", () => {
    pia = join("Pia");
    assert.ok(claim.requestLoad(pia, B).ok);
    settle(80);
    assert.equal(B.ownerId, pia.id);
    assert.equal(width(B), 6, "no save: the base width");
    mods.money.setMoney(pia, 1e9);
    const up = upgradePlot.requestUpgrade(pia);
    assert.ok(up.ok, up.error);
    assert.equal(width(B), 10);
    const d = dim();
    d.setBlockType({ x: B.min.x + 1, y: G + 1, z: B.min.z + 1 }, "minecraft:diamond_block"); // on the new ring
    for (let y = G + 1; y <= G + 80; y++) d.setBlockType({ x: B.min.x + 5, y, z: B.min.z + 5 }, "minecraft:oak_planks");
    d.setBlockType(cellAt(B, ROAD), "minecraft:air"); // outside the area: gone while she held it
    d.setBlockType(cellAt(B, { x: 50, y: 10, z: 50 }), "minecraft:obsidian");
    B.dirty = true;
    leave(pia);
    const ticks = ticksUntil(() => !B.ownerId);
    assert.ok(ticks < 100, `the leave took ${ticks} ticks`);
    const m = saves.manifestOf(pia.id);
    assert.equal(m.fmt, "area");
    assert.deepEqual(m.size, { x: 10, y: TOP - (G - 7) + 1, z: 10 }, "only the 10x10 build area, from groundY-6-level (level 1)");
    assert.deepEqual([m.area, m.level], [{ x0: 27, z0: 27, w: 10, d: 10 }, 1]);
    assert.equal(m.tiles.length, 2, "the ground + tower slabs; nothing outside the area");
    assert.equal(type({ x: B.cell.x + 28, y: G + 1, z: B.cell.z + 28 }), "minecraft:air", "her build is gone from the space");
    assert.equal(type(cellAt(B, ROAD)), "minecraft:sea_lantern", "the preset, over the whole cell");
    assert.equal(type(cellAt(B, { x: 50, y: 10, z: 50 })), "minecraft:air");
    assert.equal(type({ x: B.cell.x + 26, y: G, z: B.cell.z + 30 }), "minecraft:stone", "her deny ring is the preset's ground again");
    assert.equal(width(B), 6, "a free space is back at its base width");
});

test("a claim loads her area centred in the cell at her width, sets the region, and lays the deny ring outside the edge", () => {
    pia = join("Pia");
    assert.ok(claim.requestLoad(pia, C).ok);
    settle(120);
    assert.equal(C.ownerId, pia.id);
    assert.equal(width(C), 10);
    assert.equal(C.level, 1);
    assert.equal(C.min.x, C.cell.x + 27, "centred");
    assert.equal(C.min.z, C.cell.z + 27);
    const region = getRegion(C.region);
    assert.deepEqual([region.min, region.max], [C.min, C.max], "the region is her width");
    assert.equal(type({ x: C.min.x + 1, y: G + 1, z: C.min.z + 1 }), "minecraft:diamond_block");
    assert.equal(type({ x: C.min.x + 5, y: G + 70, z: C.min.z + 5 }), "minecraft:oak_planks");
    for (const pos of [
        { x: C.min.x, y: G - 5, z: C.min.z + 4 },
        { x: C.max.x, y: G - 5, z: C.min.z + 4 },
        { x: C.min.x + 4, y: G - 5, z: C.max.z },
        { x: C.min.x, y: G - 5, z: C.min.z },
    ]) {
        const at = [pos, { ...pos, y: G - 6 }].map(type); // the allow level: groundY-5 (-level, with the deeper ground)
        assert.ok(at.includes("minecraft:deny"), `deny at ${JSON.stringify(pos)}: ${at}`);
    }
    assert.notEqual(type({ x: C.min.x - 1, y: G, z: C.min.z + 4 }), "minecraft:deny", "nothing outside the edge");
    assert.equal(type(cellAt(C, ROAD)), "minecraft:sea_lantern", "outside: the space's unclaimed state");
    assert.equal(type(cellAt(C, SKY)), "minecraft:glowstone");
});

test("an OLD full-cell save still loads: the whole cell as saved, at its saved width; its next save is the area", () => {
    const olly = join("Olly");
    const m = saves.ensureManifest(olly.id, "Olly");
    const o = { x: 70000, y: G - 6, z: 70000 };
    dim().setBlockType({ x: o.x + 1, y: G + 1, z: o.z + 1 }, "minecraft:lapis_block"); // its old road
    dim().setBlockType({ x: o.x + 30, y: G + 1, z: o.z + 30 }, "minecraft:emerald_block"); // in its area
    world.structureManager.createFromWorld(`sgplot:${m.sid}_g1_0`, dim(), o, { x: o.x + 63, y: o.y + 63, z: o.z + 63 }, { saveMode: StructureSaveMode.World });
    Object.assign(m, {
        gen: 1,
        fmt: "cell",
        tiles: [{ off: { x: 0, y: 0, z: 0 }, size: { x: 64, y: 64, z: 64 } }],
        size: { x: 64, y: TOP - (G - 6) + 1, z: 64 },
        area: { x0: 25, z0: 25, w: 14, d: 14 },
        level: 2,
        homeAt: "cell",
    });
    saves.flushSaves();
    const res = claim.requestLoad(olly, D);
    assert.ok(res.ok, res.error);
    settle(150);
    assert.equal(D.ownerId, olly.id);
    assert.equal(type(cellAt(D, { x: 1, y: 7, z: 1 })), "minecraft:lapis_block", "the whole cell, exactly as saved");
    assert.equal(type(cellAt(D, { x: 30, y: 7, z: 30 })), "minecraft:emerald_block");
    assert.deepEqual([width(D), D.level, D.min.x], [14, 2, D.cell.x + 25], "at its saved width");
    claim.requestSaveNow(olly);
    settle(20);
    const now = saves.manifestOf(olly.id);
    assert.deepEqual([now.fmt, now.size.x, now.size.z], ["area", 14, 14], "the next save is just the area");
    leave(olly);
    settle(80);
    assert.equal(D.ownerId, undefined);
    assert.equal(width(D), 6);
});

test("a level-2 plot keeps its deeper ground (down to groundY-8) through a leave and a claim; a release leaves nothing below groundY-6", () => {
    const d = dim();
    const deep = () => d.containsBlock(new BlockVolume({ x: B.cell.x, y: G - 9, z: B.cell.z }, { x: B.cell.x + 63, y: G - 7, z: B.cell.z + 63 }), { excludeTypes: ["minecraft:air"] }, false);
    const lev = join("Lev");
    assert.ok(claim.requestLoad(lev, B).ok);
    settle(80);
    assert.equal(B.ownerId, lev.id);
    plots.setBuildArea(B, { x0: 27, z0: 27, w: 10, d: 10 }, 2); // two upgrades (the ground builder has its own test)
    assert.deepEqual([B.min.y, getRegion(B.region).min.y], [G - 8, G - 8], "the region reaches groundY-6-level");
    for (let x = B.min.x; x <= B.max.x; x++) {
        for (let z = B.min.z; z <= B.max.z; z++) {
            d.setBlockType({ x, y: G - 7, z }, "minecraft:dirt");
            d.setBlockType({ x, y: G - 8, z }, "minecraft:allow");
        }
    }
    d.setBlockType({ x: B.min.x + 3, y: G - 8, z: B.min.z + 4 }, "minecraft:gold_block"); // her mark, deepest layer
    d.setBlockType({ x: B.min.x - 1, y: G - 7, z: B.min.z + 4 }, "minecraft:deny"); // just outside the area
    B.dirty = true;
    leave(lev);
    assert.ok(ticksUntil(() => !B.ownerId) < 100);
    const m = saves.manifestOf(lev.id);
    assert.deepEqual([m.fmt, m.level, m.size.y], ["area", 2, TOP - (G - 8) + 1], "the save starts at groundY-8");
    assert.equal(deep(), false, "a free space has nothing below groundY-6");
    assert.equal(type(cellAt(B, ROAD)), "minecraft:sea_lantern", "the preset is back");
    assert.deepEqual([width(B), B.level, B.min.y, getRegion(B.region).min.y], [6, 0, G - 6, G - 6]);
    const lev2 = join("Lev");
    assert.ok(claim.requestLoad(lev2, B).ok);
    settle(120);
    assert.deepEqual([B.ownerId, B.level, width(B), B.min.y, getRegion(B.region).min.y], [lev2.id, 2, 10, G - 8, G - 8]);
    assert.equal(type({ x: B.min.x + 3, y: G - 8, z: B.min.z + 4 }), "minecraft:gold_block", "the deeper layers are back");
    assert.equal(type({ x: B.min.x + 1, y: G - 8, z: B.min.z + 2 }), "minecraft:allow");
    assert.equal(type({ x: B.min.x + 1, y: G - 7, z: B.min.z + 2 }), "minecraft:dirt");
    leave(lev2);
    assert.ok(ticksUntil(() => !B.ownerId) < 100);
    assert.equal(deep(), false, "released again: nothing below groundY-6");
});

test("no /setspawn: evacuation stands on the world spawn's surface, never at the build limit", () => {
    assert.equal(noSpawn, undefined);
    assert.deepEqual(surfaceDest.pos, { x: 90001, y: 71, z: 90001 }, "one above the topmost block");
    assert.deepEqual(voidDests.map((dd) => dd.pos.y), [40, 65], "an empty column: the player's own height, else 65");
});

test("presets: saving under a used name updates it; an unused one deletes at once, a used one only after a confirm", async () => {
    const p = presets.presetByName("Default");
    wand.savePreset(adminP, A, "default"); // the same name: a new generation of the same preset
    settle(20);
    const p2 = presets.presetByName("Default");
    assert.deepEqual([p2.id, p2.gen], [p.id, 2]);
    assert.ok(!__harness.structureIds().some((id) => id.startsWith(`sgplotpre:p${p.id}_g1_`)), "the old generation is gone");
    wand.savePreset(adminP, A, "Spare");
    settle(20);
    assert.ok(presets.presetByName("Spare"));
    // Admin > Plots > Presets: Spare (unused) goes at once.
    __uiHarness.pick(adminP, "Presets (2)\n§8saved unclaimed looks");
    __uiHarness.pick(adminP, "§cDelete Spare\n§8used by 0 plot(s)");
    __uiHarness.respond(adminP, { canceled: true });
    await admin.openPlotsAdmin(adminP, () => undefined);
    await flush();
    assert.equal(presets.presetByName("Spare"), undefined);
    // Default is used by B and C: Cancel keeps it, Delete removes it and they go back to their own states.
    __uiHarness.pick(adminP, "§cDelete Default\n§8used by 2 plot(s)");
    __uiHarness.respond(adminP, { selection: 0 }); // Cancel
    __uiHarness.respond(adminP, { canceled: true });
    await wand.openPresets(adminP, () => undefined);
    await flush();
    assert.ok(presets.presetByName("Default"), "cancelled: kept");
    __uiHarness.pick(adminP, "§cDelete Default\n§8used by 2 plot(s)");
    __uiHarness.respond(adminP, { selection: 1 }); // Delete
    __uiHarness.respond(adminP, { canceled: true });
    await wand.openPresets(adminP, () => undefined);
    await flush();
    assert.equal(presets.presetByName("Default"), undefined);
    assert.deepEqual([B.preset, C.preset], [undefined, undefined]);
    assert.ok(states.spacesWithoutState().includes(B), "B falls back to its own (none) states");
    assert.ok(!__harness.structureIds().some((id) => id.startsWith("sgplotpre:")), "no preset structures left");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map((e) => String(e)), []);
});

await run();
