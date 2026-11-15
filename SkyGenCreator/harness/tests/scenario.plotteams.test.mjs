// Team plots: one plot per team, shared by every member. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotteams.test.mjs
//
// Covered: two members share one plot and a non-member cannot build; the plot stays while one
// member is online and is packed away when the last one leaves; joining a team puts a placed own
// plot away and leaving gives it back; a kick ends build rights at once; teammates mine and claim
// each other's gens (Share gens on) and not when it is off; Claim All Gens' one summary; disband
// hands the build to the last owner (no plot of their own -> theirs; already one -> an extra saved
// plot they can swap in); owner change moves the owner-only rights; the floating labels.
// NOT covered: the teleport warm-up's cancel-on-move (world tests own it), real chunk streaming.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import {
    __harness,
    at,
    blocked,
    boot,
    dim,
    eggsIn,
    flush,
    genAt,
    join,
    labelsOf,
    leave,
    loadPack,
    makeTeam,
    placeAndGo,
    plain,
    rejoin,
    said,
    settle,
    typeAt,
} from "./plotlib.mjs";

const mods = await loadPack();
boot(mods);
const { plots, claim, keys, saves, grid, teams, genStorage, menu } = mods;

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
mods.prices.setPrice("minecraft:cobblestone", 2);
for (let i = 0; i < 6; i++) assert.ok(grid.createSpaceAt(dim(), { x: 2000 + i * 128, y: 64, z: 2000 }, 0).ok);

const alice = join("Alice");
const bob = join("Bob");
const carl = join("Carl"); // never in the team
let team;
let teamSlot;

test("two members share ONE plot, and a non-member cannot build on it", async () => {
    team = await makeTeam(mods, alice, "Sky Pirates", [bob]);
    assert.ok(teams.sameTeam(alice, bob));
    const key = keys.plotKeyOf(alice.id);
    assert.equal(key, `team:${team.id}`);
    assert.equal(keys.plotKeyOf(bob.id), key, "every member uses the team's key");

    teamSlot = placeAndGo(mods, bob); // any member may place it
    assert.equal(plots.slotOf(keys.plotKeyOf(alice.id))?.id, teamSlot.id, "Alice sees the same plot");
    assert.equal(teamSlot.ownerName, "Sky Pirates");
    const inside = at(teamSlot, { x: 5, y: 6, z: 5 });
    assert.equal(blocked(alice, inside), false, "the owner builds");
    assert.equal(blocked(bob, inside), false, "a member builds");
    assert.equal(blocked(carl, inside), true, "a non-member cannot");
});

test("the label in front of a team plot reads 'Plots N #k' / 'Team: <name>', exactly once", () => {
    const list = labelsOf(mods, teamSlot);
    assert.equal(list.length, 1, "one label");
    assert.equal(list[0].nameTag, `§6§l${plots.plotName(teamSlot)}§r\n§fTeam: §aSky Pirates`);
    assert.match(plots.plotName(teamSlot), /^Plots \d+ #\d+$/);
    assert.equal(plots.plotAt(dim(), list[0].location), undefined, "a label never stands inside a space (it would be saved into it)");
    // A stray copy (a crash, a structure that captured one) is removed by the next sweep.
    const copy = dim().spawnEntity("sg:hologram", { ...list[0].location });
    copy.addTag("sgplotlbl");
    copy.addTag(`sgplotlbl:${teamSlot.id}`);
    settle(25);
    assert.equal(labelsOf(mods, teamSlot).length, 1, "never two labels for one space");
});

test("members mine and Claim All each other's gens while Share gens is on", () => {
    const aGen = genAt(mods, teamSlot, { x: 3, y: 5, z: 3 }, alice, { c: 10 });
    const bGen = genAt(mods, teamSlot, { x: 4, y: 5, z: 3 }, bob, { c: 5 });
    assert.equal(blocked(bob, aGen, false), false, "Bob may mine Alice's gen on the team plot");
    assert.equal(blocked(carl, aGen, false), true, "a stranger may not");

    mods.money.setMoney(bob, 0);
    bob.messages.length = 0;
    menu.doClaimAll(bob);
    const claimed = bob.messages.filter((m) => /Claimed/.test(m));
    assert.equal(claimed.length, 1, `one summary message, got: ${bob.messages.join(" | ")}`);
    assert.match(plain(claimed[0]), /Claimed 15 items from 2 gen\(s\) for/);
    assert.equal(mods.money.getMoney(bob), 30, "15 cobblestone at 2 each");
    assert.equal(genStorage.getGen(dim(), aGen).c ?? 0, 0);
    assert.equal(genStorage.getGen(dim(), bGen).c ?? 0, 0);
});

test("Share gens OFF: members keep to their own gens; only the owner may switch it", () => {
    const denied = claim.ownerOnly(bob);
    assert.match(plain(denied), /Only the team owner \(Alice\)/);
    keys.setRule(keys.plotKeyOf(alice.id), "shareGens", false);
    const aGen = at(teamSlot, { x: 3, y: 5, z: 3 });
    genStorage.getGen(dim(), aGen).c = 7;
    assert.equal(blocked(bob, aGen, false), true, "Bob may no longer mine Alice's gen");
    bob.messages.length = 0;
    menu.doClaimAll(bob);
    assert.ok(said(bob, /1 gen\(s\) here are not yours to claim/), bob.messages.join(" | "));
    assert.equal(genStorage.getGen(dim(), aGen).c, 7, "Alice's storage is untouched");
    keys.setRule(keys.plotKeyOf(alice.id), "shareGens", true);
});

test("the plot stays while one member is online, and is packed away when the last leaves", () => {
    dim().setBlockType(at(teamSlot, { x: 6, y: 6, z: 6 }), "minecraft:gold_block");
    teamSlot.dirty = true;
    leave(alice);
    settle(120);
    assert.equal(teamSlot.ownerId, keys.teamKey(team.id), "Bob is still online: the plot stays");
    assert.equal(teamSlot.pending, false);
    leave(bob);
    settle(160);
    assert.equal(teamSlot.ownerId, undefined, "the last member left: saved, cleared, space freed");
    assert.equal(typeAt(teamSlot, { x: 6, y: 6, z: 6 }), "minecraft:air");
    assert.equal(saves.hasSave(keys.teamKey(team.id)), true, "the build is in the team's save");
    assert.equal(labelsOf(mods, teamSlot)[0]?.nameTag, `§6§l${plots.plotName(teamSlot)}§r\n§7Free`, "the label says Free");

    rejoin(alice);
    rejoin(bob);
    teamSlot = placeAndGo(mods, alice);
    assert.equal(typeAt(teamSlot, { x: 6, y: 6, z: 6 }), "minecraft:gold_block", "the team build came back");
    assert.equal(genStorage.getGen(dim(), at(teamSlot, { x: 3, y: 5, z: 3 }))?.o, alice.id, "gens keep their owner");
});

test("joining a team puts a placed own plot away; leaving the team gives it back", async () => {
    const dan = join("Dan");
    const own = placeAndGo(mods, dan);
    assert.equal(own.ownerId, dan.id, "a solo plot is keyed by the player");
    dim().setBlockType(at(own, { x: 2, y: 6, z: 2 }), "minecraft:emerald_block");
    own.dirty = true;

    __harness.clearExceptions();
    const { __uiHarness } = await import("../mock/server-ui.js");
    __uiHarness.respond(dan, { selection: 1 });
    teams.inviteToTeam(alice, "Dan");
    await flush();
    assert.ok(teams.sameTeam(alice, dan));
    settle(90);
    assert.equal(own.ownerId, undefined, "Dan's own plot was saved and packed away");
    assert.equal(saves.hasSave(dan.id), true, "and it is kept, never deleted");
    assert.ok(said(dan, /put away while you are in Sky Pirates/), dan.messages.join(" | "));
    assert.equal(blocked(dan, at(teamSlot, { x: 5, y: 7, z: 5 })), false, "Dan builds on the team plot now");

    const left = teams.leaveTeam(dan);
    assert.ok(left.ok, left.error);
    assert.equal(blocked(dan, at(teamSlot, { x: 5, y: 7, z: 5 })), true, "leaving ends his rights at once");
    assert.equal(keys.plotKeyOf(dan.id), dan.id);
    const back = placeAndGo(mods, dan);
    assert.equal(typeAt(back, { x: 2, y: 6, z: 2 }), "minecraft:emerald_block", "his own plot is his again, build intact");
    leave(dan);
    settle(120);
});

test("a kick removes build rights at once", async () => {
    const eve = join("Eve");
    const { __uiHarness } = await import("../mock/server-ui.js");
    __uiHarness.respond(eve, { selection: 1 });
    teams.inviteToTeam(alice, "Eve");
    await flush();
    const inside = at(teamSlot, { x: 7, y: 7, z: 7 });
    assert.equal(blocked(eve, inside), false);
    const k = teams.kickMember(alice, "Eve");
    assert.ok(k.ok, k.error);
    assert.equal(blocked(eve, inside), true, "kicked: no building");
    assert.equal(blocked(eve, at(teamSlot, { x: 3, y: 5, z: 3 }), false), true, "and no mining the team's gens");
});

test("an owner change moves the owner-only rights", () => {
    assert.equal(claim.ownerOnly(alice), undefined);
    const r = teams.promoteOwner(alice, "Bob");
    assert.ok(r.ok, r.error);
    assert.equal(claim.ownerOnly(bob), undefined, "Bob may now do owner things");
    assert.match(plain(claim.ownerOnly(alice)), /Only the team owner \(Bob\)/);
    assert.equal(saves.manifestOf(keys.plotKeyOf(bob.id)).team.ownerId, bob.id, "the disband heir follows");
    teams.promoteOwner(bob, "Alice");
});

test("disband: the last owner without a plot of their own gets the team build", () => {
    const key = keys.plotKeyOf(alice.id);
    dim().setBlockType(at(teamSlot, { x: 9, y: 6, z: 9 }), "minecraft:diamond_block");
    const d = teams.disbandTeam(alice);
    assert.ok(d.ok, d.error);
    settle(5);
    assert.equal(teamSlot.ownerId, alice.id, "the placed team plot is Alice's now - same space, same build");
    assert.equal(saves.manifestOf(key), undefined, "no team record is left behind");
    assert.ok(saves.manifestOf(alice.id)?.gen > 0, "the save moved with it (same structures, new key)");
    assert.equal(typeAt(teamSlot, { x: 9, y: 6, z: 9 }), "minecraft:diamond_block");
    assert.equal(blocked(bob, at(teamSlot, { x: 5, y: 8, z: 5 })), true, "Bob is no longer a member");
    settle(25);
    assert.equal(labelsOf(mods, teamSlot)[0]?.nameTag, `§6§l${plots.plotName(teamSlot)}§r\n§fAlice`, "the label follows");
});

test("disband when the owner already has a plot: kept as an extra saved plot, swappable", async () => {
    // Bob owns a plot of his own, then leads a team with a build of its own.
    const own = placeAndGo(mods, bob);
    dim().setBlockType(at(own, { x: 1, y: 6, z: 1 }), "minecraft:lapis_block");
    own.dirty = true;
    const t2 = await makeTeam(mods, bob, "Moon Crew", [carl]);
    settle(90);
    assert.equal(own.ownerId, undefined, "Bob's own plot was put away");
    const t2slot = placeAndGo(mods, carl);
    dim().setBlockType(at(t2slot, { x: 2, y: 6, z: 2 }), "minecraft:redstone_block");
    t2slot.dirty = true;
    const gen = genAt(mods, t2slot, { x: 5, y: 5, z: 5 }, carl);

    assert.ok(teams.disbandTeam(bob).ok);
    settle(160);
    const xkey = `xtra:${t2.id}`;
    assert.equal(t2slot.ownerId, undefined, "nobody uses an extra plot: it is saved and packed away");
    assert.ok(saves.manifestOf(xkey)?.gen > 0, "kept, not lost");
    assert.equal(saves.manifestOf(xkey).heir, bob.id);
    assert.equal(genStorage.getGen(dim(), gen), undefined, "its gen is parked in it");
    assert.equal(saves.parkedGensOf(carl.id), 1, "and still counts for Carl");
    assert.ok(saves.hasSave(bob.id), "Bob's own plot is untouched");

    const swap = mods.teamsync.swapExtra(bob, xkey);
    assert.ok(swap.ok, swap.error);
    const now = placeAndGo(mods, bob);
    assert.equal(typeAt(now, { x: 2, y: 6, z: 2 }), "minecraft:redstone_block", "the old team build is Bob's plot now");
    assert.ok(saves.manifestOf(xkey)?.gen > 0, "and his previous plot is kept in its place");
    assert.equal(saves.manifestOf(xkey).heir, bob.id);
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(eggsIn(alice), 0, "nothing in this file hands out eggs");
});

await run();
