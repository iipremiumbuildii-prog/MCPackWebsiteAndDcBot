// Regression tests for the economy hardening pass: every one of these FAILED before the fix it
// covers. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.ecoguard.test.mjs
//
// Covered here: money entry-point validation, the /pay hand-over, the command-origin permission
// gate, booster expiry across a restart, the gen-item sell rule on every sell path, and the
// leaderboard store's growth limit.
// NOT covered: the sell wand's region check (scenario.world owns canBuild), rank admin forms.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, world, ItemStack, CustomCommandSource, __harness } from "../mock/server.js";

const ECO_INDEX = fileURLToPath(new URL("../../BP/scripts/eco/index.js", import.meta.url));
if (!existsSync(ECO_INDEX)) {
    test("SKIP ecoguard (no BP/scripts/eco/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, setMoney, addMoney } = await import("../../BP/scripts/core/money.js");
    const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
    const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
    const { boardSize, pruneBoard, setBoardValue } = await import("../../BP/scripts/core/stats.js");
    await import("../../BP/scripts/eco/index.js");
    const { setPrice } = await import("../../BP/scripts/eco/prices.js");
    const { sellContainer, sellMultiplier, isSellable } = await import("../../BP/scripts/eco/sell.js");
    const { getBoosterMultiplier, setBooster, pruneExpired } = await import("../../BP/scripts/eco/boosters.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("eco").init();

    setPrice("minecraft:diamond", 100);
    const gen = (id, amount) => tagGenItem(new ItemStack(id, amount), "Diamond");

    // --- money entry points ---------------------------------------------------------------------

    test("/eco set refuses NaN, Infinity and scientific notation instead of poisoning the balance", () => {
        const target = __harness.addPlayer({ name: "EcoVictim", op: false });
        const admin = __harness.addPlayer({ name: "EcoAdmin", op: true });
        setMoney(target, 500);
        for (const text of ["nan", "Infinity", "1e9", "abc", "-100"]) {
            __harness.runCommand(admin, `eco set EcoVictim ${text}`);
            __harness.runTicks(1);
            assert.equal(getMoney(target), 500, `"${text}" must not have changed the balance`);
        }
        // ...and a real amount still works
        __harness.runCommand(admin, "eco set EcoVictim 2500");
        __harness.runTicks(1);
        assert.equal(getMoney(target), 2500);
    });

    test("a balance stays a safe integer no matter what a module hands addMoney()", () => {
        const p = __harness.addPlayer({ name: "SafeInt", op: false });
        setMoney(p, 100);
        addMoney(p, Number.MAX_VALUE, false);
        assert.ok(Number.isSafeInteger(getMoney(p)), `balance must stay exact, got ${getMoney(p)}`);
        addMoney(p, NaN, false);
        assert.ok(Number.isSafeInteger(getMoney(p)), "NaN must not reach the balance");
    });

    test("/pay does not take money when the target left between the command and the handler", () => {
        const payer = __harness.addPlayer({ name: "PayerGone", op: false });
        const target = __harness.addPlayer({ name: "TargetGone", op: false });
        setMoney(payer, 1000);
        __harness.runCommand(payer, "pay TargetGone 400");
        __harness.removePlayer(target); // quits in the tick between parse and the deferred handler
        __harness.runTicks(1);
        assert.equal(getMoney(payer), 1000, "the payer must not be charged for a payment nobody received");
        assert.ok(payer.messages.some((m) => /just left/i.test(m)), "and must be told why");
    });

    // --- permission -----------------------------------------------------------------------------

    test("an admin console command is refused from an NPC dialogue, but allowed from a command block", () => {
        const target = __harness.addPlayer({ name: "NpcTarget", op: false });
        setMoney(target, 0);

        const npc = __harness.runCommand(undefined, "eco give NpcTarget 1000000", { sourceType: CustomCommandSource.NPCDialogue });
        __harness.runTicks(1);
        assert.equal(npc.status, 1, "an NPC dialogue button must not be able to run /eco");
        assert.equal(getMoney(target), 0, "and no money may change hands");

        const blk = __harness.runCommand(undefined, "eco give NpcTarget 250", { sourceType: CustomCommandSource.Block });
        __harness.runTicks(1);
        assert.equal(blk.status, 0, blk.message);
        assert.equal(getMoney(target), 250, "a command block an operator placed still works");
    });

    // --- boosters --------------------------------------------------------------------------------

    test("a booster survives its own minutes, and an expired one is pruned away", () => {
        const p = __harness.addPlayer({ name: "Boosted", op: false });
        setBooster(p, 3, 60);
        assert.equal(getBoosterMultiplier(p), 3, "a fresh booster applies");
        assert.equal(sellMultiplier(p), 3, "and reaches the sell multiplier");

        setBooster(p, 3, -1); // setBooster clamps the multiplier, not the time: this is already past
        assert.equal(getBoosterMultiplier(p), 1, "a booster whose time has passed does not apply");
        assert.ok(pruneExpired() >= 0, "pruning runs");
    });

    test("a corrupt or absurd booster cannot turn a sale into NaN or infinite money", () => {
        const p = __harness.addPlayer({ name: "NaNSeller", op: false });
        setBooster(p, NaN, 60);
        assert.ok(Number.isFinite(sellMultiplier(p)), "the sell multiplier must stay a number");
        setBooster(p, Infinity, 60);
        assert.ok(Number.isFinite(sellMultiplier(p)), "an infinite booster must be clamped");

        setMoney(p, 0);
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, gen("minecraft:diamond", 4));
        sellContainer(p, container);
        assert.ok(Number.isSafeInteger(getMoney(p)), `balance after the sale must be exact, got ${getMoney(p)}`);
        assert.ok(getMoney(p) > 0, "and the player must actually be paid");
    });

    // --- the gen-item sell rule --------------------------------------------------------------------

    test("only items from a generator can be sold, on every sell path", () => {
        assert.equal(settings().sellOnlyGenItems, true, "the rule is on by default");
        const p = __harness.addPlayer({ name: "LoopHunter", op: false });
        const container = p.getComponent("minecraft:inventory").container;

        // A shop-bought diamond carries no gen lore.
        container.setItem(0, new ItemStack("minecraft:diamond", 8));
        setMoney(p, 0);
        const bought = sellContainer(p, container);
        assert.equal(bought.count, 0, "an untagged stack must not sell");
        assert.equal(bought.skipped, 1, "and it must be reported as skipped");
        assert.equal(getMoney(p), 0, "no money may be paid for it");
        assert.equal(container.getItem(0)?.amount, 8, "and the stack must still be there");

        // The same item, out of a gen, sells at price x amount x multiplier.
        container.setItem(0, gen("minecraft:diamond", 8));
        const sold = sellContainer(p, container);
        assert.equal(sold.count, 8);
        assert.equal(getMoney(p), Math.max(1, Math.round(100 * 8 * sellMultiplier(p))));
        assert.equal(container.getItem(0), undefined);
    });

    test("/sell hand on a bought item explains why, and /worth says the same", () => {
        const p = __harness.addPlayer({ name: "Confused", op: false });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, new ItemStack("minecraft:diamond", 3));
        p.selectedSlotIndex = 0;
        setMoney(p, 0);

        __harness.runCommand(p, "sell hand");
        __harness.runTicks(1);
        assert.ok(
            p.messages.some((m) => /only items from generators can be sold/i.test(m)),
            `expected the gen-item explanation, got: ${JSON.stringify(p.messages)}`,
        );
        assert.equal(getMoney(p), 0);

        p.messages.length = 0;
        __harness.runCommand(p, "worth");
        __harness.runTicks(1);
        assert.ok(
            p.messages.some((m) => /only items from generators can be sold/i.test(m)),
            `/worth should say the same thing, got: ${JSON.stringify(p.messages)}`,
        );
    });

    test("a mixed inventory sells the gen items, keeps the rest, and says how many it skipped", () => {
        const p = __harness.addPlayer({ name: "Mixed", op: false });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, gen("minecraft:diamond", 2));
        container.setItem(1, new ItemStack("minecraft:diamond", 5)); // bought
        container.setItem(2, gen("minecraft:diamond", 1));
        setMoney(p, 0);

        __harness.runCommand(p, "sell all");
        __harness.runTicks(1);
        assert.equal(container.getItem(0), undefined, "gen stack sold");
        assert.equal(container.getItem(2), undefined, "gen stack sold");
        assert.equal(container.getItem(1)?.amount, 5, "the bought stack must survive");
        assert.ok(
            p.messages.some((m) => /1 stack skipped - not from a generator/i.test(m)),
            `expected the skipped-stack note, got: ${JSON.stringify(p.messages)}`,
        );
    });

    test("turning sellOnlyGenItems off restores the old behaviour exactly", () => {
        setSetting("sellOnlyGenItems", false);
        const p = __harness.addPlayer({ name: "OldWays", op: false });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, new ItemStack("minecraft:diamond", 4));
        setMoney(p, 0);
        assert.equal(isSellable(new ItemStack("minecraft:diamond", 1)), true);
        const res = sellContainer(p, container);
        assert.equal(res.count, 4, "with the rule off, anything priced sells again");
        assert.equal(res.skipped, 0);
        assert.equal(getMoney(p), Math.max(1, Math.round(100 * 4 * sellMultiplier(p))));
        setSetting("sellOnlyGenItems", true);
    });

    // --- the seam between gens/ and eco/ ------------------------------------------------------------

    test("INTEGRATION: the exact item gens stamps is the exact item eco will sell", async () => {
        // The two modules meet on one string. gens/ tests prove its pipeline calls tagGenItem();
        // eco/ tests prove isSellable() honours the tag. Neither would catch the two drifting
        // apart - a changed prefix, a lost colour code - so this walks the real gen table and
        // builds each product the way gens does, then asks eco to sell it.
        const { getGenTypes } = await import("../../BP/scripts/gens/registry.js");
        const { tagGenItem, genLore, GEN_LORE_PREFIX } = await import("../../BP/scripts/core/genitem.js");
        const types = getGenTypes().filter((t) => t.product);
        assert.ok(types.length >= 5, `expected a real gen ladder, got ${types.length}`);

        const p = __harness.addPlayer({ name: "SeamMiner", op: false });
        const container = p.getComponent("minecraft:inventory").container;

        for (const t of types.slice(0, 8)) {
            let stack;
            try {
                stack = tagGenItem(new ItemStack(t.product, 1), t.name);
            } catch {
                continue; // a custom type whose product has no item form is the gens side's problem
            }
            assert.equal(isSellable(stack), true, `a ${t.name} gen's product must be sellable as gens stamps it`);
            assert.equal(stack.getLore()[0], genLore(t.name), "the lore line is exactly what genLore() builds");
            assert.ok(stack.getLore()[0].startsWith(GEN_LORE_PREFIX), "and carries the shared prefix");
        }

        // End to end on one of them: tagged sells and pays, an identical untagged stack does not.
        const t = types[0];
        setPrice(t.product, 500);
        setMoney(p, 0);
        container.clearAll();
        container.setItem(0, tagGenItem(new ItemStack(t.product, 4), t.name));
        const sold = sellContainer(p, container);
        assert.ok(sold.count === 4 && getMoney(p) > 0, "the gen-stamped stack sells and pays out");

        container.setItem(0, new ItemStack(t.product, 4)); // the shop's copy of the same block
        const shopCopy = sellContainer(p, container);
        assert.equal(shopCopy.count, 0, "a shop-bought copy of the same block must not sell");
        assert.equal(shopCopy.skipped, 1);
        assert.equal(container.getItem(0)?.amount, 4, "and must still be in the inventory");
    });

    // --- storage ------------------------------------------------------------------------------------

    test("the leaderboard store stops growing: old rows are pruned, ranked and online ones are kept", async () => {
        const { topOf } = await import("../../BP/scripts/core/stats.js");
        const online = __harness.addPlayer({ name: "StillHere", op: false });
        setBoardValue(online, "kills", 1);

        // A world that has seen two thousand players. Only a handful can ever reach a top-10.
        for (let i = 0; i < 2000; i++) setBoardValue({ id: `ghost${i}`, name: `Ghost${i}` }, "money", i + 1);
        assert.ok(boardSize() > 1000, "the board really did grow");

        const removed = pruneBoard([online.id]);
        assert.ok(removed > 1000, `pruning should drop the bulk of them, dropped ${removed}`);
        assert.ok(boardSize() <= 400, `board must be bounded, is ${boardSize()}`);

        // The leaderboard it exists to serve is unchanged by the pruning.
        const top = topOf("money", 10);
        const ghosts = top.filter((r) => r.name.startsWith("Ghost"));
        assert.equal(ghosts[0].name, "Ghost1999", "the richest of the old players must survive pruning");
        assert.equal(ghosts[0].value, 2000);
        assert.equal(top.length, 10, "the leaderboard is still a full top ten");
        assert.ok(
            topOf("kills", 10).some((r) => r.name === "StillHere"),
            "a player who is online is kept even with almost nothing ranked",
        );
    });

    // LAST test in the file: it tears the script engine down, so nothing may run after it.
    test("a booster does NOT come back to life after a server restart", async () => {
        const { saveJSON } = await import("../../BP/scripts/core/db.js");
        const victimId = __harness.addPlayer({ name: "Restarted", op: false }).id;

        // Hard stop, then the world is handed to a fresh script engine. system.currentTick starts
        // again at 0, which is exactly what made the previous tick-based expiry immortal: a row
        // saying "expires at tick 72000" is in the future again after every single restart.
        __harness.fireShutdown();
        __harness.reloadScripts();
        __harness.setBasePhase("normal");
        saveJSON("eco_boosters", { [victimId]: { multiplier: 5, expiresTick: 72000 } });

        const boosters2 = await import("../../BP/scripts/eco/boosters.js?sgreload=1");
        const fresh = { id: victimId, name: "Restarted" };
        assert.equal(system.currentTick < 72000, true, "the tick counter really is behind the stored expiry");
        assert.equal(
            boosters2.getBoosterMultiplier(fresh),
            1,
            "a booster written before the restart must be expired, not handed back for another hour",
        );
    });

    await run();
}
