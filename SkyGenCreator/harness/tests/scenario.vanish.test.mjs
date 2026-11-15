// Starter Kit items and the menu item vanish when dropped (world/vanish_items.js), and the menu item
// carries Curse of Vanishing (BP/items/menu.json, made by tools/make_assets.mjs). The owner: "dont
// have abuse limits for the starter kit, everything has curse of vanishing so if they drop it, its
// gone" and "make it so when you craft the menu it has curse of vanishing too". Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.vanish.test.mjs
//
// Covered: an item entity holding kit gear (the KIT_TAG lore line, on any line) or sg:menu is removed
// as it spawns - a hand drop, a chest spill with nobody near, a death spill, one found on chunk load,
// one whose stack is only readable a tick later; other items stay (plain, cursed but not kit, a
// look-alike lore line); script drops marked with keepItemEntity/spawnKeptItem stay, also when their
// chunk loads again; the action-bar hint and its throttle; the menu item's Curse of Vanishing on an
// inventory change, on join and from the sweep - in place, same slot, one copy, name and lock kept,
// never rewritten twice; a game that refuses the curse is left alone (one warning, no throw); the
// double-tap gesture still sees a cursed menu item as "carried"; the item JSON, the generator and the
// wiring.
// NOT covered (cannot be, offline): whether the real game fires entitySpawn for every drop path,
// and the real enchant table for the "flintsteel" slot (the mock says yes to every enchantment).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ButtonState, InputButton, ItemLockMode, ItemStack, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const ROOT = pathJoin(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(pathJoin(ROOT, rel), "utf8");

await import("../../BP/scripts/main.js");
const rules = await import("../../BP/scripts/social/rules.js");
const vanish = await import("../../BP/scripts/world/vanish_items.js");
const { KIT_TAG } = await import("../../BP/scripts/world/kit_rules.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rules.rulesData().showOnFirstJoin = false; // the rules form would wait for an answer on every join
rules.saveRules();

const REST = 45; // ticks: past the join's quiet time and every gesture cooldown
const MENU = "sg:menu";
const VANISHING = "minecraft:vanishing";
const dim = () => __harness.dimension();
const inv = (p) => p.getComponent("minecraft:inventory").container;
const level = (stack, id = VANISHING) => stack?.getComponent("minecraft:enchantable")?.getEnchantment(id)?.level ?? 0;
async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}

function join(name, location = { x: 10, y: 65, z: 10 }) {
    const p = __harness.addPlayer({ name, location });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(REST);
    return p;
}

function kitStack(typeId = "minecraft:bread", amount = 16, lore = [KIT_TAG]) {
    const s = new ItemStack(typeId, amount);
    s.setLore(lore);
    return s;
}

// An item entity appearing, as the game reports it.
function appear(stack, location, cause = "Spawned") {
    const e = dim().spawnItem(stack, location);
    __harness.fireAfter("entitySpawn", { entity: e, cause });
    return e;
}

function assertNoExceptions(label) {
    const ex = __harness.getExceptions();
    assert.deepEqual(ex, [], `${label}: ${ex[0]?.stack ?? ex[0]}`);
}

const dropper = join("Dropper");

// ---------------------------------------------------------------------------------------------
// Items on the ground
// ---------------------------------------------------------------------------------------------

test("a dropped Starter Kit item is gone at once, and the dropper is told why", () => {
    __harness.clearExceptions();
    dropper.hud.actionBar = undefined;
    const bread = appear(kitStack(), dropper.location);
    assert.equal(bread.isValid, false, "kit bread on the ground was removed");
    assert.match(String(dropper.hud.actionBar), /Starter Kit items vanish when dropped/);
    // Kit gear of every kind: a cursed wooden pickaxe with the tag on a middle line.
    const pick = new ItemStack("minecraft:wooden_pickaxe", 1);
    pick.getComponent("minecraft:enchantable").addEnchantment({ type: { id: VANISHING, maxLevel: 1 }, level: 1 });
    pick.setLore(["§7A good start", KIT_TAG, "§8#hidden"]);
    assert.equal(appear(pick, dropper.location).isValid, false, "the tag counts on any lore line");
    assertNoExceptions("no throw");
});

test("a dropped menu item is gone too, with its own hint", () => {
    __harness.runTicks(700); // past the hint throttle of the test before
    dropper.hud.actionBar = undefined;
    const menu = appear(new ItemStack(MENU, 1), dropper.location);
    assert.equal(menu.isValid, false, "sg:menu on the ground was removed");
    assert.match(String(dropper.hud.actionBar), /menu item vanishes when dropped\. Craft another from 1 dirt/);
});

test("other items stay on the ground", () => {
    const plain = appear(new ItemStack("minecraft:bread", 16), dropper.location);
    const cursed = new ItemStack("minecraft:diamond_sword", 1);
    cursed.getComponent("minecraft:enchantable").addEnchantment({ type: { id: VANISHING, maxLevel: 1 }, level: 1 });
    const cursedSword = appear(cursed, dropper.location);
    const lookAlike = appear(kitStack("minecraft:bread", 1, [`${KIT_TAG} (old)`, "§7Starter Kit"]), dropper.location);
    const wand = appear(new ItemStack("sg:wand", 1), dropper.location);
    assert.equal(plain.isValid, true, "plain bread stays");
    assert.equal(cursedSword.isValid, true, "Curse of Vanishing alone is not kit gear: it stays until a death");
    assert.equal(lookAlike.isValid, true, "only the exact lore line marks kit gear");
    assert.equal(wand.isValid, true, "another pack item stays");
    for (const e of [plain, cursedSword, lookAlike, wand]) e.remove();
});

test("a broken chest's kit items vanish, and nobody far away is told", () => {
    __harness.runTicks(700);
    dropper.hud.actionBar = undefined;
    const at = { x: 200, y: 65, z: 200 };
    const spilled = [kitStack(), kitStack("minecraft:torch", 8), kitStack("minecraft:leather_helmet", 1), new ItemStack("minecraft:cobblestone", 40)].map((s) => appear(s, at));
    assert.deepEqual(spilled.map((e) => e.isValid), [false, false, false, true], "the kit items went, the cobblestone stayed");
    assert.equal(dropper.hud.actionBar, undefined, "a player 270 blocks away gets no hint");
    spilled[3].remove();
});

test("a death spill of kit food vanishes (the gear itself goes by Curse of Vanishing)", () => {
    const victim = join("Victim", { x: 60, y: 65, z: 60 });
    const food = appear(kitStack("minecraft:cooked_beef", 12), victim.location);
    assert.equal(food.isValid, false);
    __harness.removePlayer(victim);
    __harness.fireAfter("playerLeave", { playerId: victim.id, playerName: victim.name });
});

test("kit items found on the ground when a chunk loads vanish, without a hint", () => {
    __harness.runTicks(700);
    dropper.hud.actionBar = undefined;
    const old = appear(kitStack(), dropper.location, "Loaded");
    assert.equal(old.isValid, false);
    assert.equal(dropper.hud.actionBar, undefined, "no hint for an item nobody just dropped");
});

test("a stack that is only readable a tick later is checked again", () => {
    const e = __harness.spawnEntity("minecraft:item", "minecraft:overworld", { x: 12, y: 65, z: 12 });
    let ready = false;
    const stack = kitStack();
    e.getComponent = (id) => (id === "minecraft:item" && ready ? { itemStack: stack } : undefined);
    __harness.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });
    assert.equal(e.isValid, true, "nothing to read yet: left for now");
    ready = true;
    __harness.runTicks(1);
    assert.equal(e.isValid, false, "removed on the second look");
});

test("script drops marked to stay do stay, also when their chunk loads again", () => {
    const kept = vanish.spawnKeptItem(dim(), kitStack(), dropper.location);
    __harness.fireAfter("entitySpawn", { entity: kept, cause: "Spawned" });
    assert.equal(kept.isValid, true, "spawnKeptItem: the overflow of a give stays at the player's feet");
    __harness.fireAfter("entitySpawn", { entity: kept, cause: "Loaded" });
    assert.equal(kept.isValid, true, "the mark is an entity tag: it survives a chunk reload");
    const menu = vanish.keepItemEntity(dim().spawnItem(new ItemStack(MENU, 1), dropper.location));
    __harness.fireAfter("entitySpawn", { entity: menu, cause: "Spawned" });
    assert.equal(menu.isValid, true, "keepItemEntity on what spawnItem returned");
    assert.ok(menu.hasTag(vanish.KEEP_TAG));
    kept.remove();
    menu.remove();
});

test("the hint is shown at most once every 30 seconds per player", () => {
    __harness.runTicks(700);
    dropper.hud.actionBar = undefined;
    appear(kitStack(), dropper.location);
    assert.ok(dropper.hud.actionBar, "first drop: hint");
    dropper.hud.actionBar = undefined;
    appear(kitStack(), dropper.location);
    __harness.runTicks(100);
    appear(kitStack(), dropper.location);
    assert.equal(dropper.hud.actionBar, undefined, "the next drops inside 30 s: no new hint");
    __harness.runTicks(600);
    appear(kitStack(), dropper.location);
    assert.ok(dropper.hud.actionBar, "30 s later: hint again");
});

// ---------------------------------------------------------------------------------------------
// Curse of Vanishing on the menu item
// ---------------------------------------------------------------------------------------------

const menusIn = (p) => inv(p).__slots.map((s, i) => [i, s]).filter(([, s]) => s?.typeId === MENU);

test("a crafted menu item gets Curse of Vanishing in its own slot: one copy, name and lock kept", () => {
    const p = join("Crafter");
    const crafted = new ItemStack(MENU, 1);
    crafted.nameTag = "§bMy Menu";
    crafted.lockMode = ItemLockMode.inventory;
    inv(p).setItem(5, crafted);
    inv(p).setItem(6, new ItemStack("minecraft:dirt", 3));
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(5), slot: 5, inventoryType: "Inventory" });
    assert.equal(level(inv(p).getItem(5)), 0, "not inside the event itself: the next tick");
    __harness.runTicks(1);
    const menus = menusIn(p);
    assert.equal(menus.length, 1, "exactly one menu item");
    const [slot, item] = menus[0];
    assert.equal(slot, 5, "the same slot");
    assert.equal(level(item), 1, "Curse of Vanishing I");
    assert.equal(item.amount, 1);
    assert.equal(item.nameTag, "§bMy Menu", "a renamed menu keeps its name");
    assert.equal(item.lockMode, ItemLockMode.inventory, "the lock is kept");
    assert.equal(inv(p).getItem(6)?.amount, 3, "the rest of the inventory is untouched");
});

test("a menu item already in the inventory on join gets the curse", () => {
    const p = __harness.addPlayer({ name: "Returner", location: { x: 10, y: 65, z: 10 } });
    inv(p).setItem(0, new ItemStack(MENU, 1));
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(1);
    assert.equal(level(inv(p).getItem(0)), 1);
    __harness.runTicks(REST);
});

test("the sweep catches a menu item that came without an event, and never rewrites a cursed one", () => {
    const p = join("Quiet");
    inv(p).setItem(12, new ItemStack(MENU, 1));
    __harness.runTicks(201);
    assert.equal(level(inv(p).getItem(12)), 1, "cursed by the 10-second sweep");
    const container = inv(p);
    const real = container.setItem;
    let writes = 0;
    container.setItem = (...args) => (writes++, real(...args));
    try {
        __harness.runTicks(201);
        assert.equal(vanish.curseMenuItems(p), 0);
        __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: container.getItem(12), slot: 12, inventoryType: "Inventory" });
        __harness.runTicks(1);
    } finally {
        container.setItem = real;
    }
    assert.equal(writes, 0, "an already cursed menu item is never written back");
    assert.equal(menusIn(p).length, 1);
});

test("the double-tap gesture still treats a cursed menu item as carried", async () => {
    const p = join("Tapper");
    const tap = () => {
        __harness.fireAfter("playerButtonInput", { player: p, button: InputButton.Sneak, newButtonState: ButtonState.Pressed });
        __harness.runTicks(1);
        __harness.fireAfter("playerButtonInput", { player: p, button: InputButton.Sneak, newButtonState: ButtonState.Released });
    };
    const formAfterDoubleTap = async () => {
        __uiHarness.clear();
        const seen = { form: undefined };
        __uiHarness.discover(p).then((d) => (seen.form = d));
        tap();
        __harness.runTicks(3);
        tap();
        await flush();
        __harness.runTicks(1);
        await flush();
        __harness.runTicks(REST);
        return seen.form;
    };
    assert.ok(await formAfterDoubleTap(), "without the item the gesture opens the menu");
    inv(p).setItem(3, new ItemStack(MENU, 1));
    vanish.curseMenuItems(p);
    assert.equal(level(inv(p).getItem(3)), 1);
    assert.equal(await formAfterDoubleTap(), undefined, "carrying the cursed menu item: the gesture stays off");
});

test("the item JSON can hold the curse, and the generator keeps it", () => {
    const json = JSON.parse(read("BP/items/menu.json"))["minecraft:item"];
    assert.equal(json.description.identifier, MENU);
    assert.deepEqual(json.components["minecraft:enchantable"], { slot: "flintsteel", value: 1 });
    assert.equal(json.components["minecraft:max_stack_size"], 1);
    // "flintsteel" is a real engine slot (EnchantmentSlot.Flintsteel in the game's own typings).
    assert.match(read("check/node_modules/@minecraft/server/index.d.ts"), /Flintsteel = 'Flintsteel'/);
    const gen = read("tools/make_assets.mjs");
    assert.match(gen, /\{ id: "menu",[^\n]*vanishing: true/, "make_assets marks the menu row");
    assert.match(gen, /const VANISHING_SLOT = \{ slot: "flintsteel", value: 1 \}/);
    assert.match(gen, /t\.vanishing \? \{ "minecraft:enchantable": VANISHING_SLOT \}/);
    const recipe = JSON.parse(read("BP/recipes/menu.json"))["minecraft:recipe_shapeless"];
    assert.equal(recipe.result.item, MENU, "still crafted from dirt");
    assert.match(read("BP/scripts/world/index.js"), /^import "\.\/vanish_items\.js";/m, "wired into the world module");
});

// Last: a refusal switches the menu curse off for the rest of this process.
test("a game that refuses the curse leaves the menu item alone, warns once, never throws", () => {
    const p = join("Refused");
    inv(p).setItem(2, new ItemStack(MENU, 1));
    const realGet = ItemStack.prototype.getComponent;
    const warns = [];
    const realWarn = console.warn;
    ItemStack.prototype.getComponent = function (id) {
        const c = realGet.call(this, id);
        return id === "minecraft:enchantable" && this.typeId === MENU && c ? { ...c, canAddEnchantment: () => false } : c;
    };
    console.warn = (...a) => warns.push(a.join(" "));
    __harness.clearExceptions();
    try {
        assert.equal(vanish.curseMenuItems(p), 0);
        __harness.runTicks(401);
        __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(2), slot: 2, inventoryType: "Inventory" });
        __harness.runTicks(1);
    } finally {
        ItemStack.prototype.getComponent = realGet;
        console.warn = realWarn;
    }
    assertNoExceptions("no throw");
    assert.equal(level(inv(p).getItem(2)), 0);
    assert.equal(menusIn(p).length, 1, "the menu item is still there, once");
    const ours = warns.filter((w) => w.includes("vanish.menu"));
    assert.equal(ours.length, 1, `one warning (${ours.join(" | ")})`);
    // Dropping it still makes it vanish: that part never needed the enchantment.
    assert.equal(appear(new ItemStack(MENU, 1), p.location).isValid, false);
});

await run();
