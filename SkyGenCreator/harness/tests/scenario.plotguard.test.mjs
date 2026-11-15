// The two things a portable plot gets wrong that a player would notice most: gens on a plot being
// counted twice against the gen limit after the first autosave, and a stranger being able to help
// themselves to what is inside a loaded plot. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.plotguard.test.mjs
//
// NOT covered here (be blunt): a piston pushing blocks in from the road, water or lava flowing
// across the border, trampled farmland and mob griefing - the stable API has no event for any of
// them, so no test can assert anything about them (see the final report).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";

const PLOTS_INDEX = fileURLToPath(new URL("../../BP/scripts/plots/index.js", import.meta.url));
if (!existsSync(PLOTS_INDEX)) {
    test("SKIP plots (no BP/scripts/plots/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    await import("../../BP/scripts/world/index.js"); // protect.js is what a stranger normally hits
    const { setSpawn } = await import("../../BP/scripts/world/warps.js");
    await import("../../BP/scripts/gens/index.js"); // the gen limit is the gens module's answer
    await import("../../BP/scripts/plots/index.js");
    const plots = await import("../../BP/scripts/plots/plots.js");
    const claim = await import("../../BP/scripts/plots/claim.js");
    const saves = await import("../../BP/scripts/plots/saves.js");
    const grid = await import("../../BP/scripts/plots/grid.js");
    const genStorage = await import("../../BP/scripts/gens/storage.js");
    const genRegistry = await import("../../BP/scripts/gens/registry.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("gens").init();
    getModule("plots").init();
    plots.setCfg("size", { x: 20, y: 15, z: 20 }); // written for a 20-wide plot (the default is 6)

    const dim = __harness.dimension();
    const owner = __harness.addPlayer({ name: "GuardOwner", op: false, location: { x: 0, y: 65, z: 0 } });
    const stranger = __harness.addPlayer({ name: "GuardStranger", op: false, location: { x: 0, y: 65, z: 0 } });
    const friend = __harness.addPlayer({ name: "GuardFriend", op: false, location: { x: 0, y: 65, z: 0 } });
    const boss = __harness.addPlayer({ name: "GuardAdmin", op: true, location: { x: 0, y: 65, z: 0 } });
    setSpawn(dim.id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });

    // Two spaces well away from each other and from spawn.
    const spaceA = grid.createSpaceAt(dim, { x: 1000, y: 64, z: 1000 }, 0).plot;
    const spaceB = grid.createSpaceAt(dim, { x: 1100, y: 64, z: 1000 }, 0).plot;
    assert.ok(spaceA && spaceB, "the fixture spaces must exist");

    function at(slot, off) {
        return { x: slot.min.x + off.x, y: slot.min.y + off.y, z: slot.min.z + off.z };
    }
    function settle(ticks = 60) {
        __harness.runTicks(ticks);
    }
    // A real right click through the shared before-event chain. true = something cancelled it.
    function tapBlock(player, pos, itemStack) {
        const ev = __harness.fireBefore("playerInteractWithBlock", {
            player,
            block: dim.getBlock(pos),
            dimension: dim,
            itemStack,
            blockFace: "Up",
            isFirstEvent: true,
        });
        __harness.runTicks(1);
        return ev.cancel === true;
    }
    function tapEntity(player, target) {
        const ev = __harness.fireBefore("playerInteractWithEntity", { player, target });
        __harness.runTicks(1);
        return ev.cancel === true;
    }

    // --- finding the gens on a plot ---------------------------------------------------------------
    //
    // Every save, clear and move asks gensInBox() which gens are standing on the space. It walks the
    // 64x64 storage shards the box touches rather than the whole index, so the shard arithmetic has
    // to be right at a boundary and below zero - a miss here silently leaves a player's gens behind.

    test("gensInBox finds every gen across a shard boundary and at negative coordinates", () => {
        const cases = [
            { label: "inside one shard", at: [{ x: 10, y: 64, z: 10 }, { x: 20, y: 64, z: 20 }], box: [{ x: 0, y: 60, z: 0 }, { x: 40, y: 70, z: 40 }] },
            { label: "across the x=64 boundary", at: [{ x: 60, y: 64, z: 5 }, { x: 70, y: 64, z: 5 }], box: [{ x: 55, y: 60, z: 0 }, { x: 75, y: 70, z: 10 }] },
            { label: "across the z=64 boundary", at: [{ x: 5, y: 64, z: 60 }, { x: 5, y: 64, z: 70 }], box: [{ x: 0, y: 60, z: 55 }, { x: 10, y: 70, z: 75 }] },
            { label: "negative, across x=0", at: [{ x: -5, y: 64, z: -5 }, { x: 3, y: 64, z: 3 }], box: [{ x: -10, y: 60, z: -10 }, { x: 10, y: 70, z: 10 }] },
            { label: "deep negative, across x=-64", at: [{ x: -60, y: 64, z: -60 }, { x: -70, y: 64, z: -70 }], box: [{ x: -80, y: 60, z: -80 }, { x: -50, y: 70, z: -50 }] },
        ];
        for (const c of cases) {
            for (const p of c.at) genStorage.setGen(dim, p, { t: "cobblestone", o: "boxprobe", n: "BoxProbe" });
        }
        for (const c of cases) {
            const found = genStorage.gensInBox(dim, c.box[0], c.box[1]);
            for (const p of c.at) {
                assert.ok(
                    found.some((g) => g.pos.x === p.x && g.pos.y === p.y && g.pos.z === p.z),
                    `${c.label}: gensInBox missed the gen at ${p.x},${p.y},${p.z} - a plot save there would leave it behind`,
                );
            }
        }
        // And nothing from outside the box is dragged in.
        const tight = genStorage.gensInBox(dim, { x: 10, y: 64, z: 10 }, { x: 10, y: 64, z: 10 });
        assert.equal(tight.length, 1, "a one-block box must return exactly the gen in it");
        assert.equal(genStorage.countOf("boxprobe"), 10, "the fixture itself must be intact");
        for (const c of cases) for (const p of c.at) genStorage.deleteGen(dim, p);
    });

    // --- the gen limit ------------------------------------------------------------------------------

    let chestPos;

    test("a gen on a loaded plot counts ONCE, and still counts once after an autosave", () => {
        const res = claim.requestLoad(owner, spaceA);
        assert.equal(res.ok, true, res.error);
        settle();
        assert.equal(spaceA.ownerId, owner.id, "the plot should be placed");

        const genPos = at(spaceA, { x: 4, y: 5, z: 6 });
        dim.setBlockType(genPos, genRegistry.getGenType("cobblestone").block);
        genStorage.setGen(dim, genPos, { t: "cobblestone", o: owner.id, n: owner.name });
        assert.equal(genRegistry.countGens(owner.id), 1, "one gen, one count");

        // An autosave snapshots the gens into the manifest WITHOUT taking them out of the world.
        const saved = claim.requestSaveNow(owner);
        assert.equal(saved.ok, true, saved.error);
        settle();
        assert.equal(saves.manifestOf(owner.id).gens.length, 1, "the snapshot is still written (crash safety)");
        assert.equal(genStorage.countOf(owner.id), 1, "and the gen is still standing in the world");
        assert.equal(
            genRegistry.countGens(owner.id),
            1,
            "a saved-but-still-standing gen must not be counted twice - that halves the owner's gen limit",
        );
        assert.equal(saves.parkedGensOf(owner.id), 0, "nothing is parked while the plot is out");
        assert.equal(getModule("plots").hud(owner).plot, `#${spaceA.id}`);
        assert.equal(getModule("gens").hud(owner).gens, 1, "and the HUD shows one, not two");
    });

    test("the plot card does not claim gens are travelling while the plot is placed", () => {
        assert.ok(!/travelling/i.test(claim.describeMyPlot(owner)), claim.describeMyPlot(owner));
        assert.equal(saves.storageOverview().parked, 0, "and neither does the admin storage screen");
    });

    test("moving the plot carries the gen, still counting once", () => {
        const res = claim.requestLoad(owner, spaceB);
        assert.equal(res.ok, true, res.error);
        assert.equal(res.moving, true);
        settle(90);
        assert.ok(genStorage.getGen(dim, at(spaceB, { x: 4, y: 5, z: 6 })), "the gen travelled");
        assert.equal(genRegistry.countGens(owner.id), 1);
        assert.equal(saves.parkedGensOf(owner.id), 0, "it is in the world again, not parked");
    });

    test("once the plot is unloaded the gen is parked, counts once, and is out of the world", () => {
        const res = claim.requestUnload(owner);
        assert.equal(res.ok, true, res.error);
        settle(90);
        assert.equal(spaceB.ownerId, undefined, "the space is free again");
        assert.equal(genStorage.countOf(owner.id), 0, "no gens left in the world");
        assert.equal(saves.parkedGensOf(owner.id), 1, "it is parked in the save");
        assert.equal(genRegistry.countGens(owner.id), 1, "and still counts against the limit");
        assert.match(claim.describeMyPlot(owner), /travelling with it: §f1/, claim.describeMyPlot(owner));
        assert.equal(saves.storageOverview().parked, 1);
    });

    // --- who may open what --------------------------------------------------------------------------

    test("a stranger cannot open the holder's chest, with or without something in hand", () => {
        const res = claim.requestLoad(owner, spaceA);
        assert.equal(res.ok, true, res.error);
        settle(90);
        chestPos = at(spaceA, { x: 8, y: 6, z: 8 });
        dim.setBlockType(chestPos, "minecraft:chest");
        assert.ok(dim.getBlock(chestPos).getComponent("minecraft:inventory"), "the fixture must really be a container");

        stranger.messages.length = 0;
        assert.equal(tapBlock(stranger, chestPos, undefined), true, "an EMPTY hand is the hole region flags leave open");
        assert.ok(
            stranger.messages.some((m) => /belongs to/i.test(m) && /GuardOwner/.test(m)),
            `the stranger should be told whose it is, got: ${stranger.messages.join(" | ")}`,
        );
        assert.equal(tapBlock(stranger, chestPos, new ItemStack("minecraft:stone", 1)), true, "and with an item in hand too");
    });

    test("the holder, a trusted player and an admin can still open it", () => {
        assert.equal(tapBlock(owner, chestPos, undefined), false, "the owner must not be locked out of their own chest");
        assert.equal(tapBlock(friend, chestPos, undefined), true, "not trusted yet");
        const t = claim.trustPlayer(owner, friend);
        assert.equal(t.ok, true, t.error);
        assert.equal(tapBlock(friend, chestPos, undefined), false, "trusting is what opens it");
        assert.equal(tapBlock(boss, chestPos, undefined), false, "an admin can always get in");
    });

    test("a chest in a FREE space is nobody's business, so it is left alone", () => {
        const freePos = at(spaceB, { x: 8, y: 6, z: 8 });
        dim.setBlockType(freePos, "minecraft:chest");
        assert.equal(spaceB.ownerId, undefined, "space B must still be free");
        assert.equal(tapBlock(stranger, freePos, undefined), false, "an unheld space holds nobody's belongings");
    });

    test("a chest outside every space is untouched by the plot guard", () => {
        const outside = { x: 1060, y: 64, z: 1060 };
        assert.equal(plots.plotAt(dim, outside), undefined, "the fixture must really be on the road");
        dim.setBlockType(outside, "minecraft:chest");
        assert.equal(tapBlock(stranger, outside, undefined), false);
    });

    test("a stranger cannot take from an item frame or an armour stand inside a loaded plot", () => {
        const inside = at(spaceA, { x: 9, y: 6, z: 9 });
        const frame = dim.spawnEntity("minecraft:item_frame", inside);
        assert.equal(tapEntity(stranger, frame), true, "entities are the other way to empty someone's base");
        assert.equal(tapEntity(owner, frame), false, "the holder may use their own");
        assert.equal(tapEntity(friend, frame), false, "and so may a trusted player");

        const onTheRoad = dim.spawnEntity("minecraft:armor_stand", { x: 1062, y: 64, z: 1062 });
        assert.equal(tapEntity(stranger, onTheRoad), false, "nothing outside a space is affected");
        frame.remove();
        onTheRoad.remove();
    });

    test("no scheduled callback threw during any of the ticks above", () => {
        assert.deepEqual(
            __harness.getExceptions().map((e) => String(e)),
            [],
        );
    });

    await run();
}
