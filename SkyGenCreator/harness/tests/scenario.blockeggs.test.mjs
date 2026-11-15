// Gen eggs: a default gen's egg is its gen block's item (sg:genblock_coal - scenario.genblockeggs has the
// rest of that), an admin-made gen's egg is the block's own item ("Pale Moss Generator" is a pale moss
// block), and any block can be a gen. (Respawn times moved to scenario.respawn.test.mjs to keep both
// files under 500 lines.) Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.blockeggs.test.mjs
//
// NOT covered / mock limits: the mock's "item form" is "an item with the same id" (the engine maps
// redstone_wire -> redstone; the mock says none). Stack sizes 16 / 1 are declared with setMaxStack.
// Whether a client briefly shows a plain block before the cancelled click is corrected: unknowable.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/world/index.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { pickUpGen } = await import("../../BP/scripts/gens/actions.js");
const { openBlockGen } = await import("../../BP/scripts/gens/blockgen.js");
const { isSellable } = await import("../../BP/scripts/eco/sell.js");
const { getPrice } = await import("../../BP/scripts/eco/prices.js");
const { giveStack } = await import("../../BP/scripts/eco/shop.js");
const { rarityInfo } = await import("../../BP/scripts/gens/rarity.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["world", "eco", "gens"]) getModule(id).init();
// BP/items declares the legacy egg items with max_stack_size 64 (the mock's default for sg: is 1).
__harness.setMaxStack("sg:gen_coal", 64);
__harness.setMaxStack("sg:gen_custom", 64);

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "EggAdmin", op: true, location: { x: 0, y: 65, z: 0 } });
const p = __harness.addPlayer({ name: "EggPlayer", op: false, location: { x: 0, y: 65, z: 0 } });
const gensAdmin = getModule("gens").adminMenu;

// --- helpers ---------------------------------------------------------------------------------------

const inv = (who) => who.getComponent("minecraft:inventory").container;
function stacks(who) {
    const out = [];
    for (let i = 0; i < inv(who).size; i++) if (inv(who).getItem(i)) out.push(inv(who).getItem(i));
    return out;
}
const said = (who, re, from = 0) => who.messages.slice(from).some((m) => re.test(m));
async function cmd(who, line) {
    const res = __harness.runCommand(who, line);
    __harness.runTicks(2); // cmd.js runs the handler on the next tick
    return res;
}
function click(who, at, itemStack, sneaking = false) {
    who.isSneaking = sneaking;
    const ev = __harness.fireBefore("playerInteractWithBlock", { player: who, block: dim.getBlock(at), dimension: dim, itemStack, blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    who.isSneaking = false;
    return ev;
}
// Right-click the top of a stone block under `target` with whatever is in `slot`.
function placeFrom(who, target, slot = 0) {
    const under = { x: target.x, y: target.y - 1, z: target.z };
    dim.setBlockType(under, "minecraft:stone");
    who.selectedSlotIndex = slot;
    return click(who, under, inv(who).getItem(slot));
}
function answered() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form must have been answered");
}

// --- the egg item -----------------------------------------------------------------------------------

test("an egg is the gen block's item (an admin-made gen: the block's own), named '<Name> Generator', with the hidden type line last", async () => {
    const egg = registry.makeGenEgg("coal", 1);
    assert.equal(egg.typeId, "sg:genblock_coal", "a coal gen's egg IS the coal gen block");
    // The roster (gens/defaults*.js) decides the section; the colour must be that section's.
    const coalColour = rarityInfo(registry.getGenType("coal").rarity).color;
    assert.equal(egg.nameTag, `${coalColour}Coal Ore Generator`, "named in its rarity's colour");
    const lore = egg.getLore();
    assert.equal(lore[lore.length - 1], "§8#coal", "the hidden type line is always last");
    assert.ok(lore.length <= 20 && lore.every((l) => l.length <= 50), `lore must fit setLore's limits: ${JSON.stringify(lore)}`);
    assert.equal(registry.eggTypeOf(egg), "coal");

    inv(admin).clearAll();
    await cmd(admin, "givegen pale_moss_block 2");
    const pm = stacks(admin)[0];
    assert.ok(pm, admin.messages.slice(-3).join(" | "));
    assert.equal(pm.typeId, "minecraft:pale_moss_block");
    assert.equal(pm.nameTag, "§fPale Moss Generator", "a trailing ' Block' is dropped from the name (unsold = Common)");
    assert.equal(pm.amount, 2);
    assert.equal(registry.eggTypeOf(pm), "pale_moss_block");
    const boneBlock = registry.getGenType("bone_block");
    assert.equal(boneBlock.name, "Bone Block");
    assert.equal(registry.makeGenEgg("bone_block", 1).nameTag, `${rarityInfo(boneBlock.rarity).color}Bone Block Generator`, "an explicit name is kept as written, ' Block' and all");
});

test("/givegen pale_moss_block makes the type once; later calls (and the namespaced name) reuse it", async () => {
    const before = registry.getGenTypes().length;
    await cmd(admin, "givegen pale_moss_block 1");
    await cmd(admin, "givegen minecraft:pale_moss_block 1");
    assert.equal(registry.getGenTypes().length, before, "no second type");
    assert.equal(registry.getGenTypes().filter((t) => t.block === "minecraft:pale_moss_block").length, 1);
    const t = registry.getGenType("pale_moss_block");
    assert.equal(t.name, "Pale Moss");
    assert.equal(t.mode, "block");
    assert.equal(t.custom, true);
    assert.equal(t.price, 0, "not sold until an admin prices it");
    assert.equal(t.defaultDelay, true, "follows the default respawn time");
    assert.equal(t.product, "minecraft:pale_moss_block");
    assert.equal(registry.ensureBlockType("minecraft:pale_moss_block").id, "pale_moss_block", "idempotent");
});

test("placing an egg creates the gen, consumes exactly one, and vanilla never places the plain block", () => {
    inv(p).clearAll();
    inv(p).setItem(0, registry.makeGenEgg("pale_moss_block", 3));
    const target = { x: 100, y: 64, z: 0 };
    const ev = placeFrom(p, target);
    assert.equal(ev.cancel, true, "the interaction must be cancelled or vanilla places a plain block too");
    const rec = getGen(dim, target);
    assert.equal(rec?.t, "pale_moss_block", p.messages.slice(-2).join(" | "));
    assert.equal(rec.o, p.id);
    assert.equal(dim.getBlock(target).typeId, "minecraft:pale_moss_block");
    assert.equal(inv(p).getItem(0).amount, 2);
});

test("a plain block, a renamed block and a generator product are not eggs", () => {
    const plain = new ItemStack("minecraft:pale_moss_block", 1);
    const renamed = new ItemStack("minecraft:pale_moss_block", 1);
    renamed.nameTag = "§ePale Moss Generator"; // an anvil rename sets the name, never lore
    const product = tagGenItem(new ItemStack("minecraft:pale_moss_block", 1), "Pale Moss");
    const decoy = new ItemStack("minecraft:pale_moss_block", 1);
    decoy.setLore(["§8#not a type id!"]);
    const target = { x: 110, y: 64, z: 0 };
    dim.setBlockType({ x: 110, y: 63, z: 0 }, "minecraft:stone");
    for (const s of [plain, renamed, product, decoy]) {
        assert.equal(registry.eggTypeOf(s), undefined, JSON.stringify([s.nameTag, s.getLore()]));
        assert.equal(registry.isGenEgg(s), false);
        const ev = click(p, { x: 110, y: 63, z: 0 }, s);
        assert.equal(ev.cancel, false, "vanilla places an ordinary block as usual");
        assert.equal(getGen(dim, target), undefined);
    }
});

test("using an egg in the air is cancelled (a carrot gen's egg must not be eaten); a plain item is not", () => {
    const egg = registry.makeGenEgg("pale_moss_block", 1);
    const used = __harness.fireBefore("itemUse", { source: p, itemStack: egg });
    assert.equal(used.cancel, true);
    const carrot = __harness.fireBefore("itemUse", { source: p, itemStack: new ItemStack("minecraft:carrot", 1) });
    assert.equal(carrot.cancel, false, "ordinary food is still eaten");
});

test("a chest opens as normal with an egg in hand; sneaking places the gen instead", () => {
    const chest = { x: 120, y: 64, z: 0 };
    const above = { x: 120, y: 65, z: 0 };
    dim.setBlockType(chest, "minecraft:chest");
    inv(p).clearAll();
    inv(p).setItem(0, registry.makeGenEgg("coal", 2));
    p.selectedSlotIndex = 0;
    const open = click(p, chest, inv(p).getItem(0), false);
    assert.equal(open.cancel, false, "not sneaking: nothing may stop the chest opening");
    assert.equal(getGen(dim, above), undefined);
    assert.equal(dim.getBlock(above).typeId, "minecraft:air");
    assert.equal(inv(p).getItem(0).amount, 2, "no egg used");
    const sneak = click(p, chest, inv(p).getItem(0), true);
    assert.equal(sneak.cancel, true, "sneaking: vanilla would place a plain coal ore - it must not");
    assert.equal(getGen(dim, above)?.t, "coal", p.messages.slice(-2).join(" | "));
    assert.equal(inv(p).getItem(0).amount, 1);
    assert.equal(dim.getBlock(chest).typeId, "minecraft:chest");
});

test("a block with no item form gets the generic sg:gen_custom egg, which still places", () => {
    const t = registry.ensureBlockType("minecraft:powder_snow");
    assert.ok(t, "powder snow can be a gen");
    const egg = registry.makeGenEgg(t.id, 1);
    assert.equal(egg.typeId, "sg:gen_custom");
    assert.equal(egg.nameTag, "§fPowder Snow Generator");
    assert.equal(registry.eggTypeOf(egg), t.id);
    inv(p).clearAll();
    inv(p).setItem(0, egg);
    placeFrom(p, { x: 130, y: 64, z: 0 });
    assert.equal(getGen(dim, { x: 130, y: 64, z: 0 })?.t, t.id);
    assert.equal(dim.getBlock({ x: 130, y: 64, z: 0 }).typeId, "minecraft:powder_snow");
});

test("blocks that cannot regrow are refused with a reason; everything else works", async () => {
    const refused = ["air", "water", "flowing_water", "lava", "flowing_lava", "fire", "soul_fire", "portal", "end_portal", "piston_arm_collision", "sticky_piston_arm_collision", "wooden_door", "iron_door", "oak_door", "bed", "tall_grass", "large_fern", "sunflower", "lilac", "rose_bush", "peony", "pitcher_plant", "big_dripleaf", "small_dripleaf_block"];
    const count = registry.getGenTypes().length;
    for (const id of refused.map((s) => `minecraft:${s}`)) {
        assert.ok(registry.refuseReason(id), `${id} must be refused`);
        assert.equal(registry.ensureBlockType(id), undefined, id);
    }
    for (const ok of ["minecraft:oak_trapdoor", "minecraft:sand", "minecraft:chest", "minecraft:cake", "minecraft:soul_soil"]) {
        assert.equal(registry.refuseReason(ok), undefined, `${ok} is one block and works`);
    }
    // The USG roster ships gens NAMED water / tall_grass (they stand as gen blocks, which never flow or
    // need a second block), so a bare name gives that gen's egg; the namespaced block id asks for a NEW
    // gen of that block, and that is what the block rules refuse.
    const from = admin.messages.length;
    await cmd(admin, "givegen minecraft:water");
    await cmd(admin, "givegen minecraft:tall_grass");
    await cmd(admin, "givegen pale_mos");
    assert.ok(said(admin, /Liquids cannot be gens/, from), admin.messages.slice(from).join(" | "));
    assert.ok(said(admin, /two blocks big/, from));
    assert.ok(said(admin, /Did you mean: .*pale_moss_block/, from), "a bad name suggests close matches");
    assert.equal(registry.getGenTypes().length, count, "nothing was created");
    for (const id of ["water", "tall_grass"].filter((x) => registry.getGenType(x) && !registry.getGenType(x).custom)) {
        inv(admin).clearAll();
        await cmd(admin, `givegen ${id}`);
        assert.equal(registry.eggTypeOf(stacks(admin)[0]), id, `"/givegen ${id}" gives the default ${id} gen's egg`);
    }
    inv(admin).clearAll();
    assert.equal(registry.getGenTypes().length, count, "still nothing created");
});

test("a drop machine's block is never reused as a block-mode type, and ids never collide", async () => {
    setSetting("genAllowDroppers", true);
    try {
        registry.createGenType("ruby_machine", { name: "Ruby Machine", mode: "drop", block: "minecraft:redstone_block", item: "minecraft:redstone", interval: 60 });
        await cmd(admin, "givegen redstone_block 1");
        const made = registry.findBlockType("minecraft:redstone_block");
        assert.ok(made);
        assert.equal(made.mode, "block");
        assert.equal(made.id, "redstone_block", "a new block type, not the machine");
        assert.equal(registry.getGenType("ruby_machine").mode, "drop", "the machine is untouched");
    } finally {
        setSetting("genAllowDroppers", false);
    }
    // A registered id of a DIFFERENT block takes the plain id, so the new type gets a suffix.
    registry.createGenType("cobbled_deepslate", { name: "Decoy", mode: "block", block: "minecraft:stone" });
    const t = registry.ensureBlockType("minecraft:cobbled_deepslate");
    assert.equal(t.id, "cobbled_deepslate_2");
    assert.equal(t.block, "minecraft:cobbled_deepslate");
});

test("legacy eggs still place: bare sg:gen_coal, an upgraded sg:gen_coal and an sg:gen_custom", () => {
    inv(p).clearAll();
    inv(p).setItem(0, new ItemStack("sg:gen_coal", 2));
    placeFrom(p, { x: 140, y: 64, z: 0 });
    assert.equal(getGen(dim, { x: 140, y: 64, z: 0 })?.t, "coal");
    assert.equal(inv(p).getItem(0).amount, 1);

    const upgraded = new ItemStack("sg:gen_coal", 1); // exactly what the old makeGenEgg wrote
    upgraded.nameTag = "§r§bCoal Gen §7L2§r";
    upgraded.setLore(["§7Level §f2", "§7Storage slot §fL1", "§7Auto Miner §ainstalled", "§8+2.1.1"]);
    assert.deepEqual(registry.eggUpgradesOf(upgraded), { l: 2, s: 1, m: 1 });
    inv(p).setItem(1, upgraded);
    placeFrom(p, { x: 141, y: 64, z: 0 }, 1);
    const rec = getGen(dim, { x: 141, y: 64, z: 0 });
    assert.equal(rec?.t, "coal");
    assert.deepEqual([rec.l, rec.s, rec.m], [2, 1, 1], "its upgrades come with it");

    const custom = new ItemStack("sg:gen_custom", 1);
    custom.nameTag = "§r§bPale Moss Gen§r";
    custom.setLore(["§7Place to grow this gen.", "§8#pale_moss_block"]);
    inv(p).setItem(2, custom);
    placeFrom(p, { x: 142, y: 64, z: 0 }, 2);
    assert.equal(getGen(dim, { x: 142, y: 64, z: 0 })?.t, "pale_moss_block");
});

test("pick-up returns a block-item egg carrying the upgrades, and it places back with them", async () => {
    const pos = { x: 150, y: 64, z: 0 };
    deleteGen(dim, pos);
    dim.setBlockType(pos, "minecraft:pale_moss_block");
    setGen(dim, pos, { t: "pale_moss_block", o: p.id, n: p.name, l: 2, s: 1 });
    inv(p).clearAll();
    await pickUpGen(p, dim, pos);
    const egg = inv(p).getItem(0);
    assert.ok(egg, p.messages.slice(-2).join(" | "));
    assert.equal(egg.typeId, "minecraft:pale_moss_block");
    assert.equal(registry.eggTypeOf(egg), "pale_moss_block");
    assert.deepEqual(registry.eggUpgradesOf(egg), { l: 2, s: 1, m: 0 });
    assert.ok(egg.getLore().every((l) => l.length <= 50));
    assert.equal(egg.isStackableWith(registry.makeGenEgg("pale_moss_block", 1)), false, "never stacks with a plain egg");
    placeFrom(p, { x: 151, y: 64, z: 0 });
    const rec = getGen(dim, { x: 151, y: 64, z: 0 });
    assert.deepEqual([rec?.l, rec?.s], [2, 1]);
});

test("stacks respect the item's real max stack: /givegen and the shop split, never overfill", async () => {
    // An admin-made gen's egg is its block's item (a hanging sign stacks to 16); a default gen's egg is
    // its gen block, a block item like any other: 64 (a cake gen's egg is no longer a 1-stack cake).
    __harness.setMaxStack("minecraft:oak_hanging_sign", 16);
    __harness.setMaxStack("minecraft:cake", 1);
    const amounts = (id) => stacks(admin).filter((s) => registry.eggTypeOf(s) === id).map((s) => s.amount);
    inv(admin).clearAll();
    await cmd(admin, "givegen oak_hanging_sign 40");
    assert.deepEqual(amounts("oak_hanging_sign"), [16, 16, 8]);
    inv(admin).clearAll();
    await cmd(admin, "givegen cake 3");
    assert.deepEqual(amounts("cake"), [3], "the cake gen's egg is its gen block");
    assert.equal(stacks(admin)[0].typeId, "sg:genblock_cake");
    inv(admin).clearAll();
    giveStack(admin, registry.makeGenEgg("cake", 1), 70); // exactly how the shop hands eggs over
    assert.deepEqual(amounts("cake"), [64, 6]);
    inv(admin).clearAll();
    giveStack(admin, registry.makeGenEgg("oak_hanging_sign", 1), 20);
    assert.deepEqual(amounts("oak_hanging_sign"), [16, 4]);
    assert.equal(registry.makeGenEgg("oak_hanging_sign", 64).amount, 16, "makeGenEgg never exceeds maxAmount");
    assert.equal(registry.makeGenEgg("cake", 99).amount, 64);
    assert.ok(stacks(admin).every((s) => s.amount <= s.maxAmount));
    inv(admin).clearAll();
});

test("no sell path sells an egg - even with sellOnlyGenItems switched off", async () => {
    setSetting("sellOnlyGenItems", false);
    try {
        const s = __harness.addPlayer({ name: "EggSeller", op: false });
        // An egg whose ITEM sells: the rule must be about the egg, not about an unpriced item. A default
        // gen's egg is its gen block (no price), so this is an admin-made gen of a block that sells - its
        // egg is that block's own item. The block is picked from the live roster and price table.
        const sells = DEFAULT_GEN_TYPES.find((g) => g.product === g.block && getPrice(g.block) > 0);
        assert.ok(sells, "sanity: some block in the roster has a sell price");
        const eggGen = registry.createGenType("sell_check_egg", { name: "Sell Check", mode: "block", block: sells.block, product: sells.block });
        const EGG_ITEM = registry.makeGenEgg(eggGen.id, 1).typeId;
        assert.equal(EGG_ITEM, sells.block, "sanity: the egg is the block's own item, which has a price");
        const egg = registry.makeGenEgg(eggGen.id, 5);
        assert.equal(isSellable(egg), false);
        assert.equal(isSellable(new ItemStack("sg:genblock_coal", 1)), false, "nor a bare gen block (creative menu)");
        assert.equal(isSellable(registry.makeGenEgg("coal", 1)), false, "nor a gen block egg");
        inv(s).setItem(0, egg);
        inv(s).setItem(1, new ItemStack(EGG_ITEM, 4));
        s.selectedSlotIndex = 0;
        setMoney(s, 0);
        await cmd(s, "sell hand");
        assert.equal(inv(s).getItem(0)?.amount, 5);
        assert.equal(getMoney(s), 0);
        assert.ok(said(s, /Gen eggs cannot be sold/), s.messages.join(" | "));
        await cmd(s, "sellall");
        assert.equal(inv(s).getItem(0)?.amount, 5, "sellall keeps the eggs");
        assert.equal(inv(s).getItem(1), undefined, "but sells the plain coal ore (the rule is off)");
        assert.ok(getMoney(s) > 0);
        assert.ok(said(s, /gen egg stack kept/), s.messages.join(" | "));
        const chest = { x: 160, y: 64, z: 0 };
        dim.setBlockType(chest, "minecraft:chest");
        const box = dim.getBlock(chest).getComponent("minecraft:inventory").container;
        box.setItem(0, registry.makeGenEgg("coal", 3));
        inv(s).setItem(2, new ItemStack("sg:sell_wand", 1));
        s.selectedSlotIndex = 2;
        click(s, chest, inv(s).getItem(2));
        assert.equal(box.getItem(0)?.amount, 3, "the sell wand leaves eggs in a chest alone");
        s.selectedSlotIndex = 0;
        const from = s.messages.length;
        await cmd(s, "worth");
        assert.ok(said(s, /generator egg/, from), s.messages.slice(from).join(" | "));
    } finally {
        setSetting("sellOnlyGenItems", true);
    }
});

test("Admin > Gens > Make any block a gen: search, one form, and an egg", async () => {
    inv(admin).clearAll();
    ui.clear();
    ui.pick(admin, "§aMake any block a gen");
    ui.pick(admin, "Search by name");
    ui.respond(admin, { formValues: ["chiseled tuff"] }); // (soul soil and mud bricks are default gens now)
    ui.pick(admin, "Chiseled Tuff\n§8minecraft:chiseled_tuff");
    ui.respond(admin, { formValues: ["Chiseled Tuff", false, "1.5", "2500", "7"] });
    ui.pick(admin, "Give me 1 egg");
    ui.respond(admin, { canceled: true }); // back on "Make any block a gen"
    await gensAdmin.open(admin, undefined);
    answered();
    const t = registry.findBlockType("minecraft:chiseled_tuff");
    assert.ok(t, admin.messages.slice(-3).join(" | "));
    assert.deepEqual([t.name, t.delay, t.defaultDelay, t.price], ["Chiseled Tuff", 30, false, 2500]);
    assert.equal(getPrice("minecraft:chiseled_tuff"), 7, "the sell price went into the eco price table");
    const egg = stacks(admin).find((s) => registry.eggTypeOf(s) === t.id);
    assert.equal(egg?.typeId, "minecraft:chiseled_tuff");
    assert.equal(egg?.nameTag, "§bChiseled Tuff Generator", "no rarity picked: placed by price ($2,500 = Rare, aqua)");
});

test("Make any block a gen: the block in hand, the block looked at, a refusal and a bad name", async () => {
    inv(admin).clearAll();
    inv(admin).setItem(0, new ItemStack("minecraft:mossy_cobblestone", 1));
    admin.selectedSlotIndex = 0;
    ui.clear();
    ui.pick(admin, "The block in my hand");
    ui.respond(admin, { formValues: ["Mossy Cobble", true, "3", "0", "2"] });
    ui.respond(admin, { canceled: true }); // the "Give me 1 egg" screen, closed
    await openBlockGen(admin, undefined);
    answered();
    const mossy = registry.findBlockType("minecraft:mossy_cobblestone");
    assert.deepEqual([mossy?.name, mossy?.defaultDelay, mossy?.price], ["Mossy Cobble", true, 0]);
    assert.equal(getPrice("minecraft:mossy_cobblestone"), 2);

    const count = registry.getGenTypes().length;
    dim.setBlockType({ x: 180, y: 64, z: 0 }, "minecraft:coal_ore");
    __harness.setAimedBlock(admin, dim.getBlock({ x: 180, y: 64, z: 0 }));
    ui.pick(admin, "The block I'm looking at");
    ui.respond(admin, { formValues: ["Coal", false, "1.5", "600", "4"] });
    ui.respond(admin, { canceled: true });
    await openBlockGen(admin, undefined);
    answered();
    assert.equal(registry.getGenTypes().length, count, "an existing gen block edits that type, no new one");
    assert.equal(registry.getGenType("coal").price, 600);

    const from = admin.messages.length;
    dim.setBlockType({ x: 181, y: 64, z: 0 }, "minecraft:fire");
    __harness.setAimedBlock(admin, dim.getBlock({ x: 181, y: 64, z: 0 }));
    ui.pick(admin, "The block I'm looking at");
    ui.respond(admin, { canceled: true }); // back on the screen after the refusal
    await openBlockGen(admin, undefined);
    answered();
    assert.ok(said(admin, /Fire cannot be a gen/, from));

    __harness.setAimedBlock(admin, dim.getBlock({ x: 180, y: 64, z: 0 }));
    ui.pick(admin, "The block I'm looking at");
    ui.respond(admin, { formValues: ["A Name Far Too Long For Any Lore Line", false, "1.5", "600", "4"] });
    ui.respond(admin, { canceled: true });
    await openBlockGen(admin, undefined);
    answered();
    assert.ok(said(admin, /at most 24/, from), "the name must fit the 'From: <name> Generator' line");
    assert.equal(registry.getGenType("coal").name, "Coal");
    registry.editGenType("coal", { price: 500 });
});

test("no scheduled callback threw and nothing warned", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    const warnings = __harness.getWarnings().map(String).filter((w) => /\[SkyGen\]/.test(w) && !/gens: loaded/.test(w));
    assert.deepEqual(warnings, []);
});

await run();
