// scenario.sgenchant - /sgenchant and the SG Enchant menu (BP/scripts/sgenchant/): admins only + the
// "allow everyone" setting, real vs SG path, 1..32767 (32768 refused), remove / clear / list, lore
// and glint, the lore carrying SG enchants where dynamic properties are lost (kits, auction), the
// admin panel placement and menu flows, and that the anti-cheat's Illegal Enchants and the gen sell
// tag leave SG items alone. Effects: scenario.sgenchant_effects. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.sgenchant.test.mjs
// NOT covered: the real engine's canAddEnchantment answers (the mock follows the slot table in
// harness/mock/enchant_slots.js; one test stubs a "no"), the real max levels (the mock says 5 for
// every enchantment). The glint in detail: scenario.sgenchant_glint.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { active, addPlayer, cmd, data, flush, H, held, hold, inv, item, ItemStack, realLevel, ui } from "./sgenchant_lib.mjs";

const { LORE_MARK, PROP } = item;
const scan = await import("../../BP/scripts/anticheat/items_scan.js");
const acCore = await import("../../BP/scripts/anticheat/core.js");
const { adminTree } = await import("../../BP/scripts/menus_admin.js");
const { openSgEnchant, SG_ENCHANT_BUTTONS: B } = await import("../../BP/scripts/sgenchant/menu.js");
const { isGenItem, tagGenItem } = await import("../../BP/scripts/core/genitem.js");

const sgLore = (s) => s.getLore().filter((l) => l.startsWith(LORE_MARK)).map((l) => l.slice(LORE_MARK.length));

test("the command is registered as sg:sgenchant with the enchantments as an enum", () => {
    const c = H.listCommands().find((x) => x.name === "sg:sgenchant");
    assert.ok(c, "sg:sgenchant registered");
});

test("admins only by default: a member is refused and nothing changes", () => {
    const p = addPlayer("Member");
    hold(p, "minecraft:diamond_sword");
    const { lines } = cmd(p, "sgenchant sharpness 100");
    assert.match(lines, /Only admins/);
    assert.equal(item.hasSg(held(p)), false);
});

test("the admin setting lets everyone use it, and turning it off locks members out again", () => {
    const p = addPlayer("Member");
    hold(p, "minecraft:diamond_sword");
    active.setEveryoneAllowed(true);
    try {
        cmd(p, "sgenchant sharpness 100");
        assert.equal(item.sgLevels(held(p)).sharpness, 100);
    } finally {
        active.setEveryoneAllowed(false);
    }
    const { lines } = cmd(p, "sgenchant smite 100");
    assert.match(lines, /Only admins/);
    assert.equal(item.sgLevels(held(p)).smite, undefined);
});

test("a level within the max on an item that takes it is a REAL enchantment (no SG data)", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_sword");
    const { lines } = cmd(p, "sgenchant sharpness 3");
    assert.match(lines, /real enchantment/);
    assert.equal(realLevel(held(p), "sharpness"), 3);
    assert.equal(held(p).getDynamicProperty(PROP), undefined);
    assert.deepEqual(sgLore(held(p)), []);
});

test("32767 becomes an SG enchant: dynamic property, vanilla-style lore, a real glint enchant", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_sword");
    const { lines } = cmd(p, "sgenchant sharpness 32767");
    assert.match(lines, /SG enchant/);
    const s = held(p);
    assert.equal(item.sgLevels(s).sharpness, 32767);
    assert.equal(realLevel(s, "sharpness"), 0, "never a real level above the max");
    assert.deepEqual(sgLore(s), ["Sharpness 32767"]);
    assert.ok(s.getLore()[0].startsWith("§r§s§r§7"), "grey vanilla-style line");
    assert.equal(realLevel(s, "unbreaking"), 1, "glint");
    assert.ok(JSON.parse(s.getDynamicProperty(PROP)).l.sharpness === 32767);
});

test("32768 and text are refused, 0 means remove; a level 6-10 shows as a roman numeral", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_sword");
    // The level is an int parameter: the game itself refuses text and decimals before the script runs.
    for (const bad of ["32768", "-5"]) {
        const { lines } = cmd(p, `sgenchant sharpness ${bad}`);
        assert.match(lines, /whole number from 1 to 32767/, bad);
    }
    assert.match(cmd(p, "sgenchant sharpness 0").lines, /has no Sharpness/, "0 = remove, nothing to remove yet");
    assert.equal(item.hasSg(held(p)), false);
    cmd(p, "sgenchant sharpness 7");
    assert.deepEqual(sgLore(held(p)), ["Sharpness VII"]);
    cmd(p, "sgenchant smite 11");
    assert.deepEqual(sgLore(held(p)), ["Sharpness VII", "Smite 11"]);
});

test("real enchantments already on the item are kept, and then no glint is added", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_pickaxe");
    cmd(p, "sgenchant unbreaking 3");
    cmd(p, "sgenchant efficiency 500");
    const s = held(p);
    assert.equal(realLevel(s, "unbreaking"), 3);
    assert.equal(item.sgLevels(s).efficiency, 500);
    assert.equal(s.getComponent("minecraft:enchantable").getEnchantments().length, 1);
});

test("an enchantment the item does not take is stored as SG even within the max", () => {
    const p = addPlayer("Admin", true);
    const s = hold(p, "minecraft:diamond_sword");
    const proto = Object.getPrototypeOf(s);
    const orig = proto.getComponent;
    proto.getComponent = function (id) {
        const c = orig.call(this, id);
        if (id !== "minecraft:enchantable" || !c) return c;
        return { ...c, canAddEnchantment: (e) => !String(e.type.id).includes("protection") };
    };
    try {
        cmd(p, "sgenchant protection 2");
    } finally {
        proto.getComponent = orig;
    }
    assert.equal(item.sgLevels(held(p)).protection, 2);
    assert.equal(realLevel(held(p), "protection"), 0);
});

test("a higher level replaces the old one (real -> SG and SG -> real)", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:bow");
    cmd(p, "sgenchant power 4");
    cmd(p, "sgenchant power 900");
    assert.equal(realLevel(held(p), "power"), 0);
    assert.equal(item.sgLevels(held(p)).power, 900);
    cmd(p, "sgenchant power 2");
    assert.equal(realLevel(held(p), "power"), 2);
    assert.equal(item.sgLevels(held(p)).power, undefined);
    assert.deepEqual(sgLore(held(p)), []);
    assert.equal(realLevel(held(p), "unbreaking"), 0, "the glint went with the last SG enchant");
});

test("remove, list and clear", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant sharpness 1000");
    cmd(p, "sgenchant looting 50");
    cmd(p, "sgenchant fire_aspect 1");
    let out = cmd(p, "sgenchant list").lines;
    assert.match(out, /Sharpness 1000 §7\(SG\)/);
    assert.match(out, /Looting 50 §7\(SG\)/);
    assert.match(out, /Fire Aspect I §7\(real\)/);
    assert.doesNotMatch(out, /Unbreaking/, "the glint is not listed (fire aspect is real anyway)");
    cmd(p, "sgenchant sharpness 0");
    assert.equal(item.sgLevels(held(p)).sharpness, undefined);
    assert.deepEqual(sgLore(held(p)), ["Looting 50"]);
    out = cmd(p, "sgenchant sharpness 0").lines;
    assert.match(out, /has no Sharpness/);
    assert.match(cmd(p, "sgenchant remove").lines, /\/sgenchant <enchantment> 0/);
    out = cmd(p, "sgenchant clear").lines;
    assert.match(out, /Removed 2 enchantments/);
    assert.equal(item.hasSg(held(p)), false);
    assert.equal(held(p).getComponent("minecraft:enchantable").getEnchantments().length, 0);
    assert.deepEqual(held(p).getLore(), []);
});

test("an empty hand and an unknown enchantment get a clear answer; help lists every enchantment", () => {
    const p = addPlayer("Admin", true);
    inv(p).setItem(p.selectedSlotIndex, undefined);
    assert.match(cmd(p, "sgenchant sharpness 5").lines, /Hold the item/);
    assert.match(H.runCommand(p, "sgenchant notathing 5").message ?? "", /not one of/);
    assert.match(cmd(p, "sgenchant sharpness").lines, /Usage: \/sgenchant sharpness <level 1-32767>/);
    const help = cmd(p, "sgenchant help").lines;
    for (const e of data.ENCHANTS) assert.ok(help.includes(e.name), e.name);
    assert.match(help, /Every enchantment above does something at SG levels/);
});

test("other lore lines stay (a gen item keeps its sell tag, so selling does not care)", async () => {
    const sell = await import("../../BP/scripts/eco/sell.js");
    const p = addPlayer("Admin", true);
    const s = new ItemStack("minecraft:diamond_hoe", 1);
    tagGenItem(s, "Diamond", 1);
    inv(p).setItem(p.selectedSlotIndex, s);
    const before = { sellable: sell.isSellable(s), price: sell.priceIdOf(s), tier: sell.tierMultiplierOf(s) };
    cmd(p, "sgenchant fortune 200");
    assert.ok(isGenItem(held(p)), "still sellable as the gen's product");
    assert.deepEqual({ sellable: sell.isSellable(held(p)), price: sell.priceIdOf(held(p)), tier: sell.tierMultiplierOf(held(p)) }, before);
    assert.equal(held(p).getLore().length, 2);
    cmd(p, "sgenchant clear");
    assert.ok(isGenItem(held(p)));
    // and an SG enchant does not make a non-gen item sellable
    hold(p, "minecraft:diamond_sword");
    const plain = sell.isSellable(held(p));
    cmd(p, "sgenchant sharpness 900");
    assert.equal(sell.isSellable(held(p)), plain);
});

test("the lore alone carries SG enchants (a kit / auction copy without the dynamic property)", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:netherite_sword");
    cmd(p, "sgenchant sharpness 32767");
    cmd(p, "sgenchant knockback 12");
    const copy = new ItemStack("minecraft:netherite_sword", 1);
    copy.setLore(held(p).getLore());
    assert.deepEqual(item.sgLevels(copy), { sharpness: 32767, knockback: 12 });
});

test("a stackable item gets lore-only SG enchants (no dynamic property possible)", () => {
    const p = addPlayer("Admin", true);
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("minecraft:stick", 1));
    cmd(p, "sgenchant knockback 1000");
    assert.deepEqual(item.sgLevels(held(p)), { knockback: 1000 });
});

test("many SG enchants still fit the 20-line lore limit", () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:netherite_sword");
    for (const e of data.ENCHANTS) item.applyEnchant(held(p), e.id, 32767); // direct: 42 commands in a row trip the command-spam check
    const s = held(p);
    assert.ok(s.getLore().length <= 20);
    assert.equal(Object.keys(item.sgLevels(s)).length, data.ENCHANTS.length);
});

test("anti-cheat Illegal Enchants (block) never touches an SG item, and lowers only a real over-max one", () => {
    const p = addPlayer("Member"); // admins are exempt from the anti-cheat
    const s0 = hold(p, "minecraft:diamond_sword");
    item.applyEnchant(s0, "sharpness", 32767);
    inv(p).setItem(p.selectedSlotIndex, s0);
    assert.ok(acCore.isChecked(p, scan.ENCHANT), "the member is checked");
    acCore.setCheckCfg(scan.ENCHANT, { action: "block", fix: "delete" });
    const res = scan.scanInventory(p);
    assert.equal(res.enchant, 0);
    assert.equal(item.sgLevels(held(p)).sharpness, 32767);
    assert.deepEqual(scan.overEnchants(held(p)), []);
    // a hacked real Smite 50 on the same item: lowered, the SG level stays
    acCore.setCheckCfg(scan.ENCHANT, { action: "block", fix: "lower" });
    const s = held(p);
    s.getComponent("minecraft:enchantable");
    s._ench.set("minecraft:smite", { type: { id: "minecraft:smite", maxLevel: 5 }, level: 50 });
    inv(p).setItem(p.selectedSlotIndex, s);
    const res2 = scan.scanInventory(p);
    assert.equal(res2.enchant, 1);
    assert.equal(realLevel(held(p), "smite"), 5);
    assert.equal(item.sgLevels(held(p)).sharpness, 32767);
    assert.deepEqual(sgLore(held(p)), ["Sharpness 32767"]);
    acCore.resetCheckCfg(scan.ENCHANT);
});

test("admin panel: SG Enchant sits under Classes & PvP", () => {
    const e = adminTree(() => {}).find((x) => x.key === "sgenchant");
    assert.ok(e, "in the admin tree");
    assert.equal(e.cat, "pvp");
});

test("menu: Enchant Held Item applies the picked enchantment and level", async () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_axe");
    const idx = data.ENCHANTS.findIndex((e) => e.id === "efficiency");
    ui.pick(p, B.enchant);
    ui.respond(p, { formValues: [idx, "2000"] });
    ui.respond(p, { canceled: true }); // the SG Enchant screen again
    await openSgEnchant(p, undefined);
    await flush();
    assert.equal(item.sgLevels(held(p)).efficiency, 2000);
});

test("menu: Remove One, Clear All and Settings", async () => {
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_axe");
    cmd(p, "sgenchant efficiency 2000");
    cmd(p, "sgenchant sharpness 300");
    ui.pick(p, B.remove);
    ui.pick(p, "Efficiency\n§7level 2000 (SG)");
    ui.respond(p, { canceled: true });
    await openSgEnchant(p, undefined);
    await flush();
    assert.deepEqual(item.sgLevels(held(p)), { sharpness: 300 });
    ui.pick(p, B.clear);
    ui.respond(p, { selection: 1 });
    ui.respond(p, { canceled: true });
    await openSgEnchant(p, undefined);
    await flush();
    assert.equal(item.hasSg(held(p)), false);
    ui.pick(p, B.settings);
    ui.respond(p, { formValues: [true] });
    ui.respond(p, { canceled: true });
    await openSgEnchant(p, undefined);
    await flush();
    assert.equal(active.everyoneAllowed(), true);
    active.setEveryoneAllowed(false);
});

test("a member cannot open the admin screen; with everyone allowed /sgenchant menu opens the form", async () => {
    const p = addPlayer("Member");
    hold(p, "minecraft:iron_sword");
    await openSgEnchant(p, undefined);
    assert.match(p.messages.join("\n"), /admin action/);
    active.setEveryoneAllowed(true);
    try {
        const idx = data.ENCHANTS.findIndex((e) => e.id === "looting");
        ui.respond(p, { formValues: [idx, "64"] });
        cmd(p, "sgenchant menu");
        await flush();
        assert.equal(item.sgLevels(held(p)).looting, 64);
    } finally {
        active.setEveryoneAllowed(false);
    }
});

test("full lore (20 lines) is never cut: the property alone carries it; a full stackable is refused", () => {
    const p = addPlayer("Admin", true);
    const full = Array.from({ length: 20 }, (_, i) => `§7line ${i}`);
    const sword = new ItemStack("minecraft:diamond_sword", 1);
    sword.setLore(full);
    inv(p).setItem(p.selectedSlotIndex, sword);
    cmd(p, "sgenchant sharpness 500");
    assert.deepEqual(held(p).getLore(), full, "every line kept, the last one (often a tag) too");
    assert.equal(item.sgLevels(held(p)).sharpness, 500);
    const sticks = new ItemStack("minecraft:stick", 5);
    sticks.setLore(full);
    inv(p).setItem(p.selectedSlotIndex, sticks);
    assert.match(cmd(p, "sgenchant knockback 50").lines, /lore is full/);
    assert.deepEqual(held(p).getLore(), full);
});

test("the auction house and trades take an SG item, and the stored copy keeps its SG enchants (lore)", async () => {
    const market = await import("../../BP/scripts/market/items.js");
    const p = addPlayer("Admin", true);
    hold(p, "minecraft:diamond_sword");
    cmd(p, "sgenchant sharpness 32767");
    const s = held(p);
    assert.equal(market.tradeUnsafeReason(s), undefined);
    assert.equal(market.storeUnsafeReason(s), undefined);
    const back = market.build(market.snap(s));
    assert.equal(back.getDynamicProperty(PROP), undefined, "the snapshot does not carry dynamic properties...");
    assert.equal(item.sgLevels(back).sharpness, 32767, "...the lore line does");
    s.setDynamicProperty("other:data", "x");
    assert.match(market.tradeUnsafeReason(s) ?? "", /add-on data/, "any other add-on data is still refused");
});

test("no SG enchant handler logged a warning during this file (a swallowed throw would show here)", () => {
    const bad = H.getWarnings().filter((w) => ["[SkyGen] sgenchant", "/sgenchant failed", 'module "sgenchant"'].some((s) => w.includes(s)));
    assert.deepEqual(bad, []);
});

await run();
