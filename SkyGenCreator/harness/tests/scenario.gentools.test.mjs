// Gens break exactly like the normal block: always, with the game's own tool rules for what drops
// (gold ore with a shovel or a fist: broken, nothing; with an iron pickaxe: raw gold). A full
// inventory sends the rest of the drop into the gen's own storage. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.gentools.test.mjs
// NOT covered: vanilla's own drop (the mock has none - each test spawns it where vanilla would, or
// spawns nothing where vanilla would drop nothing),
// real break times, and blocks whose tool comes from their vanilla tags (the mock's blocks have none).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getStat } = await import("../../BP/scripts/core/stats.js");
const { genLore, tagGenItem } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen, setGen, deleteGen, addTrust } = await import("../../BP/scripts/gens/storage.js");
const { capacityOf } = await import("../../BP/scripts/gens/levels.js");
const tools = await import("../../BP/scripts/gens/tools.js");
const { vanillaTool } = await import("../../tools/roster_data.mjs");
const { openGenMenu } = await import("../../BP/scripts/gens/menu.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("gens").init();

const dim = __harness.dimension();
const miner = __harness.addPlayer({ name: "ToolMiner", op: false });
const inv = (who) => who.getComponent("minecraft:inventory").container;
const centre = (pos) => ({ x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
const itemsNear = (pos) => dim.getEntities({ type: "minecraft:item", location: centre(pos), maxDistance: 1.5 });
const tool = (id) => new ItemStack(`minecraft:${id}`, 1);
const said = (who, re) => who.messages.some((m) => re.test(m));

function put(pos, typeId, extra = {}, owner = miner) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, registry.getGenType(typeId).block);
    setGen(dim, pos, { t: typeId, o: owner.id, n: owner.name, ...extra });
}
// A whole break as the game does it: the before event (with what is in hand), the block going, the
// after event, then vanilla's drop (if any) a tick later. A gen block's loot table is empty, so the
// game drops nothing for one - its drop is made by the script (scenario.genblocks covers that).
function mine(pos, itemStack, drop, who = miner) {
    const broken = dim.getBlock(pos).permutation;
    const ev = __harness.fireBefore("playerBreakBlock", { player: who, block: dim.getBlock(pos), dimension: dim, itemStack });
    if (ev.cancel) {
        __harness.runTicks(1);
        return ev;
    }
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: who, block: dim.getBlock(pos), brokenBlockPermutation: broken });
    if (drop && !broken.typeId.startsWith("sg:genblock_")) dim.spawnItem(drop, centre(pos));
    __harness.runTicks(1);
    return ev;
}
function fillInventory(except = -1) {
    const c = inv(miner);
    c.clearAll();
    for (let i = 0; i < c.size; i++) if (i !== except) c.setItem(i, new ItemStack("minecraft:dirt", 64));
}

test("every default gen's block has its tool worked out, and the rules match vanilla", () => {
    // The 486-gen roster has glass, flowers, crops, redstone parts... that anything mines. Which blocks
    // those are is the roster's vanilla table (tools/roster_data.mjs vanillaTool, written from the wiki
    // independently of gens/tools.js); scenario.roster checks kind and tier for every gen, this only
    // makes sure tools.js never silently lets a tool block fall through to "anything" (or the reverse).
    const wrong = [];
    for (const t of DEFAULT_GEN_TYPES) {
        const id = t.block.replace("minecraft:", "");
        const need = tools.toolFor(t.block);
        const truth = vanillaTool(t.block);
        if (!!need !== !!truth) wrong.push(`${id}: tools.js ${need ? need.kind : "anything"}, vanilla ${truth ? truth.kind : "anything"}`);
    }
    assert.deepEqual(wrong, [], `tools.js and vanilla disagree on whether a tool is needed:\n${wrong.join("\n")}`);
    const anything = DEFAULT_GEN_TYPES.filter((t) => !tools.toolFor(t.block)).map((t) => t.block.replace("minecraft:", ""));
    for (const id of ["glowstone", "honeycomb_block", "tinted_glass", "resin_block", "glass", "poppy", "torch", "lever"]) {
        if (DEFAULT_GEN_TYPES.some((t) => t.block === `minecraft:${id}`)) assert.ok(anything.includes(id), `${id} takes anything`);
    }
    const want = {
        cobblestone: "pickaxe 1", stone: "pickaxe 1", sandstone: "pickaxe 1", coal_ore: "pickaxe 1", nether_gold_ore: "pickaxe 1",
        mud_bricks: "pickaxe 1", packed_mud: "pickaxe 1", white_concrete: "pickaxe 1",
        iron_ore: "pickaxe 2", lapis_block: "pickaxe 2", raw_copper_block: "pickaxe 2", waxed_oxidized_copper_grate: "pickaxe 2",
        diamond_ore: "pickaxe 3", gold_block: "pickaxe 3", lit_redstone_ore: "pickaxe 3",
        obsidian: "pickaxe 4", ancient_debris: "pickaxe 4", netherite_block: "pickaxe 4",
        oak_log: "axe 1", crimson_stem: "axe 1", bamboo_block: "axe 1", pumpkin: "axe 1", melon_block: "axe 1",
        clay: "shovel 1", soul_soil: "shovel 1", red_sand: "shovel 1", white_concrete_powder: "shovel 1", grass_block: "shovel 1",
        hay_block: "hoe 1", moss_block: "hoe 1", nether_wart_block: "hoe 1", dried_kelp_block: "hoe 1",
        white_wool: "shears 1",
    };
    for (const [id, text] of Object.entries(want)) {
        const need = tools.toolFor(`minecraft:${id}`);
        assert.equal(need && `${need.kind} ${need.tier}`, text, id);
    }
    assert.equal(tools.toolFor("minecraft:mossy_cobblestone").kind, "pickaxe", "mossy is not moss");

    // Only the pickaxe blocks drop nothing by hand; logs, dirt and hay drop for a fist too.
    for (const id of ["gold_ore", "cobblestone", "obsidian", "mud_bricks"]) assert.ok(tools.requiredTool(`minecraft:${id}`), id);
    for (const id of ["oak_log", "clay", "hay_block", "glowstone", "conduit", "packed_mud"]) assert.equal(tools.requiredTool(`minecraft:${id}`), undefined, id);
});

test("held items: kind and tier, and who can harvest what", () => {
    assert.deepEqual(tools.toolOf(tool("diamond_pickaxe")), { kind: "pickaxe", tier: 4 });
    assert.deepEqual(tools.toolOf(tool("golden_axe")), { kind: "axe", tier: 1 });
    assert.deepEqual(tools.toolOf(tool("copper_pickaxe")), { kind: "pickaxe", tier: 2 });
    assert.deepEqual(tools.toolOf(tool("netherite_shovel")), { kind: "shovel", tier: 5 });
    assert.equal(tools.toolOf(tool("stick")), undefined);
    assert.equal(tools.toolOf(undefined), undefined, "an empty hand");
    const iron = tools.toolFor("minecraft:iron_ore");
    assert.equal(tools.canHarvest(tool("stone_pickaxe"), iron), true);
    assert.equal(tools.canHarvest(tool("wooden_pickaxe"), iron), false);
    assert.equal(tools.canHarvest(tool("iron_axe"), iron), false, "right tier, wrong tool");
    assert.equal(tools.canHarvest(undefined, iron), false);
    assert.equal(tools.canHarvest(undefined, undefined), true, "a block with no tool takes anything");
    assert.equal(tools.toolText(iron), "a stone pickaxe or better");
    assert.equal(tools.toolText(tools.toolFor("minecraft:diamond_ore")), "an iron pickaxe or better");
    assert.equal(tools.toolText(tools.toolFor("minecraft:oak_log")), "an axe");
});

test("a gen always breaks like the normal block; a shovel or a fist on gold ore gets nothing", () => {
    const shovelPos = { x: 0, y: 64, z: 0 };
    const fistPos = { x: 2, y: 64, z: 0 };
    const pickPos = { x: 4, y: 64, z: 0 };
    for (const pos of [shovelPos, fistPos, pickPos]) put(pos, "gold");
    inv(miner).clearAll();
    const mined = getStat(miner, "mined");

    // vanilla drops nothing for the wrong tool, so the test spawns nothing
    const shovel = mine(shovelPos, tool("diamond_shovel"));
    assert.equal(shovel.cancel, false, "the break is never stopped");
    // it really broke - and is already back: gens respawn a tick after the break, no cooldown
    assert.equal(dim.getBlock(shovelPos).typeId, registry.placedBlockOf(registry.getGenType("gold")), "broken and back at once");
    __harness.runTicks(3); // the second look for a late drop, then the (deferred) message
    assert.ok(said(miner, /Nothing dropped - §fGold Ore§c needs an iron pickaxe or better/), miner.messages.slice(-2).join(" | "));
    assert.equal(getStat(miner, "mined"), mined, "a break that could get nothing is not counted as mined");
    assert.equal(getGen(dim, shovelPos)?.t, "gold", "still a gen");
    __harness.runTicks(60); // clears the message throttle
    assert.equal(dim.getBlock(shovelPos).typeId, registry.placedBlockOf(registry.getGenType("gold")), "still standing as its gen block");

    miner.messages.length = 0;
    assert.equal(mine(fistPos, undefined).cancel, false, "a fist breaks it too");
    __harness.runTicks(3);
    assert.ok(said(miner, /Nothing dropped/));
    assert.equal(mine(pickPos, tool("stone_pickaxe")).cancel, false, "a stone pickaxe is too weak for gold, as in vanilla");
    assert.equal(getStat(miner, "mined"), mined);

    __harness.runTicks(200);
    miner.messages.length = 0;
    mine(pickPos, tool("iron_pickaxe"), new ItemStack("minecraft:raw_gold", 1));
    __harness.runTicks(2);
    assert.equal(inv(miner).getItem(0)?.typeId, "minecraft:raw_gold", "an iron pickaxe gets the drop, straight into the inventory");
    assert.equal(getStat(miner, "mined"), mined + 1);
    assert.ok(!said(miner, /Nothing dropped/));
});

test("a log drops for a fist like in vanilla, and creative never gets the hint", () => {
    const log = { x: 6, y: 64, z: 0 };
    put(log, "oak_log");
    inv(miner).clearAll();
    miner.messages.length = 0;
    const mined = getStat(miner, "mined");
    assert.equal(mine(log, undefined, new ItemStack("minecraft:oak_log", 1)).cancel, false);
    __harness.runTicks(2);
    assert.equal(inv(miner).getItem(0)?.typeId, "minecraft:oak_log");
    assert.equal(getStat(miner, "mined"), mined + 1);

    const ore = { x: 8, y: 64, z: 0 };
    put(ore, "gold");
    __harness.runTicks(60);
    miner.messages.length = 0;
    miner.setGameMode(GameMode.Creative);
    mine(ore, undefined); // creative: no drops in vanilla either
    __harness.runTicks(3);
    miner.setGameMode(GameMode.Survival);
    assert.ok(!said(miner, /Nothing dropped/), "no hint in creative");
});

test("the gen's menu says which tool it needs - only for blocks a fist gets nothing from", async () => {
    const ore = { x: 20, y: 64, z: 0 };
    const log = { x: 22, y: 64, z: 0 };
    put(ore, "gold");
    put(log, "oak_log");
    const bodyAt = async (pos) => {
        const seen = ui.discover(miner);
        await openGenMenu(miner, dim, pos);
        return String((await seen).body);
    };
    assert.match(await bodyAt(ore), /Mine with: §fan iron pickaxe or better/);
    assert.doesNotMatch(await bodyAt(log), /Mine with/);
    ui.clear();
});

test("a full inventory sends the drop into the gen's storage instead of the ground", () => {
    const pos = { x: 10, y: 64, z: 0 };
    put(pos, "cobblestone");
    fillInventory();
    miner.messages.length = 0;
    mine(pos, tool("stone_pickaxe"), new ItemStack("minecraft:cobblestone", 3));
    assert.equal(getGen(dim, pos).c, 3, "three cobblestone in the gen's storage");
    assert.equal(itemsNear(pos).length, 0, "nothing on the ground");
    assert.ok(said(miner, /Inventory full - §f3 Cobblestone§e went into this gen's storage/), miner.messages.join(" | "));

    // part fits the inventory, the rest goes to storage (it regrew as its gen block, whose drop is
    // one cobblestone; standing as the plain block again - an old world's gen - vanilla drops the 3)
    __harness.runTicks(200);
    dim.setBlockType(pos, registry.getGenType("cobblestone").block);
    fillInventory(0);
    inv(miner).setItem(0, tagGenItem(new ItemStack("minecraft:cobblestone", 62), "Cobblestone"));
    mine(pos, tool("stone_pickaxe"), new ItemStack("minecraft:cobblestone", 3));
    assert.equal(inv(miner).getItem(0).amount, 64, "two topped up the stack");
    assert.equal(getGen(dim, pos).c, 4, "the third went into storage");
    assert.equal(itemsNear(pos).length, 0);
});

test("a full storage (or an item that is not the gen's product) leaves the rest on the gen, tagged", () => {
    const pos = { x: 12, y: 64, z: 0 };
    const cap = capacityOf({});
    fillInventory();
    __harness.runTicks(100); // one "inventory full" message per five seconds
    put(pos, "cobblestone", { c: cap - 1 }); // after the wait: the sweep would swap it to its gen block
    miner.messages.length = 0;
    mine(pos, tool("stone_pickaxe"), new ItemStack("minecraft:cobblestone", 3));
    assert.equal(getGen(dim, pos).c, cap, "filled to the top");
    const ground = itemsNear(pos);
    assert.equal(ground.length, 1);
    const left = ground[0].getComponent("minecraft:item").itemStack;
    assert.equal(left.amount, 2);
    assert.deepEqual(left.getLore(), [genLore("Cobblestone")], "still sellable");
    assert.ok(said(miner, /inventory and this gen's storage are full/), miner.messages.join(" | "));
    for (const e of ground) e.remove();

    // silk touch: a coal gen dropping coal ore - the storage only ever holds coal
    const coal = { x: 14, y: 64, z: 0 };
    __harness.runTicks(100);
    put(coal, "coal");
    miner.messages.length = 0;
    mine(coal, tool("stone_pickaxe"), new ItemStack("minecraft:coal_ore", 1));
    assert.equal(getGen(dim, coal).c ?? 0, 0);
    assert.equal(itemsNear(coal).length, 1, "on the ground");
    assert.ok(said(miner, /Inventory full - the rest is lying on the gen/), miner.messages.join(" | "));
    for (const e of itemsNear(coal)) e.remove();
});

test("mining somebody else's gen (trusted): the overflow never lands in the owner's storage", () => {
    const owner = __harness.addPlayer({ name: "GenOwner", op: false });
    const pos = { x: 16, y: 64, z: 0 };
    put(pos, "cobblestone", {}, owner);
    addTrust(owner.id, miner.id, miner.name);
    fillInventory();
    const ev = mine(pos, tool("stone_pickaxe"), new ItemStack("minecraft:cobblestone", 2));
    assert.equal(ev.cancel, false, "trusted, so allowed to mine");
    assert.equal(getGen(dim, pos).c ?? 0, 0, "not in the owner's storage");
    assert.equal(itemsNear(pos).length, 1, "left on the gen for the miner");
    for (const e of itemsNear(pos)) e.remove();
    inv(miner).clearAll();
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions(), []);
});

await run();
