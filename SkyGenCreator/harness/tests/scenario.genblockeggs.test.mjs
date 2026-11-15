// The gen egg IS the gen block (gens/eggs.js): every default gen's egg is sg:genblock_<id> - a block that
// looks exactly like its vanilla block - wherever eggs come from (Gen Shop, /givegen, rewards, pick-up, a
// wiped plot), and the sold gens' blocks sit in the creative menu, where the same item with no lore is
// a fresh gen. Vanilla never places one: a gen block with no gen record behind it would be dead.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.genblockeggs.test.mjs
// NOT covered (the game's side): how a block item renders in the hotbar (it shows its block's faces -
// the textures are checked in scenario.allgens.data), how the client draws the creative group, and
// whether a client briefly shows a block before a cancelled click is corrected.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test, run } from "./lib.mjs";
import { BlockPermutation, EnchantmentTypes, GameMode, ItemStack, system, __harness } from "../mock/server.js";
import { PACK_BLOCKS, at, readJson } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { setMoney } = await import("../../BP/scripts/core/money.js");
const { giveReward } = await import("../../BP/scripts/core/rewards.js");
await import("../../BP/scripts/world/index.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { pickUpGen } = await import("../../BP/scripts/gens/actions.js");
const { giveEggs } = await import("../../BP/scripts/gens/place.js");
const { buy, genShopTypes } = await import("../../BP/scripts/eco/genshop.js");
const { oweEggs } = await import("../../BP/scripts/plots/eggs.js");
const { rarityColor } = await import("../../BP/scripts/gens/rarity.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const regions = await import("../../BP/scripts/world/regions.js");
const { CREATIVE_GROUP, inCreative } = await import("../../tools/genblock_rules.mjs");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["world", "eco", "gens"]) getModule(id).init();

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "EggBlockAdmin", op: true, location: { x: 3000, y: 65, z: 0 } });
const p = __harness.addPlayer({ name: "EggBlockPlayer", op: false, location: { x: 3000, y: 65, z: 0 } });
const DESCRIPTION = ["§7Place it to start a generator.", "§7Mine the block - it grows back."];
const SOLD = DEFAULT_GEN_TYPES.filter(inCreative);
const LEGACY = DEFAULT_GEN_TYPES.filter((t) => !inCreative(t));

// --- helpers ---------------------------------------------------------------------------------------

const inv = (who) => who.getComponent("minecraft:inventory").container;
function stacks(who) {
    const out = [];
    for (let i = 0; i < inv(who).size; i++) if (inv(who).getItem(i)) out.push(inv(who).getItem(i));
    return out;
}
const said = (who, re, from = 0) => who.messages.slice(from).some((m) => re.test(m));
let spot = 0;
// A fresh air block with stone under it, far from everything else.
function freshSpot() {
    const pos = { x: 3000 + (spot % 30) * 3, y: 64, z: Math.floor(spot / 30) * 3 };
    spot++;
    deleteGen(dim, pos);
    dim.setBlockType(pos, "minecraft:air");
    dim.setBlockType({ x: pos.x, y: 63, z: pos.z }, "minecraft:stone");
    return pos;
}
// Right-click the top of the block under `target` with whatever is in `slot`, as the game does it.
function placeFrom(who, target, slot = 0) {
    who.selectedSlotIndex = slot;
    const under = { x: target.x, y: target.y - 1, z: target.z };
    const ev = __harness.fireBefore("playerInteractWithBlock", { player: who, block: dim.getBlock(under), dimension: dim, itemStack: inv(who).getItem(slot), blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    return ev;
}
function tool(id, enchants = {}) {
    const stack = new ItemStack(id, 1);
    const ench = stack.getComponent("minecraft:enchantable");
    for (const [name, level] of Object.entries(enchants)) ench.addEnchantment({ type: EnchantmentTypes.get(name), level });
    return stack;
}
function mine(pos, itemStack, who) {
    const broken = dim.getBlock(pos).permutation;
    const ev = __harness.fireBefore("playerBreakBlock", { player: who, block: dim.getBlock(pos), dimension: dim, itemStack });
    if (ev.cancel) return ev;
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: who, block: dim.getBlock(pos), brokenBlockPermutation: broken, itemStackBeforeBreak: itemStack });
    return ev;
}
const count = (who, id) => stacks(who).filter((s) => s.typeId === id).reduce((n, s) => n + s.amount, 0);

// --- the egg item ----------------------------------------------------------------------------------

test("every default gen's egg is its gen block item sg:genblock_<id>, named '<Name> Generator' in its rarity colour", () => {
    assert.equal(SOLD.length, 396, "the 396 obtainable USG gens are sold (29 unobtainable ones hidden)");
    const wrong = [];
    for (const t of DEFAULT_GEN_TYPES) {
        const egg = registry.makeGenEgg(t.id, 1);
        const type = registry.getGenType(t.id);
        if (egg.typeId !== `sg:genblock_${t.id}`) wrong.push(`${t.id}: item ${egg.typeId}`);
        else if (egg.nameTag !== `${rarityColor(type)}${type.name} Generator`) wrong.push(`${t.id}: name ${egg.nameTag}`);
        else if (JSON.stringify(egg.getLore()) !== JSON.stringify([...DESCRIPTION, `§8#${t.id}`])) wrong.push(`${t.id}: lore ${JSON.stringify(egg.getLore())}`);
        else if (registry.eggTypeOf(egg) !== t.id) wrong.push(`${t.id}: reads back as ${registry.eggTypeOf(egg)}`);
        else if (registry.eggTypeOf(new ItemStack(`sg:genblock_${t.id}`, 1)) !== t.id) wrong.push(`${t.id}: the bare item is not an egg`);
    }
    assert.deepEqual(wrong, []);
    assert.equal(registry.makeGenEgg("coal", 200).amount, 64, "a gen block item stacks to 64, never more");
    // Upgrades ride on the item exactly as they did on the vanilla-block eggs.
    const up = registry.makeGenEgg("coal", 1, { l: 2, s: 1, m: 1 });
    assert.deepEqual(up.getLore(), [...DESCRIPTION, "§7Level §f2", "§7Storage slot §fL1", "§7Auto Miner §ainstalled", "§8+2.1.1", "§8#coal"]);
    assert.deepEqual(registry.eggUpgradesOf(up), { l: 2, s: 1, m: 1 });
    // Not every sg:genblock_ id is an egg: only the ones the pack lists.
    assert.equal(registry.eggTypeOf(new ItemStack("sg:genblock_nonsense", 1)), undefined);
});

test("every egg source hands out the gen block: Gen Shop, /givegen, giveEggs, a reward, a wiped plot's eggs", async () => {
    inv(p).clearAll();
    setMoney(p, 1e7);
    const coal = registry.getGenType("coal");
    buy(p, "coal", 3, coal.price);
    assert.deepEqual(stacks(p).map((s) => `${s.amount}x ${s.typeId} ${registry.eggTypeOf(s)}`), ["3x sg:genblock_coal coal"], p.messages.slice(-2).join(" | "));
    inv(p).clearAll();

    inv(admin).clearAll();
    __harness.runCommand(admin, "givegen iron 64");
    __harness.runTicks(2);
    const iron = registry.getGenType("iron");
    assert.deepEqual(stacks(admin).map((s) => `${s.amount}x ${s.typeId} ${s.nameTag}`), [`64x sg:genblock_iron ${rarityColor(iron)}${iron.name} Generator`]);
    inv(admin).clearAll();
    giveEggs(admin, "iron", 70); // every other egg hand-out (Make any block a gen, admin tools) goes through here
    assert.deepEqual(stacks(admin).map((s) => `${s.amount}x ${s.typeId}`), ["64x sg:genblock_iron", "6x sg:genblock_iron"]);
    inv(admin).clearAll();

    assert.equal(giveReward(p, { type: "egg", gen: "cobblestone", amount: 2 }), true);
    assert.deepEqual(stacks(p).map((s) => `${s.amount}x ${s.typeId} ${registry.eggTypeOf(s)}`), ["2x sg:genblock_cobblestone cobblestone"]);
    inv(p).clearAll();

    assert.equal(oweEggs([{ t: "coal", o: p.id, n: p.name, l: 1, m: 1 }]), 1);
    const plotEgg = stacks(p)[0];
    assert.equal(plotEgg?.typeId, "sg:genblock_coal", "a wiped plot's gen comes back as its gen block");
    assert.deepEqual(registry.eggUpgradesOf(plotEgg), { l: 1, s: 0, m: 1 });
    inv(p).clearAll();
});

// --- the creative menu -----------------------------------------------------------------------------

test("creative menu: exactly the sold gens' blocks, in one Generators group in ladder order; legacy ones hidden", () => {
    const shown = [];
    const problems = [];
    for (const t of DEFAULT_GEN_TYPES) {
        const cat = readJson(at("BP", "blocks", "genblocks", `${t.id}.json`))["minecraft:block"].description.menu_category;
        if (inCreative(t)) {
            if (cat?.category !== CREATIVE_GROUP.category || cat?.group !== CREATIVE_GROUP.name) problems.push(`${t.id} (sold): ${JSON.stringify(cat)}`);
            else shown.push(t.id);
        } else if (cat?.category !== "none") problems.push(`${t.id} (legacy): ${JSON.stringify(cat)}`);
    }
    assert.deepEqual(problems, []);
    assert.equal(shown.length, 396);
    assert.equal(LEGACY.length, 90, "61 legacy + 29 unobtainable");
    // The sold gens are what the Gen Shop sells, and its order (cheapest first) is the ladder order.
    assert.deepEqual(genShopTypes().map((t) => t.id), SOLD.map((t) => t.id));

    const catalog = readJson(at("BP", "item_catalog", "crafting_item_catalog.json"));
    assert.equal(catalog.format_version, "1.21.60", "custom groups need the 1.21.60 catalog format");
    const categories = catalog["minecraft:crafting_items_catalog"].categories;
    const groups = categories.flatMap((c) => c.groups.map((g) => ({ ...g, category: c.category_name })));
    const ours = groups.filter((g) => g.group_identifier?.name === CREATIVE_GROUP.name);
    assert.equal(ours.length, 1);
    assert.equal(ours[0].category, CREATIVE_GROUP.category);
    assert.deepEqual(ours[0].items, SOLD.map((t) => `sg:genblock_${t.id}`), "every sold gen, in ladder order");
    assert.ok(ours[0].items.includes(ours[0].group_identifier.icon), "the group's icon is one of its gens");
    for (const id of ours[0].items) assert.ok(PACK_BLOCKS.has(id), `${id} is a block of this pack`);
    const listed = new Set(groups.flatMap((g) => g.items));
    assert.deepEqual(LEGACY.filter((t) => listed.has(`sg:genblock_${t.id}`)).map((t) => t.id), [], "no legacy gen block in the menu");
    const lang = readFileSync(at("RP", "texts", "en_US.lang"), "utf8").split(/\r?\n/);
    assert.ok(lang.includes(`${CREATIVE_GROUP.name}=Generators`), "the group is called Generators");
});

test("creative menu: the old sg:gen_<id> spawn-egg items are hidden, but still defined (old eggs keep working)", () => {
    const dir = at("BP", "items");
    const legacy = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
        const item = readJson(path.join(dir, f))["minecraft:item"];
        const id = item?.description?.identifier ?? "";
        if (!id.startsWith("sg:gen_")) continue;
        legacy.push(id);
        assert.equal(item.description.menu_category?.category, "none", `${id} must not show in the creative menu`);
    }
    for (const id of ["sg:gen_coal", "sg:gen_iron", "sg:gen_coal_dropper", "sg:gen_custom"]) assert.ok(legacy.includes(id), `${id} is still registered`);
    assert.equal(legacy.length, 26, "the 25 oldest gens' items + sg:gen_custom");
});

// --- placing ---------------------------------------------------------------------------------------

test("a shop egg placed in survival makes a WORKING gen owned by the placer: gen block, one egg used, mines, regrows", () => {
    inv(p).clearAll();
    setMoney(p, 1e7);
    buy(p, "cobblestone", 2, registry.getGenType("cobblestone").price);
    const pos = freshSpot();
    const ev = placeFrom(p, pos);
    assert.equal(ev.cancel, true, "vanilla must not place the block itself");
    const rec = getGen(dim, pos);
    assert.equal(rec?.t, "cobblestone", p.messages.slice(-2).join(" | "));
    assert.deepEqual([rec.o, rec.n, rec.l, rec.s, rec.m], [p.id, p.name, undefined, undefined, undefined], "owned by the placer, level 0");
    assert.equal(dim.getBlock(pos).typeId, "sg:genblock_cobblestone");
    assert.equal(inv(p).getItem(0)?.amount, 1, "exactly one egg used");
    inv(p).setItem(0, undefined);

    const cobble = registry.getGenType("cobblestone");
    assert.equal(mine(pos, tool("minecraft:wooden_pickaxe"), p).cancel, false);
    assert.equal(count(p, "minecraft:cobblestone"), 1, "it breaks into its product");
    __harness.runTicks(levels.respawnDelay(cobble, getGen(dim, pos)) + 1);
    assert.equal(dim.getBlock(pos).typeId, "sg:genblock_cobblestone", "and grows back");
    inv(p).clearAll();
});

test("a gen block with no lore (the creative menu): a creative admin places a fresh level-0 gen and keeps the item; a survival one is used up", () => {
    inv(admin).clearAll();
    admin.setGameMode(GameMode.Creative);
    try {
        inv(admin).setItem(0, new ItemStack("sg:genblock_iron", 1));
        const pos = freshSpot();
        assert.equal(placeFrom(admin, pos).cancel, true);
        const rec = getGen(dim, pos);
        assert.equal(rec?.t, "iron", admin.messages.slice(-2).join(" | "));
        assert.equal(rec.o, admin.id, "owned by the admin who placed it");
        assert.deepEqual([levels.levelOf(rec), levels.storageLevelOf(rec), levels.hasAutoMiner(rec)], [0, 0, false], "fresh");
        assert.equal(dim.getBlock(pos).typeId, "sg:genblock_iron");
        assert.equal(inv(admin).getItem(0)?.amount, 1, "creative never uses the item up");
        // A legacy gen's block (hidden from the menu, but an admin can /give it) places too.
        inv(admin).setItem(1, new ItemStack("sg:genblock_smooth_stone", 1));
        const legacyPos = freshSpot();
        placeFrom(admin, legacyPos, 1);
        assert.equal(getGen(dim, legacyPos)?.t, "smooth_stone");
    } finally {
        admin.setGameMode(GameMode.Survival);
    }
    inv(p).clearAll();
    inv(p).setItem(0, new ItemStack("sg:genblock_iron", 2)); // e.g. /give in survival
    const pos = freshSpot();
    placeFrom(p, pos);
    assert.equal(getGen(dim, pos)?.o, p.id, p.messages.slice(-2).join(" | "));
    assert.equal(inv(p).getItem(0)?.amount, 1);
    inv(p).clearAll();
    inv(admin).clearAll();
});

test("a refused placement places nothing and uses nothing: no build rights, gen limit, occupied spot, disabled gen", () => {
    inv(p).clearAll();
    inv(p).setItem(0, registry.makeGenEgg("coal", 5));
    const refuse = (label, pos, re) => {
        const from = p.messages.length;
        const before = dim.getBlock(pos).typeId;
        const ev = placeFrom(p, pos);
        assert.equal(ev.cancel, true, `${label}: vanilla must not place it either`);
        assert.equal(getGen(dim, pos), undefined, `${label}: no gen`);
        assert.equal(dim.getBlock(pos).typeId, before, `${label}: nothing placed`);
        assert.equal(inv(p).getItem(0)?.amount, 5, `${label}: nothing used`);
        assert.ok(said(p, re, from), `${label}: ${p.messages.slice(from).join(" | ")}`);
    };
    const locked = freshSpot();
    regions.createRegion("eggNoBuild", dim, { x: locked.x, y: 0, z: locked.z }, { x: locked.x, y: 200, z: locked.z });
    regions.setFlag("eggNoBuild", "build", false);
    refuse("no build rights", locked, /cannot build here/);
    regions.deleteRegion("eggNoBuild");

    setSetting("maxGensPerPlayer", Math.max(1, registry.countGens(p.id)));
    if (registry.countGens(p.id) === 0) setGen(dim, { x: 3999, y: 64, z: 3999 }, { t: "coal", o: p.id, n: p.name });
    refuse("gen limit", freshSpot(), /gen limit/);
    setSetting("maxGensPerPlayer", 0);
    deleteGen(dim, { x: 3999, y: 64, z: 3999 });

    const taken = freshSpot();
    dim.setBlockType(taken, "minecraft:dirt");
    refuse("occupied spot", taken, /empty block/);

    registry.editGenType("coal", { enabled: false });
    refuse("disabled gen", freshSpot(), /disabled/);
    registry.editGenType("coal", { enabled: true });
    inv(p).clearAll();
});

test("vanilla never places a bare gen block: the place event is cancelled for anyone, and runs the egg checks instead", () => {
    const fire = (who, pos, blockId) => __harness.fireBefore("playerPlaceBlock", { player: who, block: dim.getBlock(pos), dimension: dim, permutationToPlace: BlockPermutation.resolve(blockId), face: "Up", faceLocation: { x: 0.5, y: 1, z: 0.5 } });
    inv(p).clearAll();
    inv(p).setItem(0, registry.makeGenEgg("coal", 2));
    p.selectedSlotIndex = 0;
    const pos = freshSpot();
    assert.equal(fire(p, pos, "sg:genblock_coal").cancel, true, "a gen block is never placed by the game");
    assert.equal(dim.getBlock(pos).typeId, "minecraft:air", "not before the script has checked it");
    __harness.runTicks(1);
    assert.equal(getGen(dim, pos)?.t, "coal", "the script placed it as a gen, with a record");
    assert.equal(dim.getBlock(pos).typeId, "sg:genblock_coal");
    assert.equal(inv(p).getItem(0)?.amount, 1);

    const locked = freshSpot();
    regions.createRegion("eggNoBuild2", dim, { x: locked.x, y: 0, z: locked.z }, { x: locked.x, y: 200, z: locked.z });
    regions.setFlag("eggNoBuild2", "build", false);
    assert.equal(fire(p, locked, "sg:genblock_coal").cancel, true);
    __harness.runTicks(1);
    assert.equal(getGen(dim, locked), undefined, "refused: no gen");
    assert.equal(dim.getBlock(locked).typeId, "minecraft:air", "and no block");
    assert.equal(inv(p).getItem(0)?.amount, 1, "and nothing used");
    regions.setFlag("eggNoBuild2", "gens", false);
    regions.setFlag("eggNoBuild2", "build", true);
    const from = p.messages.length;
    fire(p, locked, "sg:genblock_coal");
    __harness.runTicks(1);
    assert.equal(getGen(dim, locked), undefined, "a no-gens zone refuses it on this path too");
    assert.ok(said(p, /Gens cannot be placed in this zone/, from), p.messages.slice(from).join(" | "));
    regions.deleteRegion("eggNoBuild2");

    inv(p).clearAll(); // nothing in hand: still never a bare gen block
    const empty = freshSpot();
    assert.equal(fire(p, empty, "sg:genblock_iron").cancel, true);
    __harness.runTicks(1);
    assert.equal(getGen(dim, empty), undefined);
    assert.equal(dim.getBlock(empty).typeId, "minecraft:air");
    assert.equal(fire(p, freshSpot(), "minecraft:stone").cancel, false, "any other block places as usual");
});

// --- pick-up and old eggs --------------------------------------------------------------------------

test("pick-up returns the gen block item carrying the upgrades; it places back with them", async () => {
    const pos = freshSpot();
    dim.setBlockType(pos, "sg:genblock_coal");
    setGen(dim, pos, { t: "coal", o: p.id, n: p.name, l: 2, s: 1, m: 1 });
    inv(p).clearAll();
    await pickUpGen(p, dim, pos);
    assert.equal(getGen(dim, pos), undefined, p.messages.slice(-2).join(" | "));
    const egg = inv(p).getItem(0);
    assert.equal(egg?.typeId, "sg:genblock_coal", "the gen block's own item");
    assert.deepEqual(registry.eggUpgradesOf(egg), { l: 2, s: 1, m: 1 });
    assert.ok(egg.getLore().some((l) => /Auto Miner/.test(l)), "readable by the player");
    assert.equal(egg.isStackableWith(registry.makeGenEgg("coal", 1)), false, "never stacks with a plain egg");
    assert.equal(egg.isStackableWith(new ItemStack("sg:genblock_coal", 1)), false, "nor with a creative one");
    const back = freshSpot();
    placeFrom(p, back);
    const rec = getGen(dim, back);
    assert.deepEqual([rec?.t, levels.levelOf(rec), levels.storageLevelOf(rec), levels.hasAutoMiner(rec)], ["coal", 2, 1, true]);
    assert.equal(dim.getBlock(back).typeId, "sg:genblock_coal");
    assert.equal(inv(p).getItem(0), undefined);
});

test("old eggs keep placing: a vanilla-block egg with the hidden line (plain and upgraded) and the legacy sg:gen_* items", () => {
    inv(p).clearAll();
    const old = new ItemStack("minecraft:coal_ore", 2); // exactly what the Gen Shop sold before gen block eggs
    old.nameTag = "§bCoal Generator";
    old.setLore([...DESCRIPTION, "§8#coal"]);
    const oldUp = new ItemStack("minecraft:iron_ore", 1);
    oldUp.nameTag = "§bIron Generator";
    oldUp.setLore([...DESCRIPTION, "§7Level §f3", "§7Auto Miner §ainstalled", "§8+3.0.1", "§8#iron"]);
    inv(p).setItem(0, old);
    inv(p).setItem(1, oldUp);
    inv(p).setItem(2, new ItemStack("sg:gen_iron", 1));
    const a = freshSpot();
    assert.equal(placeFrom(p, a, 0).cancel, true, "vanilla must not place plain coal ore");
    assert.equal(getGen(dim, a)?.t, "coal", p.messages.slice(-2).join(" | "));
    assert.equal(dim.getBlock(a).typeId, "sg:genblock_coal", "it stands as the gen block");
    assert.equal(inv(p).getItem(0)?.amount, 1);
    const b = freshSpot();
    placeFrom(p, b, 1);
    const rec = getGen(dim, b);
    assert.deepEqual([rec?.t, levels.levelOf(rec), levels.hasAutoMiner(rec)], ["iron", 3, true], "its upgrades come with it");
    assert.equal(inv(p).getItem(1), undefined);
    const c = freshSpot();
    placeFrom(p, c, 2);
    assert.equal(getGen(dim, c)?.t, "iron", "a legacy sg:gen_iron item still places");
    assert.equal(dim.getBlock(c).typeId, "sg:genblock_iron");
    assert.equal(inv(p).getItem(2), undefined);
    inv(p).clearAll();
});

test("no scheduled callback threw and nothing warned", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    const warnings = __harness.getWarnings().map(String).filter((w) => /\[SkyGen\]/.test(w) && !/gens: loaded/.test(w));
    assert.deepEqual(warnings, []);
});

await run();
