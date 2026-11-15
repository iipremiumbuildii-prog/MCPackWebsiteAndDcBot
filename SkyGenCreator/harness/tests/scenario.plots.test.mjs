// Scenario tests for plots/ (PORTABLE plots). SKIPs cleanly if the module is missing. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plots.test.mjs
//
// Covered: Admin > Plots placing spaces (outline preview -> confirm -> place, overlap refusal,
// Zone Wand area fill with its confirm, a non-admin refused),
// the 64x64 cell geometry (build area 20 wide, groundY-6 to the build limit; a 64 pitch), the
// starter template fallback (no unclaimed state saved), first-load pricing, moving a plot
// between spaces (relative blocks, gens, trust), autosave only when dirty, leaving the game
// (save -> clear -> free), a leave while the chunks are unloaded and a ticking area cannot bring
// them in (pending, nothing cleared - scenario.plotforce covers the ticking area itself), a
// simulated restart over the same world state, generation overwrite, the bystander teleport and
// busy refusals.
// NOT covered (time-boxed out of this pass): the GUI flows themselves (every menu/modal path),
// the particle preview drawing, the teleport warm-up, entity save/restore (the mock models it,
// but no test drives a real mob through a move), and autoLoadOnJoin.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const PLOTS_INDEX = fileURLToPath(new URL("../../BP/scripts/plots/index.js", import.meta.url));

if (!existsSync(PLOTS_INDEX)) {
    test("SKIP plots (no BP/scripts/plots/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    await import("../../BP/scripts/world/index.js"); // protect.js turns region flags into cancels
    const { setSpawn } = await import("../../BP/scripts/world/warps.js");
    await import("../../BP/scripts/plots/index.js");
    const plots = await import("../../BP/scripts/plots/plots.js");
    const claim = await import("../../BP/scripts/plots/claim.js");
    const admin = await import("../../BP/scripts/plots/admin.js");
    const saves = await import("../../BP/scripts/plots/saves.js");
    const jobs = await import("../../BP/scripts/plots/jobs.js");
    const grid = await import("../../BP/scripts/plots/grid.js");
    const genStorage = await import("../../BP/scripts/gens/storage.js");
    const genRegistry = await import("../../BP/scripts/gens/registry.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("plots").init();
    plots.setCfg("size", { x: 20, y: 15, z: 20 }); // written for a 20-wide plot (the default is 6)

    const dim = __harness.dimension();
    const boss = __harness.addPlayer({ name: "PlotBoss", op: true, location: { x: 0, y: 65, z: 0 } });
    const stranger = __harness.addPlayer({ name: "Stranger", op: false, location: { x: 0, y: 65, z: 0 } });
    setSpawn(dim.id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });

    // --- helpers ------------------------------------------------------------------------------

    function hold(player, id) {
        player.getComponent("minecraft:inventory").container.setItem(0, new ItemStack(id, 1));
        player.selectedSlotIndex = 0;
    }
    function standAt(player, pos) {
        player.location = { x: pos.x + 0.5, y: pos.y + 1, z: pos.z + 0.5 }; // on top of the block at pos
    }
    async function flush() {
        for (let i = 0; i < 30; i++) await Promise.resolve();
    }
    const PLACE = "§l§aPlace a space here§r\n§8centred where you stand";
    // Zone Wand corners: left-click (break) one block, right-click the other.
    function zoneCorners(player, a, b) {
        hold(player, "sg:zone_wand");
        __harness.runTicks(10);
        dim.setBlockType(a, "minecraft:stone");
        __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(a), dimension: dim, itemStack: new ItemStack("sg:zone_wand", 1) });
        __harness.runTicks(1);
        dim.setBlockType(b, "minecraft:stone");
        __harness.fireBefore("playerInteractWithBlock", { player, block: dim.getBlock(b), blockFace: "Up", faceLocation: b, itemStack: new ItemStack("sg:zone_wand", 1), isFirstEvent: true });
        __harness.runTicks(1);
    }
    // Real break attempt through the shared before-event chain: true = protection cancelled it.
    function blocked(player, pos) {
        dim.setBlockType(pos, "minecraft:stone");
        const ev = __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(pos), dimension: dim });
        return ev.cancel === true;
    }
    function at(slot, off) {
        return { x: slot.min.x + off.x, y: slot.min.y + off.y, z: slot.min.z + off.z };
    }
    function typeAt(slot, off) {
        return dim.getBlock(at(slot, off))?.typeId;
    }
    function settle(ticks = 40) {
        __harness.runTicks(ticks);
    }
    function leave(player) {
        __harness.fireBefore("playerLeave", { player });
        __harness.fireAfter("playerLeave", { playerId: player.id, playerName: player.name });
        __harness.removePlayer(player);
    }
    function join(name) {
        const p = __harness.addPlayer({ name, op: false, location: { x: 0, y: 65, z: 0 } });
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        __harness.runTicks(2);
        return p;
    }
    function saveStructureIds(sid) {
        return __harness.structureIds().filter((id) => id.startsWith(`sgplot:${sid}_g`));
    }
    function chunksOf(slot) {
        const out = [];
        for (let x = slot.min.x; x <= slot.max.x + 15; x += 16) {
            for (let z = slot.min.z; z <= slot.max.z + 15; z += 16) {
                out.push([Math.floor(x / 16), Math.floor(z / 16)]);
            }
        }
        return out;
    }

    // --- the wand -----------------------------------------------------------------------------

    test("Place a plot space here: an outline preview, then 'Place it?', then the space", async () => {
        const before = plots.listPlots().length;
        standAt(boss, { x: 540, y: 64, z: 500 });
        __uiHarness.pick(boss, PLACE);
        await admin.openPlotsAdmin(boss, () => undefined);
        __harness.runTicks(100);
        assert.equal(plots.listPlots().length, before, "nothing is placed while the outline is showing");
        assert.match(String(boss.hud.actionBar), /preview/i, "the action bar counts down to the confirm");
        assert.equal(__uiHarness.hasUnansweredForm(), false, "no form yet - the admin is looking at the outline");

        __uiHarness.respond(boss, { selection: 1 }); // "Place it"
        __uiHarness.respond(boss, { canceled: true }); // the admin menu opens again
        __harness.runTicks(110);
        await flush();
        assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
        const all = plots.listPlots();
        assert.equal(all.length, before + 1, "exactly one space after the confirm");
        const slot = all[all.length - 1];
        // A 64x64 cell centred on the admin, the block under their feet is ground level; the build
        // area is 20 wide in its middle, from 6 under the ground to the build limit.
        const top = dim.heightRange.max - 1;
        assert.deepEqual(slot.cell, { x: 508, z: 468 });
        assert.equal(slot.groundY, 64);
        assert.deepEqual(slot.min, { x: 530, y: 58, z: 490 });
        assert.deepEqual(slot.max, { x: 549, y: top, z: 509 });
        assert.deepEqual(plots.sizeOfSlot(slot), { x: 20, y: top - 57, z: 20 });

        // "Cancel" places nothing.
        standAt(boss, { x: 900, y: 64, z: 900 });
        __uiHarness.pick(boss, PLACE);
        await admin.openPlotsAdmin(boss, () => undefined);
        __uiHarness.respond(boss, { selection: 0 });
        __uiHarness.respond(boss, { canceled: true });
        __harness.runTicks(210);
        await flush();
        assert.equal(plots.listPlots().length, before + 1, "cancelled: nothing placed");
    });

    test("a space that would overlap an existing one is refused at once, and says which", async () => {
        const before = plots.listPlots().length;
        boss.messages.length = 0;
        // Outside the space itself, but the box it would create reaches into it.
        standAt(boss, { x: 525, y: 64, z: 500 });
        __uiHarness.pick(boss, PLACE);
        __uiHarness.respond(boss, { canceled: true }); // the admin menu again, straight away
        await admin.openPlotsAdmin(boss, () => undefined);
        __harness.runTicks(220);
        await flush();
        assert.equal(plots.listPlots().length, before, "nothing may be created");
        assert.ok(
            boss.messages.some((m) => /overlap/i.test(m) && /Plots \d+ #\d+/.test(m)), // spaces are named "Plots <field> #<n>"
            `expected an overlap refusal naming the space, got: ${boss.messages.at(-1)}`,
        );
        assert.equal(__uiHarness.hasUnansweredForm(), false, "no preview, no confirm");
    });

    test("a non-admin cannot place spaces: the admin command is refused", () => {
        const before = plots.listPlots().length;
        const res = __harness.runCommand(stranger, "plotadmin create");
        assert.match(String(res.message), /permission/i);
        __harness.runTicks(220);
        assert.equal(plots.listPlots().length, before);
        stranger.messages.length = 0;
        __harness.runCommand(stranger, "plot admin");
        __harness.runTicks(1);
        assert.ok(stranger.messages.some((m) => /Only admins/.test(m)), stranger.messages.join(" | "));
    });

    test("a Zone Wand area + /plotadmin grid: a confirm says how many fit, then the fixed size", async () => {
        const before = plots.listPlots().length;
        zoneCorners(boss, { x: 600, y: 64, z: 600 }, { x: 727, y: 70, z: 727 }); // ground = the lower corner
        const area = grid.areaPlan({ x: 600, y: 64, z: 600 }, { x: 727, y: 64, z: 727 }, 4);
        assert.equal(area.ok, true, area.error);
        assert.equal(area.count, 4, "128x128 at a 64-block pitch fits 2x2 cells");
        assert.equal(grid.areaPlan({ x: 0, y: 64, z: 0 }, { x: 62, y: 64, z: 62 }).ok, false, "63x63 is too small for one cell");

        const seen = __uiHarness.discover(boss);
        __harness.runCommand(boss, "plotadmin grid 4");
        __harness.runTicks(1);
        const declared = await seen;
        assert.match(String(declared.body).replace(/§./g, ""), /^4 plot space\(s\) fit, one 64x64 cell each with a 20x20 build area \(2 x 2\)/);
        assert.equal(plots.listPlots().length, before, "the confirm was cancelled: nothing placed");

        __uiHarness.respond(boss, { selection: 1 }); // "Place them"
        __harness.runCommand(boss, "plotadmin grid 4");
        __harness.runTicks(1);
        await flush();
        const made = plots.listPlots().slice(before);
        assert.equal(made.length, 4, `expected 4 new spaces, got ${made.length}`);
        assert.deepEqual(made[0].cell, { x: 600, z: 600 }, "the first cell starts at the area's corner");
        assert.deepEqual(made[0].min, { x: 622, y: 58, z: 622 }, "the build area is centred in it; ground is the lower corner's y, the area starts 6 below");
        assert.deepEqual(made[1].cell, { x: 664, z: 600 }, "the next cell is exactly 64 further: cells never overlap");
        assert.equal(plots.plotAt(dim, { x: 650, y: 64, z: 630 }), undefined, "the road around a build area belongs to nobody");
        assert.equal(__uiHarness.hasUnansweredForm(), false);
    });

    test("Fill an area from Admin > Plots: no Zone Wand box hands one over; with one, form then confirm", async () => {
        const FILL = "Fill an area with spaces\n§8your Zone Wand area";
        const { clearZoneSelection } = await import("../../BP/scripts/world/zonewand.js");
        const before = plots.listPlots().length;
        clearZoneSelection(boss);
        hold(boss, "minecraft:stone"); // no wand anywhere in the inventory
        boss.messages.length = 0;
        __uiHarness.pick(boss, FILL);
        __uiHarness.respond(boss, { canceled: true }); // the admin menu again
        await admin.openPlotsAdmin(boss, () => undefined);
        await flush();
        assert.ok(boss.messages.some((m) => /Zone Wand/.test(m) && /left-click/.test(m)), boss.messages.join(" | "));
        const inv = boss.getComponent("minecraft:inventory").container;
        let wands = 0;
        for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === "sg:zone_wand") wands++;
        assert.equal(wands, 1, "a Zone Wand was handed over");

        zoneCorners(boss, { x: 1200, y: 64, z: 1200 }, { x: 1263, y: 64, z: 1263 });
        __uiHarness.pick(boss, FILL);
        __uiHarness.respond(boss, { formValues: ["0"] }); // free (the pitch is always 64: no road field)
        __uiHarness.respond(boss, { selection: 0 }); // "Cancel" on "Fill this area?"
        __uiHarness.respond(boss, { canceled: true });
        await admin.openPlotsAdmin(boss, () => undefined);
        await flush();
        assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
        assert.ok(boss.messages.some((m) => /Nothing was placed/.test(m)), boss.messages.join(" | "));
        assert.equal(plots.listPlots().length, before, "cancelled at the confirm");
        clearZoneSelection(boss);
    });

    test("Spaces lists 'Space I'm standing in' first", async () => {
        const inside = plots.listPlots()[plots.listPlots().length - 1];
        standAt(boss, { x: inside.min.x + 3, y: inside.min.y + 4, z: inside.min.z + 3 });
        const seen = __uiHarness.discover(boss);
        await admin.openList(boss, () => undefined);
        const declared = await seen;
        // as drawn: the dark forms show §8 as §7 (core/ui.js darkText)
        assert.equal(declared.buttons[0].text, `§aSpace I'm standing in\n§7${plots.plotName(inside)}`);
        standAt(boss, { x: 0, y: 64, z: 0 });
    });

    test("the plot size cannot be changed once spaces exist", () => {
        const why = admin.sizeLocked();
        assert.ok(why, "the size must be locked");
        assert.match(why, /space/i, `the refusal must explain why, got: ${why}`);
    });

    // --- template, pricing, loading -------------------------------------------------------------

    let spaceA;
    let spaceB;
    let owner;

    test("a space becomes the starter template, and a first load charges the price once", () => {
        const all = plots.listPlots();
        const templateSpace = all[all.length - 1];
        // A recognisable starting state: a bedrock floor one layer up from the space's bottom.
        for (let x = templateSpace.min.x; x <= templateSpace.max.x; x++) {
            for (let z = templateSpace.min.z; z <= templateSpace.max.z; z++) {
                dim.setBlockType({ x, y: templateSpace.min.y + 4, z }, "minecraft:bedrock");
            }
        }
        const tpl = admin.setTemplateFrom(boss, templateSpace);
        assert.equal(tpl.ok, true, tpl.error);

        spaceA = all[all.length - 3];
        spaceB = all[all.length - 2];
        plots.setPlotPrice(spaceA, 500);
        plots.setPlotPrice(spaceB, 500);

        owner = __harness.addPlayer({ name: "PlotOwner", op: false, location: { x: 0, y: 65, z: 0 } });
        setMoney(owner, 1000);
        const res = claim.requestLoad(owner, spaceA);
        assert.equal(res.ok, true, res.error);
        assert.equal(getMoney(owner), 500, "the 500 price is taken when the plot is first placed");
        settle();
        assert.equal(spaceA.ownerId, owner.id, "the space is now held by the owner");
        assert.equal(typeAt(spaceA, { x: 3, y: 4, z: 3 }), "minecraft:bedrock", "a brand new plot starts from the template");
        assert.deepEqual(plots.getPlotsOf(owner.id).map((s) => s.id), [spaceA.id]);
        assert.equal(getModule("plots").hud(owner).plot, `#${spaceA.id}`);
    });

    test("a stranger cannot build in a loaded plot; a trusted player can", () => {
        const inside = at(spaceA, { x: 5, y: 6, z: 5 });
        assert.equal(blocked(stranger, inside), true, "a stranger may not build");
        assert.equal(blocked(owner, inside), false, "the owner may");
        const friend = __harness.addPlayer({ name: "Friend", op: false, location: { x: 0, y: 65, z: 0 } });
        assert.equal(blocked(friend, inside), true, "before trusting");
        const res = claim.trustPlayer(owner, friend);
        assert.equal(res.ok, true, res.error);
        assert.equal(blocked(friend, inside), false, "after trusting");
    });

    test("a plot moves to another space: blocks, gens, trust and home come with it", () => {
        // Something to recognise, plus a gen the owner placed on their plot.
        dim.setBlockType(at(spaceA, { x: 2, y: 5, z: 3 }), "minecraft:diamond_block");
        genStorage.setGen(dim, at(spaceA, { x: 4, y: 5, z: 6 }), { t: "cobblestone", o: owner.id, n: owner.name });
        owner.location = { x: at(spaceA, { x: 10, y: 5, z: 10 }).x + 0.5, y: spaceA.min.y + 5, z: at(spaceA, { x: 10, y: 5, z: 10 }).z + 0.5 };
        const setHome = claim.setPlotHome(owner);
        assert.equal(setHome.ok, true, setHome.error);
        assert.equal(genRegistry.countGens(owner.id), 1);

        const res = claim.requestLoad(owner, spaceB);
        assert.equal(res.ok, true, res.error);
        assert.equal(res.moving, true, "picking another free space while loaded is a move");
        settle(60);

        assert.equal(getMoney(owner), 500, "moving must not charge again");
        assert.equal(typeAt(spaceB, { x: 2, y: 5, z: 3 }), "minecraft:diamond_block", "the build lands at the same RELATIVE place");
        assert.equal(typeAt(spaceA, { x: 2, y: 5, z: 3 }), "minecraft:air", "the old space is emptied");
        assert.equal(typeAt(spaceA, { x: 3, y: 4, z: 3 }), "minecraft:bedrock", "and put back to the template");
        assert.equal(spaceA.ownerId, undefined, "the old space is free again");
        assert.equal(spaceB.ownerId, owner.id);
        assert.ok(genStorage.getGen(dim, at(spaceB, { x: 4, y: 5, z: 6 })), "the gen travelled to the new space");
        assert.equal(genStorage.getGen(dim, at(spaceA, { x: 4, y: 5, z: 6 })), undefined, "and is gone from the old one");
        assert.equal(genRegistry.countGens(owner.id), 1, "and still counts once");

        const friend = [...dim.getPlayers()].find((p) => p.name === "Friend");
        assert.equal(blocked(friend, at(spaceB, { x: 5, y: 6, z: 5 })), false, "trust survives the move");
        // relative to the CELL's corner (the build area sits 22 in from it at width 20)
        assert.deepEqual(saves.manifestOf(owner.id).home, { x: 32.5, y: 5, z: 32.5 }, "the home is stored relative to the plot's cell");
        assert.equal(saves.manifestOf(owner.id).fmt, "area", "a save of the build area only");
    });

    test("exactly one generation of structures exists after repeated saves", () => {
        const sid = saves.manifestOf(owner.id).sid;
        const before = saves.manifestOf(owner.id).gen;
        claim.requestSaveNow(owner);
        settle();
        claim.requestSaveNow(owner);
        settle();
        const m = saves.manifestOf(owner.id);
        assert.equal(m.gen, before + 2, "each save is a new generation");
        assert.deepEqual(saveStructureIds(sid), [`sgplot:${sid}_g${m.gen}_0`], "older generations are deleted once the manifest points at the new one");
    });

    test("autosave only runs when the plot is dirty", () => {
        const m = saves.manifestOf(owner.id);
        spaceB.dirty = false;
        spaceB.lastSave = 0; // long overdue
        const savedAt = m.savedAt;
        __harness.runTicks(120); // the autosave sweep runs every 100 ticks
        assert.equal(saves.manifestOf(owner.id).savedAt, savedAt, "a clean plot is not written again");

        // Not overdue while the flag is checked: which tick the 100-tick autosave lands on depends
        // on how many ticks the earlier tests ran, and an autosave in these 20 ticks clears it.
        spaceB.lastSave = Date.now();
        owner.location = { x: at(spaceB, { x: 5, y: 5, z: 5 }).x + 0.5, y: spaceB.min.y + 5, z: at(spaceB, { x: 5, y: 5, z: 5 }).z + 0.5 };
        __harness.runTicks(20); // the notice sweep sees a player inside and marks it dirty
        assert.equal(spaceB.dirty, true, "standing in an occupied space marks it dirty");
        spaceB.lastSave = 0;
        __harness.runTicks(140);
        assert.ok(saves.manifestOf(owner.id).savedAt > savedAt, "a dirty plot is autosaved");
    });

    test("a bystander standing in the space is teleported out before it is cleared", () => {
        const inside = at(spaceB, { x: 8, y: 5, z: 8 });
        stranger.location = { x: inside.x + 0.5, y: inside.y, z: inside.z + 0.5 };
        stranger.messages.length = 0;
        owner.location = { x: 0, y: 65, z: 0 };
        const res = claim.requestUnload(owner);
        assert.equal(res.ok, true, res.error);
        settle(60);
        assert.equal(spaceB.ownerId, undefined, "the space is free after the unload");
        assert.ok(
            Math.abs(stranger.location.x - 0) < 1 && Math.abs(stranger.location.z - 0) < 1,
            `the bystander should be at spawn, was at ${JSON.stringify(stranger.location)}`,
        );
        assert.ok(stranger.messages.some((m) => /cleared/i.test(m)), "and should be told why");
        assert.equal(typeAt(spaceB, { x: 2, y: 5, z: 3 }), "minecraft:air", "the build is gone from the world");
        assert.equal(saves.hasSave(owner.id), true, "but it is saved");
        assert.equal(genRegistry.countGens(owner.id), 1, "the parked gen still counts against the gen limit");
        assert.equal(genStorage.countOf(owner.id), 0, "even though it is no longer a gen in the world");
    });

    test("a second operation on a busy space is refused, not queued silently", () => {
        const free = claim.availablePlots()[0];
        const res = claim.requestLoad(owner, free);
        assert.equal(res.ok, true, res.error);
        const again = claim.requestLoad(owner, claim.availablePlots()[0]);
        assert.equal(again.ok, false, "a second load while one is running must be refused");
        assert.match(again.error, /busy/i);
        settle(60);
        assert.equal(plots.slotOf(owner.id)?.id, free.id);
        assert.equal(typeAt(free, { x: 2, y: 5, z: 3 }), "minecraft:diamond_block", "the plot came back out of storage");
        assert.ok(genStorage.getGen(dim, at(free, { x: 4, y: 5, z: 6 })), "with its gen");
    });

    test("leaving the game saves the plot, clears the space and frees it; coming back restores it", () => {
        const slot = plots.slotOf(owner.id);
        dim.setBlockType(at(slot, { x: 6, y: 6, z: 6 }), "minecraft:emerald_block");
        slot.dirty = true;
        leave(owner);
        settle(60);
        assert.equal(slot.ownerId, undefined, "the space is handed back");
        assert.equal(typeAt(slot, { x: 6, y: 6, z: 6 }), "minecraft:air", "the build is not left lying around");
        assert.equal(typeAt(slot, { x: 3, y: 4, z: 3 }), "minecraft:bedrock", "the space is back to its template");

        const back = join("PlotOwner");
        assert.ok(back.messages.some((m) => /saved/i.test(m) && /\/plot/.test(m)), `expected the rejoin hint, got: ${back.messages.at(-1)}`);
        const target = claim.availablePlots()[0];
        const res = claim.requestLoad(back, target);
        assert.equal(res.ok, true, res.error);
        settle(60);
        assert.equal(typeAt(target, { x: 6, y: 6, z: 6 }), "minecraft:emerald_block", "everything they built is back");
        // (Balances cannot be re-checked here: the mock's player dynamic properties do not survive
        // removePlayer/addPlayer, unlike a real player's. The manifest's paid flag is what stops a
        // second charge, and requestLoad reports the price it took.)
        assert.equal(res.price, 0, "a player who has already paid is never charged again");
        assert.equal(saves.manifestOf(back.id).paid, true);
        owner = back;
    });

    test("leaving while the chunks are unloaded leaves the space pending — nothing is cleared", () => {
        // A ticking area is tried first (scenario.plotforce); here its chunks never arrive, which
        // is the case this test was written for: nothing may be cleared that was not saved.
        __harness.setTickingAreaDelay(Infinity);
        const slot = plots.slotOf(owner.id);
        dim.setBlockType(at(slot, { x: 7, y: 6, z: 7 }), "minecraft:gold_block");
        for (const [cx, cz] of chunksOf(slot)) __harness.markUnloaded(dim.id, cx, cz);
        assert.equal(jobs.slotLoaded(slot), false, "the space must read as unloaded");

        leave(owner);
        settle(140); // several passes of the pending sweep
        assert.equal(slot.ownerId, owner.id, "the space stays held while it cannot be saved");
        assert.equal(slot.pending, true, "and is marked pending");
        assert.equal(typeAt(slot, { x: 7, y: 6, z: 7 }), undefined, "its chunks really are unreadable");

        assert.ok(__harness.tickingAreas().length <= 1, "at most the one ticking area for it");
        for (const [cx, cz] of chunksOf(slot)) __harness.markLoaded(dim.id, cx, cz);
        // Checked the tick the chunks come back, before the sweep gets to it: still protected.
        assert.equal(blocked(stranger, at(slot, { x: 5, y: 6, z: 5 })), true, "a pending space is still protected");
        settle(140);
        assert.equal(slot.ownerId, undefined, "once the chunks are back it finishes by itself");
        assert.equal(typeAt(slot, { x: 7, y: 6, z: 7 }), "minecraft:air", "and only then is the space cleared");
        assert.deepEqual(__harness.tickingAreas(), [], "no ticking area is left behind");
        __harness.setTickingAreaDelay(2);

        const back = join("PlotOwner");
        const target = claim.availablePlots()[0];
        claim.requestLoad(back, target);
        settle(60);
        assert.equal(typeAt(target, { x: 7, y: 6, z: 7 }), "minecraft:gold_block", "the block placed before the pending unload was saved");
        owner = back;
    });

    test("a restart with a space still loaded finishes the unload from init()", async () => {
        const slotId = plots.slotOf(owner.id).id;
        const ownerId = owner.id;
        dim.setBlockType(at(plots.slotOf(ownerId), { x: 8, y: 6, z: 8 }), "minecraft:iron_block");
        claim.requestSaveNow(owner);
        settle();

        // Hard stop: the world keeps its dynamic properties, structures and blocks; the scripts
        // are torn down and loaded again over them (harness/loader.mjs "?sgreload").
        __harness.removePlayer(owner);
        __harness.fireShutdown();
        __harness.reloadScripts();
        const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
        await import("../../BP/scripts/world/index.js?sgreload=2");
        await import("../../BP/scripts/plots/index.js?sgreload=2");
        const plots2 = await import("../../BP/scripts/plots/plots.js?sgreload=2");
        const saves2 = await import("../../BP/scripts/plots/saves.js?sgreload=2");
        __harness.fireWorldLoad();
        modules2.getModule("world").init();
        modules2.getModule("plots").init();

        const slot2 = plots2.getPlot(slotId);
        assert.equal(slot2.ownerId, ownerId, "the space is still recorded as held after the restart");
        assert.equal(slot2.pending, true, "a holder who is not online makes the space pending at startup");
        __harness.runTicks(160);
        assert.equal(slot2.ownerId, undefined, "the pending sweep saves it and hands the space back");
        assert.equal(dim.getBlock({ x: slot2.min.x + 8, y: slot2.min.y + 6, z: slot2.min.z + 8 })?.typeId, "minecraft:air");
        assert.equal(saves2.hasSave(ownerId), true, "the save survived the restart");
        const sid = saves2.manifestOf(ownerId).sid;
        assert.equal(saveStructureIds(sid).length, 1, "and there is still exactly one generation on disk");
    });

    test("no scheduled callback threw during any of the ticks above", () => {
        assert.deepEqual(
            __harness.getExceptions().map((e) => String(e)),
            [],
        );
    });

    await run();
}
