// /reset, part B: the plots, gens, WorldEdit, inventory and spawn parts (plots/reset.js,
// gens/reset.js, we/reset.js, world/reset_player.js). Run from ROOT:
//   node harness/runall.mjs scenario.reset_b
//
// Covered: an ONLINE reset (their solo plot's saves and structures go, the placed space is wiped to
// air and freed, their gens everywhere - inside the plot, outside, on a friend's placed plot - lose
// record and block, except that a gen on a KEPT plot - a friend's, their team's - stays and becomes
// that plot owner's; a friend's gen on their plot comes back to the friend as an egg, gen trust and
// plot trust go both ways, inventory / armour / ender chest / XP / effects are cleared, they end at
// spawn); an OFFLINE reset (world data at once, what lives on the player at the next join; a gen in
// an unloaded chunk loses its record at once and its block when the chunk loads; their gen parked in
// a friend's packed-away plot becomes the friend's; eggs still owed to them are dropped); a placed
// plot whose chunks are not loaded (freed at once, cleared once they load); a solo team disbanded
// while a job runs on its plot (the plot reaches them later and is still wiped); and another
// player's plots, gens and trust are left alone throughout.
// NOT covered: the dead-block list for a parked gen on a plot that is NOT kept (their own plot with
// the Plots part unticked).
// NOT covered: the other agent's parts (team, rank...) - scenario.reset_a covers those.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, world, __harness } from "../mock/server.js";
import { at, eggsIn, genAt, join, leave, makeTeam, rejoin, settle } from "./plotlib.mjs";

await import("../../BP/scripts/main.js");
const { resetPlayer, pendingReset } = await import("../../BP/scripts/core/reset.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");
const { setSpawn } = await import("../../BP/scripts/world/warps.js");
const { getRegion } = await import("../../BP/scripts/world/regions.js");
const plots = await import("../../BP/scripts/plots/plots.js");
const claim = await import("../../BP/scripts/plots/claim.js");
const saves = await import("../../BP/scripts/plots/saves.js");
const grid = await import("../../BP/scripts/plots/grid.js");
const plotEggs = await import("../../BP/scripts/plots/eggs.js");
const genStorage = await import("../../BP/scripts/gens/storage.js");
const genRegistry = await import("../../BP/scripts/gens/registry.js");
const genReset = await import("../../BP/scripts/gens/reset.js");
const keys = await import("../../BP/scripts/plots/keys.js");
const jobs = await import("../../BP/scripts/plots/jobs.js");
const teamsync = await import("../../BP/scripts/plots/teamsync.js");
const plotReset = await import("../../BP/scripts/plots/reset.js");
const teams = await import("../../BP/scripts/social/teams.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const MINE = ["plots", "gens", "worldedit", "inventory", "spawn"];
const mods = { genRegistry, genStorage };
const dim = __harness.dimension();
setSpawn(dim.id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
plots.setCfg("size", { x: 20, y: 15, z: 20 }); // written for a 20-wide plot (the default is 6)
for (let i = 0; i < 6; i++) assert.ok(grid.createSpaceAt(dim, { x: 2000 + i * 128, y: 64, z: 2000 }, 0).ok);

const alice = join("Alice"); // reset while online
const bob = join("Bob"); // never reset: everything of his must survive
const carl = join("Carl"); // reset while offline
const dave = join("Dave"); // a friend whose packed-away plot holds one of Carl's gens
const erin = join("Erin"); // reset while her plot's chunks are not loaded

// --- helpers ------------------------------------------------------------------------------------

function placeAndGo(player) {
    const res = claim.tpToPlot(player);
    assert.ok(res.ok, res.error);
    settle(90);
    const slot = plots.slotOf(keys.plotKeyOf(player.id));
    assert.ok(slot, `${player.name}'s plot should be placed`);
    return slot;
}
function saveNow(player) {
    const res = claim.requestSaveNow(player);
    assert.ok(res.ok, res.error);
    settle(20);
}
function genOutside(player, pos) {
    dim.setBlockType(pos, genRegistry.getGenType("cobblestone").block);
    genStorage.setGen(dim, pos, { t: "cobblestone", o: player.id, n: player.name });
    return pos;
}
const typeAt = (pos) => dim.getBlock(pos)?.typeId;
const plotStructures = (sid) => world.structureManager.getWorldStructureIds().filter((id) => id.startsWith(`sgplot:${sid}_`));
const inv = (p) => p.getComponent("minecraft:inventory").container;
const ender = (p) => p.getComponent("minecraft:ender_inventory").container;
const items = (c) => {
    const out = [];
    for (let i = 0; i < c.size; i++) if (c.getItem(i)) out.push(c.getItem(i).typeId);
    return out;
};
function spyEffects(p) {
    const store = new Map();
    p.addEffect = (t, duration, opts) => {
        store.set(t, { typeId: t, duration, amplifier: opts?.amplifier ?? 0 });
        return store.get(t);
    };
    p.getEffect = (t) => store.get(t);
    p.getEffects = () => [...store.values()];
    p.removeEffect = (t) => store.delete(t);
    return store;
}
function fillPockets(p) {
    inv(p).setItem(0, new ItemStack("minecraft:dirt", 32));
    inv(p).setItem(1, new ItemStack("sg:menu", 1));
    inv(p).setItem(8, new ItemStack("minecraft:diamond_sword", 1));
    p.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Head, new ItemStack("minecraft:iron_helmet", 1));
    p.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Offhand, new ItemStack("minecraft:shield", 1));
    ender(p).setItem(3, new ItemStack("minecraft:diamond", 5));
    p.addLevels(12);
    const effects = spyEffects(p);
    p.addEffect("speed", 600, { amplifier: 1 });
    p.addEffect("haste", 600, { amplifier: 0 });
    return effects;
}
function assertEmptyPockets(p, effects) {
    assert.deepEqual(items(inv(p)), ["sg:menu"], "only the menu item (handed out once per player) stays");
    const worn = p.getComponent("minecraft:equippable");
    assert.equal(worn.getEquipment(EquipmentSlot.Head), undefined, "armour gone");
    assert.equal(worn.getEquipment(EquipmentSlot.Offhand), undefined, "offhand gone");
    assert.deepEqual(items(ender(p)), [], "ender chest empty");
    assert.equal(p.level, 0, "XP levels back to 0");
    assert.equal(effects.size, 0, "every effect removed");
}
function chunksOf(slot) {
    const out = [];
    for (let cx = Math.floor(slot.min.x / 16); cx <= Math.floor(slot.max.x / 16); cx++) {
        for (let cz = Math.floor(slot.min.z / 16); cz <= Math.floor(slot.max.z / 16); cz++) out.push([cx, cz]);
    }
    return out;
}

// --- the world everybody shares -----------------------------------------------------------------

const slotB = placeAndGo(bob);
const bGenOut = genOutside(bob, { x: 504, y: 70, z: 500 });
const bGenInB = genAt(mods, slotB, { x: 5, y: 5, z: 5 }, bob);
genStorage.addTrust(bob.id, carl.id, "Carl"); // Bob trusts Carl: nothing to do with Alice
saveNow(bob);

test("online: plot saves and structures go, the space is wiped and freed, every gen of theirs goes", () => {
    const slotA = placeAndGo(alice);
    const aGenIn = genAt(mods, slotA, { x: 3, y: 5, z: 3 }, alice);
    const bGenInA = genAt(mods, slotA, { x: 4, y: 5, z: 3 }, bob); // a friend's gen on Alice's plot
    const planks = at(slotA, { x: 6, y: 5, z: 6 });
    dim.setBlockType(planks, "minecraft:oak_planks");
    const aGenOut = genOutside(alice, { x: 500, y: 70, z: 500 });
    const aGenOnB = genAt(mods, slotB, { x: 3, y: 5, z: 3 }, alice); // on Bob's placed plot
    assert.ok(claim.trustPlayer(bob, alice).ok);
    assert.ok(claim.trustPlayer(alice, bob).ok);
    genStorage.addTrust(alice.id, bob.id, "Bob");
    genStorage.addTrust(bob.id, alice.id, "Alice");
    saveNow(alice);
    const sid = saves.manifestOf(alice.id).sid;
    assert.ok(plotStructures(sid).length > 0, "the plot is saved");
    const effects = fillPockets(alice);
    const bobEggsBefore = eggsIn(bob);

    const out = resetPlayer({ id: alice.id, name: "Alice", player: alice }, MINE);
    assert.deepEqual(out.failed, []);
    assert.deepEqual(out.pendingParts, [], "online: nothing waits");
    settle(60); // the wipe job

    assert.equal(saves.manifestOf(alice.id), undefined, "manifest gone");
    assert.deepEqual(plotStructures(sid), [], "every sgplot: structure of theirs gone");
    assert.equal(plots.slotOf(alice.id), undefined);
    assert.equal(slotA.ownerId, undefined, "the space is free again");
    assert.equal(slotA.clean, true);
    assert.deepEqual(getRegion(slotA.region).owners, [], "nobody builds in the free space");
    for (const pos of [aGenIn, bGenInA, planks]) assert.equal(typeAt(pos), "minecraft:air", "the space is empty");
    assert.deepEqual(genStorage.gensOf(alice.id), [], "no gen records of theirs anywhere");
    assert.equal(genRegistry.countGens(alice.id), 0);
    assert.equal(typeAt(aGenOut), "minecraft:air", "their gen outside plots is gone");
    assert.equal(genStorage.getGen(dim, aGenOnB)?.o, bob.id, "their gen on Bob's kept plot is Bob's now");
    assert.equal(genStorage.getGen(dim, bGenInA), undefined, "Bob's gen on Alice's plot left with it...");
    assert.equal(eggsIn(bob), bobEggsBefore + 1, "...and came back to Bob as an egg");
    assert.deepEqual(genStorage.getTrust(alice.id), [], "who they trusted");
    assert.equal(genStorage.isTrusted(bob.id, alice.id), false, "who trusted them");
    assert.ok(!slotB.trusted.some((t) => t.id === alice.id), "off Bob's plot trust list");
    assert.ok(!getRegion(slotB.region).owners.includes(alice.id), "no build rights on Bob's plot");
    assert.ok(!saves.manifestOf(bob.id).trusted.some((t) => t.id === alice.id), "off Bob's saved trust list");
    assertEmptyPockets(alice, effects);
    assert.deepEqual({ x: alice.location.x, y: alice.location.y, z: alice.location.z }, { x: 0, y: 65, z: 0 }, "at spawn");
    assert.equal(pendingReset(alice.id), undefined);
});

test("Bob's plot, gens and trust were not touched", () => {
    assert.equal(plots.slotOf(bob.id)?.id, slotB.id);
    assert.ok(saves.hasSave(bob.id));
    assert.equal(genStorage.getGen(dim, bGenOut)?.o, bob.id);
    assert.equal(genStorage.getGen(dim, bGenInB)?.o, bob.id);
    // The regrow sweep swaps a plain block to the gen block; either one is Bob's gen still standing.
    assert.ok(genRegistry.isGenBlockOf(genRegistry.getGenType("cobblestone"), typeAt(bGenOut)), "Bob's gen block still stands");
    assert.ok(genStorage.isTrusted(bob.id, carl.id));
    assert.ok(slotB.trusted.length === 0 || slotB.trusted.every((t) => t.id !== alice.id));
});

test("offline: world data at once, what they carry at the next join; out-of-reach and parked gens", () => {
    const slotC = placeAndGo(carl);
    genAt(mods, slotC, { x: 2, y: 5, z: 2 }, carl);
    saveNow(carl);
    const sid = saves.manifestOf(carl.id).sid;
    // A gen far away whose chunk is not loaded when the reset happens.
    const far = genOutside(carl, { x: -3000, y: 70, z: -3000 });
    // Carl's gen on Dave's plot, parked when Dave leaves and his plot is packed away.
    const slotD = placeAndGo(dave);
    const offC = { x: 7, y: 5, z: 7 };
    const offD = { x: 8, y: 5, z: 7 };
    genAt(mods, slotD, offC, carl);
    genAt(mods, slotD, offD, dave);
    const effects = fillPockets(carl);
    leave(carl);
    leave(dave);
    settle(100); // both plots are saved and packed away
    assert.equal(plots.slotOf(carl.id), undefined);
    assert.equal(plots.slotOf(dave.id), undefined);
    assert.equal(saves.parkedGensOf(carl.id), 2, "one in his own save, one in Dave's");
    plotEggs.oweEggs([{ t: "cobblestone", o: carl.id, n: "Carl" }]);
    assert.equal(plotEggs.owedEggs(carl.id), 1);
    __harness.markUnloaded(dim.id, Math.floor(far.x / 16), Math.floor(far.z / 16));

    const out = resetPlayer({ id: carl.id, name: "Carl" }, MINE);
    assert.deepEqual(out.failed, []);
    assert.deepEqual([...out.pendingParts].sort(), ["Inventory, armour & ender chest", "Teleport to spawn", "WorldEdit (undo history, clipboard, selection, brush)"].sort());

    // World data: at once.
    assert.equal(saves.manifestOf(carl.id), undefined);
    assert.deepEqual(plotStructures(sid), []);
    assert.deepEqual(genStorage.gensOf(carl.id), []);
    assert.equal(saves.parkedGensOf(carl.id), 0, "no parked gens left anywhere");
    assert.equal(genStorage.getGen(dim, far), undefined, "the far gen's record is gone at once");
    assert.ok(genReset.pendingGenBlocks().length > 0, "its block waits for the chunk");
    assert.equal(plotEggs.owedEggs(carl.id), 0, "owed eggs dropped");
    const dm = saves.manifestOf(dave.id);
    assert.deepEqual(dm.gens.map((g) => g.r.o), [dave.id, dave.id], "Carl's gen parked on Dave's plot is Dave's now");
    assert.ok(!(dm.dead ?? []).length, "nothing to clear on a kept plot");
    assert.equal(items(inv(carl)).length, 3, "offline: the pockets wait for the next join");

    // The chunk loads: the block goes, and the sweep never regrows it.
    __harness.markLoaded(dim.id, Math.floor(far.x / 16), Math.floor(far.z / 16));
    settle(120);
    assert.equal(typeAt(far), "minecraft:air");
    assert.deepEqual(genReset.pendingGenBlocks(), []);
    settle(100);
    assert.equal(typeAt(far), "minecraft:air", "never regrown");

    // Next join: what lives on the player.
    rejoin(carl);
    assertEmptyPockets(carl, effects);
    assert.equal(pendingReset(carl.id), undefined);
    assert.deepEqual({ x: carl.location.x, y: carl.location.y, z: carl.location.z }, { x: 0, y: 65, z: 0 }, "at spawn");

    // Dave places his plot again: both gens are back, and both are his.
    rejoin(dave);
    const again = placeAndGo(dave);
    assert.equal(genStorage.getGen(dim, at(again, offD))?.o, dave.id);
    assert.equal(genStorage.getGen(dim, at(again, offC))?.o, dave.id, "the gen Carl placed stays, as Dave's");
    assert.equal(genRegistry.countGens(carl.id), 0);
});

test("a placed plot whose chunks are not loaded is freed at once and cleared when they load", () => {
    const slotE = placeAndGo(erin);
    const eGen = genAt(mods, slotE, { x: 2, y: 5, z: 2 }, erin);
    const wall = at(slotE, { x: 9, y: 5, z: 9 });
    dim.setBlockType(wall, "minecraft:stone");
    saveNow(erin);
    erin.location = { x: 0, y: 65, z: 0 };
    for (const [cx, cz] of chunksOf(slotE)) __harness.markUnloaded(dim.id, cx, cz);

    const out = resetPlayer({ id: erin.id, name: "Erin", player: erin }, ["plots", "gens"]);
    assert.deepEqual(out.failed, []);
    assert.equal(slotE.ownerId, undefined, "freed at once");
    assert.equal(slotE.resetWipe, true);
    assert.equal(saves.manifestOf(erin.id), undefined);
    assert.equal(genStorage.getGen(dim, eGen), undefined, "no orphan gen record left in the space");

    settle(120);
    assert.equal(slotE.resetWipe, true, "still waiting while the chunks are away");
    for (const [cx, cz] of chunksOf(slotE)) __harness.markLoaded(dim.id, cx, cz);
    settle(150);
    assert.equal(slotE.resetWipe, undefined);
    assert.equal(slotE.clean, true);
    assert.equal(typeAt(eGen), "minecraft:air");
    assert.equal(typeAt(wall), "minecraft:air");
});

test("a disbanded team plot that is handed to them LATER (a job was running) is still wiped", () => {
    const frank = join("Frank");
    assert.ok(teams.createTeam(frank, "Solo Crew").ok);
    const key = keys.plotKeyOf(frank.id);
    assert.ok(keys.isTeamKey(key));
    const slot = placeAndGo(frank);
    const fGen = genAt(mods, slot, { x: 2, y: 5, z: 2 }, frank);
    saveNow(frank);
    assert.ok(claim.requestSaveNow(frank).ok, "a job is running on the team plot...");
    assert.ok(teams.leaveTeam(frank).disbanded, "...when the team part disbands his solo team");
    assert.ok(saves.manifestOf(key) && plots.slotOf(key), "teamsync.js waits: the plot is not handed over yet");

    const out = resetPlayer({ id: frank.id, name: "Frank", player: frank }, ["plots", "gens"]);
    assert.deepEqual(out.failed, []);
    assert.equal(saves.manifestOf(key).wipeFor, frank.id, "marked: it is on its way to him");
    for (let i = 0; i < 40 && jobs.isBusy(slot.id); i++) __harness.runTicks(1);
    assert.ok(plotReset.pendingPlotResets().includes(key), "the wipe still waits (the harness ticks deterministically)");
    // teamsync.js gets there first: the plot lands on Frank as his own plot, mark and all.
    teamsync.resolveOrphans();
    assert.equal(plots.slotOf(frank.id)?.id, slot.id, "the plot came back to him...");
    assert.equal(saves.manifestOf(frank.id)?.wipeFor, frank.id, "...still marked");
    settle(250);
    for (const k of [key, frank.id]) {
        assert.equal(saves.manifestOf(k), undefined, `no save left under ${k}`);
        assert.equal(plots.slotOf(k), undefined);
    }
    assert.ok(!saves.allManifests().some((m) => m.wipeFor || m.heir === frank.id), "nothing kept for him");
    assert.equal(slot.ownerId, undefined, "the space is free");
    assert.equal(typeAt(fGen), "minecraft:air");
    assert.deepEqual(genStorage.gensOf(frank.id), []);
    assert.deepEqual(plotReset.pendingPlotResets(), []);
});

test("gens they placed on a KEPT plot stay and now belong to that plot's owner", async () => {
    const gina = join("Gina");
    const hank = join("Hank");
    await makeTeam({ teams }, gina, "Keepers", [hank]);
    const teamSlot = placeAndGo(gina);
    const onTeam = genAt(mods, teamSlot, { x: 3, y: 5, z: 3 }, hank);
    const bobSlot = plots.slotOf(bob.id);
    const onBob = genAt(mods, bobSlot, { x: 6, y: 5, z: 6 }, hank);
    const outside = genOutside(hank, { x: 520, y: 70, z: 500 });
    // Dave's plot is packed away with one of Hank's gens parked in it.
    const daveSlot = plots.slotOf(dave.id);
    const parkedOff = { x: 11, y: 5, z: 11 };
    genAt(mods, daveSlot, parkedOff, hank);
    leave(dave);
    settle(100);
    assert.equal(plots.slotOf(dave.id), undefined);
    const ginaBefore = genStorage.countOf(gina.id);

    const out = resetPlayer({ id: hank.id, name: "Hank", player: hank }, ["plots", "gens"]);
    assert.deepEqual(out.failed, []);
    assert.equal(genStorage.getGen(dim, onTeam)?.o, gina.id, "on the team plot: now the team owner's");
    assert.equal(genStorage.getGen(dim, onTeam)?.n, "Gina");
    assert.equal(genStorage.getGen(dim, onBob)?.o, bob.id, "on Bob's plot: now Bob's");
    assert.notEqual(typeAt(onTeam), "minecraft:air", "still standing");
    assert.notEqual(typeAt(onBob), "minecraft:air", "still standing");
    assert.equal(genStorage.countOf(gina.id), ginaBefore + 1);
    assert.equal(genStorage.getGen(dim, outside), undefined, "outside any plot: deleted");
    assert.equal(typeAt(outside), "minecraft:air");
    // A full-cell save keeps gens relative to the cell's corner (plots/saves_gens.js).
    const cellOff = { x: daveSlot.min.x - daveSlot.cell.x + parkedOff.x, z: daveSlot.min.z - daveSlot.cell.z + parkedOff.z };
    const parked = saves.manifestOf(dave.id).gens.find((g) => g.p.x === cellOff.x && g.p.z === cellOff.z);
    assert.equal(parked?.r.o, dave.id, "parked on Dave's plot: now Dave's");
    assert.ok(!(saves.manifestOf(dave.id).dead ?? []).length, "nothing to clear there");
    assert.equal(genRegistry.countGens(hank.id), 0, "Hank owns no gen anywhere");
    assert.ok(plots.slotOf(keys.plotKeyOf(gina.id)), "the team keeps its plot");
});

test("Bob is still untouched after every reset", () => {
    assert.equal(plots.slotOf(bob.id)?.id, slotB.id);
    assert.equal(genStorage.getGen(dim, bGenOut)?.o, bob.id);
    assert.equal(genStorage.getGen(dim, bGenInB)?.o, bob.id);
    assert.ok(genStorage.isTrusted(bob.id, carl.id) === false, "Carl was reset: Bob's trust in him went too");
});

await run();
