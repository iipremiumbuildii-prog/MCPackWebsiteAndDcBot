// The shop's "buy any block" browser: the catalogue filter, search ranking, prices, and the buy
// flow driven end to end through the form mock. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.shopblocks.test.mjs
// NOT covered: the shop admin's blacklist/price forms (only their model functions are exercised).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, ItemStack, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const ECO_INDEX = fileURLToPath(new URL("../../BP/scripts/eco/index.js", import.meta.url));
if (!existsSync(ECO_INDEX)) {
    test("SKIP shopblocks (no BP/scripts/eco/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { setSetting, settings } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/eco/index.js");
    const blocks = await import("../../BP/scripts/eco/blocks.js");
    const { openBlockShop } = await import("../../BP/scripts/eco/shop_blocks.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("eco").init();

    const settle = async () => {
        for (let i = 0; i < 12; i++) {
            __harness.runTicks(1);
            await Promise.resolve();
        }
    };
    const inv = (p) => p.getComponent("minecraft:inventory").container;
    const countOf = (p, id) => {
        let n = 0;
        const c = inv(p);
        for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) n += c.getItem(i).amount;
        return n;
    };

    // --- the catalogue ---------------------------------------------------------------------------

    test("the catalogue is built from the real block table and excludes what must never be sold", () => {
        const all = blocks.buyableBlocks();
        assert.ok(all.length > 300, `expected a real catalogue, got ${all.length} blocks`);
        const ids = new Set(all.map((b) => b.id));

        for (const banned of ["minecraft:bedrock", "minecraft:command_block", "minecraft:barrier", "minecraft:structure_block", "minecraft:light_block", "minecraft:budding_amethyst", "minecraft:dragon_egg", "minecraft:air"]) {
            assert.equal(ids.has(banned), false, `${banned} must never be buyable`);
            assert.equal(blocks.canBuyBlock(banned), false, `${banned} must be refused at purchase time too`);
        }
        // Something ordinary really is there.
        assert.equal(ids.has("minecraft:oak_planks"), true, "an ordinary block should be buyable");
    });

    test("blocks with no item form are skipped instead of throwing", () => {
        // water/lava/fire exist as blocks but not as items: new ItemStack(id) is not viable.
        for (const id of ["minecraft:water", "minecraft:lava", "minecraft:fire"]) {
            assert.doesNotThrow(() => blocks.hasItemForm(id), `hasItemForm(${id}) must not throw`);
            assert.equal(blocks.canBuyBlock(id), false, `${id} must not be buyable`);
        }
        assert.equal(blocks.hasItemForm("minecraft:oak_planks"), true);
    });

    test("ore, raw-ore and storage-block gens are never for sale; decorative gen blocks are (only while gen-only selling is on)", async () => {
        const { getGenTypes } = await import("../../BP/scripts/gens/registry.js");
        const { setSetting } = await import("../../BP/scripts/core/settings.js");
        const ids = new Set(blocks.buyableBlocks().map((b) => b.id));
        const types = getGenTypes();
        assert.ok(types.some((t) => t.buildable) && types.some((t) => !t.buildable), "both kinds exist");
        for (const t of types) {
            if (!t.block || t.buildable) continue;
            assert.equal(ids.has(t.block), false, `${t.block} is a valuable gen block and must not be buyable`);
            assert.equal(blocks.canBuyBlock(t.block), false, `${t.block} must be refused at purchase time`);
            assert.equal(blocks.canBuyBlock(t.product), false, `${t.product} (what it drops) is not for sale either`);
        }
        for (const id of ["minecraft:diamond_ore", "minecraft:diamond_block", "minecraft:raw_iron_block", "minecraft:lapis_block", "minecraft:obsidian"]) {
            assert.equal(blocks.canBuyBlock(id), false, `${id}: a cheap route to diamonds, iron or lapis`);
        }
        assert.equal(blocks.canBuyBlock("minecraft:cobblestone"), true, "decorative gen blocks stay buyable for building");
        assert.equal(blocks.canBuyBlock("minecraft:glowstone"), true, "glowstone is lighting - buyable");
        // With gen-only selling off, a bought block COULD be sold, so every gen block is withheld again.
        setSetting("sellOnlyGenItems", false);
        try {
            assert.equal(blocks.canBuyBlock("minecraft:cobblestone"), false, "no buy-cheap-sell-dear loop");
            assert.equal(blocks.canBuyBlock("minecraft:quartz_block"), false);
        } finally {
            setSetting("sellOnlyGenItems", true);
        }
    });

    // --- search ---------------------------------------------------------------------------------

    test("search ranks exact id first, then starts-with, then contains, and caps the list", () => {
        const planks = blocks.searchBlocks("oak_planks");
        assert.equal(planks[0].id, "minecraft:oak_planks", `exact id should win, got ${planks[0]?.id}`);

        const glass = blocks.searchBlocks("glass");
        assert.ok(glass.length > 0, "glass should match something");
        assert.ok(glass.length <= 30, `the result list is capped, got ${glass.length}`);
        const firstNonStart = glass.findIndex((b) => !b.name.toLowerCase().startsWith("glass"));
        if (firstNonStart > 0) {
            const lastStart = glass.slice(0, firstNonStart).every((b) => b.name.toLowerCase().startsWith("glass"));
            assert.ok(lastStart, "every starts-with match must come before the first contains-only match");
        }

        assert.deepEqual(blocks.searchBlocks(""), [], "an empty search returns nothing rather than everything");
        assert.deepEqual(blocks.searchBlocks("zzzznotathing"), []);
        // the owner's own example
        assert.ok(blocks.searchBlocks("moss").length > 0, "\"moss\" should find the moss blocks");
    });

    test("the curated browse lists are populated and only contain buyable blocks", () => {
        const buyable = new Set(blocks.buyableBlocks().map((b) => b.id));
        let nonEmpty = 0;
        for (const list of blocks.BROWSE_LISTS) {
            const rows = blocks.browseList(list.id);
            if (rows.length) nonEmpty++;
            for (const r of rows) assert.ok(buyable.has(r.id), `${r.id} in "${list.name}" must be buyable`);
        }
        assert.ok(nonEmpty >= 6, `most browse lists should have contents, ${nonEmpty} did`);
        assert.ok(blocks.browseList("planks").some((b) => /planks/.test(b.id)), "the Planks list holds planks");
    });

    // --- prices ---------------------------------------------------------------------------------

    test("a per-block override beats the default price, and clearing it goes back", () => {
        setSetting("blockDefaultPrice", 10);
        assert.equal(blocks.blockPrice("minecraft:oak_planks"), 10, "default applies with no override");

        blocks.setBlockPrice("minecraft:oak_planks", 250);
        assert.equal(blocks.blockPrice("minecraft:oak_planks"), 250, "override wins");
        assert.equal(blocks.blockPrice("minecraft:glass"), 10, "other blocks keep the default");

        setSetting("blockDefaultPrice", 99);
        assert.equal(blocks.blockPrice("minecraft:oak_planks"), 250, "the override still wins after the default changes");
        assert.equal(blocks.blockPrice("minecraft:glass"), 99);

        blocks.setBlockPrice("minecraft:oak_planks", 0);
        assert.equal(blocks.blockPrice("minecraft:oak_planks"), 99, "0 clears the override");
        setSetting("blockDefaultPrice", 10);
    });

    test("a nonsense default price falls back to something sane instead of free blocks", () => {
        for (const bad of [0, -5, NaN, "abc", undefined]) {
            setSetting("blockDefaultPrice", bad);
            const price = blocks.blockPrice("minecraft:glass");
            assert.ok(Number.isFinite(price) && price > 0, `default "${String(bad)}" gave price ${price}`);
        }
        setSetting("blockDefaultPrice", 10);
    });

    // --- the buy flow, end to end through the forms ------------------------------------------------

    test("Blocks -> Search -> result -> Buy: money comes out, blocks go in", async () => {
        const p = __harness.addPlayer({ name: "BlockBuyer", op: false });
        setSetting("blockDefaultPrice", 10);
        setMoney(p, 5000);

        ui.pick(p, "§lSearch...§r\n§8type part of a name");
        ui.respond(p, { formValues: ["oak_planks"] }); // the search box
        ui.pick(p, "Oak Planks\n§a$10§r §7each"); // the result list
        ui.pick(p, "Buy..."); // the entry screen
        ui.respond(p, { formValues: [32] }); // quantity slider
        ui.respond(p, { canceled: true }); // back on the results screen: close it
        ui.respond(p, { canceled: true }); // ...and the Blocks screen

        openBlockShop(p, undefined);
        await settle();

        assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must have been answered");
        assert.equal(getMoney(p), 5000 - 320, `expected 32 x $10 to be charged, balance is ${getMoney(p)}`);
        assert.equal(countOf(p, "minecraft:oak_planks"), 32, "and the blocks must be in the inventory");
        assert.ok(p.messages.some((m) => /Bought 32x Oak Planks/.test(m)), `expected a purchase message, got ${JSON.stringify(p.messages)}`);
    });

    test("buying more than fits drops the overflow at the player's feet, nothing is lost", async () => {
        const p = __harness.addPlayer({ name: "FullPockets", op: false });
        setSetting("blockDefaultPrice", 1);
        setMoney(p, 100000);
        const c = inv(p);
        for (let i = 0; i < c.size; i++) c.setItem(i, new ItemStack("minecraft:stone", 64)); // completely full

        const before = p.dimension.getEntities({ type: "minecraft:item" }).length;
        ui.pick(p, "Planks");
        ui.pick(p, "Oak Planks\n§a$1§r §7each");
        ui.pick(p, "Buy...");
        ui.respond(p, { formValues: [128] });
        ui.respond(p, { canceled: true });
        ui.respond(p, { canceled: true });

        openBlockShop(p, undefined);
        await settle();

        assert.equal(ui.takeUnansweredFailure(), null);
        assert.equal(getMoney(p), 100000 - 128, "the player still paid");
        const after = p.dimension.getEntities({ type: "minecraft:item" }).length;
        assert.ok(after > before, "the blocks that did not fit must be on the ground, not deleted");
        setSetting("blockDefaultPrice", 10);
    });

    test("a form drawn before a block was blocked cannot be replayed to buy it", async () => {
        const { buyBlockFlow } = await import("../../BP/scripts/eco/shop_blocks.js");
        const p = __harness.addPlayer({ name: "Replayer", op: false });
        setMoney(p, 5000);

        // The stale screen: this object is what the player's open form is still holding.
        const stale = { id: "minecraft:glass", name: "Glass" };
        blocks.addToBlacklist("minecraft:glass");
        blocks.invalidateBlockCache();

        ui.respond(p, { formValues: [8] }); // they answer the quantity slider as if nothing changed
        buyBlockFlow(p, stale, 64, () => undefined);
        await settle();

        assert.equal(ui.takeUnansweredFailure(), null);
        assert.equal(getMoney(p), 5000, "no money may be taken for a block that is no longer for sale");
        assert.equal(countOf(p, "minecraft:glass"), 0, "and no glass may be handed over");
        assert.ok(p.messages.some((m) => /not for sale/i.test(m)), `the player should be told, got ${JSON.stringify(p.messages)}`);

        blocks.removeFromBlacklist("minecraft:glass");
        blocks.invalidateBlockCache();
        assert.equal(blocks.canBuyBlock("minecraft:glass"), true, "unblocking puts it back");
    });

    test("a gen block cannot be bought by replaying a form either", async () => {
        const { buyBlockFlow } = await import("../../BP/scripts/eco/shop_blocks.js");
        const p = __harness.addPlayer({ name: "OreReplayer", op: false });
        setMoney(p, 5000);

        ui.respond(p, { formValues: [16] });
        buyBlockFlow(p, { id: "minecraft:diamond_ore", name: "Diamond Ore" }, 64, () => undefined);
        await settle();

        assert.equal(getMoney(p), 5000, "a gen's own block must never be purchasable");
        assert.equal(countOf(p, "minecraft:diamond_ore"), 0);
    });

    test("an id with no item form is refused at purchase time without an exception", async () => {
        const { buyBlockFlow } = await import("../../BP/scripts/eco/shop_blocks.js");
        const p = __harness.addPlayer({ name: "WaterBuyer", op: false });
        setMoney(p, 5000);
        __harness.clearExceptions();

        ui.respond(p, { formValues: [4] });
        buyBlockFlow(p, { id: "minecraft:water", name: "Water" }, 64, () => undefined);
        await settle();

        assert.deepEqual(__harness.getExceptions(), [], "a block with no item form must not throw");
        assert.equal(getMoney(p), 5000, "and must not be charged for");
    });

    test("the permanently blocked list cannot be unblocked by an admin", () => {
        assert.equal(blocks.removeFromBlacklist("minecraft:bedrock"), false, "bedrock cannot be unblocked");
        assert.equal(blocks.canBuyBlock("minecraft:bedrock"), false);
    });

    test("the shop's first screen offers Blocks and still shows the other categories", async () => {
        const { openShop } = await import("../../BP/scripts/eco/shop.js");
        const p = __harness.addPlayer({ name: "Browser", op: false });
        setMoney(p, 1234);
        const discovered = ui.discover(p);
        openShop(p, undefined);
        const declared = await discovered;
        const texts = (declared.buttons ?? []).map((b) => b.text);
        assert.ok(texts.some((t) => /Blocks/.test(t)), `Blocks should be on the shop's first screen: ${texts.join(" | ")}`);
        assert.ok(texts.some((t) => /Gen Shop/.test(t)), "gen eggs are sold in the Gen Shop, one tap away");
        assert.ok(texts.some((t) => /Tools/.test(t)), "the stored categories must still be there");
        assert.ok(/1,234/.test(String(declared.body)), `the balance belongs in the body: ${declared.body}`);
    });

    await run();
}
