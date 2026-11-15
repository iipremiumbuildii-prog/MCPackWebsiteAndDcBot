// Plot CELLS on the shipped defaults (base plot area 6x6): every space owns a 64x64 cell (groundY-6
// up to the build limit), an admin saves each space's two UNCLAIMED STATES (the cell, and the plot
// area in its middle), players claim from the plot menu, saves are the build area, and a released
// plot's cell goes back to its unclaimed states in order. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotcells.test.mjs
//
// Covered: 64-pitch placement and its refusal; old spaces closer than 64 detected as legacy with
// the admin warning (and a far one converted); both unclaimed states saved and restored in order
// (cell, then plot area on top); "Claim a Plot" without a save (the space as it is, base width 6);
// a leave saving the build area and restoring, within a bounded number of ticks; the save loading
// into another cell; "Upgrade Plot" through the menu (real upgrade_build.js: 6 -> 10) travelling
// with the save; an OLD 20x15x20 save loading centred at the ground at its old width; a team plot;
// the claim list with every space of a 6x6 field and each status (free, claimed, closed, not open
// to claims, yours), paged, with visiting; each per-plot admin action.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { StructureSaveMode, world } from "../mock/server.js";
import { __harness, __uiHarness, boot, dim, flush, join, leave, loadPack, makeTeam, plain, settle } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods, { baseWidth: 0 }); // the shipped default: a 6x6 base plot area
const { plots, claim, saves, grid, keys, menu } = mods;
const states = await import("../../BP/scripts/plots/states.js");
const migrate = await import("../../BP/scripts/plots/migrate.js");
const adminState = await import("../../BP/scripts/plots/admin_state.js");
const admin = await import("../../BP/scripts/plots/admin.js");
const adminPlot = await import("../../BP/scripts/plots/admin_plot.js");
const menuClaim = await import("../../BP/scripts/plots/menu_claim.js");
const jobs = await import("../../BP/scripts/plots/jobs.js");
const upgradeBuild = await import("../../BP/scripts/plots/upgrade_build.js");
const { getRegion } = await import("../../BP/scripts/world/regions.js");

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
const TOP = dim().heightRange.max - 1;
const G = 64; // every space's ground level here
const X0 = 29; // a 6-wide area centred in a 64 cell starts 29 in

const BTN = Object.fromEntries(menu.MENU_BUTTONS.map((t) => [plain(t.split("\n")[0]), t]));
async function pressMenu(player, label, answers = []) {
    __uiHarness.pick(player, BTN[label]);
    for (const a of answers) __uiHarness.respond(player, a);
    await menu.openPlotMenu(player);
    await flush();
}
const type = (pos) => dim().getBlock(pos)?.typeId;
const cellAt = (slot, off) => ({ x: slot.cell.x + off.x, y: slot.groundY - 6 + off.y, z: slot.cell.z + off.z });
const mid = (slot, dy = 0) => ({ x: slot.cell.x + 32, y: slot.groundY + dy, z: slot.cell.z + 32 });
/** The unclaimed CELL: stone ground over the middle, a road lamp, a sky marker two slabs up. */
function dressCell(slot) {
    const d = dim();
    for (let x = slot.cell.x + 20; x < slot.cell.x + 44; x++) for (let z = slot.cell.z + 20; z < slot.cell.z + 44; z++) d.setBlockType({ x, y: slot.groundY, z }, "minecraft:stone");
    d.setBlockType(cellAt(slot, { x: 2, y: 7, z: 2 }), "minecraft:sea_lantern"); // on the road
    d.setBlockType(cellAt(slot, { x: 40, y: 150, z: 40 }), "minecraft:glowstone"); // slab 2
}
/** The unclaimed PLOT AREA: grass inside, a brown concrete border, in the base 6x6. */
function dressArea(slot) {
    const d = dim();
    for (let x = slot.min.x; x <= slot.max.x; x++) {
        for (let z = slot.min.z; z <= slot.max.z; z++) {
            const edge = x === slot.min.x || x === slot.max.x || z === slot.min.z || z === slot.max.z;
            d.setBlockType({ x, y: slot.groundY, z }, edge ? "minecraft:green_concrete" : "minecraft:grass_block");
        }
    }
}
function ticksUntil(cond, max = 400) {
    for (let i = 1; i <= max; i++) {
        __harness.runTicks(1);
        if (cond()) return i;
    }
    return Infinity;
}
async function buttonsOf(player, open) {
    const seen = __uiHarness.discover(player);
    await open();
    return (await seen).buttons.map((b) => b.text);
}

const adminP = join("Admin", { op: true });
let A;
let B;
let C;

test("placement uses a 64-block pitch: a cell that would overlap is refused, 64 apart is fine; the base area is 6x6", () => {
    const a = grid.createSpaceAt(dim(), { x: 10000, y: G, z: 10000 }, 0);
    assert.ok(a.ok, a.error);
    const near = grid.createSpaceAt(dim(), { x: 10040, y: G, z: 10000 }, 0);
    assert.equal(near.ok, false, "40 apart: the cells would overlap");
    assert.match(near.error, /64x64 cell would overlap/);
    const b = grid.createSpaceAt(dim(), { x: 10064, y: G, z: 10000 }, 0);
    assert.ok(b.ok, b.error);
    const c = grid.createSpaceAt(dim(), { x: 10128, y: G, z: 10000 }, 0);
    assert.ok(c.ok, c.error);
    [A, B, C] = [a.plot, b.plot, c.plot];
    assert.deepEqual(A.cell, { x: 9968, z: 9968 });
    assert.deepEqual([A.min.x, A.max.x], [9968 + X0, 9968 + X0 + 5], "6 wide, centred in the cell");
    assert.equal(A.min.y, G - 6, "7 deep: the saved volume starts at groundY-6");
    assert.equal(A.max.y, TOP, "and runs to the build limit");
    const region = getRegion(A.region);
    assert.deepEqual([region.min, region.max], [A.min, A.max], "the region is the build area");
    assert.equal(upgradeBuild.maxUpgrades(6), 15, "6 -> 62 in 14 upgrades, then 1 a side to exactly 64 (the owner's max)");
});

test("old spaces closer than 64 are legacy (kept as they were) and Admin > Plots warns; a lone one converts", async () => {
    const o1 = plots.createPlot(dim().id, { x: 20000, y: 60, z: 20000 }, { x: 20019, y: 74, z: 20019 }, 0).plot;
    const o2 = plots.createPlot(dim().id, { x: 20040, y: 60, z: 20000 }, { x: 20059, y: 74, z: 20019 }, 0).plot;
    const lone = plots.createPlot(dim().id, { x: 21000, y: 60, z: 21000 }, { x: 21019, y: 74, z: 21019 }, 0).plot;
    migrate.migrateCells();
    assert.equal(o1.legacy, true);
    assert.equal(o2.legacy, true);
    assert.deepEqual([o1.min, o1.max], [{ x: 20000, y: 60, z: 20000 }, { x: 20019, y: 74, z: 20019 }], "a legacy space keeps its box");
    assert.equal(lone.legacy, false, "far from everything: now a cell space");
    assert.equal(lone.groundY, 64, "ground = old bottom + the 4 layers under the click");
    assert.deepEqual(lone.cell, { x: 20978, z: 20978 }, "its box is centred in its cell");
    assert.deepEqual([lone.min.y, lone.max.y], [58, TOP]);
    const warn = adminState.cellWarnings().join("\n");
    assert.match(plain(warn), /2 space\(s\) are closer than 64 blocks/);
    assert.ok(warn.includes(plots.plotName(o1)) && warn.includes(plots.plotName(o2)), warn);
    const seen = __uiHarness.discover(adminP);
    await admin.openPlotsAdmin(adminP, () => undefined);
    const d = await seen;
    assert.match(plain(d.body), /closer than 64 blocks/, "shown on the Admin > Plots screen");
    assert.match(plain(d.body), /No unclaimed state saved for/, "and which spaces have no unclaimed state");
    for (const s of [o1, o2, lone]) admin.removeSpace(s);
    assert.equal(plots.listPlots().length, 3);
});

test("both unclaimed states: the cell and the plot area, saved separately, restored in order (cell, then area on top)", async () => {
    dressCell(A);
    adminP.location = { x: A.cell.x + 3.5, y: G + 1, z: A.cell.z + 3.5 }; // on the road: still this plot's cell
    __uiHarness.pick(adminP, "Save unclaimed cell\n§8this plot");
    __uiHarness.respond(adminP, { canceled: true });
    await admin.openPlotsAdmin(adminP, () => undefined);
    await flush();
    settle(20);
    const cellSt = states.freeStateOf(A, "cell");
    assert.ok(cellSt, adminP.messages.join(" | "));
    assert.equal(cellSt.tiles.length, 2, "the ground slab and the slab with the glowstone; empty slabs are not stored");
    dressArea(A);
    __uiHarness.pick(adminP, "Save unclaimed area\n§8this plot");
    __uiHarness.respond(adminP, { canceled: true });
    await admin.openPlotsAdmin(adminP, () => undefined);
    await flush();
    settle(20);
    const areaSt = states.freeStateOf(A, "area");
    assert.ok(areaSt, adminP.messages.join(" | "));
    assert.deepEqual(areaSt.area, { x0: X0, z0: X0, w: 6, d: 6 }, "the base area in the middle of the cell");
    assert.ok(__harness.structureIds().some((id) => id.startsWith(`sgplotfree:${A.id}a_`)));
    // The rest, the "all free plots" way. B and C get both; the cell state only knows stone.
    for (const s of [B, C]) dressCell(s);
    adminState.saveStateAll(adminP, "cell");
    settle(30);
    for (const s of [B, C]) dressArea(s);
    adminState.saveStateAll(adminP, "area");
    settle(30);
    assert.ok([B, C].every((s) => states.freeStateOf(s, "cell") && states.freeStateOf(s, "area")));
    assert.deepEqual(states.spacesWithoutState(), []);

    // Scribble over A, then restore: the cell comes back, and the plot area goes on top of it.
    dim().setBlockType(cellAt(A, { x: 30, y: 20, z: 30 }), "minecraft:obsidian");
    dim().setBlockType(cellAt(A, { x: 2, y: 7, z: 2 }), "minecraft:air");
    dim().setBlockType(mid(A), "minecraft:obsidian");
    const res = jobs.queueClear(A);
    assert.ok(res.ok, res.error);
    settle(60);
    assert.equal(type(cellAt(A, { x: 30, y: 20, z: 30 })), "minecraft:air");
    assert.equal(type(cellAt(A, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "(a) the unclaimed cell");
    assert.equal(type(cellAt(A, { x: 40, y: 150, z: 40 })), "minecraft:glowstone");
    assert.equal(type({ x: A.min.x - 3, y: G, z: A.min.z }), "minecraft:stone", "(a) around the plot area");
    assert.equal(type(mid(A)), "minecraft:grass_block", "(b) the plot area on top, in the middle");
    assert.equal(type({ x: A.min.x, y: G, z: A.min.z }), "minecraft:green_concrete", "(b) its border");
});

let sol;
test("Claim a Plot from the menu, no save: the space as it is, at the base width 6, recorded as theirs", async () => {
    sol = join("Sol");
    sol.location = { x: B.cell.x + 32.5, y: G + 1, z: B.cell.z - 20 }; // B is the nearest free space
    assert.equal(claim.nearestFreePlot(sol).id, B.id);
    await pressMenu(sol, "Claim a Plot", [{ selection: 0 }]); // "Nearest free plot"
    settle(80);
    assert.equal(plots.slotOf(sol.id)?.id, B.id, sol.messages.join(" | "));
    assert.equal(type(cellAt(B, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "the unclaimed state, untouched");
    assert.equal(type(mid(B)), "minecraft:grass_block");
    assert.equal(B.max.x - B.min.x + 1, 6, "the base width");
});

test("a leave saves the build AREA only (a tall build too) and restores both unclaimed states, in a bounded number of ticks", () => {
    const d = dim();
    d.setBlockType({ x: B.min.x + 2, y: G + 1, z: B.min.z + 2 }, "minecraft:diamond_block");
    for (let y = G + 1; y <= G + 100; y++) d.setBlockType({ x: B.min.x + 4, y, z: B.min.z + 4 }, "minecraft:oak_planks"); // two slabs up
    d.setBlockType(mid(B), "minecraft:gold_block"); // over the unclaimed plot area's grass
    d.setBlockType(cellAt(B, { x: 2, y: 7, z: 2 }), "minecraft:air"); // the road lamp, gone while they held it
    B.dirty = true;
    leave(sol);
    const ticks = ticksUntil(() => !B.ownerId);
    assert.ok(ticks < 80, `a leave took ${ticks} ticks`);
    console.log(`    (this leave - a build over 3 slabs, both states - took ${ticks} ticks, one native call each)`);
    const m = saves.manifestOf(sol.id);
    assert.equal(m.fmt, "area");
    assert.deepEqual(m.size, { x: 6, y: TOP - (G - 6) + 1, z: 6 }, "just the 6x6 build area, groundY-6 to the build limit");
    assert.deepEqual(m.area, { x0: X0, z0: X0, w: 6, d: 6 }, "the build area travels with the save");
    assert.equal(m.tiles.length, 2, "slabs 0 and 1 (the tower); the sky marker is outside the area");
    assert.equal(type({ x: B.min.x + 2, y: G + 1, z: B.min.z + 2 }), "minecraft:air");
    assert.equal(type({ x: B.min.x + 4, y: G + 90, z: B.min.z + 4 }), "minecraft:air", "even the part of the build two slabs up");
    assert.equal(type(cellAt(B, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "(a)");
    assert.equal(type(mid(B)), "minecraft:grass_block", "(b)");
    assert.equal(B.clean, true);
});

test("the saved area loads into another space's cell, centred, with the deny ring; the rest of the cell is C's own", () => {
    sol = join("Sol");
    const res = claim.requestLoad(sol, C);
    assert.ok(res.ok, res.error);
    settle(120);
    assert.equal(C.ownerId, sol.id);
    assert.equal(type({ x: C.min.x + 2, y: G + 1, z: C.min.z + 2 }), "minecraft:diamond_block");
    assert.equal(type({ x: C.min.x + 4, y: G + 90, z: C.min.z + 4 }), "minecraft:oak_planks");
    assert.equal(type(mid(C)), "minecraft:gold_block");
    assert.equal(type(cellAt(C, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "outside the area: C's unclaimed state, untouched");
    assert.equal(type({ x: C.min.x, y: G - 5, z: C.min.z + 2 }), "minecraft:deny", "deny under the edge");
});

test("Upgrade Plot through the menu: 6 -> 10, charged, the region grows, the width is in the manifest and travels", async () => {
    const cost = upgradeBuild.upgradeCost(0);
    mods.money.setMoney(sol, cost + 5);
    sol.location = { x: C.min.x + 2.5, y: G + 1, z: C.min.z + 2.5 };
    await pressMenu(sol, "Upgrade Plot", [{ selection: 0 }]); // "Upgrade once" on the Upgrade Plot screen
    assert.equal(C.max.x - C.min.x + 1, 10, sol.messages.join(" | "));
    assert.equal(C.level, 1);
    assert.equal(C.min.x, C.cell.x + X0 - 2, "grown out from the middle, 2 a side");
    assert.equal(mods.money.getMoney(sol), 5, "charged the upgrade price");
    const region = getRegion(C.region);
    assert.deepEqual([region.min.x, region.max.x], [C.min.x, C.max.x], "the protected region grew");
    assert.equal(type({ x: C.min.x, y: G, z: C.min.z }), "minecraft:green_concrete", "the builder's new edge");
    const m = saves.manifestOf(sol.id);
    assert.deepEqual([m.area.w, m.level], [10, 1]);
    await pressMenu(sol, "Upgrade Plot", [{ selection: 0 }]); // "Upgrade once" again: not enough money, refused
    assert.equal(C.max.x - C.min.x + 1, 10);
    claim.requestUnload(sol);
    settle(80);
    assert.equal(C.ownerId, undefined);
    assert.equal(C.max.x - C.min.x + 1, 6, "a released space is back at its base width");
    claim.requestLoad(sol, B);
    settle(120);
    assert.equal(B.ownerId, sol.id);
    assert.equal(B.max.x - B.min.x + 1, 10, "the upgraded width travelled with the save");
    assert.equal(B.level, 1);
});

test("an OLD 20x15x20 save still loads: centred in the cell at the matching ground, at its old width; the next save is the area", () => {
    const olga = join("Olga");
    const m = saves.ensureManifest(olga.id, "Olga");
    const from = { x: 30000, y: 60, z: 30000 }; // what the old code wrote: ground 4 up from the bottom
    dim().setBlockType({ x: 30005, y: 65, z: 30005 }, "minecraft:gold_block");
    dim().setBlockType({ x: 30000, y: 64, z: 30000 }, "minecraft:dirt");
    world.structureManager.createFromWorld(`sgplot:${m.sid}_g1_0`, dim(), from, { x: 30019, y: 74, z: 30019 }, { saveMode: StructureSaveMode.World });
    m.gen = 1;
    m.tiles = [{ off: { x: 0, y: 0, z: 0 }, size: { x: 20, y: 15, z: 20 } }];
    m.size = { x: 20, y: 15, z: 20 };
    saves.flushSaves();
    const res = claim.requestLoad(olga, C);
    assert.ok(res.ok, res.error);
    settle(120);
    assert.equal(C.ownerId, olga.id);
    const box = { x: C.cell.x + 22, y: G - 4, z: C.cell.z + 22 };
    assert.equal(type({ x: box.x + 5, y: G + 1, z: box.z + 5 }), "minecraft:gold_block", "at the matching ground level");
    assert.equal(type({ x: box.x, y: G, z: box.z }), "minecraft:dirt");
    assert.equal(C.max.x - C.min.x + 1, 20, "its old width");
    assert.equal(type(cellAt(C, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "the rest of the cell is the unclaimed state");
    claim.requestSaveNow(olga);
    settle(20);
    assert.equal(saves.manifestOf(olga.id).fmt, "area", "the next save stores the build area");
    leave(olga);
    settle(80);
    assert.equal(C.ownerId, undefined);
});

test("a team plot: claimed from the menu by a member, kept while one is online, released when the last leaves", async () => {
    const tia = join("Tia");
    const tom = join("Tom");
    await makeTeam(mods, tia, "Cellmates", [tom]);
    const key = keys.plotKeyOf(tia.id);
    tom.location = { x: C.cell.x + 32.5, y: G + 1, z: C.cell.z - 10 };
    await pressMenu(tom, "Claim a Plot", [{ selection: 0 }]);
    settle(80);
    assert.equal(plots.slotOf(key)?.id, C.id, tom.messages.join(" | "));
    dim().setBlockType({ x: C.min.x + 1, y: G + 1, z: C.min.z + 1 }, "minecraft:emerald_block");
    C.dirty = true;
    leave(tom);
    settle(120);
    assert.equal(C.ownerId, key, "Tia is still online: the team plot stays");
    leave(tia);
    const ticks = ticksUntil(() => !C.ownerId);
    console.log(`    (the team plot's leave - one slab of build, both states - took ${ticks} ticks)`);
    assert.equal(saves.manifestOf(key).fmt, "area");
    assert.equal(type({ x: C.min.x + 1, y: G + 1, z: C.min.z + 1 }), "minecraft:air");
    assert.equal(type(cellAt(C, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern", "back to the unclaimed state");
});

// --- a 6x6 field: the claim list and the per-plot admin screen --------------------------------

let field;
let cara;
test("Claim a Plot lists every space of a 6x6 field, paged, with its status; a claimed one can be visited", async () => {
    const res = grid.createArea(dim(), { x: 40000, y: G, z: 40000 }, { x: 40383, y: G, z: 40383 }, 0, 0);
    assert.ok(res.ok, res.error);
    assert.equal(res.plots.length, 36, "6 x 6 cells of 64");
    field = res.plots;
    cara = join("Cara");
    assert.ok(claim.requestLoad(cara, field[0]).ok);
    settle(60);
    assert.equal(field[0].ownerId, cara.id);
    keys.setClosedUntil(cara.id, Date.now() + 3600 * 1000); // Cara closed her plot for an hour
    plots.setClaimable(field[1], false);
    const all = plots.listPlots().length; // 3 + 36
    const pages = Math.ceil(all / menuClaim.PAGE_SIZE);
    const lines = [];
    for (let p = 0; p < pages; p++) lines.push(...(await buttonsOf(sol, () => menuClaim.openClaimMenu(sol, () => undefined, p))));
    const status = (slot) => plain(lines.find((t) => t.split("\n")[0] === plots.plotName(slot)).split("\n")[1]);
    const entries = lines.filter((t) => plots.listPlots().some((s) => t.split("\n")[0] === plots.plotName(s)));
    assert.equal(entries.length, all, "every space is listed once");
    assert.ok(lines.some((t) => t.startsWith("§aNearest free plot")), "the shortcut");
    assert.ok(lines.includes("Next page"), "paged");
    assert.equal(status(field[0]), "Closed · Cara");
    assert.equal(status(field[1]), "Not open to claims");
    assert.equal(status(field[2]), "Free - tap to claim");
    assert.equal(status(B), "Yours - tap to go");
    assert.ok(lines.every((t) => t.split("\n").every((l) => plain(l).length <= 24)), "every button line within 24 characters");
    // Tap Cara's (closed) plot: a visit - teleported, told it is closed.
    sol.messages.length = 0;
    __uiHarness.pick(sol, `${plots.plotName(field[0])}\n§cClosed · Cara`);
    await menuClaim.openClaimMenu(sol, () => undefined, 0);
    settle(80);
    assert.ok(sol.messages.some((m) => /closed for/.test(plain(m))), sol.messages.join(" | "));
    const loc = sol.location;
    assert.ok(Math.abs(loc.x - (field[0].min.x + 3)) < 8 && Math.abs(loc.z - (field[0].min.z + 3)) < 8, `visited: ${JSON.stringify(loc)}`);
    // A not-claimable space refuses a direct claim too.
    const refused = claim.requestLoad(join("Nia"), field[1]);
    assert.equal(refused.ok, false);
    assert.match(refused.error, /not open to claims/);
    plots.setClaimable(field[1], true);
});

async function config(slot, pick, answers = []) {
    __uiHarness.pick(adminP, pick);
    for (const a of answers) __uiHarness.respond(adminP, a);
    await adminPlot.openPlotConfig(adminP, slot, () => undefined);
    await flush();
}

test("each plot's own admin screen: info, rename, claiming, base width, both states, restore, force release, teleport, delete", async () => {
    const F = field[5];
    const seen = __uiHarness.discover(adminP);
    await admin.openSpace(adminP, field[0], () => undefined); // Admin > Plots > All plots > a plot
    const body = plain((await seen).body);
    assert.match(body, /Holder: Cara/);
    assert.match(body, /Build area: 6x6 · upgrades: 0 · base width: 6 \(global\)/);
    assert.match(body, /Closed to visitors: for /);

    await config(F, "Rename", [{ formValues: ["Sunny Corner"] }, { canceled: true }]);
    assert.equal(plots.plotName(F), "Sunny Corner");
    await config(F, "§eStop claiming\n§8players may claim it now", [{ canceled: true }]);
    assert.equal(F.noClaim, true);
    await config(F, "§aAllow claiming\n§8it is off now", [{ canceled: true }]);
    assert.equal(F.noClaim, undefined);
    await config(F, "Base width\n§8a fresh claim starts at", [{ formValues: [true, 12] }, { canceled: true }]);
    assert.equal(F.max.x - F.min.x + 1, 12, "a free space takes its own base width at once");
    assert.equal(F.min.x, F.cell.x + 26, "still centred");

    dressCell(F);
    await config(F, "Save unclaimed cell\n§8from how it looks now", [{ canceled: true }]);
    settle(20);
    dressArea(F);
    await config(F, "Save unclaimed area\n§8from how it looks now", [{ canceled: true }]);
    settle(20);
    assert.ok(states.freeStateOf(F, "cell") && states.freeStateOf(F, "area"));
    assert.deepEqual(states.freeStateOf(F, "area").area, { x0: 26, z0: 26, w: 12, d: 12 }, "its own base area");
    await config(F, "§cClear unclaimed area", [{ canceled: true }]);
    assert.equal(states.freeStateOf(F, "area"), undefined);
    assert.ok(states.freeStateOf(F, "cell"), "the other one is kept");
    dim().setBlockType(cellAt(F, { x: 2, y: 7, z: 2 }), "minecraft:air");
    await config(F, "Restore unclaimed now\n§8puts the space back", [{ canceled: true }]);
    settle(40);
    assert.equal(type(cellAt(F, { x: 2, y: 7, z: 2 })), "minecraft:sea_lantern");

    // Force release Cara's plot: her build is saved first, then the space is restored.
    dim().setBlockType({ x: field[0].min.x + 1, y: G + 1, z: field[0].min.z + 1 }, "minecraft:lapis_block");
    await config(field[0], "§eForce release\n§8saves it, then restores", [{ canceled: true }]);
    settle(80);
    assert.equal(field[0].ownerId, undefined);
    assert.ok(saves.hasSave(cara.id), "her build is saved");
    assert.equal(type({ x: field[0].min.x + 1, y: G + 1, z: field[0].min.z + 1 }), "minecraft:air");

    await config(F, "Teleport here", []);
    assert.ok(Math.abs(adminP.location.x - (F.min.x + F.max.x + 1) / 2) < 2, JSON.stringify(adminP.location));
    const before = plots.listPlots().length;
    await config(F, "§cDelete this space", [{ selection: 1 }]);
    assert.equal(plots.listPlots().length, before - 1);
    assert.equal(states.freeStateOf(F, "cell"), undefined, "its states went with it");
    assert.ok(saves.hasSave(cara.id), "a player's save is never deleted from here");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map((e) => String(e)), []);
});

await run();
