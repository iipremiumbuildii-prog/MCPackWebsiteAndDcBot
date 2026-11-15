// The 29 pack gens whose block survival cannot obtain (tools/roster_data.mjs UNOBTAINABLE_GENS: bedrock,
// command blocks, farmland, infested blocks...) are out of the shop: not in the Gen Shop, the creative
// Generators group or any gen's `next` (price anchor). Their products sell ONLY with their gen's tag, at the price of
// what the gen in the tag produces (the owner: sell on the tag, not the item - a dyed shulker sells as
// its gen's own), never untagged; V6 put back the prices V5 took out of old worlds. Shop > Blocks never
// sells those blocks; a gen already placed keeps mining and its upgrades have a finite, positive price. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.unobtainable.test.mjs
// NOT covered: the gen block files in BP/blocks (tools/make_genblocks.mjs) - only the rule it follows.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { contents, gridPos } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
const { roundMoney } = await import("../../BP/scripts/core/util.js");
const { priceIdOf } = await import("../../BP/scripts/eco/sell.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen } = await import("../../BP/scripts/gens/storage.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const prices = await import("../../BP/scripts/eco/prices.js");
const { genShopTypes } = await import("../../BP/scripts/eco/genshop.js");
const blocks = await import("../../BP/scripts/eco/blocks.js");
const { UNOBTAINABLE_GENS } = await import("../../tools/roster_data.mjs");
const { inCreative } = await import("../../tools/genblock_rules.mjs");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

const HIDDEN = [
    "farmland", "grass_path", "petrified_oak_slab", "petrified_oak_double_slab", "frosted_ice",
    "infested_stone", "infested_cobblestone", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks", "infested_chiseled_stone_bricks",
    "air", "fire", "structure_void", "mob_spawner", "flowing_water", "flowing_lava", "bedrock", "barrier", "end_portal_frame",
    "command_block", "chain_command_block", "repeating_command_block", "structure_block", "portal", "end_portal", "end_gateway", "water", "lava",
];
// what those gens make that survival cannot get: sells only with its gen's tag, never for sale in Shop > Blocks
const UNSELLABLE = [
    "farmland", "grass_path", "petrified_oak_slab", "frosted_ice", "infested_stone", "infested_cobblestone", "infested_stone_bricks",
    "infested_mossy_stone_bricks", "infested_cracked_stone_bricks", "infested_chiseled_stone_bricks", "structure_void", "mob_spawner",
    "bedrock", "barrier", "end_portal_frame", "command_block", "chain_command_block", "repeating_command_block", "structure_block",
].map((b) => `minecraft:${b}`);
// what they make that survival CAN get: still sells
const STILL_SELLS = ["glass_bottle", "fire_charge", "water_bucket", "lava_bucket", "crying_obsidian", "ender_eye", "ender_pearl", "oak_slab"].map((b) => `minecraft:${b}`);
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const dim = __harness.dimension();

test("the 29 are hidden: not in the Gen Shop, not in the creative group, never another gen's price anchor", () => {
    assert.deepEqual([...UNOBTAINABLE_GENS].sort(), [...HIDDEN].sort(), "tools/roster_data.mjs lists exactly these");
    const sold = new Set(genShopTypes().map((t) => t.id));
    assert.equal(sold.size, 396, "the Gen Shop sells the 396 obtainable pack gens");
    for (const id of HIDDEN) {
        const t = byId.get(id);
        assert.ok(t, `${id} is still a gen type (placed ones keep working)`);
        assert.ok(t.price === 0 && t.legacy === true && t.unobtainable === true, `${id}: price 0, legacy-like`);
        assert.ok(!sold.has(id), `${id} is not in the Gen Shop`);
        assert.equal(inCreative(t), false, `${id} is not in the creative Generators group`);
        assert.equal(t.buildable, undefined, `${id}: its block is not buyable`);
    }
    const into = DEFAULT_GEN_TYPES.filter((t) => HIDDEN.includes(t.next)).map((t) => `${t.id} -> ${t.next}`);
    assert.deepEqual(into, [], "no gen is priced like a hidden one");
    const top = [...genShopTypes()].sort((a, b) => b.rung - a.rung)[0];
    assert.equal(top.id, "obsidian", "the top sold gen");
    assert.equal(top.next, undefined, "and it has no next");
    assert.equal(byId.get("hay_block").next, "acacia_double_slab", "the ladder steps over farmland");
    assert.equal(byId.get("trapped_chest").next, "white_shulker_box", "and over frosted ice + the 6 infested");
});

test("the tag decides: bedrock from its own gen sells, creative bedrock never; a dyed item sells as its gen's product", async () => {
    for (const id of UNSELLABLE) assert.ok(prices.getPrice(id) > 0, `${id} is priced (V6) - for what its own gen tagged`);
    for (const id of STILL_SELLS) assert.ok(prices.getPrice(id) > 0, `${id} still sells`);
    const name = (id) => byId.get(id).name;
    const p = __harness.addPlayer({ name: "BedrockSeller", op: false });
    const inv = p.getComponent("minecraft:inventory").container;
    inv.setItem(0, new ItemStack("minecraft:bedrock", 5)); // creative bedrock: no tag
    p.selectedSlotIndex = 0;
    setMoney(p, 0);
    __harness.runCommand(p, "sell hand");
    __harness.runTicks(2);
    assert.equal(getMoney(p), 0, "/sell hand paid nothing for untagged bedrock");
    assert.ok(p.messages.length > 0, "and said so");

    // "if someone dyes a shulker then it sells for more but it's from a worse gen": it sells as the gen's own
    const white = byId.get("white_shulker_box").product;
    assert.ok(prices.getPrice("minecraft:purple_shulker_box") > prices.getPrice(white), "sanity: the purple box is worth more");
    const dyed = tagGenItem(new ItemStack("minecraft:purple_shulker_box", 1), name("white_shulker_box"));
    assert.equal(priceIdOf(dyed), white, "priced as the white shulker box gen's product");
    assert.equal(priceIdOf(tagGenItem(new ItemStack("minecraft:coal", 1), "Some Gen That Is Gone")), "minecraft:coal", "a tag naming no gen: the item's own price");
    inv.setItem(1, tagGenItem(new ItemStack("minecraft:bedrock", 2), name("bedrock")));
    inv.setItem(2, dyed);
    __harness.runCommand(p, "sellall");
    __harness.runTicks(2);
    assert.deepEqual(contents(inv), { "minecraft:bedrock": 5 }, "the tagged ones sold, the untagged bedrock stayed");
    const want = roundMoney(prices.getPrice("minecraft:bedrock") * 2 + prices.getPrice(white));
    assert.equal(getMoney(p), want, "bedrock at its gen's price, the purple box as a white one");
});

test("Shop > Blocks never sells them, whatever the editable blacklist says", () => {
    for (const id of [...UNSELLABLE, "minecraft:petrified_oak_double_slab", "minecraft:water", "minecraft:lava", "minecraft:fire", "minecraft:portal"]) {
        assert.ok(blocks.HARD_BLACKLIST.includes(id), `${id} is on the hard blacklist`);
        assert.equal(blocks.removeFromBlacklist(id), false, `${id} cannot be unblocked`);
        assert.equal(blocks.canBuyBlock(id), false, `${id} cannot be bought`);
    }
});

test("a world that ran V5 (its unobtainable prices were taken out) gets them back with V6; an admin's price stays; once", () => {
    const D = prices.DEFAULT_PRICES;
    prices.setPrice("minecraft:bedrock", 0); // what V5's migrateDroppedPrices left behind
    prices.setPrice("minecraft:farmland", 0);
    prices.setPrice("minecraft:command_block", 777.77); // an admin's own price
    setSetting("econDroppedV1Removed", true);
    setSetting("econV6Migrated", false);
    assert.ok(prices.migrateEconomy() >= 2);
    assert.equal(prices.getPrice("minecraft:bedrock"), roundMoney(D["minecraft:bedrock"]), "bedrock is priced again");
    assert.equal(prices.getPrice("minecraft:farmland"), roundMoney(D["minecraft:farmland"]));
    assert.equal(prices.getPrice("minecraft:command_block"), 777.77, "an admin-set price is kept");
    assert.equal(prices.migrateEconomy(), 0, "once per world");
    // and the old drop migration leaves a priced-again item alone, even run again
    setSetting("econDroppedV1Removed", false);
    assert.equal(prices.migrateDroppedPrices(), 0);
    assert.equal(prices.getPrice("minecraft:bedrock"), roundMoney(D["minecraft:bedrock"]));
    assert.equal(settings().econDroppedV1Removed, true);
    prices.setPrice("minecraft:command_block", D["minecraft:command_block"]);
});

test("a placed bedrock gen still mines, and its upgrades and Evolve (tiers) have a finite, positive price", () => {
    const owner = __harness.addPlayer({ name: "BedrockOwner", op: false, location: { x: 6000, y: 65, z: 6000 } });
    const inv = owner.getComponent("minecraft:inventory").container;
    const pos = gridPos(0, { x: 6000, y: 64, z: 6000 });
    inv.setItem(0, registry.makeGenEgg("bedrock", 1));
    owner.selectedSlotIndex = 0;
    __harness.fireBefore("playerInteractWithBlock", { player: owner, block: dim.getBlock({ ...pos, y: pos.y - 1 }), dimension: dim, itemStack: inv.getItem(0), blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    assert.equal(getGen(dim, pos)?.t, "bedrock", "an old bedrock egg still places");
    inv.clearAll();
    const pick = new ItemStack("minecraft:netherite_pickaxe", 1);
    const broken = dim.getBlock(pos).permutation;
    const ev = __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock(pos), dimension: dim, itemStack: pick });
    assert.ok(!ev.cancel, "it can be mined");
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: owner, block: dim.getBlock(pos), brokenBlockPermutation: broken, itemStackBeforeBreak: pick, dimension: dim });
    __harness.runTicks(3);
    assert.equal(contents(inv)["minecraft:bedrock"], 1, "and gives its bedrock");
    const t = registry.getGenType("bedrock");
    const next = registry.getGenType(t.next);
    assert.ok(next && next.price > 0, `it is priced like a sold gen (${t.next})`);
    const costs = {
        basePrice: levels.basePrice(t), autoMiner: levels.autoMinerCost(t), level0: levels.levelCost(t, 0), storage0: levels.storageCost(t, 0),
        toV2: levels.tierCost(t, 1), toV5: levels.tierCost(t, 4),
    };
    for (const [k, v] of Object.entries(costs)) assert.ok(Number.isFinite(v) && v > 0, `${k}: $${v}`);
    assert.equal(levels.basePrice(t), roundMoney(next.price * 0.97), "priced at 97% of the sold gen its next names - Evolve included");
    for (const id of HIDDEN) {
        const h = registry.getGenType(id);
        for (const v of [levels.basePrice(h), levels.autoMinerCost(h), levels.levelCost(h, 4), levels.tierCost(h, 1)]) assert.ok(Number.isFinite(v) && v > 0, `${id}: $${v}`);
    }
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
