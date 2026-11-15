// scenario.sgenchant_glint - the enchantment glint on /sgenchant items. Owner: "when encahnting make
// the item have glint so it doesnt look stupid". The game draws the glint only on an item holding a
// REAL enchantment, so an item with SG enchants only gets a hidden real level-1 one (sgenchant/item.js).
// Checked here: the glint after an SG-only enchant on a sword, pickaxe, helmet, bow, trident and
// fishing rod, through the command AND the SG Enchant menu, read back from the slot (the container
// hands out copies, as in game, so only a written-back stack counts); never listed; kept while an SG
// enchant is left, gone with the last one; a canAddEnchantment that says no cannot stop it; every
// candidate already SG still shines; an item with no enchantment slot (a stick, a wand) is told so in
// plain words; the anti-cheat leaves it; the glint never blocks a real enchantment (a Mending glint vs
// Infinity); an item with no property to remember it by (a stacking item, a kit copy) still hides it.
// The mock's enchantable component follows the game's slot rules (harness/mock/enchant_slots.js),
// checked at the end. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.sgenchant_glint.test.mjs
// NOT covered: how the game draws it (a pack attachable needs an "enchanted" material - km_staff3's
// was missing), and books: the mock gives a plain book no enchantable component; whatever the game
// answers, the same code path tries the glint and says so when it cannot (a stacking item that does
// take one is played here by a golden sword set to stack).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { addPlayer, cmd, data, flush, H, held, hold, inv, item, ItemStack, ui } from "./sgenchant_lib.mjs";

const scan = await import("../../BP/scripts/anticheat/items_scan.js");
const acCore = await import("../../BP/scripts/anticheat/core.js");
const { openSgEnchant, SG_ENCHANT_BUTTONS: B } = await import("../../BP/scripts/sgenchant/menu.js");

for (const id of ["helmet", "chestplate", "leggings", "boots"]) H.setMaxStack(`minecraft:iron_${id}`, 1);

/** Real enchantments on the stack: [[shortId, level]]. */
const reals = (s) => (s?.getComponent("minecraft:enchantable")?.getEnchantments() ?? []).map((e) => [String(e.type.id).replace(/^minecraft:/, ""), e.level]);
const shines = (s) => reals(s).length > 0;

/** An admin whose inventory hands out copies (as the game does): only setItem changes a slot. */
function admin(name) {
    const p = addPlayer(name, true);
    const c = inv(p);
    const raw = c.getItem;
    c.getItem = (i) => raw(i)?.clone();
    return p;
}

// [item, enchantment, SG level, the glint the item gets]
const CASES = [
    ["minecraft:diamond_sword", "sharpness", 1000, "unbreaking"],
    ["minecraft:iron_pickaxe", "efficiency", 500, "unbreaking"],
    ["minecraft:iron_helmet", "protection", 100, "unbreaking"],
    ["minecraft:bow", "power", 50, "unbreaking"],
    ["minecraft:trident", "loyalty", 20, "unbreaking"],
    ["minecraft:fishing_rod", "lure", 30, "unbreaking"],
];

test("command: an SG-only enchant makes every item family shine; the glint is never listed", () => {
    for (const [typeId, ench, level, glint] of CASES) {
        const p = admin("Glint");
        hold(p, typeId);
        const { lines } = cmd(p, `sgenchant ${ench} ${level}`);
        assert.match(lines, /SG enchant/, typeId);
        assert.doesNotMatch(lines, /shine/, `${typeId}: nothing extra when it shines`);
        const s = held(p);
        assert.equal(item.sgLevels(s)[ench], level, typeId);
        assert.deepEqual(reals(s), [[glint, 1]], `${typeId} shines (written back to the slot)`);
        assert.equal(item.dullReason(s), undefined, typeId);
        const list = cmd(p, "sgenchant list").lines;
        assert.match(list, new RegExp(`${data.findEnchant(ench).name} ${level} §7\\(SG\\)`), typeId);
        assert.doesNotMatch(list, /\(real\)/, `${typeId}: the glint is not listed`);
    }
});

test("menu: Enchant Held Item makes the same items shine", async () => {
    for (const [typeId, ench, level, glint] of CASES) {
        const p = admin("GlintMenu");
        hold(p, typeId);
        ui.pick(p, B.enchant);
        ui.respond(p, { formValues: [data.ENCHANTS.findIndex((e) => e.id === ench), String(level)] });
        ui.respond(p, { canceled: true }); // the SG Enchant screen again
        await openSgEnchant(p, undefined);
        await flush();
        assert.equal(item.sgLevels(held(p))[ench], level, typeId);
        assert.deepEqual(reals(held(p)), [[glint, 1]], `${typeId} shines`);
        assert.doesNotMatch(p.messages.join("\n"), /shine/, typeId);
    }
});

test("every glint candidate already SG on the item: one of them shines at level 1, still hidden", () => {
    const p = admin("AllSg");
    hold(p, "minecraft:fishing_rod");
    for (const e of ["unbreaking", "mending", "luck_of_the_sea", "lure"]) cmd(p, `sgenchant ${e} 100`);
    assert.deepEqual(item.sgLevels(held(p)), { unbreaking: 100, mending: 100, luck_of_the_sea: 100, lure: 100 });
    assert.equal(reals(held(p)).length, 1, "shines");
    assert.equal(reals(held(p))[0][1], 1);
    let list = cmd(p, "sgenchant list").lines;
    assert.doesNotMatch(list, /\(real\)/);
    assert.match(list, /Unbreaking 100 §7\(SG\)/);
    // taking off the SG enchantment the glint borrowed: another one shines instead
    const glint = reals(held(p))[0][0];
    cmd(p, `sgenchant ${glint} 0`);
    assert.equal(item.sgLevels(held(p))[glint], undefined);
    assert.equal(reals(held(p)).length, 1, "still shines");
    assert.notEqual(reals(held(p))[0][0], glint);
    list = cmd(p, "sgenchant list").lines;
    assert.doesNotMatch(list, /\(real\)/);
});

test("a canAddEnchantment that answers no does not stop the glint (each one is simply tried)", () => {
    const p = admin("NoSay");
    const s = hold(p, "minecraft:diamond_sword");
    const proto = Object.getPrototypeOf(s);
    const orig = proto.getComponent;
    proto.getComponent = function (id) {
        const c = orig.call(this, id);
        return id === "minecraft:enchantable" && c ? { ...c, canAddEnchantment: () => false } : c;
    };
    try {
        cmd(p, "sgenchant sharpness 1000");
    } finally {
        proto.getComponent = orig;
    }
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
});

test("no enchantment slot: the reply says plainly that the item can't shine (command and menu)", async () => {
    const p = admin("Dull");
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("minecraft:stick", 1));
    let { lines } = cmd(p, "sgenchant knockback 1000");
    assert.match(lines, /Knockback 1000 is on your Stick \(SG enchant: .*\)\. This item can't shine \(no enchantment slot\)\.$/);
    assert.deepEqual(item.sgLevels(held(p)), { knockback: 1000 }, "the SG enchant is still on (lore)");
    assert.equal(item.dullReason(held(p)), "no enchantment slot");
    // a pack item whose JSON has no minecraft:enchantable (the game gives it no enchantment slot)
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("sg:sell_wand", 1));
    ({ lines } = cmd(p, "sgenchant looting 99"));
    assert.match(lines, /can't shine \(no enchantment slot\)/);
    // the menu shows the same words
    const q = admin("DullMenu");
    inv(q).setItem(q.selectedSlotIndex, new ItemStack("minecraft:stick", 1));
    ui.pick(q, B.enchant);
    ui.respond(q, { formValues: [data.ENCHANTS.findIndex((e) => e.id === "sharpness"), "300"] });
    ui.respond(q, { canceled: true });
    await openSgEnchant(q, undefined);
    await flush();
    assert.match(q.messages.join("\n"), /This item can't shine \(no enchantment slot\)/);
});

test("an item the game always draws shining (Floating Text) is never called dull", () => {
    const p = admin("Shiny");
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("sg:floating_text", 1));
    assert.doesNotMatch(cmd(p, "sgenchant sharpness 1000").lines, /shine/);
    assert.equal(item.sgLevels(held(p)).sharpness, 1000);
    assert.equal(item.dullReason(held(p)), undefined);
});

test("an item whose slot takes no glint enchantment is told so too", () => {
    const p = admin("Curses");
    const s = hold(p, "minecraft:diamond_sword");
    const proto = Object.getPrototypeOf(s);
    const orig = proto.getComponent;
    const refuse = () => {
        throw new Error("[test] EnchantmentTypeNotCompatibleError");
    };
    proto.getComponent = function (id) {
        const c = orig.call(this, id);
        return id === "minecraft:enchantable" && c ? { ...c, canAddEnchantment: () => false, addEnchantment: refuse } : c;
    };
    let lines;
    try {
        ({ lines } = cmd(p, "sgenchant sharpness 1000"));
    } finally {
        proto.getComponent = orig;
    }
    assert.match(lines, /This item can't shine \(no glint enchantment fits it\)\./);
    assert.equal(item.sgLevels(held(p)).sharpness, 1000);
});

test("remove / clear: the glint stays while an SG enchant is left and goes with the last one", () => {
    const p = admin("Remove");
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant sharpness 1000");
    cmd(p, "sgenchant looting 50");
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
    cmd(p, "sgenchant sharpness 0");
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]], "looting is still SG: still shines");
    // the hidden glint is not something to remove: the list never showed it
    assert.match(cmd(p, "sgenchant unbreaking 0").lines, /has no Unbreaking/);
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
    // a real enchantment joins, then the last SG one goes: the borrowed glint goes, the real one shines
    cmd(p, "sgenchant fire_aspect 1");
    cmd(p, "sgenchant looting 0");
    assert.deepEqual(item.sgLevels(held(p)), {});
    assert.deepEqual(reals(held(p)), [["fire_aspect", 1]]);
    assert.deepEqual(held(p).getLore(), []);
    // the same item SG again, then cleared: nothing left, nothing shining
    cmd(p, "sgenchant fire_aspect 0");
    cmd(p, "sgenchant smite 900");
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
    assert.match(cmd(p, "sgenchant clear").lines, /Removed 1 enchantment from/, "the glint is not counted");
    assert.equal(shines(held(p)), false);
    assert.equal(held(p).getDynamicProperty(item.PROP), undefined);
    assert.deepEqual(held(p).getLore(), []);
});

test("SG Enchant menu Remove One / Clear All keep the same glint rules", async () => {
    const p = admin("RemoveMenu");
    hold(p, "minecraft:iron_pickaxe");
    cmd(p, "sgenchant efficiency 500");
    cmd(p, "sgenchant fortune 40");
    ui.pick(p, B.remove);
    ui.pick(p, "Efficiency\n§7level 500 (SG)");
    ui.respond(p, { canceled: true });
    await openSgEnchant(p, undefined);
    await flush();
    assert.deepEqual(item.sgLevels(held(p)), { fortune: 40 });
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]], "fortune is left: still shines");
    ui.pick(p, B.clear);
    ui.respond(p, { selection: 1 });
    ui.respond(p, { canceled: true });
    await openSgEnchant(p, undefined);
    await flush();
    assert.equal(shines(held(p)), false);
    assert.equal(item.hasSg(held(p)), false);
});

test("the anti-cheat's Illegal Enchants leaves the glint (and the SG levels) alone", () => {
    const p = addPlayer("Member"); // admins are exempt from the anti-cheat
    const s = hold(p, "minecraft:diamond_sword");
    item.applyEnchant(s, "sharpness", 32767);
    inv(p).setItem(p.selectedSlotIndex, s);
    acCore.setCheckCfg(scan.ENCHANT, { action: "block", fix: "delete" });
    try {
        assert.equal(scan.scanInventory(p).enchant, 0);
    } finally {
        acCore.resetCheckCfg(scan.ENCHANT);
    }
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
    assert.equal(item.sgLevels(held(p)).sharpness, 32767);
});

test("the hidden glint never blocks a real enchantment (Mending glint vs Infinity, Loyalty vs Riptide)", () => {
    const p = admin("Blocker");
    hold(p, "minecraft:bow");
    cmd(p, "sgenchant unbreaking 1000");
    assert.deepEqual(reals(held(p)), [["mending", 1]], "SG Unbreaking: Mending is the glint");
    assert.match(cmd(p, "sgenchant infinity 1").lines, /Infinity I is on your Bow \(a real enchantment\)/);
    assert.deepEqual(reals(held(p)), [["infinity", 1]], "real Infinity, the Mending glint gone");
    assert.deepEqual(item.sgLevels(held(p)), { unbreaking: 1000 });
    hold(p, "minecraft:trident");
    cmd(p, "sgenchant unbreaking 1000");
    cmd(p, "sgenchant mending 50");
    assert.deepEqual(reals(held(p)), [["loyalty", 1]], "Loyalty is the glint");
    assert.match(cmd(p, "sgenchant riptide 3").lines, /\(a real enchantment\)/);
    assert.deepEqual(reals(held(p)), [["riptide", 3]]);
    // the real one goes again: the item still has SG enchants, so a glint comes back
    cmd(p, "sgenchant riptide 0");
    assert.deepEqual(reals(held(p)), [["loyalty", 1]]);
    assert.doesNotMatch(cmd(p, "sgenchant list").lines, /\(real\)/);
    // an enchantment the item cannot take at all stays SG, and the item keeps shining
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant sharpness 1000");
    assert.match(cmd(p, "sgenchant protection 4").lines, /Protection IV is on your Diamond Sword \(SG enchant/);
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
});

test("no property to remember the glint by (a stacking item, a kit copy): still hidden, still goes last", async () => {
    H.setMaxStack("minecraft:golden_sword", 64); // a stacking item that takes enchantments (a book, maybe)
    const p = admin("Stacks");
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("minecraft:golden_sword", 1));
    assert.equal(held(p).isStackable, true);
    assert.doesNotMatch(cmd(p, "sgenchant sharpness 1000").lines, /shine/);
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]], "shines");
    assert.doesNotMatch(cmd(p, "sgenchant list").lines, /\(real\)/, "the glint is not listed");
    assert.match(cmd(p, "sgenchant clear").lines, /Removed 1 enchantment from/);
    assert.equal(shines(held(p)), false);
    cmd(p, "sgenchant sharpness 1000");
    cmd(p, "sgenchant sharpness 0");
    assert.equal(shines(held(p)), false, "the glint went with the last SG enchant");
    // a kit rebuilds the item from its lore and real enchantments: the property (and its note of the glint) is gone
    const kits = await import("../../BP/scripts/world/kits.js");
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant sharpness 1000");
    const copy = kits.buildItem(kits.snapshotItem(held(p)));
    assert.equal(copy.getDynamicProperty(item.PROP), undefined, "a kit copy has no property");
    inv(p).setItem(p.selectedSlotIndex, copy);
    assert.deepEqual(reals(held(p)), [["unbreaking", 1]]);
    assert.doesNotMatch(cmd(p, "sgenchant list").lines, /\(real\)/);
    cmd(p, "sgenchant sharpness 0");
    assert.equal(shines(held(p)), false);
    // a real Unbreaking I next to another real enchantment is never taken for the glint
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant unbreaking 1");
    cmd(p, "sgenchant looting 1");
    const kit = kits.buildItem(kits.snapshotItem(held(p)));
    kit.setLore([`${item.LORE_MARK}Sharpness 1000`]);
    inv(p).setItem(p.selectedSlotIndex, kit);
    assert.match(cmd(p, "sgenchant list").lines, /Unbreaking I §7\(real\)/);
});

test("mock: the enchantable component follows the game's slot rules (what the glint relies on)", () => {
    const e = (id) => ({ type: { id: `minecraft:${id}`, maxLevel: 5 }, level: 1 });
    const c = (id) => new ItemStack(id, 1).getComponent("minecraft:enchantable");
    assert.equal(c("minecraft:diamond_sword").canAddEnchantment(e("protection")), false);
    assert.throws(() => c("minecraft:diamond_sword").addEnchantment(e("protection")), /EnchantmentTypeNotCompatibleError/);
    assert.equal(c("minecraft:iron_helmet").canAddEnchantment(e("sharpness")), false);
    for (const [typeId] of CASES) assert.equal(c(typeId).canAddEnchantment(e("unbreaking")), true, typeId);
    const sword = c("minecraft:diamond_sword");
    sword.addEnchantment(e("sharpness"));
    assert.equal(sword.canAddEnchantment(e("smite")), false, "sharpness excludes smite");
    assert.equal(c("sg:crusader_sword").canAddEnchantment(e("sharpness")), true, "pack JSON slot: sword");
    assert.equal(c("sg:crusader_sword").canAddEnchantment(e("protection")), false);
    assert.equal(c("sg:sell_wand"), undefined, "no minecraft:enchantable in its JSON");
    assert.equal(c("minecraft:stick"), undefined);
});

test("no SG enchant handler logged a warning during this file", () => {
    const bad = H.getWarnings().filter((w) => ["[SkyGen] sgenchant", "/sgenchant failed", 'module "sgenchant"'].some((s) => w.includes(s)));
    assert.deepEqual(bad, []);
});

await run();
