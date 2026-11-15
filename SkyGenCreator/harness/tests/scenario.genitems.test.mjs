// Everything a generator produces carries the "From: <type> Generator" lore line (core/genitem.js),
// because eco/ only lets tagged items be sold. Plus two gens regressions that live on the same
// paths: the egg/upgrade desync in gens/place.js and the dropper walk. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.genitems.test.mjs
//
// NOT covered here (be blunt): the real API throws on `new ItemStack(id, n)` when n exceeds the
// item's maxAmount and the mock does not, so the "unstackable product" clamp in
// gens/actions.js:giveToContainer cannot be shown failing here - only that the claim now delivers.
// Nor is the SHOP's side of the sell gate (eco/ owns that).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";

const GENS_INDEX = fileURLToPath(new URL("../../BP/scripts/gens/index.js", import.meta.url));
if (!existsSync(GENS_INDEX)) {
    test("SKIP gens (no BP/scripts/gens/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { setSetting } = await import("../../BP/scripts/core/settings.js");
    const { isGenItem, genLore } = await import("../../BP/scripts/core/genitem.js");
    await import("../../BP/scripts/gens/index.js");
    const { getGenType, makeGenEgg, eggUpgradesOf, createGenType } = await import("../../BP/scripts/gens/registry.js");
    const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
    const { claimStorage } = await import("../../BP/scripts/gens/actions.js");
    const levels = await import("../../BP/scripts/gens/levels.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("gens").init();

    const dim = __harness.dimension();
    const miner = __harness.addPlayer({ name: "TagMiner", op: false, location: { x: 0, y: 65, z: 0 } });
    const bystander = __harness.addPlayer({ name: "TagBystander", op: false, location: { x: 0, y: 65, z: 0 } });

    // --- helpers ---------------------------------------------------------------------------------

    // Gens sit 10 apart: the drop radius is 1.5, so neighbouring tests must not see each other's
    // items. `n` is the test's index, not a magic coordinate.
    function spot(n) {
        return { x: 300 + n * 10, y: 64, z: 0 };
    }

    function put(pos, typeId, extra = {}, who = miner) {
        deleteGen(dim, pos);
        for (const e of itemsAt(pos, 4)) e.remove(); // a previous test's leftovers
        inv(miner).clearAll();
        dim.setBlockType(pos, getGenType(typeId).block);
        setGen(dim, pos, { t: typeId, o: who.id, n: who.name, ...extra });
        return getGen(dim, pos);
    }

    function inv(player) {
        return player.getComponent("minecraft:inventory").container;
    }

    function centre(pos) {
        return { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 };
    }

    function itemsAt(pos, radius = 1.5) {
        return dim.getEntities({ type: "minecraft:item", location: centre(pos), maxDistance: radius });
    }

    function stacksAt(pos) {
        return itemsAt(pos).map((e) => e.getComponent("minecraft:item").itemStack);
    }

    // Break a gen the way a player does, then let vanilla's drop land a moment later (the mock does
    // not model vanilla drops, so the test plays that part).
    function mineGen(player, pos, drop) {
        __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(pos), dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
        dim.setBlockType(pos, "minecraft:air");
        __harness.fireAfter("playerBreakBlock", { player, block: dim.getBlock(pos) });
        if (drop) dim.spawnItem(drop, centre(pos));
        __harness.runTicks(1);
    }

    function findStack(container, typeId) {
        for (let i = 0; i < container.size; i++) {
            const s = container.getItem(i);
            if (s?.typeId === typeId) return s;
        }
        return undefined;
    }

    // --- the lore line itself ----------------------------------------------------------------------

    test("isGenItem is false for a plain stack and for one that was only renamed on an anvil", () => {
        const plain = new ItemStack("minecraft:coal", 1);
        assert.equal(isGenItem(plain), false);
        const renamed = new ItemStack("minecraft:coal", 1);
        renamed.nameTag = "§6From: Coal Generator"; // a name is not lore
        assert.equal(isGenItem(renamed), false, "a nameTag must never pass for the lore line");
        const decoy = new ItemStack("minecraft:coal", 1);
        decoy.setLore(["§7From: Coal Generator"]); // right words, wrong colour codes
        assert.equal(isGenItem(decoy), false, "the prefix is exact, not fuzzy");
    });

    // --- hand mining, drops to the inventory ---------------------------------------------------------

    test("a hand-mined gen drop reaches the inventory tagged with its own type name", () => {
        const pos = spot(1);
        put(pos, "coal");
        inv(miner).clearAll();
        mineGen(miner, pos, new ItemStack("minecraft:coal", 1));

        const got = findStack(inv(miner), "minecraft:coal");
        assert.ok(got, "the drop should have been collected");
        assert.equal(got.amount, 1);
        assert.deepEqual(got.getLore(), [genLore("Coal Ore")], `wrong lore: ${JSON.stringify(got.getLore())}`);
        assert.equal(isGenItem(got), true);
        assert.equal(itemsAt(pos).length, 0, "nothing should be left lying on the gen");
    });

    test("a multi-item drop (fortune) keeps its amount", () => {
        const pos = spot(2);
        put(pos, "coal");
        inv(miner).clearAll();
        mineGen(miner, pos, new ItemStack("minecraft:coal", 5));
        const got = findStack(inv(miner), "minecraft:coal");
        assert.equal(got?.amount, 5, "fortune's extra drops must survive the tagging");
        assert.equal(isGenItem(got), true);
    });

    test("the type's own name is used, so two gens' output does not mix up", () => {
        const pos = spot(3);
        put(pos, "iron");
        inv(miner).clearAll();
        mineGen(miner, pos, new ItemStack("minecraft:raw_iron", 1));
        const got = findStack(inv(miner), "minecraft:raw_iron");
        assert.deepEqual(got.getLore(), [genLore("Iron Ore")]);
    });

    test("two drops from the same gen stack together; a plain one does not", () => {
        const pos = spot(4);
        put(pos, "coal");
        inv(miner).clearAll();
        mineGen(miner, pos, new ItemStack("minecraft:coal", 1));
        dim.setBlockType(pos, getGenType("coal").block);
        mineGen(miner, pos, new ItemStack("minecraft:coal", 1));

        const got = findStack(inv(miner), "minecraft:coal");
        assert.equal(got.amount, 2, "identical lore means they stack");
        const plain = new ItemStack("minecraft:coal", 1);
        assert.equal(got.isStackableWith(plain), false, "and never with an untagged one - that is the point");
    });

    // --- hand mining, drops left on the ground -------------------------------------------------------

    test("with drops-to-inventory off the drop stays where it fell, tagged", () => {
        setSetting("genDropsToInventory", false);
        try {
            const pos = spot(5);
            put(pos, "coal");
            inv(miner).clearAll();
            mineGen(miner, pos, new ItemStack("minecraft:coal", 3));

            assert.equal(findStack(inv(miner), "minecraft:coal"), undefined, "nothing may be collected in ground mode");
            const onGround = stacksAt(pos);
            assert.equal(onGround.length, 1, `expected exactly one item entity, got ${onGround.length}`);
            assert.equal(onGround[0].amount, 3, "the amount must survive the swap");
            assert.deepEqual(onGround[0].getLore(), [genLore("Coal Ore")]);
        } finally {
            setSetting("genDropsToInventory", true);
        }
    });

    test("a bystander's items lying on the gen are not tagged and not stolen", () => {
        const pos = spot(6);
        put(pos, "coal");
        inv(miner).clearAll();
        // Somebody else's stuff was already there before the break started.
        dim.spawnItem(new ItemStack("minecraft:diamond", 7), centre(pos));
        mineGen(miner, pos, new ItemStack("minecraft:coal", 1));

        assert.equal(findStack(inv(miner), "minecraft:diamond"), undefined, "the bystander's diamonds must not be swept up");
        assert.equal(findStack(inv(miner), "minecraft:coal")?.amount, 1, "but the gen's own drop still is");
        const left = stacksAt(pos);
        assert.equal(left.length, 1, "the diamonds are still on the ground");
        assert.equal(left[0].typeId, "minecraft:diamond");
        assert.equal(left[0].amount, 7);
        assert.equal(isGenItem(left[0]), false, "and were never tagged");
        for (const e of itemsAt(pos)) e.remove();
    });

    test("a full inventory sends the overflow into the gen's storage; with that full too it stays on the ground, tagged", () => {
        const pos = spot(7);
        const fill = () => {
            const container = inv(miner);
            container.clearAll();
            for (let i = 0; i < container.size; i++) container.setItem(i, new ItemStack("minecraft:stone", 64));
        };
        put(pos, "coal");
        fill();
        mineGen(miner, pos, new ItemStack("minecraft:coal", 4));
        assert.equal(stacksAt(pos).length, 0, "nothing on the ground");
        assert.equal(getGen(dim, pos).c, 4, "the four coal went into the gen's storage");

        put(pos, "coal", { c: levels.capacityOf({}) }); // storage full as well
        fill();
        mineGen(miner, pos, new ItemStack("minecraft:coal", 4));
        const container = inv(miner);
        const onGround = stacksAt(pos);
        assert.equal(onGround.length, 1, "the drop could not fit anywhere, so it stays put");
        assert.equal(onGround[0].typeId, "minecraft:coal");
        assert.equal(onGround[0].amount, 4, "nothing may be lost when the inventory is full");
        assert.equal(isGenItem(onGround[0]), true, "an untagged overflow would be unsellable for ever");
        for (const e of itemsAt(pos)) e.remove();
        container.clearAll();
    });

    test("if the swap throws, the original drop is left exactly as it was", () => {
        setSetting("genDropsToInventory", false);
        try {
            const pos = { x: 700, y: 64, z: 0 };
            put(pos, "coal");
            __harness.fireBefore("playerBreakBlock", { player: miner, block: dim.getBlock(pos), dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
            dim.setBlockType(pos, "minecraft:air");
            __harness.fireAfter("playerBreakBlock", { player: miner, block: dim.getBlock(pos) });
            dim.spawnItem(new ItemStack("minecraft:coal", 2), centre(pos));
            // spawnItem throws in an unloaded chunk, which is the only way the swap can fail.
            __harness.markUnloaded(dim.id, Math.floor(pos.x / 16), Math.floor(pos.z / 16));
            __harness.runTicks(1);

            const left = stacksAt(pos);
            assert.equal(left.length, 1, "the original drop must still be there - never destroyed");
            assert.equal(left[0].amount, 2);
            assert.equal(isGenItem(left[0]), false, "it simply did not get tagged");
        } finally {
            __harness.markLoaded(dim.id, Math.floor(700 / 16), 0);
            setSetting("genDropsToInventory", true);
            for (const e of itemsAt({ x: 700, y: 64, z: 0 })) e.remove();
        }
    });

    test("with the setting off nothing is tagged at all", () => {
        setSetting("genTagDrops", false);
        try {
            const pos = spot(8);
            put(pos, "coal");
            inv(miner).clearAll();
            mineGen(miner, pos, new ItemStack("minecraft:coal", 1));
            const got = findStack(inv(miner), "minecraft:coal");
            assert.ok(got, "the drop is still collected");
            assert.deepEqual(got.getLore(), [], "but carries no lore");
        } finally {
            setSetting("genTagDrops", true);
        }
    });

    // --- claim storage in items mode -------------------------------------------------------------------

    test("Claim Storage in items mode hands over tagged stacks", () => {
        setSetting("genClaimMode", "items");
        try {
            const pos = spot(9);
            put(pos, "coal", { m: 1, c: 100 });
            inv(miner).clearAll();
            miner.messages.length = 0;
            claimStorage(miner, dim, pos);

            const got = findStack(inv(miner), "minecraft:coal");
            assert.ok(got, `nothing was claimed: ${miner.messages.join(" | ")}`);
            assert.equal(levels.storedOf(getGen(dim, pos)), 0, "the whole 100 fitted");
            assert.equal(isGenItem(got), true, "claimed items must be sellable");
            assert.deepEqual(got.getLore(), [genLore("Coal Ore")]);
            inv(miner).clearAll();
        } finally {
            setSetting("genClaimMode", "cash");
        }
    });

    test("a product that does not stack to 64 is still handed over one stack at a time", () => {
        setSetting("genClaimMode", "items");
        try {
            const made = createGenType("tag_tools", {
                name: "Toolworks",
                mode: "block",
                block: "minecraft:stone",
                product: "minecraft:diamond_pickaxe", // maxAmount 1
                delay: 20,
                price: 1000,
            });
            assert.ok(made, "the custom type should have been created");
            const pos = spot(10);
            put(pos, "tag_tools", { m: 1, c: 3 });
            inv(miner).clearAll();
            miner.messages.length = 0;
            claimStorage(miner, dim, pos);

            const got = findStack(inv(miner), "minecraft:diamond_pickaxe");
            assert.ok(got, `an unstackable product must still be claimable: ${miner.messages.join(" | ")}`);
            assert.equal(got.amount, 1, "one per slot");
            assert.equal(levels.storedOf(getGen(dim, pos)), 0, "all three were handed over");
            assert.equal(isGenItem(got), true);
            inv(miner).clearAll();
        } finally {
            setSetting("genClaimMode", "cash");
        }
    });

    // --- machines ---------------------------------------------------------------------------------------

    test("a drop-mode machine (admin opt-in) drops tagged items on its interval, and stops at the pile cap", () => {
        // Every gen is break-to-get unless an admin allows droppers; the five default "droppers"
        // are block gens now, so this uses an admin-made machine with the setting on.
        setSetting("genAllowDroppers", true);
        try {
            const machine =
                getGenType("tag_machine") ??
                createGenType("tag_machine", { name: "Coal Dropper", mode: "drop", block: "minecraft:coal_block", item: "minecraft:coal", amount: 1, interval: 100, price: 2500 });
            assert.equal(machine.mode, "drop", "with the setting on it is a real machine");
            const pos = spot(11);
            put(pos, machine.id);
            // The machine list is rebuilt at most every 100 ticks, so give the walk time to notice it.
            __harness.runTicks(260);

            const dropped = stacksAt(pos);
            assert.ok(dropped.length >= 1, "the machine should have dropped something by now");
            assert.equal(dropped[0].typeId, "minecraft:coal");
            assert.equal(isGenItem(dropped[0]), true, "a machine's output is generator output too");
            assert.deepEqual(dropped[0].getLore(), [genLore("Coal Dropper")]);

            // PILE_LIMIT is 64 counted by stack size, so a big pile stops it feeding more.
            dim.spawnItem(new ItemStack("minecraft:coal", 64), { x: pos.x + 0.5, y: pos.y + 1.2, z: pos.z + 0.5 });
            const before = itemsAt(pos, 2).length;
            __harness.runTicks(260);
            assert.equal(itemsAt(pos, 2).length, before, "a machine must not keep feeding a pile nobody collects");
            for (const e of itemsAt(pos, 2)) e.remove();
        } finally {
            setSetting("genAllowDroppers", false);
        }
    });

    // --- the egg/upgrade desync ---------------------------------------------------------------------------

    test("swapping hotbar slots between the click and the placement cannot copy an egg's upgrades", () => {
        const container = inv(miner);
        container.clearAll();
        const upgraded = makeGenEgg("coal", 1, { l: 4, s: 3, m: 1 });
        assert.deepEqual(eggUpgradesOf(upgraded), { l: 4, s: 3, m: 1 }, "the test's own egg must really be upgraded");
        container.setItem(0, upgraded);
        container.setItem(1, makeGenEgg("coal", 1)); // a plain egg of the SAME type
        miner.selectedSlotIndex = 0;

        const target = spot(12);
        __harness.fireBefore("playerInteractWithBlock", {
            player: miner,
            block: dim.getBlock({ x: target.x, y: target.y - 1, z: target.z }),
            dimension: dim,
            itemStack: container.getItem(0), // the click carries the UPGRADED egg
            blockFace: "Up",
            isFirstEvent: true,
        });
        miner.selectedSlotIndex = 1; // ...and the player is holding the plain one a tick later
        __harness.runTicks(1);

        const rec = getGen(dim, target);
        assert.ok(rec, "the plain egg still places a gen");
        assert.equal(levels.levelOf(rec), 0, "the upgrades belonged to an egg that was never consumed");
        assert.equal(levels.storageLevelOf(rec), 0);
        assert.equal(levels.hasAutoMiner(rec), false);
        assert.equal(container.getItem(1), undefined, "the plain egg is what got used up");
        assert.deepEqual(eggUpgradesOf(container.getItem(0)), { l: 4, s: 3, m: 1 }, "the upgraded egg is untouched");
        container.clearAll();
        deleteGen(dim, target);
    });

    test("swapping to something that is not that egg refuses the placement instead of giving one away", () => {
        const container = inv(miner);
        container.clearAll();
        container.setItem(0, makeGenEgg("coal", 1));
        container.setItem(1, new ItemStack("minecraft:stone", 1));
        miner.selectedSlotIndex = 0;
        miner.messages.length = 0;

        const target = spot(13);
        __harness.fireBefore("playerInteractWithBlock", {
            player: miner,
            block: dim.getBlock({ x: target.x, y: target.y - 1, z: target.z }),
            dimension: dim,
            itemStack: container.getItem(0),
            blockFace: "Up",
            isFirstEvent: true,
        });
        miner.selectedSlotIndex = 1;
        __harness.runTicks(1);

        assert.equal(getGen(dim, target), undefined, "no gen may appear for an egg that was never consumed");
        assert.equal(dim.getBlock(target).typeId, "minecraft:air");
        assert.ok(miner.messages.some((m) => /not holding that gen egg/.test(m)), miner.messages.join(" | "));
        assert.ok(container.getItem(0), "and the egg is still in their inventory");
        container.clearAll();
    });

    test("no scheduled callback threw during any of the ticks above", () => {
        assert.deepEqual(
            __harness.getExceptions().map((e) => String(e)),
            [],
        );
    });

    await run();
}
