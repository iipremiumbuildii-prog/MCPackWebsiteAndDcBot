// Admin > Plots safety (plots/admin.js): the admin teleport lands on the ground, a space being
// claimed / a held space in unloaded chunks is never deleted, "Delete every space" reports what it
// kept, a wipe waits for a plot being placed, and "Layers under the clicked block" is locked while
// a starter template exists. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotadmin.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness, __uiHarness, boot, dim, flush, join, loadPack, said, settle } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods, { baseWidth: 0 });
const { plots, claim, saves, grid } = mods;
const admin = await import("../../BP/scripts/plots/admin.js");
const states = await import("../../BP/scripts/plots/states.js");

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
plots.setCfg("defaultPrice", 0);
const TOP = dim().heightRange.max - 1;
const G = 64;
const adminP = join("Admin", { op: true });
const bob = join("Bob");
const carol = join("Carol");

function space(x) {
    const res = grid.createSpaceAt(dim(), { x, y: G, z: 30000 }, 0);
    assert.ok(res.ok, res.error);
    return res.plot;
}
function cellChunks(slot, fn) {
    for (let cx = Math.floor(slot.cell.x / 16); cx <= Math.floor((slot.cell.x + 63) / 16); cx++) {
        for (let cz = Math.floor(slot.cell.z / 16); cz <= Math.floor((slot.cell.z + 63) / 16); cz++) fn(dim().id, cx, cz);
    }
}

let S1;
let S2;
let S3;

test("Teleport here lands on the ground of a cell space, not at the build limit", () => {
    S1 = space(30000);
    S2 = space(30064);
    S3 = space(30128);
    assert.equal(S1.max.y, TOP, "a cell space's box runs to the build limit");
    admin.teleportTo(adminP, S1);
    assert.ok(Math.abs(adminP.location.y - (G + 1)) < 1.5, `on the ground, got y=${adminP.location.y}`);
    assert.ok(adminP.location.x >= S1.min.x && adminP.location.x <= S1.max.x + 1, JSON.stringify(adminP.location));
});

test("a space being claimed is not deleted, and its claimer's save cannot be wiped mid-placement", () => {
    const res = claim.requestLoad(carol, S3);
    assert.ok(res.ok, res.error);
    assert.ok(S3.reserved, "reserved while the load job runs");
    const before = plots.listPlots().length;
    const out = admin.removeSpace(S3);
    assert.equal(out.ok, false);
    assert.match(out.error, /busy.*NOT deleted/);
    assert.equal(plots.listPlots().length, before);
    const wipe = admin.wipePlayer(carol.id);
    assert.equal(wipe.ok, false, "the load job is placing this very save");
    assert.match(wipe.error, /busy/);
    settle(120);
    assert.equal(S3.ownerId, carol.id, "the claim finished into a space that still exists");
});

test("a held space whose chunks are not loaded is refused, not left pending", () => {
    const res = claim.requestLoad(bob, S2);
    assert.ok(res.ok, res.error);
    settle(120);
    assert.equal(S2.ownerId, bob.id);
    cellChunks(S2, __harness.markUnloaded);
    const out = admin.removeSpace(S2);
    cellChunks(S2, __harness.markLoaded);
    assert.equal(out.ok, false);
    assert.match(out.error, /chunks are not loaded.*NOT deleted/);
    assert.ok(!S2.pending, "no pending unload for a delete that did not happen");
    assert.ok(plots.listPlots().includes(S2));
});

test("Delete every space counts only what it deleted and names what it kept", async () => {
    // Carol's plot is busy being saved: that space must be kept (and said so).
    const saving = claim.requestSaveNow(carol);
    assert.ok(saving.ok, saving.error);
    const heard = [];
    const r = admin.deleteAllSpaces((name, res) => heard.push([name, res.ok]));
    assert.equal(r.total, 3);
    assert.equal(r.started, 2, "the free one now, Bob's after his save");
    assert.deepEqual(r.kept.map((k) => k.name), [plots.plotName(S3)]);
    assert.match(admin.keptText(r.kept), /busy/);
    settle(160);
    assert.deepEqual(heard, [[plots.plotName(S1), true], [plots.plotName(S2), true]]);
    assert.deepEqual(plots.listPlots(), [S3], "only the refused space is left");
    assert.ok(saves.hasSave(bob.id), "Bob's build was saved and handed back first");
    assert.equal(typeof admin.deleteAll(), "number", "/plotadmin deleteall still gets a count");
});

test("Layers under the clicked block cannot change while a starter template depends on it", async () => {
    const size = plots.plotSize();
    const cur = plots.cfg().layersBelowClick;
    assert.equal(admin.belowLocked(), undefined, "area saves only: free to change");
    const tpl = admin.setTemplateFrom(adminP, S3);
    assert.ok(tpl.ok, tpl.error);
    assert.match(admin.belowLocked(), /template/);
    const next = cur === 0 ? 1 : cur - 1;
    __uiHarness.pick(adminP, "Plot size");
    __uiHarness.respond(adminP, { formValues: [size.x, size.z, size.y, next] });
    __uiHarness.respond(adminP, { canceled: true });
    await admin.openPlotsAdmin(adminP, () => undefined);
    await flush();
    assert.equal(plots.cfg().layersBelowClick, cur, "refused: the template would be placed at another height");
    assert.ok(said(adminP, /layers under the click cannot change/));
    states.deleteTemplate(size);
    assert.equal(admin.belowLocked(), undefined);
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map((e) => String(e)), []);
});

await run();
