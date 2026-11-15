// Scenario tests for eco/. SKIPs cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.eco.test.mjs
// NOT covered here (time-boxed out of this pass): sell wand on a chest, shop buy with a full
// inventory dropping overflow, shop admin price editing UI.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, ItemStack, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const ECO_INDEX = fileURLToPath(new URL("../../BP/scripts/eco/index.js", import.meta.url));
if (!existsSync(ECO_INDEX)) {
    test("SKIP eco (no BP/scripts/eco/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, addMoney } = await import("../../BP/scripts/core/money.js");
    await import("../../BP/scripts/eco/index.js");
    const { setPrice } = await import("../../BP/scripts/eco/prices.js");
    const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");
    const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");

    // Only items a generator produced are sellable (settings.sellOnlyGenItems, on by default), so
    // anything these tests expect to sell has to carry the lore a gen would have put on it.
    const genStack = (id, amount) => tagGenItem(new ItemStack(id, amount), "Diamond");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("eco").init();

    setPrice("minecraft:diamond", 100);

    test("/sell hand pays exactly price x amount x sellMultiplier()", () => {
        const p = __harness.addPlayer({ name: "Seller", op: false });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, genStack("minecraft:diamond", 4));
        p.selectedSlotIndex = 0;
        const before = getMoney(p);
        const res = __harness.runCommand(p, "sell hand");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(1);
        const expected = Math.max(1, Math.round(100 * 4 * sellMultiplier(p)));
        assert.equal(getMoney(p), before + expected);
        assert.equal(container.getItem(0), undefined, "the sold stack should be gone");
    });

    test("/sell all sweeps every sellable stack in the inventory", () => {
        const p = __harness.addPlayer({ name: "Seller2", op: false });
        const container = p.getComponent("minecraft:inventory").container;
        container.setItem(0, genStack("minecraft:diamond", 2));
        container.setItem(1, genStack("minecraft:diamond", 3));
        container.setItem(5, new ItemStack("minecraft:dirt", 10)); // unpriced - must be left alone
        const before = getMoney(p);
        const res = __harness.runCommand(p, "sell all");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(1);
        const expected = Math.max(1, Math.round(100 * 5 * sellMultiplier(p)));
        assert.equal(getMoney(p), before + expected);
        assert.equal(container.getItem(0), undefined);
        assert.equal(container.getItem(1), undefined);
        assert.equal(container.getItem(5).typeId, "minecraft:dirt", "the unpriced item must survive /sell all");
    });

    test("/pay validates the amount, the target, and the payer's balance", () => {
        // cmd.js dispatches every well-formed command synchronously as {status: Success} and defers
        // the actual handler (and any business-rule failure inside it) a tick through system.run -
        // so validation failures show up as a message to the player, not as the command's status.
        const payer = __harness.addPlayer({ name: "Payer2", op: false });
        const other = __harness.addPlayer({ name: "Other", op: false });
        addMoney(payer, 200, false);
        const beforeGuard = getMoney(payer);
        __harness.runCommand(payer, "pay Other -5");
        __harness.runCommand(payer, "pay Payer2 10");
        __harness.runCommand(payer, "pay Other 999999999");
        __harness.runTicks(1);
        assert.equal(getMoney(payer), beforeGuard, "none of the three invalid /pay calls should have moved money");
        assert.ok(payer.messages.some((m) => /not a valid amount/i.test(m)), "non-positive amount should be reported");
        assert.ok(payer.messages.some((m) => /cannot pay yourself/i.test(m)), "self-pay should be reported");
        assert.ok(payer.messages.some((m) => /do not have that much/i.test(m)), "insufficient funds should be reported");

        const beforePayer = getMoney(payer);
        const beforeOther = getMoney(other);
        const res = __harness.runCommand(payer, "pay Other 50");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(1);
        assert.equal(getMoney(payer), beforePayer - 50);
        assert.equal(getMoney(other), beforeOther + 50);
    });

    test("/eco give works from the console (no invoking player)", () => {
        const target = __harness.addPlayer({ name: "ConsoleTarget", op: false });
        const before = getMoney(target);
        const res = __harness.runCommand(undefined, "eco give ConsoleTarget 250");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(1);
        assert.equal(getMoney(target), before + 250);
    });

    test("/rankup charges money and advances the rank through the confirm() dialog", async () => {
        const { getRank, DEFAULT_RANKS } = await import("../../BP/scripts/eco/ranks.js");
        const p = __harness.addPlayer({ name: "Ranker", op: false });
        const { addMoney } = await import("../../BP/scripts/core/money.js");
        addMoney(p, DEFAULT_RANKS[1].cost + 1000, false);
        assert.equal(getRank(p).id, DEFAULT_RANKS[0].id);

        __uiHarness.respond(p, { selection: 1 }); // confirm()'s "yes" button
        const res = __harness.runCommand(p, "rankup");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(1);
        for (let i = 0; i < 10; i++) await Promise.resolve(); // flush flow()/openRankup()/confirm()/show()'s await chain
        assert.equal(getRank(p).id, DEFAULT_RANKS[1].id, "should have advanced to the next rank");
        assert.equal(__uiHarness.hasUnansweredForm(), false);
    });

    await run();
}
