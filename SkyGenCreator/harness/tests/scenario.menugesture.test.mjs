// Scenario tests for the double-tap-sneak menu gesture (world/menu_gesture.js) and the now optional
// menu item (sg:menu): craftable from 1 dirt (BP/recipes/menu.json), no longer given on join by
// default (settings giveMenuItemOnJoin), never locked, and a one-time hint. Run (from ROOT):
//   node --import ./harness/register.mjs harness/tests/scenario.menugesture.test.mjs
//
// Covered: a double tap opens the player menu; a single tap, a hold, two slow taps, jump, and a
// block placed between the taps do not; carrying sg:menu turns the gesture off; flying, swimming,
// in water, riding, dead, a form open or just closed, and the cooldown after opening all block it;
// the recipe JSON; the once-per-player unlock of locked menu items; no auto-give (and the setting
// still works when turned on); the hint shown once, on the action bar for admins.
// NOT covered (cannot be, offline): real keyboard / controller / touch timing, the recipe book.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { ButtonState, InputButton, ItemLockMode, ItemStack, PlayerPermissionLevel, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { settings, setSetting, DEFAULTS } = await import("../../BP/scripts/core/settings.js");
const { show } = await import("../../BP/scripts/core/ui.js");

__harness.fireStartup();
__harness.fireWorldLoad();

const HINT = "Double-tap sneak to open the SkyGen menu (or craft the menu item from 1 dirt)";
const REST = 45; // ticks: longer than every quiet time and cooldown the gesture has

// --- helpers --------------------------------------------------------------------------------
const visible = (t) => String(t ?? "").replace(/§./g, "");
const inv = (p) => p.getComponent("minecraft:inventory").container;
const carries = (p, id) => inv(p).__slots.some((s) => s?.typeId === id);
async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}
function button(p, state, which = InputButton.Sneak) {
    __harness.fireAfter("playerButtonInput", { player: p, button: which, newButtonState: state });
}
// One press held for `hold` ticks, then released.
function tap(p, hold = 1, which = InputButton.Sneak) {
    button(p, ButtonState.Pressed, which);
    __harness.runTicks(hold);
    button(p, ButtonState.Released, which);
}
// Two taps; `gap` ticks between the first release and the second press.
function doubleTap(p, { hold = 1, gap = 3, which = InputButton.Sneak, between } = {}) {
    tap(p, hold, which);
    between?.();
    __harness.runTicks(gap);
    tap(p, hold, which);
}
// Runs `gesture` and resolves to the form it opened for `p` (auto-cancelled), or undefined.
async function formAfter(p, gesture) {
    __uiHarness.clear();
    __harness.clearExceptions();
    const seen = { form: undefined };
    __uiHarness.discover(p).then((d) => (seen.form = d));
    gesture();
    await flush();
    __harness.runTicks(1);
    await flush();
    const ex = __harness.getExceptions();
    assert.deepEqual(ex, [], `the gesture threw: ${ex[0]?.stack ?? ex[0]}`);
    return seen.form;
}
async function opensMenu(p, gesture, label) {
    const form = await formAfter(p, gesture);
    assert.ok(form, `${label}: the player menu should open`);
    assert.equal(visible(form.title), visible(settings().serverName), `${label}: it is the player menu`);
    assert.ok(visible(form.body).includes(p.name), `${label}: the menu greets ${p.name}`);
    __harness.runTicks(REST);
}
async function staysShut(p, gesture, label) {
    const form = await formAfter(p, gesture);
    assert.equal(form, undefined, `${label}: nothing should open (got ${JSON.stringify(visible(form?.title))})`);
    __harness.runTicks(REST);
}
// A first join shows the server rules (and, to the first admin, the Setup Wizard): answered here,
// and allowed to finish, so no join form is still on its way when a test starts watching.
async function spawn(p) {
    __uiHarness.clear();
    if (p.playerPermissionLevel !== PlayerPermissionLevel.Operator) __uiHarness.pick(p, "§aI agree");
    else for (let i = 0; i < 4; i++) __uiHarness.respond(p, { canceled: true });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    await flush();
    __harness.runTicks(REST);
    await flush();
    __uiHarness.clear();
}
async function join(name, { op = false, before } = {}) {
    const p = __harness.addPlayer({ name, op, location: { x: 10, y: 65, z: 10 } });
    before?.(p);
    await spawn(p);
    return p;
}
async function rejoin(p) {
    __harness.removePlayer(p);
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    __harness.rejoinPlayer(p);
    await spawn(p);
}

// --- the gesture ------------------------------------------------------------------------------
const tapper = await join("Tapper");

test("a double tap of sneak opens the player menu", async () => {
    await opensMenu(tapper, () => doubleTap(tapper), "tap-tap, 3 ticks apart");
    await opensMenu(tapper, () => doubleTap(tapper, { hold: 3, gap: 4 }), "slower but still inside the window");
    // Touch: the press and the release arrive in the same tick.
    await opensMenu(tapper, () => doubleTap(tapper, { hold: 0, gap: 2 }), "touch-style taps");
});

test("a single tap, a hold, two slow taps, jump, or a block placed between taps do not", async () => {
    await staysShut(tapper, () => tap(tapper), "one tap");
    await staysShut(tapper, () => doubleTap(tapper, { gap: 12 }), "two taps 12 ticks apart");
    await staysShut(tapper, () => doubleTap(tapper, { hold: 12 }), "a hold, then a hold");
    await staysShut(tapper, () => {
        tap(tapper, 15); // sneaking at an edge
        __harness.runTicks(2);
        tap(tapper);
    }, "a hold then one tap");
    await staysShut(tapper, () => doubleTap(tapper, { which: InputButton.Jump }), "double jump");
    await staysShut(tapper, () => doubleTap(tapper, {
        between: () => __harness.fireAfter("playerPlaceBlock", { player: tapper, block: { typeId: "minecraft:dirt" }, dimension: tapper.dimension }),
    }), "bridging: a block placed between the taps");
    await opensMenu(tapper, () => doubleTap(tapper), "and a clean double tap still works afterwards");
});

test("a player carrying the menu item gets nothing from the gesture", async () => {
    inv(tapper).setItem(20, new ItemStack("sg:menu", 1));
    await staysShut(tapper, () => doubleTap(tapper), "sg:menu in slot 20");
    inv(tapper).setItem(20, undefined);
    inv(tapper).setItem(0, new ItemStack("sg:menu", 1));
    await staysShut(tapper, () => doubleTap(tapper), "sg:menu in the hotbar");
    inv(tapper).setItem(0, undefined);
    await opensMenu(tapper, () => doubleTap(tapper), "item put away: the gesture works again");
});

test("blocked while flying, swimming, in water, riding, dead, with a form open, and right after opening", async () => {
    for (const key of ["isFlying", "isGliding", "isSwimming", "isInWater", "isClimbing", "isSleeping"]) {
        tapper[key] = true;
        await staysShut(tapper, () => doubleTap(tapper), key);
        tapper[key] = false;
    }
    tapper.isOnGround = false;
    await staysShut(tapper, () => doubleTap(tapper), "in the air");
    tapper.isOnGround = true;

    const plain = tapper.getComponent;
    tapper.getComponent = (id) => (id === "minecraft:riding" ? { typeId: id, entityRidingOn: { typeId: "minecraft:horse" } } : plain(id));
    await staysShut(tapper, () => doubleTap(tapper), "riding");
    tapper.getComponent = plain;

    tapper._health.current = 0;
    await staysShut(tapper, () => doubleTap(tapper), "dead");
    tapper._health.current = 20;

    // A form that stays open until the test closes it (the mock answers real forms at once).
    let close;
    const open = show(tapper, { show: () => new Promise((resolve) => (close = resolve)) });
    await flush();
    await staysShut(tapper, () => doubleTap(tapper), "a form is open");
    close({ canceled: true });
    await open;
    await flush();
    await staysShut(tapper, () => {
        __harness.runTicks(2);
        doubleTap(tapper);
    }, "a form closed a moment ago (controller B backing out of menus)");

    await opensMenu(tapper, () => doubleTap(tapper), "everything clear again");
    // opensMenu waited; now open once and try again at once.
    const first = await formAfter(tapper, () => doubleTap(tapper));
    assert.ok(first, "opens");
    const second = await formAfter(tapper, () => doubleTap(tapper));
    assert.equal(second, undefined, "a second double tap straight after opening does nothing (cooldown)");
    __harness.runTicks(REST);
});

// --- the item ---------------------------------------------------------------------------------
test("the recipe JSON is valid: shapeless, 1 dirt -> 1 sg:menu, in the recipe book", () => {
    const dir = new URL("../../BP/recipes/", import.meta.url);
    const recipe = JSON.parse(readFileSync(new URL("menu.json", dir), "utf8"));
    assert.match(recipe.format_version, /^1\.\d+\.\d+$/, "format_version");
    const body = recipe["minecraft:recipe_shapeless"];
    assert.ok(body, "a minecraft:recipe_shapeless recipe");
    assert.match(body.description?.identifier ?? "", /^sg:[a-z0-9_]+$/, "an sg: identifier");
    assert.ok(body.tags?.includes("crafting_table"), "made at a crafting table (and the 2x2 grid)");
    assert.equal(body.ingredients?.length, 1, "one ingredient");
    const ing = body.ingredients[0];
    assert.equal(ing.item, "minecraft:dirt", "the ingredient is dirt");
    assert.ok(ing.count === undefined || ing.count === 1, "one dirt");
    assert.equal(body.result?.item, "sg:menu", "the result is the menu item");
    assert.ok(body.result.count === undefined || body.result.count === 1, "one menu item");
    // Vanilla's two shapes (the game's own recipes): { context } for the crafting table itself, or a
    // list of items that unlock it.
    const u = body.unlock;
    const unlockOk = u?.context === "AlwaysUnlocked" || (Array.isArray(u) && u.length > 0 && u.every((e) => typeof e.item === "string"));
    assert.ok(unlockOk, `an unlock rule, so it shows in the recipe book: ${JSON.stringify(u)}`);
    // No other recipe file claims the same identifier.
    const ids = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => {
        const r = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
        return Object.values(r).find((v) => v?.description)?.description?.identifier;
    });
    assert.equal(ids.filter((id) => id === body.description.identifier).length, 1, "the identifier is unique");
    const item = JSON.parse(readFileSync(new URL("../../BP/items/menu.json", import.meta.url), "utf8"));
    assert.equal(item["minecraft:item"].description.identifier, "sg:menu");
    assert.ok(item["minecraft:item"].components["minecraft:display_name"]?.value, "the item has a display name");
    assert.ok(!item["minecraft:item"].components["minecraft:item_lock"], "the item JSON does not lock it");
});

test("locked menu items are unlocked once per player; other locked items are left alone", async () => {
    const locky = await join("Locky", {
        before: (p) => {
            inv(p).setItem(3, new ItemStack("sg:menu", 1));
            inv(p).getSlot(3).lockMode = ItemLockMode.inventory;
            inv(p).setItem(4, new ItemStack("minecraft:stone", 1));
            inv(p).getSlot(4).lockMode = ItemLockMode.slot;
            p.__slot3Before = inv(p).getSlot(3).lockMode;
        },
    });
    assert.equal(locky.__slot3Before, ItemLockMode.inventory, "the mock kept the lock (test set-up)");
    assert.equal(inv(locky).getSlot(3).lockMode, ItemLockMode.none, "the menu item is unlocked");
    assert.equal(inv(locky).getItem(3)?.typeId, "sg:menu", "and still there");
    assert.equal(inv(locky).getSlot(4).lockMode, ItemLockMode.slot, "another add-on's locked item is untouched");
    // An admin who locks it again on purpose afterwards is not overruled at every join.
    inv(locky).getSlot(3).lockMode = ItemLockMode.slot;
    await rejoin(locky);
    assert.equal(inv(locky).getSlot(3).lockMode, ItemLockMode.slot, "the migration ran once, not at every join");
});

test("no menu item for a new player by default; the giveMenuItemOnJoin setting still works when on", async () => {
    assert.equal(DEFAULTS.giveMenuItemOnJoin, false, "the default is off");
    const fresh = await join("Freshman");
    assert.equal(carries(fresh, "sg:menu"), false, "a new player is not given sg:menu");
    setSetting("giveMenuItemOnJoin", true);
    try {
        const given = await join("Given");
        assert.equal(carries(given, "sg:menu"), true, "with the setting on, a new player gets the item");
        assert.equal(inv(given).getSlot(inv(given).__slots.findIndex((s) => s?.typeId === "sg:menu")).lockMode, ItemLockMode.none, "and it is not locked");
    } finally {
        setSetting("giveMenuItemOnJoin", false);
    }
});

test("the hint is shown once per player", async () => {
    const count = (p) => p.messages.filter((m) => visible(m).includes(HINT)).length;
    const newbie = await join("Newbie");
    assert.equal(count(newbie), 1, `the hint reaches a new player: ${newbie.messages.map(visible).join(" | ")}`);
    await rejoin(newbie);
    await rejoin(newbie);
    assert.equal(count(newbie), 1, "and never again");

    const carrier = await join("Carrier", { before: (p) => inv(p).setItem(7, new ItemStack("sg:menu", 1)) });
    assert.equal(count(carrier), 1, "a player who already carries the item gets it too");
    assert.ok(carrier.messages.some((m) => /double-tap is off/i.test(visible(m))), "and is told the gesture is off while they carry it");

    const boss = await join("HintAdmin", { op: true });
    assert.equal(count(boss), 0, "no chat line for an admin on join");
    assert.ok(visible(boss.hud.actionBar).includes("Double-tap sneak"), `an admin gets it on the action bar: ${visible(boss.hud.actionBar)}`);
});

await run();
