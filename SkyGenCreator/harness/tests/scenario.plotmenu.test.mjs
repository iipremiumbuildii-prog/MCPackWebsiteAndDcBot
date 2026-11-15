// The plot menu the owner asked for, driven through the form mock, plus visitors and the rules.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.plotmenu.test.mjs
//
// Covered: the exact button list, colours, title and body for a solo player and a team member;
// only the owner can Abandon or Delete; Abandon = reset to empty (counted first, gens back as eggs,
// containers destroyed, the save replaced - nothing is ever restored); Delete Plot Forever with the
// typed name, eggs to an online and an OFFLINE owner; Plot Settings shows the rules; Visit a Friend
// and what a visitor cannot do; plots are always open (an old "visitors off" is ignored) and only
// the server-wide switch turns visitors away (paid closing: scenario.plotlock); PvP on while open,
// off while closed (region flag + damage refund; scenario.plotpvp); the admin defaults; /plot subcommands.
// NOT covered: coloured button backgrounds (need a JSON UI skin - not shipped).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import {
    ItemStack,
    __harness,
    __uiHarness,
    at,
    blocked,
    boot,
    dim,
    eggsIn,
    flush,
    genAt,
    join,
    leave,
    loadPack,
    makeTeam,
    peekForm,
    placeAndGo,
    plain,
    rejoin,
    said,
    settle,
    stand,
    tapBlock,
    typeAt,
} from "./plotlib.mjs";

const mods = await loadPack();
boot(mods);
const { plots, claim, keys, saves, grid, menu, settingsMenu, genStorage } = mods;
const { getRegion } = await import("../../BP/scripts/world/regions.js");
const { openPlotsAdmin } = await import("../../BP/scripts/plots/admin.js");

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
for (let i = 0; i < 6; i++) assert.ok(grid.createSpaceAt(dim(), { x: 3000 + i * 128, y: 64, z: 3000 }, 0).ok);

// "Upgrade Plot" is shown to the plot owner only (a solo player owns their own plot).
const EXPECTED_ALL = [
    ["§a", "Save Plot"],
    ["§a", "TP to Plot"],
    ["§a", "Claim a Plot"],
    ["§e", "Leave Plot"],
    ["§a", "Claim All Gens"],
    ["§b", "Plot Settings"],
    ["§6", "Upgrade Plot"],
    ["§b", "Visit a Friend"],
    ["§c", "Abandon Plot"],
    ["§c", "Delete Plot Forever"], // §4 in the source; the dark forms draw it as §c (core/ui.js darkText)
];
const BTN = Object.fromEntries(menu.MENU_BUTTONS.map((t) => [plain(t.split("\n")[0]), t]));

function checkButtons(declared, { owner = true } = {}) {
    const expected = EXPECTED_ALL.filter(([, label]) => owner || label !== "Upgrade Plot");
    const texts = declared.buttons.map((b) => b.text);
    assert.equal(texts.length, expected.length + 1, texts.join(" | "));
    expected.forEach(([colour, label], i) => {
        const [first, second] = texts[i].split("\n");
        assert.equal(first, `${colour}${label}`, `button ${i + 1}`);
        assert.ok(second?.startsWith("§7") && second.length > 5, `button ${i + 1} needs a short grey second line, got ${JSON.stringify(second)}`);
    });
    assert.equal(texts[expected.length], "Close");
}

async function pressMenu(player, label, answers = []) {
    __uiHarness.pick(player, BTN[label]);
    for (const a of answers) __uiHarness.respond(player, a);
    await menu.openPlotMenu(player);
    await flush();
}

const solo = join("Sol");
const alice = join("Alice");
const bob = join("Bob");
const vic = join("Vic"); // the visitor
const carl = join("Carl"); // someone to get into a fight with
let team;
let teamSlot;

test("solo player: [My Plot], no Team line, the exact nine buttons", async () => {
    const d = await peekForm(solo, () => menu.openPlotMenu(solo));
    assert.equal(d.title, "§6[My Plot]");
    assert.ok(!/Team:/.test(d.body), d.body);
    assert.match(plain(d.body), /^Plot: none yet/);
    checkButtons(d);
});

test("team member: [<team name>], 'Team: §a<name>', 'shared by all 2 members', same buttons", async () => {
    team = await makeTeam(mods, alice, "Sky Pirates", [bob]);
    teamSlot = placeAndGo(mods, alice);
    const d = await peekForm(bob, () => menu.openPlotMenu(bob));
    assert.equal(d.title, "§6[Sky Pirates]");
    assert.ok(d.body.startsWith("Team: §aSky Pirates\n"), JSON.stringify(d.body));
    assert.equal(plain(d.body.split("\n")[1]), `Plot: ${plots.plotName(teamSlot)} — shared by all 2 members.`);
    checkButtons(d, { owner: false }); // Bob is a member, not the team owner: no Upgrade Plot
    assert.equal(menu.clipName("A".repeat(24)).length, 20, "a very long team name is clipped in the title");
});

test("only the owner can Abandon or Delete; everyone else is told who can", async () => {
    bob.messages.length = 0;
    await pressMenu(bob, "Abandon Plot");
    await pressMenu(bob, "Delete Plot Forever");
    const refusals = bob.messages.filter((m) => /Only the team owner/.test(m));
    assert.equal(refusals.length, 2, bob.messages.join(" | "));
    assert.match(plain(refusals[0]), /Only the team owner \(Alice\) can do that/);
    assert.equal(__uiHarness.hasUnansweredForm(), false);
    assert.ok(typeAt(teamSlot, { x: 3, y: 4, z: 3 }) !== undefined);
});

test("Plot Settings shows both rules, and only the owner may change them", async () => {
    const d = await peekForm(bob, () => settingsMenu.openPlotSettings(bob, () => undefined));
    const body = plain(d.body);
    assert.match(body, /Visitors: Open/);
    assert.match(body, /PvP on this plot: on/); // open plot: PvP on, no toggle (scenario.plotpvp)
    assert.match(body, /Share gens with the team: on/);
    assert.match(body, /Only Alice can change these/);
    assert.ok(!d.buttons.some((b) => /Allow Visitors/.test(b.text)), "the free visitors toggle is gone");
    bob.messages.length = 0;
    __uiHarness.pick(bob, d.buttons.find((b) => /Close Plot/.test(b.text)).text);
    __uiHarness.respond(bob, { canceled: true });
    await settingsMenu.openPlotSettings(bob, () => undefined);
    assert.ok(said(bob, /Only the team owner \(Alice\)/), bob.messages.join(" | "));
    assert.equal(keys.closedUntilOf(keys.plotKeyOf(alice.id)), 0, "still open");
});

test("Visit a Friend: listed, teleported to the home, and the visitor may only look", async () => {
    const chest = at(teamSlot, { x: 8, y: 6, z: 8 });
    dim().setBlockType(chest, "minecraft:chest");
    const gen = genAt(mods, teamSlot, { x: 4, y: 5, z: 6 }, alice);
    const list = settingsMenu.visitablePlots(vic);
    assert.equal(list.length, 1, "one placed plot takes visitors");
    const d = await peekForm(vic, () => settingsMenu.openVisit(vic, () => undefined));
    const button = d.buttons.find((b) => /Sky Pirates/.test(b.text));
    assert.ok(button, d.buttons.map((b) => b.text).join(" | "));
    __uiHarness.pick(vic, button.text);
    await settingsMenu.openVisit(vic, () => undefined);
    settle(80); // warm-up, then the notice sweep
    assert.ok(plots.plotAt(dim(), vic.location)?.id === teamSlot.id, `Vic should be on the plot, is at ${JSON.stringify(vic.location)}`);
    assert.equal(plain(vic.hud.actionBar), "Visiting Sky Pirates's plot - look, don't touch");
    assert.equal(blocked(vic, at(teamSlot, { x: 5, y: 7, z: 5 })), true, "cannot build");
    assert.equal(tapBlock(vic, chest, undefined), true, "cannot open containers");
    assert.equal(blocked(vic, gen, false), true, "cannot mine gens");
});

test("plots are always open (an old 'visitors off' is ignored); only the server-wide switch turns visitors away", async () => {
    // A plot saved while the old free per-plot toggle was OFF is simply open now.
    const m = saves.manifestOf(keys.plotKeyOf(alice.id));
    m.rules = { ...m.rules, visitors: false };
    stand(vic, teamSlot);
    settle(12);
    assert.equal(plots.plotAt(dim(), vic.location)?.id, teamSlot.id, "nobody is pushed out of a plot any more");
    assert.equal(keys.rulesOf(keys.plotKeyOf(alice.id)).visitors, true);
    assert.equal(settingsMenu.visitablePlots(vic).length, 1, "and it is listed");

    plots.setCfg("visitsEnabled", false);
    settle(12);
    assert.ok(Math.abs(vic.location.x) < 1 && Math.abs(vic.location.z) < 1, "visiting off everywhere: sent to spawn");
    assert.ok(said(vic, /Plot visiting is turned off on this server, so you were sent to spawn/), vic.messages.join(" | "));
    assert.equal(settingsMenu.visitablePlots(vic).length, 0, "and not listed");
    // In combat, running onto a plot must not be a free teleport to spawn.
    __harness.fireAfter("entityHurt", { hurtEntity: vic, damageSource: { damagingEntity: carl }, damage: 1 });
    stand(vic, teamSlot);
    settle(12);
    assert.equal(plots.plotAt(dim(), vic.location)?.id, teamSlot.id, "a combat-tagged visitor is not whisked away");
    assert.equal(blocked(vic, at(teamSlot, { x: 5, y: 8, z: 5 })), true, "(and still cannot touch anything)");
    settle(360); // the 15 s tag runs out
    assert.ok(Math.abs(vic.location.x) < 1, "and is sent off once it has");
    stand(bob, teamSlot);
    settle(12);
    assert.equal(plots.plotAt(dim(), bob.location)?.id, teamSlot.id, "members are never turned away");
    vic.messages.length = 0;
    await settingsMenu.openVisit(vic, () => undefined);
    assert.ok(said(vic, /Plot visiting is turned off/), vic.messages.join(" | "));
    plots.setCfg("visitsEnabled", true);
});

// The owner (2026-09-27): PvP is always on on an open plot, off only while it is closed (paid).
// scenario.plotpvp has the whole rule; this is the team plot's side of it.
test("PvP on an open (team) plot: no pvp:false, hits land; closed: pvp:false and hits are refunded", () => {
    const key = keys.plotKeyOf(alice.id);
    assert.equal(getRegion(teamSlot.region).flags.pvp, undefined, "an open plot's region does not switch PvP off");
    stand(vic, teamSlot);
    vic._health.current = 10;
    __harness.fireAfter("entityHurt", { hurtEntity: vic, damageSource: { damagingEntity: bob }, damage: 5 });
    assert.equal(vic._health.current, 10, "no refund: PvP is on");
    keys.setClosedUntil(key, Date.now() + 60000);
    assert.equal(getRegion(teamSlot.region).flags.pvp, false, "closed: the region carries pvp:false at once");
    vic._health.current = 10;
    __harness.fireAfter("entityHurt", { hurtEntity: vic, damageSource: { damagingEntity: bob }, damage: 5 });
    assert.equal(vic._health.current, 15, "the damage is given back");
    keys.setClosedUntil(key, 0);
    assert.equal(getRegion(teamSlot.region).flags.pvp, undefined, "open again: PvP back on");
    vic.location = { x: 0, y: 65, z: 0 };
});

test("admin defaults: Admin > Plots > Settings sets the rules new plots start with", async () => {
    const boss = join("Boss", { op: true });
    __uiHarness.pick(boss, "Settings");
    const c = plots.cfg();
    // (no "New plots allow visitors" toggle any more: plots are always open, closing is paid for;
    // no "New plots have No PvP on" either: an open plot is always PvP on - scenario.plotpvp)
    __uiHarness.respond(boss, { formValues: [true, "0", c.autosaveSeconds, c.gap, false, true, c.priority, "", true] });
    __uiHarness.respond(boss, { canceled: true }); // the admin menu opens again
    await openPlotsAdmin(boss, () => undefined);
    await flush();
    assert.equal(plots.cfg().visitsEnabled, true);
    const fresh = join("Newbie");
    placeAndGo(mods, fresh);
    // Plots are always open now (closing is paid for - lock.js): the old defaultVisitors is ignored.
    assert.deepEqual(keys.rulesOf(fresh.id), { visitors: true, noPvp: false, shareGens: true });
    assert.deepEqual(keys.rulesOf(keys.plotKeyOf(alice.id)).noPvp, false, "every open plot is PvP on");
    plots.setCfg("defaultVisitors", true);
    leave(fresh);
    settle(120);
});

test("Abandon = reset to empty: counted, one confirm, gens back as eggs, the save is the empty plot", async () => {
    for (const off of [{ x: 1, y: 6, z: 1 }, { x: 2, y: 6, z: 1 }, { x: 3, y: 6, z: 1 }]) dim().setBlockType(at(teamSlot, off), "minecraft:diamond_block");
    const chest = at(teamSlot, { x: 8, y: 6, z: 8 });
    dim().getBlock(chest).getComponent("minecraft:inventory").container.setItem(0, new ItemStack("minecraft:diamond", 5));
    const bobGen = genAt(mods, teamSlot, { x: 6, y: 5, z: 6 }, bob, { l: 2 });
    const genCount = genStorage.gensInBox(teamSlot.dim, teamSlot.min, teamSlot.max).length;

    let survey;
    const res = (await import("../../BP/scripts/plots/wipe.js")).requestSurvey(alice, (s) => (survey = s));
    assert.ok(res.ok, res.error);
    settle(30);
    assert.ok(survey?.ok, JSON.stringify(survey));
    assert.equal(survey.containers, 1);
    assert.equal(survey.items, 5);
    assert.equal(survey.gens.owned, genCount);
    const body = plain(menu.abandonBody(survey));
    assert.match(body, new RegExp(`${survey.blocks} block\\(s\\)`));
    assert.match(body, /1 container\(s\) and the 5 item\(s\) in them \(destroyed, not dropped\)/);
    assert.match(body, new RegExp(`${genCount} gen\\(s\\) return to their owners as eggs`));

    const genBefore = saves.manifestOf(keys.plotKeyOf(alice.id)).gen ?? 0;
    alice.messages.length = 0;
    await pressMenu(alice, "Abandon Plot");
    __uiHarness.respond(alice, { selection: 1 }); // "Wipe it"
    settle(40);
    await flush();
    settle(60);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
    assert.ok(said(alice, /reset to empty/), alice.messages.join(" | "));
    assert.equal(teamSlot.ownerId, keys.plotKeyOf(alice.id), "the plot stays the team's, in the same space");
    assert.equal(typeAt(teamSlot, { x: 1, y: 6, z: 1 }), "minecraft:air");
    assert.equal(typeAt(teamSlot, { x: 8, y: 6, z: 8 }), "minecraft:air", "the chest and its contents are gone");
    assert.equal(genStorage.gensInBox(teamSlot.dim, teamSlot.min, teamSlot.max).length, 0);
    assert.equal(genStorage.getGen(dim(), bobGen), undefined);
    assert.equal(eggsIn(bob), 1, "Bob's gen came back to Bob as an egg");
    assert.ok(eggsIn(alice) >= 1, "and Alice's to Alice");
    const m = saves.manifestOf(keys.plotKeyOf(alice.id));
    assert.ok(m.gen > genBefore, "the empty plot was saved over the old build");
    assert.equal((m.gens ?? []).length, 0, "no gen snapshot is left to come back");
});

test("Delete Plot Forever: typed name; wrong name deletes nothing; gens go to owners, offline too", async () => {
    genAt(mods, teamSlot, { x: 2, y: 5, z: 2 }, bob);
    genAt(mods, teamSlot, { x: 3, y: 5, z: 2 }, alice);
    const bobEggs = eggsIn(bob);
    leave(bob);
    settle(5);
    const key = keys.plotKeyOf(alice.id);

    alice.messages.length = 0;
    await pressMenu(alice, "Delete Plot Forever", [{ selection: 1 }, { formValues: ["wrong name"] }]);
    assert.ok(said(alice, /did not match/), alice.messages.join(" | "));
    assert.ok(saves.hasSave(key), "nothing was deleted");

    await pressMenu(alice, "Delete Plot Forever", [{ selection: 1 }, { formValues: ["sky pirates"] }]);
    settle(60);
    assert.equal(__uiHarness.hasUnansweredForm(), false);
    assert.ok(said(alice, /deleted for ever/), alice.messages.join(" | "));
    assert.equal(saves.manifestOf(key), undefined, "the save is gone");
    assert.equal(teamSlot.ownerId, undefined, "and the space is free");

    rejoin(bob);
    assert.equal(eggsIn(bob), bobEggs + 1, "Bob was offline: his egg waited for him");
    assert.ok(said(bob, /gen egg\(s\) from a wiped plot/));
});

test("/plot subcommands map onto the same actions", async () => {
    const res = __harness.runCommand(solo, "plot tp");
    assert.notEqual(res?.status, 1, res?.message);
    settle(90);
    const slot = plots.slotOf(solo.id);
    assert.ok(slot, "/plot tp placed the plot");
    solo.messages.length = 0;
    __harness.runCommand(solo, "plot save");
    settle(20);
    assert.ok(said(solo, /Plot saved/), solo.messages.join(" | "));
    __harness.runCommand(solo, "plot claim");
    settle(2);
    assert.ok(said(solo, /Nothing to claim/), solo.messages.join(" | "));
    __uiHarness.respond(solo, { selection: 1 }); // Leave Plot's confirm
    __harness.runCommand(solo, "plot leave");
    settle(2);
    await flush();
    settle(60);
    assert.equal(plots.slotOf(solo.id), undefined, "/plot leave packed it away");
    assert.ok(saves.hasSave(solo.id));
});

test("no scheduled callback threw, no form went unanswered", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
});

await run();
