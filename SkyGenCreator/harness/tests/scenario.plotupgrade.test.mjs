// A world saved by the plots module from BEFORE team plots, loaded by the new one. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotupgrade.test.mjs
//
// The "old world" is made with the real code and then stripped back to the old data shape (no
// space fields, no plot rules), and the scripts are restarted over it (harness reloadScripts +
// "?sgreload", the same restart the plots suite uses). Covered: spaces get "Plots 1 #k" by id
// order; an old solo save still loads with its build and the admin's default rules; a player who
// was already in a team keeps their own save, put away, the team starts with no plot, and the team
// owner's one-time "Use my plot as the team plot" makes it the team's; labels are not duplicated
// by the restart.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import {
    __harness,
    __uiHarness,
    at,
    boot,
    dim,
    join,
    labelsOf,
    leave,
    loadPack,
    peekForm,
    placeAndGo,
    plain,
    rejoin,
    settle,
    typeAt,
} from "./plotlib.mjs";

let mods = await loadPack();
boot(mods);
mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
const ids = [];
for (let i = 0; i < 4; i++) ids.push(mods.grid.createSpaceAt(dim(), { x: 4000 + i * 128, y: 64, z: 4000 }, 0).plot.id);

const olga = join("Olga"); // solo, saved and offline at the upgrade
const tom = join("Tom"); // already in a team, own plot placed at the upgrade
const tina = join("Tina"); // Tom's teammate
let tomSlotId;

test("build the old world: a saved solo plot, and a team member's own plot still placed", async () => {
    const o = placeAndGo(mods, olga);
    dim().setBlockType(at(o, { x: 4, y: 6, z: 4 }), "minecraft:gold_block");
    o.dirty = true;
    leave(olga);
    settle(160);
    assert.ok(mods.saves.hasSave(olga.id));

    const r = mods.teams.createTeam(tom, "Old Guard");
    assert.ok(r.ok, r.error);
    __uiHarness.respond(tina, { selection: 1 });
    mods.teams.inviteToTeam(tom, "Tina");
    for (let i = 0; i < 30; i++) await Promise.resolve();
    // The old code knew nothing of teams: Tom's own plot, keyed by his id, while he is in a team.
    // (Only as many ticks as the load takes: the NEW code's pending sweep would rightly pack a plot
    // away that nobody who uses it is online for - the old world is frozen before it gets there.)
    const free = mods.claim.availablePlots()[0];
    const jobs = await import("../../BP/scripts/plots/jobs.js");
    assert.ok(jobs.queueLoad(free, tom.id, tom.name).ok);
    for (let i = 0; i < 40 && jobs.isBusy(free.id); i++) __harness.runTicks(1);
    assert.equal(free.ownerId, tom.id);
    dim().setBlockType(at(free, { x: 7, y: 6, z: 7 }), "minecraft:emerald_block");
    tomSlotId = free.id;
    assert.equal(labelsOf(mods, free).length, 1, "the new code gave it a label before the restart");

    // Strip everything the new code adds: no space fields, no rules on any save.
    for (const s of mods.plots.listPlots()) {
        delete s.field;
        delete s.num;
    }
    mods.plots.touch();
    for (const m of mods.saves.allManifests()) delete m.rules;
    mods.saves.flushSaves();
});

test("restart over the old data: spaces are named Plots 1 #k by id order", async () => {
    for (const p of [olga, tom, tina]) if (p.isValid) __harness.removePlayer(p);
    __harness.fireShutdown();
    __harness.reloadScripts();
    mods = await loadPack("?sgreload=2");
    boot(mods, { startup: false });
    const names = ids.map((id) => mods.plots.plotName(mods.plots.getPlot(id)));
    assert.deepEqual(names, ["Plots 1 #1", "Plots 1 #2", "Plots 1 #3", "Plots 1 #4"]);
    const again = mods.grid.createSpaceAt(dim(), { x: 4600, y: 64, z: 4000 }, 0).plot;
    assert.equal(mods.plots.plotName(again), "Plots 1 #5", "a single new space joins field 1");
    settle(160); // the pending sweep packs away Tom's plot: nobody who uses it is online
    assert.equal(mods.plots.getPlot(tomSlotId).ownerId, undefined);
    assert.ok(mods.saves.hasSave(tom.id), "saved, not lost");
});

test("the restart left exactly one label per space", () => {
    for (const p of [olga, tom]) rejoin(p);
    settle(80);
    for (const id of ids) {
        const n = labelsOf(mods, mods.plots.getPlot(id)).length;
        assert.ok(n <= 1, `space ${id} has ${n} labels`);
    }
    tom.location = { x: 4000, y: 65, z: 3990 };
    settle(80);
    assert.equal(labelsOf(mods, mods.plots.getPlot(tomSlotId)).length, 1);
});

test("an old solo save still loads, build intact, with the admin's default rules", () => {
    const slot = placeAndGo(mods, olga);
    assert.equal(typeAt(slot, { x: 4, y: 6, z: 4 }), "minecraft:gold_block");
    assert.deepEqual(mods.keys.rulesOf(olga.id), { visitors: true, noPvp: false, shareGens: true }); // open: PvP on
});

test("a player already in a team: own save kept, team has no plot, owner may adopt it once", async () => {
    const key = mods.keys.plotKeyOf(tom.id);
    assert.ok(key.startsWith("team:"));
    assert.equal(mods.saves.hasSave(key), false, "the team starts with no plot");
    const d = await peekForm(tom, () => mods.menu.openPlotMenu(tom));
    assert.equal(d.title, "§6[Old Guard]");
    assert.match(plain(d.body), /Plot: none yet/);
    const s = await peekForm(tom, () => mods.settingsMenu.openPlotSettings(tom, () => undefined));
    const adopt = s.buttons.find((b) => /Make It the Team Plot/.test(b.text));
    assert.ok(adopt, s.buttons.map((b) => b.text).join(" | "));
    __uiHarness.pick(tom, adopt.text);
    __uiHarness.respond(tom, { selection: 1 });
    __uiHarness.respond(tom, { canceled: true }); // Plot Settings opens again
    await mods.settingsMenu.openPlotSettings(tom, () => undefined);
    for (let i = 0; i < 30; i++) await Promise.resolve();
    assert.ok(mods.saves.hasSave(key), "the team now has Tom's build as its plot");
    assert.equal(mods.saves.hasSave(tom.id), false, "moved, not copied");
    const slot = placeAndGo(mods, tom);
    assert.equal(typeAt(slot, { x: 7, y: 6, z: 7 }), "minecraft:emerald_block");
    assert.equal(mods.teamsync.adoptBlocked(tom), "Your team already has a plot.", "only once");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
});

await run();
