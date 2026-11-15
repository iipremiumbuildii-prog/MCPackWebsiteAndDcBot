// The Kit Box (world/kitbox.js) and the starter kit rules (world/kit_rules.js, world/kits.js): a
// green shulker box where the player cannot build (not on a plot someone holds) opens the Starter
// Kit menu instead of the box, sorted into categories; an item asks "How many?" and gives exactly
// that many - no cooldown, no drops, only what fits - with the starter enchantments and the KIT_TAG
// lore line; the starter kit itself (first-join gift, older worlds' saved kit) follows the same rules.
// Loads world + gens + social + plots as main.js would. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.kitbox.test.mjs
//
// NOT covered: whether the game really refuses to open the box when the before event is cancelled
// (the mock has no vanilla container screen - ev.cancel is what is asserted), and the real game's
// canAddEnchantment table (the mock says yes to everything, so "a fishing rod gets no Efficiency" is
// only argued in kit_rules.js, not tested).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system } from "../mock/server.js";
import { __harness, __uiHarness, at, dim, flush, ItemStack, join, loadPack, plain, said, settle, tapBlock } from "./plotlib.mjs";

const BOX = "minecraft:green_shulker_box";
const snap = (typeId, amount = 1, enchants = [], lore = []) => ({ typeId, amount, lore, enchants });

// An older world's starter kit, saved before the rules existed.
const OLD_STARTER = {
    name: "Starter",
    items: [
        snap("minecraft:stone_pickaxe"),
        snap("minecraft:diamond_axe", 1, [
            { id: "minecraft:efficiency", level: 5 },
            { id: "minecraft:fortune", level: 3 },
        ]),
        snap("minecraft:iron_sword"),
        snap("minecraft:shears"),
        snap("minecraft:bread", 16),
        snap("minecraft:bread", 16),
        snap("minecraft:torch", 8),
    ],
    armor: { Chest: snap("minecraft:iron_chestplate") },
    cooldown: 60,
    cost: 0,
    oneTime: true,
};

const mods = await loadPack();
const { saveJSON } = await import("../../BP/scripts/core/db.js");
const { settings } = await import("../../BP/scripts/core/settings.js");
const { GEN_LORE_PREFIX } = await import("../../BP/scripts/core/genitem.js");
const { isGenEgg } = await import("../../BP/scripts/gens/eggs.js");
const { inCombat } = await import("../../BP/scripts/world/combat.js");
const kits = await import("../../BP/scripts/world/kits.js");
const kitbox = await import("../../BP/scripts/world/kitbox.js");
const { KIT_TAG, KIT_RULES_VERSION, isKitItem, withKitTag } = await import("../../BP/scripts/world/kit_rules.js");
const regions = await import("../../BP/scripts/world/regions.js");

// plotlib's boot(), with the old kit written after worldLoad and before the modules' init.
system.beforeEvents.startup.subscribe((ev) => mods.registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
saveJSON("kits", { starter: OLD_STARTER });
for (const id of ["world", "gens", "social", "plots"]) mods.modules.getModule(id).init();
mods.plots.setCfg("size", { x: 20, y: 15, z: 20 });
mods.rules.rulesData().showOnFirstJoin = false;
mods.rules.saveRules();

const enchOf = (s) => {
    const list = s.enchants ?? s.getComponent?.("minecraft:enchantable")?.getEnchantments().map((e) => ({ id: e.type.id, level: e.level })) ?? [];
    return Object.fromEntries(list.map((e) => [String(e.id).replace("minecraft:", ""), e.level]));
};
const loreOf = (s) => s.lore ?? s.getLore();
const tagged = (s) => loreOf(s).filter((l) => l === KIT_TAG).length === 1;
const TOOL = { efficiency: 1, unbreaking: 1, vanishing: 1 };

function items(player, typeId) {
    const c = player.getComponent("minecraft:inventory").container;
    const out = [];
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === typeId) out.push(c.getItem(i));
    return out;
}
const count = (player, typeId) => items(player, typeId).reduce((n, s) => n + s.amount, 0);
const entryOf = (typeId) => kitbox.boxEntries().find((e) => e.snap.typeId === typeId);
const drops = () => dim().getEntities({ type: "minecraft:item" }).length;

async function settleForms() {
    for (let i = 0; i < 5; i++) await flush();
}

// A tap with nothing queued: the first form shown is captured (and closed), or null if none shows.
// Every caller expects a form (a caller that got none fails), so the spy never outlives its test.
async function tapAndSee(player, pos) {
    let form = null;
    __uiHarness.discover(player).then((f) => (form = f));
    const cancelled = tapBlock(player, pos, undefined);
    await settleForms();
    return { cancelled, form };
}

// A tap that must NOT open anything: no form may reach the player.
async function tapExpectNoForm(player, pos) {
    const cancelled = tapBlock(player, pos, undefined);
    await settleForms();
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure() ?? "");
    return cancelled;
}

const buttonNames = (form) => form.buttons.map((b) => plain(b.text).split("\n")[0]);

// A spawn zone nobody may build in, with a green box in it.
regions.createRegion("kbspawn", dim(), { x: 2000, y: 60, z: 0 }, { x: 2010, y: 70, z: 10 });
regions.setFlag("kbspawn", "build", false);
const SPAWN_BOX = { x: 2005, y: 64, z: 5 };
dim().setBlockType(SPAWN_BOX, BOX);

test("the KIT_TAG line: exactly once, above a hidden egg/key tail, within 20 lines", () => {
    assert.deepEqual(withKitTag(undefined), [KIT_TAG]);
    assert.deepEqual(withKitTag(withKitTag(["a"])), ["a", KIT_TAG], "running it twice changes nothing");
    assert.deepEqual(withKitTag(["a", "§8#cobblestone"]), ["a", KIT_TAG, "§8#cobblestone"], "an egg's hidden line stays last");
    assert.deepEqual(withKitTag(["a", "§8+1.0.0", "§8#key:vote"]), ["a", KIT_TAG, "§8+1.0.0", "§8#key:vote"]);
    const full = Array.from({ length: 20 }, (_, i) => `l${i}`);
    const out = withKitTag(full);
    assert.equal(out.length, 20);
    assert.deepEqual(out.slice(-2), ["l18", KIT_TAG], "a full list gives up its last readable line");
});

test("an old world's starter kit gets the rules once at load: tools wooden + enchanted + tagged, other items and settings kept", () => {
    const kit = kits.getKit("starter");
    assert.deepEqual(
        kit.items.map((s) => s.typeId),
        ["minecraft:wooden_pickaxe", "minecraft:wooden_axe", "minecraft:wooden_sword", "minecraft:shears", "minecraft:bread", "minecraft:bread", "minecraft:torch"],
    );
    assert.deepEqual(enchOf(kit.items[0]), TOOL);
    assert.deepEqual(enchOf(kit.items[1]), { ...TOOL, fortune: 3 }, "Efficiency V becomes I; the admin's Fortune stays");
    assert.deepEqual(enchOf(kit.items[2]), { unbreaking: 1, vanishing: 1 }, "a sword: Unbreaking I, no Efficiency");
    assert.deepEqual(enchOf(kit.items[3]), TOOL, "shears are a tool too");
    assert.deepEqual(enchOf(kit.items[4]), {}, "bread cannot hold an enchantment");
    assert.equal(kit.items[4].amount, 16);
    assert.deepEqual(enchOf(kit.items[6]), {}, "nor can a torch");
    assert.equal(kit.armor.Chest.typeId, "minecraft:iron_chestplate", "armour keeps its material");
    assert.deepEqual(enchOf(kit.armor.Chest), { vanishing: 1 });
    for (const s of [...kit.items, kit.armor.Chest]) assert.ok(tagged(s), `${s.typeId} carries the Starter Kit line`);
    assert.equal(kit.cooldown, 60);
    assert.equal(kit.oneTime, true);
    assert.equal(settings().starterKitRules, KIT_RULES_VERSION);

    // Once per world: a kit changed straight in the store afterwards is not upgraded again.
    kit.items[0].typeId = "minecraft:stone_pickaxe";
    assert.equal(kits.upgradeStarterKitOnce(), false);
    assert.equal(kits.getKit("starter").items[0].typeId, "minecraft:stone_pickaxe");
    kit.items[0].typeId = "minecraft:wooden_pickaxe";
});

test("the first-join starter kit carries the enchantments and the Starter Kit line", () => {
    const p = join("KbNewbie");
    const [pick] = items(p, "minecraft:wooden_pickaxe");
    assert.ok(pick, "the join gift gave the pickaxe");
    assert.deepEqual(enchOf(pick), TOOL);
    assert.ok(isKitItem(pick));
    assert.deepEqual(enchOf(items(p, "minecraft:wooden_sword")[0]), { unbreaking: 1, vanishing: 1 });
    const chest = p.getComponent("minecraft:equippable").getEquipment("Chest");
    assert.equal(chest?.typeId, "minecraft:iron_chestplate");
    assert.deepEqual(enchOf(chest), { vanishing: 1 });
    assert.ok(isKitItem(chest));
    assert.equal(count(p, "minecraft:bread"), 32);
    assert.ok(items(p, "minecraft:bread").every(isKitItem), "bread cannot be enchanted, but it is tagged");
});

test("a green box where the player cannot build opens the Starter Kit menu, sorted into categories, and stays closed", async () => {
    const p = join("KbVisitor");
    p.messages.length = 0;
    const { cancelled, form } = await tapAndSee(p, SPAWN_BOX);
    assert.equal(cancelled, true, "the box itself must not open");
    assert.equal(form?.title, "Starter Kit");
    assert.deepEqual(buttonNames(form), ["Tools", "Weapons", "Armor", "Food", "Blocks", "Close"], "only non-empty categories, in order");
    assert.equal(plain(form.buttons[0].text), "Tools\n3 items", "two bread stacks are one item; the axe with Fortune is its own");
    assert.ok(!/sneak|cooldown|again/i.test(plain(form.body)), "no admin footer, no cooldown text");
    assert.ok(!said(p, /cannot use/i), "zone protection never saw the tap");
});

test("a held plot's green box: its owner's storage, a visitor gets the plot's refusal; a free space's box is a Kit Box", async () => {
    const owner = join("KbOwner");
    const space = mods.grid.createSpaceAt(dim(), { x: 1000, y: 64, z: 1000 }, 0).plot;
    const res = mods.claim.requestLoad(owner, space);
    assert.equal(res.ok, true, res.error);
    settle(90);
    const pos = at(space, { x: 8, y: 6, z: 8 });
    dim().setBlockType(pos, BOX);
    assert.equal(await tapExpectNoForm(owner, pos), false, "the owner's own storage is not hijacked");

    const visitor = join("KbStranger");
    visitor.messages.length = 0;
    assert.equal(await tapExpectNoForm(visitor, pos), true, "no free gear out of someone's plot: the plot guard refuses");
    assert.ok(said(visitor, /KbOwner/), visitor.messages.join(" | "));

    const free = mods.grid.createSpaceAt(dim(), { x: 1300, y: 64, z: 1000 }, 0).plot;
    const freePos = at(free, { x: 4, y: 6, z: 4 });
    dim().setBlockType(freePos, BOX);
    const r = await tapAndSee(visitor, freePos);
    assert.equal(r.cancelled, true);
    assert.equal(r.form?.title, "Starter Kit", "a free plot space is a Kit Box");
});

test("an admin gets the menu (with the sneak hint) and opens the box itself by sneaking", async () => {
    const admin = join("KbAdmin", { op: true });
    const { cancelled, form } = await tapAndSee(admin, SPAWN_BOX);
    assert.equal(cancelled, true);
    assert.match(plain(form?.body), /sneak \+ use the box with an empty hand to open the box itself/);
    admin.isSneaking = true;
    assert.equal(await tapExpectNoForm(admin, SPAWN_BOX), false, "sneaking: the box opens as normal");
    admin.isSneaking = false;
    const player = join("KbSneaker");
    player.isSneaking = true;
    const res = await tapAndSee(player, SPAWN_BOX);
    assert.equal(res.cancelled, true, "sneaking does nothing for a player");
    assert.equal(res.form?.title, "Starter Kit");
});

test("tapping an item asks how many and gives exactly that many, with the starter enchantments and line", async () => {
    const p = join("KbTaker");
    const before = count(p, "minecraft:wooden_pickaxe");
    __uiHarness.pick(p, "Tools\n§73 items");
    __uiHarness.pick(p, "Wooden Pickaxe\n§dEnchanted");
    __uiHarness.respond(p, { formValues: [3] });
    __uiHarness.respond(p, { canceled: true }); // the Tools screen comes back; closed
    p.messages.length = 0;
    assert.equal(tapBlock(p, SPAWN_BOX, undefined), true);
    await settleForms();
    const picks = items(p, "minecraft:wooden_pickaxe");
    assert.equal(picks.length - before, 3, "three pickaxes, one per slot");
    for (const s of picks) {
        assert.deepEqual(enchOf(s), TOOL);
        assert.ok(tagged(s));
    }
    assert.equal(p.messages.filter((m) => /Starter Kit/.test(m)).length, 1, "one chat line");
    assert.ok(said(p, /You got 3x Wooden Pickaxe from the Starter Kit\.$/), p.messages.join(" | "));

    // A stackable item is one stack of exactly N.
    const bread = count(p, "minecraft:bread");
    __uiHarness.pick(p, "Food\n§71 item");
    __uiHarness.pick(p, "Bread\n§7Free");
    __uiHarness.respond(p, { formValues: [20] });
    __uiHarness.respond(p, { canceled: true });
    tapBlock(p, SPAWN_BOX, undefined);
    await settleForms();
    assert.equal(count(p, "minecraft:bread") - bread, 20);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure() ?? "");
});

test("no limits: the same item again right away; up to a whole inventory of an unstackable, a stack of a stackable", () => {
    const pick = entryOf("minecraft:wooden_pickaxe");
    const bread = entryOf("minecraft:bread");
    assert.equal(pick.max, kitbox.UNSTACKABLE_MAX);
    assert.equal(bread.max, 64);
    const p = join("KbGreedy");
    for (let i = 0; i < 3; i++) {
        const res = kitbox.claimFromBox(p, pick.key, 2);
        assert.equal(res.ok, true, res.error);
        assert.equal(res.given, 2, `claim ${i + 1}: no cooldown`);
    }
    assert.equal(count(p, "minecraft:wooden_pickaxe"), 1 + 6, "the join gift's one plus six");
    const b = count(p, "minecraft:bread");
    const res = kitbox.claimFromBox(p, bread.key, 500);
    assert.equal(res.given, 64, "a slider value past a stack is one stack");
    assert.equal(count(p, "minecraft:bread") - b, 64);
});

test("a full inventory: only what fits is given, nothing is dropped; no room at all skips the slider", async () => {
    const p = join("KbFull");
    const c = p.getComponent("minecraft:inventory").container;
    let free = 0;
    for (let i = 0; i < c.size; i++) {
        if (c.getItem(i)) continue;
        if (free++ < 2) continue; // two slots stay empty
        c.setItem(i, new ItemStack("minecraft:dirt", 64));
    }
    const swords = count(p, "minecraft:wooden_sword");
    const dropsBefore = drops();
    __uiHarness.pick(p, "Weapons\n§71 item");
    __uiHarness.pick(p, "Wooden Sword\n§dEnchanted");
    __uiHarness.respond(p, { formValues: [4] });
    __uiHarness.respond(p, { canceled: true });
    p.messages.length = 0;
    tapBlock(p, SPAWN_BOX, undefined);
    await settleForms();
    assert.equal(count(p, "minecraft:wooden_sword") - swords, 2, "two slots, two swords");
    assert.equal(drops(), dropsBefore, "nothing on the ground");
    assert.ok(said(p, /You got 2x Wooden Sword from the Starter Kit - all that fit \(you asked for 4\)\./), p.messages.join(" | "));

    // Now full: the item says so at once - no "How many?" first.
    __uiHarness.pick(p, "Weapons\n§71 item");
    __uiHarness.pick(p, "Wooden Sword\n§dEnchanted");
    __uiHarness.respond(p, { canceled: true }); // the Weapons screen again, not a slider
    p.messages.length = 0;
    tapBlock(p, SPAWN_BOX, undefined);
    await settleForms();
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure() ?? "");
    assert.ok(said(p, /Your inventory is full\./), p.messages.join(" | "));
    assert.equal(drops(), dropsBefore);
    assert.equal(kitbox.claimFromBox(p, entryOf("minecraft:wooden_sword").key, 1).error, "Your inventory is full.");

    // The kit GIVEN (first join, /kit) still drops what does not fit - kept, so it does not vanish on landing.
    const { KEEP_TAG } = await import("../../BP/scripts/world/vanish_items.js");
    kits.applyKit(p, kits.getKit("starter"));
    settle(2);
    const kept = dim().getEntities({ type: "minecraft:item" }).slice(dropsBefore);
    assert.ok(kept.length > 0, "the full inventory made the kit drop");
    for (const e of kept) {
        assert.ok(e.hasTag(KEEP_TAG), "a kept drop");
        assert.ok(isKitItem(e.getComponent("minecraft:item").itemStack), "still Starter Kit gear");
    }
});

test("in combat: the box refuses, no menu, no items", async () => {
    const a = join("KbFighterA");
    const b = join("KbFighterB");
    __harness.fireAfter("entityHurt", { hurtEntity: a, damageSource: { damagingEntity: b } });
    assert.equal(inCombat(a), true, "sanity: the hit tagged them");
    a.messages.length = 0;
    assert.equal(await tapExpectNoForm(a, SPAWN_BOX), true, "the box stays shut too");
    assert.ok(said(a, /cannot use the Starter Kit in combat or a duel/), a.messages.join(" | "));
    const res = kitbox.claimFromBox(a, entryOf("minecraft:wooden_sword").key, 1);
    assert.equal(res.ok, false, "a menu left open from before the fight gives nothing either");
});

test("nothing from the box can be sold to the server (no generator lore)", async () => {
    const { isSellable } = await import("../../BP/scripts/eco/sell.js");
    const p = join("KbSeller");
    assert.equal(kitbox.claimFromBox(p, entryOf("minecraft:bread").key, 5).ok, true);
    const got = items(p, "minecraft:bread").at(-1);
    assert.equal(isSellable(got), false);
});

test("an admin sets single boxes by looking at them: Always / Never / Automatic; breaking or replacing one forgets it", async () => {
    const admin = join("KbMarker", { op: true });
    const player = join("KbWalker");
    const OPEN_BOX = { x: 3000, y: 64, z: 0 }; // outside every zone: anyone may build here
    dim().setBlockType(OPEN_BOX, BOX);
    assert.equal(await tapExpectNoForm(player, OPEN_BOX), false, "a box where players may build is ordinary");

    const setBox = async (pos, label) => {
        __harness.setAimedBlock(admin, dim().getBlock(pos));
        __uiHarness.pick(admin, "Kit Boxes\n§7green shulker boxes");
        __uiHarness.pick(admin, label);
        __uiHarness.respond(admin, { canceled: true }); // the Kit Boxes screen again
        await kits.openKitsAdmin(admin, undefined);
        await settleForms();
    };

    await setBox(OPEN_BOX, "Always a Kit Box");
    let r = await tapAndSee(player, OPEN_BOX);
    assert.equal(r.cancelled, true);
    assert.equal(r.form?.title, "Starter Kit");

    await setBox(SPAWN_BOX, "Never a Kit Box");
    assert.equal(await tapExpectNoForm(player, SPAWN_BOX), false, "a box set to Never opens as a box, even at spawn");

    await setBox(SPAWN_BOX, "Automatic");
    r = await tapAndSee(player, SPAWN_BOX);
    assert.equal(r.form?.title, "Starter Kit", "back to the rule: nobody builds at spawn");

    __harness.fireAfter("playerBreakBlock", { player: admin, block: dim().getBlock(OPEN_BOX), dimension: dim() });
    assert.equal(kitbox.isKitBox(player, dim(), OPEN_BOX), false, "a broken box forgets its setting");

    // A box that went some other way (explosion, WorldEdit): the next block placed there forgets it.
    kitbox.setKitBoxMark(dim(), OPEN_BOX, true);
    __harness.fireAfter("playerPlaceBlock", { player: admin, block: dim().getBlock(OPEN_BOX), dimension: dim() });
    assert.equal(kitbox.isKitBox(player, dim(), OPEN_BOX), false, "a block placed on the spot starts automatic");
});

test("gen eggs, generator items, crate keys and pack items stay out of the box; the join gift still gives them, tagged", async () => {
    const kit = kits.getKit("starter");
    const extra = [
        snap("minecraft:cobblestone", 1, [], ["§8#cobblestone"]), // a gen egg
        { ...snap("minecraft:tripwire_hook", 1, [], ["§7Use it on its crate to open it.", "§8#key:vote"]), nameTag: "§6Vote Key" },
        snap("minecraft:iron_ingot", 8, [], [`${GEN_LORE_PREFIX}Iron Generator`]),
        snap("sg:menu"),
    ];
    kits.saveKit("starter", { items: [...kit.items, ...extra], armor: kit.armor }, kit);
    const ids = kitbox.boxEntries().map((e) => e.snap.typeId);
    for (const id of ["minecraft:cobblestone", "minecraft:tripwire_hook", "minecraft:iron_ingot", "sg:menu"]) assert.ok(!ids.includes(id), id);
    const out = kitbox.boxLeftOut().join(" | ");
    for (const why of [/Cobblestone \(gen egg\)/, /Vote Key \(crate key\)/, /Iron Ingot \(generator item\)/, /\(pack item\)/]) assert.match(out, why);

    const admin = join("KbLeftOutAdmin", { op: true });
    const { form } = await tapAndSee(admin, SPAWN_BOX);
    assert.match(plain(form?.body), /Left out of the box .*Vote Key \(crate key\)/);

    const p = join("KbEggJoin");
    const [egg] = items(p, "minecraft:cobblestone");
    assert.ok(egg && isGenEgg(egg), "the Starter Kit line does not stop an egg being an egg");
    assert.ok(isKitItem(egg));
    kits.saveKit("starter", kit, kit);
});

test("a re-saved starter kit follows the rules; other kits are left alone", () => {
    const kit = kits.getKit("starter");
    kits.saveKit("starter", { items: [snap("minecraft:golden_hoe")], armor: {} }, kit);
    const hoe = kits.getKit("starter").items[0];
    assert.equal(hoe.typeId, "minecraft:wooden_hoe");
    assert.deepEqual(enchOf(hoe), TOOL);
    assert.ok(tagged(hoe));
    kits.saveKit("pvpkit", { items: [snap("minecraft:stone_sword")], armor: {} }, {});
    assert.equal(kits.getKit("pvpkit").items[0].typeId, "minecraft:stone_sword");
    assert.deepEqual(enchOf(kits.getKit("pvpkit").items[0]), {});
    assert.deepEqual(kits.getKit("pvpkit").items[0].lore, [], "no Starter Kit line on another kit");
});

test("with no kit named starter the boxes show the built-in kit (and the join gift stays off)", async () => {
    kits.deleteKit("starter");
    const entries = kitbox.boxEntries();
    const by = (cat) => entries.filter((e) => e.category === cat).map((e) => e.snap.typeId.replace("minecraft:", ""));
    assert.deepEqual(by("tools"), ["wooden_pickaxe", "wooden_axe", "wooden_shovel", "wooden_hoe"]);
    assert.deepEqual(by("weapons"), ["wooden_sword"]);
    assert.deepEqual(by("armor"), ["leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots"]);
    assert.deepEqual(by("food"), ["bread"]);
    for (const e of entries) {
        assert.ok(tagged(e.snap), e.name);
        if (e.category === "tools") assert.deepEqual(enchOf(e.snap), TOOL, e.name);
        else if (e.category === "food") assert.deepEqual(enchOf(e.snap), {}, e.name);
        else assert.equal(enchOf(e.snap).vanishing, 1, e.name);
        if (e.category === "armor") assert.equal(e.enchanted, false, "Vanishing alone is not \"Enchanted\"");
    }
    const p = join("KbLate");
    assert.equal(count(p, "minecraft:wooden_pickaxe"), 0, "no starter kit saved: nothing on join, as before");
    const admin = join("KbBuiltinAdmin", { op: true });
    const { form } = await tapAndSee(admin, SPAWN_BOX);
    assert.match(plain(form?.body), /built-in items/);
});

await run();
