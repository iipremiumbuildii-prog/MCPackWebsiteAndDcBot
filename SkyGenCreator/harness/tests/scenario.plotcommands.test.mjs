// /plot and /plotadmin argument handling (plots/commands.js). Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotcommands.test.mjs
//
// Covered: the lists print the real id as "[id N]" (a space's "#num" restarts in every field, so it
// is not the id), a command takes that id or the full displayed name; /plot admin still opens the
// admin screen while plots are switched off; /plot load confirms when the plot is placed;
// /plotadmin wipe refuses mid-load and when there is no save, and tells the target; /plotadmin
// delete reports through its done callback; /plotadmin deleteall counts the spaces it kept.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness, __uiHarness, boot, dim, flush, join, loadPack, plain, said, settle } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods);
const { plots, claim, keys, saves, grid } = mods;

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
for (let i = 0; i < 3; i++) assert.ok(grid.createSpaceAt(dim(), { x: 3000 + i * 128, y: 64, z: 3000 }, 0).ok);
const area = grid.createArea(dim(), { x: 5000, y: 64, z: 3000 }, { x: 5127, y: 64, z: 3063 }, 0, 0);
assert.ok(area.ok, area.error);

const boss = join("CmdBoss", { op: true });
const solo = join("CmdSolo");
const byName = (name) => plots.listPlots().find((s) => plots.plotName(s) === name);

function cmd(player, text) {
    player.messages.length = 0;
    const res = __harness.runCommand(player, text);
    __harness.runTicks(1);
    return res;
}

test("a field's '#num' is not the id: the lists print [id N] and commands use it", () => {
    const second = byName("Plots 2 #1");
    const first = byName("Plots 1 #1");
    assert.ok(second && first, plots.listPlots().map(plots.plotName).join(", "));
    assert.notEqual(second.id, 1, "the new field restarts its numbers, so #1 is not id 1");

    cmd(boss, "plotadmin list");
    const line = plain(boss.messages.join("\n")).split("\n").find((l) => l.includes("Plots 2 #1"));
    assert.ok(line?.includes(`[id ${second.id}]`), `the admin list shows the id: ${line}`);
    cmd(solo, "plot list");
    assert.ok(said(solo, new RegExp(`Plots 2 #1 \\[id ${second.id}\\]`)), solo.messages.join(" | "));

    cmd(boss, `plotadmin setprice ${second.id} 77`);
    assert.equal(second.price, 77, "the id picks the space the list showed");
    assert.notEqual(first.price, 77, "not the space whose #num matches");
    cmd(boss, 'plotadmin setprice "plots 2 #2" 88');
    assert.equal(byName("Plots 2 #2").price, 88, "the displayed name works too");
    cmd(boss, "plotadmin setprice #999 5");
    assert.ok(said(boss, /No space "#999".*\[id N\]/), boss.messages.join(" | "));
    for (const s of plots.listPlots()) plots.setPlotPrice(s, 0);
});

test("/plot admin opens the admin screen even while plots are turned off", async () => {
    plots.setCfg("enabled", false);
    try {
        const seen = __uiHarness.discover(boss);
        cmd(boss, "plot admin");
        await flush();
        const form = await seen;
        assert.ok(form, "a form was shown");
        assert.ok(!said(boss, /turned off/), boss.messages.join(" | "));
        cmd(solo, "plot list");
        assert.ok(said(solo, /turned off/), "every other action is still refused");
    } finally {
        plots.setCfg("enabled", true);
    }
});

test("/plot load <id> places the plot there and says so", () => {
    const target = byName("Plots 2 #1");
    cmd(solo, `plot load ${target.id}`);
    settle(90);
    assert.equal(plots.slotOf(keys.plotKeyOf(solo.id))?.id, target.id);
    assert.ok(said(solo, /Your plot is in Plots 2 #1/), solo.messages.join(" | "));
});

test("/plotadmin wipe: refused mid-load and with no save; the target is told", () => {
    const fresh = join("CmdFresh");
    cmd(boss, "plotadmin wipe CmdFresh");
    assert.ok(said(boss, /has no saved plot/), boss.messages.join(" | "));
    assert.ok(!said(boss, /Wiped/));

    const free = plots.listPlots().find((s) => !s.ownerId && !s.reserved);
    free.reserved = fresh.id; // what requestLoad sets until the load job has placed the build
    try {
        cmd(boss, "plotadmin wipe CmdFresh");
        assert.ok(said(boss, /being loaded/), boss.messages.join(" | "));
    } finally {
        free.reserved = undefined;
    }

    const res = claim.requestUnload(solo);
    assert.ok(res.ok, res.error);
    settle(90);
    assert.ok(saves.manifestOf(solo.id), "solo has a saved plot");
    solo.messages.length = 0;
    cmd(boss, "plotadmin wipe CmdSolo");
    assert.ok(said(boss, /Wiped CmdSolo's saved plot/), boss.messages.join(" | "));
    assert.ok(said(solo, /An admin deleted your saved plot/), solo.messages.join(" | "));
    assert.equal(saves.manifestOf(solo.id), undefined);
});

test("/plotadmin delete confirms through its callback", () => {
    const victim = byName("Plots 1 #3");
    cmd(boss, `plotadmin delete ${victim.id}`);
    assert.ok(said(boss, /Plots 1 #3 deleted/), boss.messages.join(" | "));
    assert.equal(plots.getPlot(victim.id), undefined);
});

test("/plotadmin deleteall counts a held space it could not delete as kept", () => {
    cmd(solo, "plot auto");
    settle(90);
    const held = plots.slotOf(keys.plotKeyOf(solo.id));
    assert.ok(held, "solo holds a space");
    for (let x = held.min.x; x <= held.max.x + 15; x += 16) {
        for (let z = held.min.z; z <= held.max.z + 15; z += 16) __harness.markUnloaded(dim().id, Math.floor(x / 16), Math.floor(z / 16));
    }
    const total = plots.listPlots().length;
    cmd(boss, "plotadmin deleteall confirm");
    assert.ok(said(boss, new RegExp(`Deleting ${total - 1} space\\(s\\).*1 kept`)), boss.messages.join(" | "));
    assert.equal(plots.listPlots().length, 1, "only the held space is left");
});

await run();
