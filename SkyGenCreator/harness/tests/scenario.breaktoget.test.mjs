// Every gen is break-to-get: the five default "droppers" are block gens of their own block now,
// and gens that pop items out on their own exist only while an admin turns on genAllowDroppers.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.breaktoget.test.mjs
// NOT covered: vanilla's own drop when a block is broken (the mock has none - each test spawns the
// drop itself, exactly where vanilla would), and real break times of storage blocks vs ores.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
const { genLore, isGenItem } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { openBlockGen } = await import("../../BP/scripts/gens/blockgen.js");
const { DEFAULT_PRICES, getPrice, setPrice } = await import("../../BP/scripts/eco/prices.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
// An existing world's price table predates the storage-block gens: none of the five blocks is
// priced, except one an admin priced by hand. gens init() must fill in the rest, once.
const BLOCKS = { coal_dropper: "minecraft:coal", iron_dropper: "minecraft:iron_ingot", gold_dropper: "minecraft:gold_ingot", diamond_dropper: "minecraft:diamond", emerald_dropper: "minecraft:emerald" };
for (const id of Object.keys(BLOCKS)) setPrice(`minecraft:${id.replace("_dropper", "_block")}`, 0);
setPrice("minecraft:iron_block", 999);
getModule("gens").init();

const dim = __harness.dimension();
const miner = __harness.addPlayer({ name: "BlockMiner", op: false });
const admin = __harness.addPlayer({ name: "DropAdmin", op: true });
const inv = (who) => who.getComponent("minecraft:inventory").container;
const centre = (pos) => ({ x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
const itemsNear = (pos) => dim.getEntities({ type: "minecraft:item", location: centre(pos), maxDistance: 2.5 });

function put(pos, typeId, extra = {}) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, registry.getGenType(typeId).block);
    setGen(dim, pos, { t: typeId, o: miner.id, n: miner.name, ...extra });
}
function breakGen(pos) {
    const ev = __harness.fireBefore("playerBreakBlock", { player: miner, block: dim.getBlock(pos), dimension: dim, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
    if (ev.cancel) return ev;
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: miner, block: dim.getBlock(pos) });
    return ev;
}

test("the five old droppers are block gens of their own block, same ids, prices and ladder", () => {
    const names = { coal_dropper: "Block of Coal", iron_dropper: "Block of Iron", gold_dropper: "Block of Gold", diamond_dropper: "Block of Diamond", emerald_dropper: "Block of Emerald" };
    for (const [id, name] of Object.entries(names)) {
        const t = registry.getGenType(id);
        const base = DEFAULT_GEN_TYPES.find((d) => d.id === id);
        assert.equal(t.mode, "block", id);
        assert.equal(t.machine, false, id);
        assert.equal(t.name, name);
        assert.equal(t.product, t.block, `${id} is broken for the block itself`);
        assert.equal(t.delay, base.delay, `${id}: its own respawn time, from the generated roster (gens/defaults.js)`);
        assert.equal(t.defaultDelay, false);
        assert.deepEqual([t.price, t.next, t.upgradeCost], [base.price, base.next, base.upgradeCost ?? 0]);
        assert.equal(registry.makeGenEgg(id, 1).nameTag.replace(/^§./, ""), `${name} Generator`, "named in its rarity colour");
    }
});

// (They used to sell for exactly 9x the item they are made of. The roster model prices every gen
// product on its own: a crafted block has no "From:" line, so crafting can never turn 9 items into one.)
test("the five blocks sell at their generated price; an old world got them once, never over a set price", () => {
    for (const [id, item] of Object.entries(BLOCKS)) {
        const block = `minecraft:${id.replace("_dropper", "_block")}`;
        if (block === "minecraft:iron_block") continue;
        assert.equal(getPrice(block), DEFAULT_PRICES[block], `${block} (made of ${item})`);
    }
    assert.equal(getPrice("minecraft:iron_block"), 999, "an admin's own price is kept");
    assert.equal(settings().genBlockPricesSeeded, true);
    setPrice("minecraft:coal_block", 0); // an admin removes it on purpose...
    assert.equal(registry.seedBlockGenPrices(), 0);
    assert.equal(getPrice("minecraft:coal_block"), 0, "...and it stays removed");
    setPrice("minecraft:coal_block", DEFAULT_PRICES["minecraft:coal_block"]);
});

test("mining a Block of Coal gen gives a tagged coal block, and it respawns at once (no cooldown)", () => {
    const pos = { x: 500, y: 64, z: 0 };
    put(pos, "coal_dropper");
    inv(miner).clearAll();
    const ev = breakGen(pos);
    assert.equal(ev.cancel, false, "a player may break it - it is not a machine any more");
    dim.spawnItem(new ItemStack("minecraft:coal_block", 1), centre(pos)); // vanilla's drop
    __harness.runTicks(1);
    const got = inv(miner).getItem(0);
    assert.equal(got?.typeId, "minecraft:coal_block");
    assert.deepEqual(got.getLore(), [genLore("Block of Coal")], "From: Block of Coal Generator");
    assert.equal(isGenItem(got), true);
    // the tick above was all it took: the owner wants no regrow cooldown
    assert.match(registry.placedBlockOf(registry.getGenType("coal_dropper")), /^sg:genblock_/);
    assert.equal(dim.getBlock(pos).typeId, registry.placedBlockOf(registry.getGenType("coal_dropper")), "back one tick after the break, as its gen block");
});

test("drops go straight to the inventory: a late drop too, and an older break never takes a newer one's", () => {
    assert.equal(settings().genDropsToInventory, true, "on for every world (gens init turned it on once)");
    const a = { x: 520, y: 64, z: 0 };
    const b = { x: 521, y: 64, z: 0 }; // next door: inside the pick-up radius of a
    put(a, "cobblestone");
    put(b, "coal_dropper");
    inv(miner).clearAll();

    // the game spawns the drop a tick late: the first look finds nothing, the second takes it
    breakGen(a);
    __harness.runTicks(1);
    dim.spawnItem(new ItemStack("minecraft:cobblestone", 1), centre(a));
    __harness.runTicks(2);
    assert.equal(inv(miner).getItem(0)?.typeId, "minecraft:cobblestone", "a late drop is still picked up");
    assert.deepEqual(inv(miner).getItem(0).getLore(), [genLore("Cobblestone")]);
    assert.equal(itemsNear(a).length, 0, "nothing left on the ground");

    // a (late, nothing yet) then b two ticks later: a's second look runs on the same tick as b's
    // first, and first. It must stand down, or b's coal block would carry a's name.
    inv(miner).clearAll();
    __harness.runTicks(200); // both regrown - as gen blocks, whose drop is made in script
    // This is about the collected VANILLA drop, i.e. gens of a world from before gen blocks, still
    // standing as the plain block (put() places that); b is put back again right before its break
    // in case the sweep swapped it to its gen block meanwhile.
    put(a, "cobblestone");
    breakGen(a);
    __harness.runTicks(2);
    put(b, "coal_dropper");
    breakGen(b);
    dim.spawnItem(new ItemStack("minecraft:coal_block", 1), centre(b));
    __harness.runTicks(3);
    const got = inv(miner).getItem(0);
    assert.equal(got?.typeId, "minecraft:coal_block");
    assert.deepEqual(got.getLore(), [genLore("Block of Coal")], "tagged by the gen it came from");
    assert.equal(inv(miner).getItem(1), undefined, "collected once");
});

test("nothing ever spawns on top of any default gen (600 ticks)", () => {
    DEFAULT_GEN_TYPES.forEach((t, i) => put({ x: 600 + i * 10, y: 64, z: 0 }, t.id));
    __harness.runTicks(600);
    DEFAULT_GEN_TYPES.forEach((t, i) => assert.equal(itemsNear({ x: 600 + i * 10, y: 64, z: 0 }).length, 0, `${t.id} popped an item out`));
});

test("a coal_dropper placed before the change (with its old next-drop tick) is breakable and never drops", () => {
    const pos = { x: 900, y: 64, z: 0 };
    put(pos, "coal_dropper", { d: __harness.currentTick + 5 });
    __harness.runTicks(700);
    assert.equal(itemsNear(pos).length, 0, "no migration needed: the type definition stops it");
    const ev = breakGen(pos);
    assert.equal(ev.cancel, false);
    assert.equal(getGen(dim, pos)?.r > 0, true, "it is waiting to regrow like any gen");
    __harness.runTicks(registry.getGenType("coal_dropper").delay + 1);
    assert.equal(dim.getBlock(pos).typeId, registry.placedBlockOf(registry.getGenType("coal_dropper")));
    for (const e of itemsNear(pos)) e.remove();
});

test("genAllowDroppers on restores dropping for an admin-made machine; off stops it at once", () => {
    setSetting("genAllowDroppers", true);
    const machine = registry.createGenType("sand_machine", { name: "Sand Machine", mode: "drop", block: "minecraft:sandstone", item: "minecraft:sand", amount: 1, interval: 40 });
    assert.equal(machine.mode, "drop");
    const pos = { x: 950, y: 64, z: 0 };
    put(pos, "sand_machine");
    __harness.runTicks(700); // the machine list is rebuilt at least every 600 ticks
    const dropped = itemsNear(pos);
    assert.ok(dropped.length >= 1, "with the setting on it drops");
    assert.equal(breakGen(pos).cancel, true, "and a machine is not mined");
    for (const e of dropped) e.remove();

    setSetting("genAllowDroppers", false);
    assert.equal(registry.getGenType("sand_machine").mode, "block", "off: served as a break-to-get gen");
    assert.equal(registry.getGenType("sand_machine").delay, 40, "regrowing on its old interval");
    __harness.runTicks(300);
    assert.equal(itemsNear(pos).length, 0, "and it stops dropping at once");
    assert.equal(breakGen(pos).cancel, false, "it can be broken");
});

test("Gen settings has the droppers toggle; while off, drop mode is not offered anywhere", async () => {
    const buttons = async () => {
        const seen = ui.discover(admin);
        await openBlockGen(admin, undefined);
        return (await seen).buttons.map((b) => b.text);
    };
    assert.ok(!(await buttons()).some((t) => /drop machine/.test(t)), "off: no drop-machine button");

    ui.clear();
    ui.pick(admin, "Gen settings");
    ui.respond(admin, { formValues: ["0", true, false, true, true] });
    ui.respond(admin, { canceled: true });
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(registry.allowDroppers(), true);
    assert.ok((await buttons()).some((t) => /drop machine/.test(t)), "on: offered");

    ui.pick(admin, "Gen settings");
    ui.respond(admin, { formValues: ["0", true, false, true, false] });
    ui.respond(admin, { canceled: true });
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(registry.allowDroppers(), false);

    // The type editor shows a stored machine as a normal gen (respawn time, no drop fields).
    const idx = registry.getGenTypes().findIndex((t) => t.id === "sand_machine");
    ui.pick(admin, "Gen types");
    ui.respond(admin, { selection: idx });
    ui.pick(admin, "Edit");
    ui.respond(admin, { formValues: ["Sand Machine", "minecraft:sandstone", false, "3", "minecraft:sand", 1, "0", "", "0", true] });
    ui.respond(admin, { canceled: true }); // back on the type list
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(registry.getGenType("sand_machine").delay, 60, "the respawn field was where the form said it was");
    assert.equal(registry.getGenType("sand_machine").machine, true, "still stored as a machine");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
