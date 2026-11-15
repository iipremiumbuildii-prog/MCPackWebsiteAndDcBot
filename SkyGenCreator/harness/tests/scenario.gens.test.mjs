// Scenario tests for gens/. SKIPs cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.gens.test.mjs
// NOT covered here (time-boxed out of this pass - see harness/README.txt "gaps"):
//   dropper drops + cap, upgrade charges money, pick-up returns the egg, persistence across a
//   simulated restart.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, world, system, __harness } from "../mock/server.js";

const GENS_INDEX = fileURLToPath(new URL("../../BP/scripts/gens/index.js", import.meta.url));
if (!existsSync(GENS_INDEX)) {
    test("SKIP gens (no BP/scripts/gens/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { setSetting } = await import("../../BP/scripts/core/settings.js");
    const { getStat } = await import("../../BP/scripts/core/stats.js");
    await import("../../BP/scripts/gens/index.js");
    const { makeGenEgg, getGenType, placedBlockOf } = await import("../../BP/scripts/gens/registry.js");
    const { getGen, countOf, setGen } = await import("../../BP/scripts/gens/storage.js");

    let regions = null;
    const WORLD_INDEX = fileURLToPath(new URL("../../BP/scripts/world/index.js", import.meta.url));
    if (existsSync(WORLD_INDEX)) {
        await import("../../BP/scripts/world/index.js");
        regions = await import("../../BP/scripts/world/regions.js");
    }

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("gens").init();
    if (regions) getModule("world").init();

    const dim = __harness.dimension();

    // Clicking the top face of the block AT targetPos - faceOffset("Up") - places the gen one
    // block ABOVE it, exactly like placing any block against a face in real Bedrock. Callers pass
    // the position they want the gen to land on; this clicks the block below it.
    function rightClickEgg(player, targetPos, itemStack) {
        const clicked = dim.getBlock({ x: targetPos.x, y: targetPos.y - 1, z: targetPos.z });
        __harness.fireBefore("playerInteractWithBlock", {
            player,
            block: clicked,
            dimension: dim,
            itemStack,
            blockFace: "Up",
            isFirstEvent: true,
        });
    }
    function breakBlock(player, block) {
        __harness.fireBefore("playerBreakBlock", { player, block, dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
        dim.setBlockType(block.location, "minecraft:air"); // simulate vanilla's own removal
        __harness.fireAfter("playerBreakBlock", { player, block: dim.getBlock(block.location) });
    }

    test("placing an egg records the gen and consumes the item", () => {
        const p = __harness.addPlayer({ name: "Placer", op: false, location: { x: 0, y: 65, z: 0 } });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, makeGenEgg("cobblestone", 1));
        p.selectedSlotIndex = 0;

        rightClickEgg(p, { x: 0, y: 64, z: 0 }, container.getItem(0));
        __harness.runTicks(1);

        const rec = getGen(dim, { x: 0, y: 64, z: 0 });
        assert.ok(rec, "a gen record should exist after placing");
        assert.equal(rec.t, "cobblestone");
        assert.match(placedBlockOf(getGenType("cobblestone")), /^sg:genblock_/, "cobblestone has a gen block");
        assert.equal(dim.getBlock({ x: 0, y: 64, z: 0 }).typeId, placedBlockOf(getGenType("cobblestone")), "the gen stands as its gen block");
        assert.equal(container.getItem(0), undefined, "the single egg should have been consumed");
        assert.equal(countOf(p.id), 1);
    });

    test("mining a gen records a stat and it regrows after its delay", async () => {
        const p = __harness.addPlayer({ name: "Miner2", op: false, location: { x: 10, y: 65, z: 10 } });
        const type = getGenType("cobblestone");
        dim.setBlockType({ x: 10, y: 64, z: 10 }, type.block);
        // place it "by hand" via the storage API so this test is isolated from the placement flow
        setGen(dim, { x: 10, y: 64, z: 10 }, { t: "cobblestone", o: p.id, n: p.name });

        const before = getStat(p, "mined");
        breakBlock(p, dim.getBlock({ x: 10, y: 64, z: 10 }));
        assert.equal(getStat(p, "mined"), before + 1);
        assert.equal(dim.getBlock({ x: 10, y: 64, z: 10 }).typeId, "minecraft:air", "not regrown yet");

        __harness.runTicks(type.delay + 1);
        assert.equal(dim.getBlock({ x: 10, y: 64, z: 10 }).typeId, placedBlockOf(type), "should have regrown after its delay, as its gen block");
    });

    test("the periodic sweep repairs a gen removed some other way (TNT, a piston, ...)", async () => {
        const type = getGenType("stone");
        const pos = { x: 20, y: 64, z: 20 };
        dim.setBlockType(pos, type.block);
        setGen(dim, pos, { t: "stone", o: "sweep-owner", n: "SweepOwner" });
        dim.setBlockType(pos, "minecraft:air"); // something else destroyed it without going through mine.js
        __harness.runTicks(21); // gens.sweep runs every(20, ...)
        assert.equal(dim.getBlock(pos).typeId, placedBlockOf(type), "the sweep should have put the gen block back");
    });

    test("a player cannot place more gens than maxGensPerPlayer", () => {
        setSetting("maxGensPerPlayer", 1);
        const p = __harness.addPlayer({ name: "Limited", op: false, location: { x: 30, y: 65, z: 30 } });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, makeGenEgg("cobblestone", 2));
        p.selectedSlotIndex = 0;
        rightClickEgg(p, { x: 30, y: 64, z: 30 }, container.getItem(0));
        __harness.runTicks(1);
        assert.equal(countOf(p.id), 1);
        rightClickEgg(p, { x: 31, y: 64, z: 30 }, container.getItem(0));
        __harness.runTicks(1);
        assert.equal(countOf(p.id), 1, "the second placement should have been refused");
        assert.ok(p.messages.some((m) => m.includes("gen limit")), "the player should be told why");
        setSetting("maxGensPerPlayer", 0); // back to the default: no limit
    });

    if (regions) {
        test("a region created after the first protection lookup takes effect immediately (index cache regression)", () => {
            // Earlier tests already called canBuild(), which built the per-dimension region index while no
            // regions existed. Mutators edit the list in place, so the cache must be dropped explicitly
            // (world/regions.js touch()); before that fix every later /rg create was invisible until restart.
            const guest = __harness.addPlayer({ name: "Guest2", op: false, location: { x: 40, y: 65, z: 40 } });
            regions.createRegion("noBuildTest", dim, { x: 40, y: 60, z: 40 }, { x: 42, y: 70, z: 42 });
            regions.setFlag("noBuildTest", "build", false);
            assert.equal(regions.regionAt(dim, { x: 41, y: 64, z: 41 })?.name, "noBuildTest", "the freshly created region must be visible to regionAt()");
            assert.equal(regions.canBuild(guest, dim, { x: 41, y: 64, z: 41 }), false, "canBuild() must honour the new region's build:false flag");
        });

        // Public gens were removed: a gen always has an owner, and only they (or players they trust) mine it.
        test("no public gens: an ownerless gen is refused; in the no-build region above only the owner mines their gen", () => {
            const pos = { x: 41, y: 64, z: 41 };
            dim.setBlockType(pos, "minecraft:stone");
            assert.equal(setGen(dim, pos, { t: "stone" }), undefined, "no owner, no gen");
            assert.equal(getGen(dim, pos), undefined);

            const owner = __harness.addPlayer({ name: "Owner4", op: false });
            setGen(dim, pos, { t: "stone", o: owner.id, n: owner.name });
            const guest3 = __harness.addPlayer({ name: "Guest3", op: false });
            const ev = __harness.fireBefore("playerBreakBlock", { player: guest3, block: dim.getBlock(pos), dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
            assert.equal(ev.cancel, true, "somebody else's gen");
            const own = __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock(pos), dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
            assert.equal(own.cancel, false, "gens.mine claims the owner's break before world/protect ever runs (PRIORITY.GENS < PRIORITY.PROTECT)");
        });
    } else {
        test("SKIP gens<->world region interaction (no BP/scripts/world/index.js yet)", () => {});
    }

    await run();
}
