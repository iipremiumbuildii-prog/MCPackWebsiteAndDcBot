// Gen blocks: every gen stands as its own recoloured block (registry.placedBlockOf, sg:genblock_<id>),
// and that block's item is its egg (scenario.genblockeggs). A gen block's loot table is empty, so its drop is made in
// script (gens/genloot.js + the roster's gens/drops.js) and handed over through the same pipeline as a
// collected vanilla drop (gens/drops_give.js): tagging, double drops, perk handlers, inventory ->
// storage -> ground. Gens of an older world still stand as the plain block until the sweep swaps them.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.genblocks.test.mjs
// NOT covered: break times and tool speed on the custom blocks (the game's), textures, and a real
// 2.1.0 ItemStack refusing an amount (the mock accepts any; stacksOf splits at maxAmount anyway).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { BlockPermutation, EnchantmentTypes, GameMode, ItemStack, system, __harness } from "../mock/server.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getStat } = await import("../../BP/scripts/core/stats.js");
const { genLore } = await import("../../BP/scripts/core/genitem.js");
const { posKey, prettyId } = await import("../../BP/scripts/core/util.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const loot = await import("../../BP/scripts/gens/genloot.js");
const { addGenDropHandler, tryRegrow } = await import("../../BP/scripts/gens/mine.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { pickUpGen } = await import("../../BP/scripts/gens/actions.js");
const { refuseReason } = await import("../../BP/scripts/gens/blockrules.js");
const { GEN_BLOCKS } = await import("../../BP/scripts/gens/genblocks.js");
const { genBlockIds } = await import("../../BP/scripts/eco/blocks.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("gens").init();

const dim = __harness.dimension();
const miner = __harness.addPlayer({ name: "GenBlockMiner", op: false });
const inv = (who = miner) => who.getComponent("minecraft:inventory").container;
const centre = (pos) => ({ x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
const itemsNear = (pos) => dim.getEntities({ type: "minecraft:item", location: centre(pos), maxDistance: 1.5 });
const said = (who, re) => who.messages.some((m) => re.test(m));
const MIN = () => 0; // every roll at its lowest
const MAX = () => 0.999999; // every roll at its highest

function typeOf(block) {
    const t = registry.findBlockType(block);
    assert.ok(t, `a default gen grows ${block}`);
    assert.match(registry.placedBlockOf(t), /^sg:genblock_/, `${t.id} has a gen block`);
    return t;
}
const COPPER = typeOf("minecraft:copper_ore");
const LAPIS = typeOf("minecraft:lapis_ore");
const CU = COPPER.product; // a gen always breaks into its own product (raw copper)
const LA = LAPIS.product;

// Rules shaped like gens/drops.js, for the formula tests (the real table is checked separately):
// vanilla's raw copper 2..5 and lapis 4..9, both with ore Fortune.
const RULES = {
    [COPPER.id]: { block: COPPER.block, item: CU, min: 2, max: 5, fortune: "ore" },
    [LAPIS.id]: { block: LAPIS.block, item: LA, min: 4, max: 9, fortune: "ore" },
};
// An admin-made gen (no gen block) with its own rule - for roll-only checks of other items.
function customWithRule(id, product, rule, block = "minecraft:stone") {
    const t = registry.getGenType(id) ?? registry.createGenType(id, { name: id, mode: "block", block, product });
    loot.setDropRules({ [t.id]: { block, item: product, ...rule } });
    return t;
}

function tool(id, enchants = {}) {
    const stack = new ItemStack(id, 1);
    const ench = stack.getComponent("minecraft:enchantable");
    for (const [name, level] of Object.entries(enchants)) ench.addEnchantment({ type: EnchantmentTypes.get(name), level });
    return stack;
}
// A gen at `pos`, standing as its gen block (or `as`: a plain block, the old-world case).
function put(pos, type, extra = {}, as = registry.placedBlockOf(type), owner = miner) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, as);
    setGen(dim, pos, { t: type.id, o: owner.id, n: owner.name, ...extra });
}
// A break as the game does it. The game drops nothing for a gen block (empty loot table).
function mine(pos, itemStack, who = miner) {
    const broken = dim.getBlock(pos).permutation;
    const ev = __harness.fireBefore("playerBreakBlock", { player: who, block: dim.getBlock(pos), dimension: dim, itemStack });
    if (ev.cancel) return ev;
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: who, block: dim.getBlock(pos), brokenBlockPermutation: broken, itemStackBeforeBreak: itemStack });
    return ev;
}
function count(itemId, who = miner) {
    let n = 0;
    const c = inv(who);
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === itemId) n += c.getItem(i).amount;
    return n;
}
function fillInventory(who = miner) {
    const c = inv(who);
    for (let i = 0; i < c.size; i++) c.setItem(i, new ItemStack("minecraft:dirt", 64));
}
function reset() {
    inv().clearAll();
    miner.messages.length = 0;
    loot.setDropRules(RULES);
    loot.setLootRandom(MIN);
}

// --- placing and regrowing ------------------------------------------------------------------------

test("every gen block the pack lists is a real block of this pack, and none is a vanilla id", () => {
    const ids = Object.values(GEN_BLOCKS);
    assert.ok(ids.length > 0);
    for (const id of ids) {
        assert.match(id, /^sg:genblock_/);
        assert.doesNotThrow(() => BlockPermutation.resolve(id), id);
    }
});

test("placing an egg puts the gen block down; the egg itself is that gen block's item", () => {
    reset();
    const egg = registry.makeGenEgg(COPPER.id, 1);
    assert.equal(egg.typeId, registry.placedBlockOf(COPPER), "the egg is the gen block's own item");
    inv().setItem(0, egg);
    miner.selectedSlotIndex = 0;
    const target = { x: 0, y: 64, z: 0 };
    __harness.fireBefore("playerInteractWithBlock", { player: miner, block: dim.getBlock({ x: 0, y: 63, z: 0 }), dimension: dim, itemStack: egg, blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    assert.equal(getGen(dim, target)?.t, COPPER.id);
    assert.equal(dim.getBlock(target).typeId, registry.placedBlockOf(COPPER));
    assert.equal(inv().getItem(0), undefined, "the egg was used");
});

test("regrow puts the gen block back, not the plain block", () => {
    reset();
    const pos = { x: 4, y: 64, z: 0 };
    put(pos, COPPER);
    mine(pos, tool("minecraft:stone_pickaxe"));
    assert.equal(dim.getBlock(pos).typeId, "minecraft:air");
    __harness.runTicks(levels.respawnDelay(COPPER, getGen(dim, pos)) + 1);
    assert.equal(dim.getBlock(pos).typeId, registry.placedBlockOf(COPPER));
    assert.equal(getGen(dim, pos).r, undefined, "regrown");
});

test("an old gen standing as the plain block is swapped by the sweep, at most 40 per sweep", () => {
    const base = { x: 1000, y: 64, z: 0 };
    const spots = Array.from({ length: 100 }, (_, i) => ({ x: base.x + (i % 10) * 2, y: 64, z: base.z + Math.floor(i / 10) * 2 }));
    for (const pos of spots) put(pos, COPPER, {}, COPPER.block);
    const swapped = () => spots.filter((p) => dim.getBlock(p).typeId === registry.placedBlockOf(COPPER)).length;
    let last = 0;
    for (let sweep = 0; sweep < 15 && last < spots.length; sweep++) {
        __harness.runTicks(20); // gens.sweep runs once every 20 ticks
        const now = swapped();
        assert.ok(now - last <= 40, `one sweep swapped ${now - last} gens`);
        last = now;
    }
    assert.equal(last, spots.length, "every old gen was reached");
    for (const pos of spots) assert.equal(getGen(dim, pos).t, COPPER.id, "still the same gen");
    for (const pos of spots) deleteGen(dim, pos);
});

test("an old gen broken as the plain block still hands over the vanilla drop, then regrows as its gen block", () => {
    reset();
    const pos = { x: 8, y: 64, z: 0 };
    put(pos, COPPER, {}, COPPER.block);
    mine(pos, tool("minecraft:stone_pickaxe"));
    dim.spawnItem(new ItemStack(CU, 3), centre(pos)); // vanilla's drop of the plain block
    __harness.runTicks(1);
    assert.equal(count(CU), 3, "collected, not made a second time by the script");
    assert.equal(itemsNear(pos).length, 0);
    __harness.runTicks(levels.respawnDelay(COPPER, getGen(dim, pos)) + 1);
    assert.equal(dim.getBlock(pos).typeId, registry.placedBlockOf(COPPER));
});

test("pick up works on a gen standing as its gen block and on an old plain one", async () => {
    reset();
    for (const [i, as] of [registry.placedBlockOf(COPPER), COPPER.block].entries()) {
        const pos = { x: 12 + i * 2, y: 64, z: 0 };
        put(pos, COPPER, {}, as);
        inv().clearAll();
        await pickUpGen(miner, dim, pos);
        assert.equal(getGen(dim, pos), undefined, `${as}: the record is gone`);
        assert.equal(dim.getBlock(pos).typeId, "minecraft:air", `${as}: the block is gone`);
        assert.equal(inv().getItem(0)?.typeId, registry.placedBlockOf(COPPER), "the egg is the gen block's item");
    }
});

// --- the drop of a gen block ----------------------------------------------------------------------

test("right tool: the drop goes into the inventory, tagged, min..max with the rolls at each end", () => {
    reset();
    const pick = tool("minecraft:stone_pickaxe");
    for (const [type, item, lo, hi, x] of [
        [COPPER, CU, 2, 5, 20],
        [LAPIS, LA, 4, 9, 22],
    ]) {
        const pos = { x, y: 64, z: 0 };
        const mined = getStat(miner, "mined");
        inv().clearAll();
        loot.setLootRandom(MIN);
        put(pos, type);
        assert.equal(mine(pos, pick).cancel, false);
        assert.equal(count(item), lo, `${type.id}: lowest roll`);
        assert.deepEqual(inv().getItem(0).getLore(), [genLore(type.name)], "tagged: sellable");
        assert.equal(getStat(miner, "mined"), mined + 1);
        inv().clearAll();
        loot.setLootRandom(MAX);
        put(pos, type);
        mine(pos, pick);
        assert.equal(count(item), hi, `${type.id}: highest roll`);
        assert.equal(itemsNear(pos).length, 0, "nothing on the ground, nothing made twice");
    }
    // Seeded rolls stay inside the range and reach both ends.
    let seed = 7;
    loot.setLootRandom(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648));
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
        const n = loot.rollDrops(LAPIS, pick, true).reduce((s, st) => s + st.amount, 0);
        assert.ok(n >= 4 && n <= 9, `lapis ${n}`);
        seen.add(n);
    }
    assert.deepEqual([...seen].sort((a, b) => a - b), [4, 5, 6, 7, 8, 9]);
});

test("the wrong tool or a fist gets nothing - and says why; Silk Touch does not beat the tier", () => {
    reset();
    const pos = { x: 24, y: 64, z: 0 };
    const mined = getStat(miner, "mined");
    for (const held of [tool("minecraft:wooden_pickaxe"), undefined, tool("minecraft:diamond_shovel"), tool("minecraft:wooden_pickaxe", { silk_touch: 1 })]) {
        put(pos, COPPER);
        assert.equal(mine(pos, held).cancel, false, "the block always breaks");
        assert.equal(dim.getBlock(pos).typeId, "minecraft:air");
        assert.equal(inv().getItem(0), undefined, `${held?.typeId ?? "fist"}: nothing`);
        assert.equal(itemsNear(pos).length, 0);
    }
    __harness.runTicks(1);
    assert.ok(said(miner, /Nothing dropped - §fCopper Ore§c needs a stone pickaxe or better/), miner.messages.join(" | "));
    assert.equal(getStat(miner, "mined"), mined, "not counted as mined");
});

test("creative breaks drop nothing and give no hint, as in vanilla", () => {
    reset();
    const pos = { x: 26, y: 64, z: 0 };
    put(pos, COPPER);
    __harness.runTicks(60); // past the hint throttle
    miner.messages.length = 0;
    miner.setGameMode(GameMode.Creative);
    mine(pos, undefined);
    __harness.runTicks(1);
    miner.setGameMode(GameMode.Survival);
    assert.equal(inv().getItem(0), undefined);
    assert.equal(itemsNear(pos).length, 0);
    assert.ok(!said(miner, /Nothing dropped/));
});

test("Silk Touch: a 'self' rule gives the block itself; a silk-only rule gives nothing without it", () => {
    reset();
    loot.setDropRules({
        [COPPER.id]: { ...RULES[COPPER.id], silk: "self" },
        [LAPIS.id]: { block: LAPIS.block, min: 0, max: 0, silk: "self" }, // like glass: only Silk Touch
    });
    const silk = tool("minecraft:stone_pickaxe", { silk_touch: 1 });
    const plain = tool("minecraft:stone_pickaxe");
    const a = { x: 28, y: 64, z: 0 };
    put(a, COPPER);
    mine(a, silk);
    assert.equal(count(COPPER.block), 1, "the vanilla block, once");
    assert.equal(count(CU), 0);
    const b = { x: 30, y: 64, z: 0 };
    put(b, LAPIS);
    mine(b, plain);
    assert.equal(count(LAPIS.block), 0, "silk-only without Silk Touch: nothing");
    put(b, LAPIS);
    mine(b, silk);
    assert.equal(count(LAPIS.block), 1, "with it: the block");
    assert.equal(itemsNear(a).length + itemsNear(b).length, 0);
});

test("Fortune on an ore: x1 with chance 2/(L+2), else x2..x(L+1) - within vanilla bounds", () => {
    reset();
    const pos = { x: 32, y: 64, z: 0 };
    const f3 = tool("minecraft:iron_pickaxe", { fortune: 3 });
    loot.setLootRandom(MAX);
    put(pos, COPPER);
    mine(pos, f3);
    assert.equal(count(CU), 20, "5 x 4 at the top");
    inv().clearAll();
    loot.setLootRandom(MIN);
    put(pos, COPPER);
    mine(pos, f3);
    assert.equal(count(CU), 2, "2 x 1 at the bottom");

    let seed = 99;
    loot.setLootRandom(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648));
    for (const level of [1, 2, 3]) {
        const tally = new Map();
        const N = 6000;
        for (let i = 0; i < N; i++) {
            const m = loot.oreMultiplier(level);
            assert.ok(m >= 1 && m <= level + 1, `x${m} at Fortune ${level}`);
            tally.set(m, (tally.get(m) ?? 0) + 1);
        }
        assert.ok(Math.abs(tally.get(1) / N - 2 / (level + 2)) < 0.03, `Fortune ${level}: x1 ${tally.get(1) / N}`);
        for (let m = 2; m <= level + 1; m++) assert.ok(Math.abs(tally.get(m) / N - 1 / (level + 2)) < 0.03, `Fortune ${level}: x${m}`);
    }
    // Without Fortune, or on a rule with no fortune kind, the count is the plain roll.
    loot.setLootRandom(MAX);
    assert.equal(loot.rollDrops(COPPER, tool("minecraft:iron_pickaxe"), true)[0].amount, 5);
    loot.setDropRules({ [COPPER.id]: { ...RULES[COPPER.id], fortune: undefined } });
    assert.equal(loot.rollDrops(COPPER, f3, true)[0].amount, 5);
});

test("the 'add' kind: + 0..L, capped at cap (and uncapped without one)", () => {
    reset();
    const f3 = tool("minecraft:iron_pickaxe", { fortune: 3 });
    const sum = (stacks) => stacks.reduce((s, st) => s + st.amount, 0);
    const glow = customWithRule("test_glow", "minecraft:glowstone_dust", { min: 2, max: 4, fortune: "add", cap: 4 }, "minecraft:glowstone");
    loot.setLootRandom(MAX);
    assert.equal(sum(loot.rollDrops(glow, f3, true)), 4, "4 + 3 capped at 4");
    loot.setLootRandom(MIN);
    assert.equal(sum(loot.rollDrops(glow, f3, true)), 2);
    const red = customWithRule("test_redstone", "minecraft:redstone", { min: 4, max: 5, fortune: "add" }, "minecraft:redstone_ore");
    loot.setLootRandom(MAX);
    assert.equal(sum(loot.rollDrops(red, f3, true)), 8, "5 + 3, no cap");
    assert.equal(sum(loot.rollDrops(red, tool("minecraft:iron_pickaxe"), true)), 5, "no Fortune: no bonus");
    // end to end on a gen block, capped
    loot.setDropRules({ [COPPER.id]: { block: COPPER.block, item: CU, min: 2, max: 4, fortune: "add", cap: 4 } });
    const pos = { x: 34, y: 64, z: 0 };
    put(pos, COPPER);
    mine(pos, f3);
    assert.equal(count(CU), 4);
});

test("stacks respect the item's max stack size (an admin's product x 100 of a 16-stack item)", () => {
    reset();
    __harness.setMaxStack("minecraft:ender_pearl", 16);
    const pearl = customWithRule("test_pearl", "minecraft:ender_pearl", { min: 100, max: 100 });
    const stacks = loot.rollDrops(pearl, tool("minecraft:stone_pickaxe"), true);
    assert.deepEqual(stacks.map((s) => s.amount), [16, 16, 16, 16, 16, 16, 4]);
    assert.ok(stacks.every((s) => s.amount <= s.maxAmount));
    assert.deepEqual(loot.rollDrops(pearl, tool("minecraft:stone_pickaxe"), false), [], "not harvested: nothing");
    const bad = customWithRule("test_bad_item", "minecraft:not_an_item", { min: 1, max: 1 });
    assert.deepEqual(loot.rollDrops(bad, tool("minecraft:stone_pickaxe"), true), [], "an unknown item makes nothing (and does not throw)");
});

test("a rule that no longer fits the gen (an admin changed its product or block) gives way to the product", () => {
    reset();
    assert.equal(loot.dropRuleOf(COPPER), RULES[COPPER.id], "the table's own entry");
    loot.setDropRules({ [COPPER.id]: { ...RULES[COPPER.id], item: "minecraft:diamond" } });
    const avg = COPPER.productAmount; // 3.5: the average of the ore's 2-5
    assert.deepEqual(loot.dropRuleOf(COPPER), { item: CU, min: Math.floor(avg), max: Math.ceil(avg) }, "another item: the product, rolled so the average stays");
    loot.setDropRules({ [COPPER.id]: { ...RULES[COPPER.id], block: "minecraft:iron_ore" } });
    assert.equal(loot.dropRuleOf(COPPER).fortune, undefined, "another block: the product, no Fortune");
    loot.setDropRules({});
    const admin = registry.createGenType("test_plain", { name: "Test Plain", mode: "block", block: "minecraft:oak_log", product: "minecraft:oak_log", productAmount: 2 });
    assert.deepEqual(loot.dropRuleOf(admin), { item: "minecraft:oak_log", min: 2, max: 2 }, "an admin-made gen: its product x amount");
});

// --- the shared pipeline ---------------------------------------------------------------------------

test("a full inventory sends the drop to the gen's storage; a full storage leaves the rest on the gen, tagged", () => {
    reset();
    loot.setDropRules({ [COPPER.id]: { block: COPPER.block, item: COPPER.product, min: 2, max: 5 } });
    const pos = { x: 36, y: 64, z: 0 };
    put(pos, COPPER);
    fillInventory();
    mine(pos, tool("minecraft:stone_pickaxe"));
    assert.equal(getGen(dim, pos).c, 2, "both went into the gen's storage");
    assert.equal(itemsNear(pos).length, 0);
    const told = `Inventory full - §f2 ${prettyId(COPPER.product)}§e went into this gen's storage`;
    assert.ok(miner.messages.some((m) => m.includes(told)), miner.messages.join(" | "));

    __harness.runTicks(100); // one "inventory full" message per five seconds
    miner.messages.length = 0;
    const cap = levels.capacityOf({});
    put(pos, COPPER, { c: cap - 1 });
    loot.setLootRandom(MAX);
    mine(pos, tool("minecraft:stone_pickaxe"));
    assert.equal(getGen(dim, pos).c, cap, "filled to the top");
    const ground = itemsNear(pos).map((e) => e.getComponent("minecraft:item").itemStack);
    assert.equal(ground.reduce((s, st) => s + st.amount, 0), 4, "the other 4 on the gen - 5 in all, none lost or doubled");
    assert.deepEqual(ground[0].getLore(), [genLore(COPPER.name)], "still sellable");
    assert.ok(said(miner, /inventory and this gen's storage are full/), miner.messages.join(" | "));
    for (const e of itemsNear(pos)) e.remove();
    inv().clearAll();
});

test("a double-drops event doubles a gen block's drop", () => {
    reset();
    levels.setGenEventSource({ doubleDrops: () => true });
    try {
        const pos = { x: 38, y: 64, z: 0 };
        put(pos, COPPER);
        mine(pos, tool("minecraft:stone_pickaxe"));
        assert.equal(count(CU), 4, "2 + a copy of 2");
    } finally {
        levels.setGenEventSource(undefined);
    }
});

test("a perk drop handler sees the gen block's stacks, tagged and with the double copies; what it keeps back never arrives", () => {
    reset();
    const perky = __harness.addPlayer({ name: "PerkMiner", op: false });
    const calls = [];
    let keep = true;
    addGenDropHandler(
        (player, stacks, type) => {
            calls.push({ who: player.name, type: type.id, stacks: stacks.map((s) => ({ id: s.typeId, n: s.amount, lore: s.getLore() })) });
            return keep ? stacks : [];
        },
        (p) => p.id === perky.id,
    );
    levels.setGenEventSource({ doubleDrops: () => true });
    try {
        const pos = { x: 40, y: 64, z: 0 };
        put(pos, COPPER, {}, undefined, perky);
        mine(pos, tool("minecraft:stone_pickaxe"), perky);
        assert.equal(calls.length, 1);
        assert.deepEqual(calls[0], {
            who: "PerkMiner",
            type: COPPER.id,
            stacks: [
                { id: CU, n: 2, lore: [genLore(COPPER.name)] },
                { id: CU, n: 2, lore: [genLore(COPPER.name)] },
            ],
        });
        assert.equal(count(CU, perky), 4);

        keep = false; // e.g. Auto-Sell: it sold them, so none may arrive
        inv(perky).clearAll();
        put(pos, COPPER, {}, undefined, perky);
        mine(pos, tool("minecraft:stone_pickaxe"), perky);
        assert.equal(calls.length, 2);
        assert.equal(count(CU, perky), 0);
        assert.equal(itemsNear(pos).length, 0);
    } finally {
        levels.setGenEventSource(undefined);
    }
    // Everyone else is not handed to the handler.
    const pos = { x: 42, y: 64, z: 0 };
    put(pos, COPPER);
    mine(pos, tool("minecraft:stone_pickaxe"));
    assert.equal(calls.length, 2);
    assert.equal(count(CU), 2);
});

test("items somebody left lying on a gen block are not taken by its break", () => {
    reset();
    const pos = { x: 44, y: 64, z: 0 };
    put(pos, COPPER);
    dim.spawnItem(new ItemStack("minecraft:bread", 3), centre(pos));
    mine(pos, tool("minecraft:stone_pickaxe"));
    __harness.runTicks(3);
    assert.equal(count("minecraft:bread"), 0);
    const left = itemsNear(pos).map((e) => e.getComponent("minecraft:item").itemStack);
    assert.equal(left.length, 1);
    assert.deepEqual(left[0].getLore(), [], "left alone, not tagged");
    for (const e of itemsNear(pos)) e.remove();
});

// --- the real rule table --------------------------------------------------------------------------

test("the roster's rules: every default gen with a gen block drops its own product", () => {
    loot.setDropRules(); // the real gens/drops.js
    for (const type of registry.getGenTypes()) {
        if (type.custom || !/^sg:genblock_/.test(registry.placedBlockOf(type) ?? "")) continue;
        const rule = loot.dropRuleOf(type);
        assert.equal(rule.block, type.block, `${type.id} has its own entry in gens/drops.js`);
        assert.equal(rule.item, type.product, `${type.id} breaks into its product`);
        assert.ok(rule.min >= 1 && rule.max >= rule.min, `${type.id} ${rule.min}..${rule.max}`);
    }
    // end to end with the real table: copper at both ends of its range
    const rule = loot.dropRuleOf(COPPER);
    const pos = { x: 46, y: 64, z: 0 };
    for (const [roll, want] of [
        [MIN, rule.min],
        [MAX, rule.max],
    ]) {
        inv().clearAll();
        loot.setLootRandom(roll);
        put(pos, COPPER);
        mine(pos, tool("minecraft:stone_pickaxe"));
        assert.equal(count(COPPER.product), want);
    }
    loot.setLootRandom(MIN);
});

// --- everything else that must see a gen block as its block ---------------------------------------

test("quests, the block shop and 'make any block a gen' see a gen block for what it is", () => {
    const genBlock = registry.placedBlockOf(COPPER);
    assert.equal(loot.vanillaBlockOf(genBlock), COPPER.block, "a break quest counts it as the ore");
    assert.equal(loot.vanillaBlockOf("minecraft:stone"), "minecraft:stone");
    assert.ok(genBlockIds().has(genBlock), "never sold in Shop > Blocks");
    assert.ok(refuseReason(genBlock), "cannot itself be made a gen");
    assert.equal(registry.isGenBlockOf(COPPER, genBlock), true);
    assert.equal(registry.isGenBlockOf(COPPER, COPPER.block), true, "an old world's plain block counts too");
    assert.equal(registry.isGenBlockOf(COPPER, "minecraft:dirt"), false);
});

test("a gen block never falls; a plain gravity block (a gen with no gen block) still needs a floor", () => {
    const plain = registry.createGenType("test_gravel", { name: "Test Gravel", mode: "block", block: "minecraft:gravel", product: "minecraft:gravel" });
    assert.equal(registry.placedBlockOf(plain), "minecraft:gravel", "an admin-made gen has no gen block");
    const air = { x: 60, y: 90, z: 0 };
    deleteGen(dim, air);
    setGen(dim, air, { t: plain.id, o: miner.id, n: miner.name, r: 0 });
    assert.equal(tryRegrow(posKey(dim, air)), false, "no floor: not yet");
    __harness.runTicks(21);
    assert.equal(dim.getBlock(air).typeId, "minecraft:air", "no floor: the plain gravel waits");
    dim.setBlockType({ x: 60, y: 89, z: 0 }, "minecraft:stone");
    __harness.runTicks(21);
    assert.equal(dim.getBlock(air).typeId, "minecraft:gravel", "with a floor it grows");

    const gravityGen = registry.getGenTypes().find((t) => !t.custom && /(^|_)(sand|gravel|concrete_powder)$/.test(t.block.split(":").pop()) && /^sg:genblock_/.test(registry.placedBlockOf(t) ?? ""));
    if (gravityGen) {
        const pos = { x: 62, y: 90, z: 0 };
        deleteGen(dim, pos);
        setGen(dim, pos, { t: gravityGen.id, o: miner.id, n: miner.name, r: 0 });
        __harness.runTicks(21);
        assert.equal(dim.getBlock(pos).typeId, registry.placedBlockOf(gravityGen), `${gravityGen.id}: grows in mid-air`);
    }
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
