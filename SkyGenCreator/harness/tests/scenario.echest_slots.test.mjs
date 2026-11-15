// Scenario tests for echest/ (Ender Chest Slots). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.echest_slots.test.mjs
// Covers: the price table (printed), join locking slots 3..26 (script container path AND the command
// fallback with "keep"), a real item in a locked slot moved or left alone (never destroyed), buying
// exactly the next slot (command path: hasitem test before the destroy), stale/poor buys refused
// cleanly, stray lock items removed from inventory / cursor / the ground, a click on a lock item
// (cursor) -> chest closed -> chest-grid confirm -> Buy, can't afford -> message and no form, the grid's
// button order and selection mapping, the admin off switch, a full 27 = no lock items, /reset.
// NOT covered (offline): whether swapping the ender chest block for air really closes the screen in
// game, whether the real ender_inventory container accepts writes while the chest is open.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { FormCancelationReason, __uiHarness } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { resetPlayer } = await import("../../BP/scripts/core/reset.js");
const { playerEntries } = await import("../../BP/scripts/core/playermenu.js");
await import("../../BP/scripts/echest/index.js");
const { LOCK_ITEM, SLOTS } = await import("../../BP/scripts/echest/ids.js");
const cfgMod = await import("../../BP/scripts/echest/config.js");
const { echestCfg, priceTable, resetEchestCfg, setEchestCfg, setUnlockedCount, slotPrice, unlockedCount, nextSlot } = cfgMod;
const slots = await import("../../BP/scripts/echest/slots.js");
const { buySlot } = await import("../../BP/scripts/echest/buy.js");
const { askBuy, gridTile, BUY_ICON, CANCEL_ICON, LOCK_ICON } = await import("../../BP/scripts/echest/screens.js");
const { checkCursor, onLockPicked } = await import("../../BP/scripts/echest/click.js");
const { priceTableText, syncAll, parseGrowth } = await import("../../BP/scripts/echest/admin.js");
const { isIllegalId } = await import("../../BP/scripts/anticheat/items_scan.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("echest").init();

const dim = __harness.dimension();
const ender = (p) => p.getComponent("minecraft:ender_inventory").container;
const inv = (p) => p.getComponent("minecraft:inventory").container;
const isLock = (s) => s?.typeId === LOCK_ITEM;
const lockedIdx = (p) => [...Array(SLOTS).keys()].filter((i) => isLock(ender(p).getItem(i)));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
let n = 0;
function newPlayer(money = 0) {
    const p = __harness.addPlayer({ name: `Ec${++n}` });
    setMoney(p, money);
    return p;
}
function join(p) {
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(12);
}
async function settle(ticks = 30) {
    for (let t = 0; t < ticks; t++) {
        for (let i = 0; i < 30; i++) await Promise.resolve();
        __harness.runTicks(1);
    }
}
// Stands in for the game's slot.enderchest commands on a player whose ender component is "missing".
function commandModel(p) {
    const model = new Array(SLOTS).fill(undefined);
    p.__noEnderComponent = true;
    p.__commands = [];
    p.__onCommand = (text) => {
        let m = /^replaceitem entity @s slot\.enderchest (\d+) (keep|destroy) (\S+)/.exec(text);
        if (m) {
            const i = Number(m[1]);
            if (m[2] === "keep" && model[i]) return { successCount: 0 };
            model[i] = m[3] === "air" ? undefined : m[3];
            return { successCount: 1 };
        }
        m = /^execute if entity @s\[hasitem=\{item=(\S+?),location=slot\.enderchest,slot=(\d+)(?:\.\.(\d+))?\}\]$/.exec(text);
        if (m) {
            const to = m[3] === undefined ? Number(m[2]) : Number(m[3]);
            for (let i = Number(m[2]); i <= to; i++) if (model[i] === m[1]) return { successCount: 1 };
            return { successCount: 0 };
        }
        return { successCount: 0 };
    };
    return model;
}

test("price table: $1,000 for slot 4, rising every slot, slot 27 a few million (printed)", () => {
    resetEchestCfg();
    const table = priceTable();
    console.log("# Ender chest slot prices (defaults):");
    for (const line of priceTableText()) console.log(`#   ${line.replace(/§./g, "")}`);
    assert.equal(table.length, 24);
    assert.equal(table[0].slot, 4);
    assert.equal(table[0].price, 1000);
    for (let i = 1; i < table.length; i++) assert.ok(table[i].price > table[i - 1].price, `slot ${table[i].slot} must cost more`);
    const last = table.at(-1).price;
    assert.ok(last >= 1e6 && last <= 1e7, `slot 27 = ${last}`);
    assert.equal(slotPrice(3), 0);
    assert.equal(parseGrowth("40%"), 1.4);
    assert.equal(parseGrowth("1.5x"), 1.5);
});

test("join locks slots 3..26 (container path), each lock named with its own price", () => {
    const p = newPlayer();
    join(p);
    assert.deepEqual(lockedIdx(p), range(3, 26));
    for (const i of [0, 1, 2]) assert.equal(ender(p).getItem(i), undefined);
    assert.match(ender(p).getItem(3).nameTag, /LOCKED SLOT.*\$1,000/);
    assert.equal(ender(p).getItem(3).lockMode, "none", "no item_lock: a click must pick it up");
    assert.equal(unlockedCount(p), 3);
});

test("join through the command fallback: one replaceitem keep per slot 3..26, nothing destroyed", () => {
    const p = newPlayer();
    const model = commandModel(p);
    model[7] = "minecraft:diamond"; // a real item already in a slot that should lock
    join(p);
    for (const i of range(3, 26)) assert.ok(p.__commands.includes(slots.lockCmd(i)), `keep for slot ${i}`);
    assert.ok(slots.lockCmd(3).includes(" keep sg:locked_slot 1 0 "));
    assert.ok(!p.__commands.some((c) => / destroy /.test(c)), "no destroy on join");
    assert.equal(model[7], "minecraft:diamond", "the real item is kept");
    assert.deepEqual(range(0, 26).filter((i) => model[i] === LOCK_ITEM), range(3, 26).filter((i) => i !== 7));
});

test("buy through the command fallback unlocks exactly the next slot, after a hasitem test", () => {
    const p = newPlayer(5000);
    const model = commandModel(p);
    join(p);
    p.__commands = [];
    const res = buySlot(p, 4, 1000);
    assert.equal(res.ok, true, res.reason);
    const destroys = p.__commands.filter((c) => / destroy /.test(c));
    assert.deepEqual(destroys, [slots.clearCmd(3)]);
    const at = p.__commands.indexOf(slots.clearCmd(3));
    assert.equal(p.__commands[at - 1], slots.hasLockCmd(3), "the slot is tested right before it is cleared");
    assert.equal(model[3], undefined);
    assert.equal(model[4], LOCK_ITEM);
    assert.equal(getMoney(p), 4000);
});

test("a real item in a locked slot is moved to free space, or left alone - never destroyed", () => {
    const p = newPlayer();
    ender(p).setItem(10, new ItemStack("minecraft:diamond", 5));
    join(p);
    const moved = ender(p).getItem(0);
    assert.equal(moved?.typeId, "minecraft:diamond");
    assert.equal(moved.amount, 5);
    assert.ok(isLock(ender(p).getItem(10)), "slot 10 locks once emptied");
    // nowhere to go: 0-2 full, inventory full -> it stays
    const q = newPlayer();
    for (const i of [0, 1, 2]) ender(q).setItem(i, new ItemStack("minecraft:dirt", 1));
    for (let i = 0; i < inv(q).size; i++) inv(q).setItem(i, new ItemStack("minecraft:stone", 1));
    ender(q).setItem(20, new ItemStack("minecraft:emerald", 3));
    join(q);
    assert.equal(ender(q).getItem(20)?.typeId, "minecraft:emerald");
    assert.equal(ender(q).getItem(20).amount, 3);
});

test("buying unlocks exactly the next slot; prices rise; stale offers refused", () => {
    const p = newPlayer(10000);
    join(p);
    assert.equal(buySlot(p, 5, slotPrice(5)).ok, false, "not the next slot");
    assert.equal(buySlot(p, 4, 999).ok, false, "stale price");
    assert.equal(getMoney(p), 10000);
    const r = buySlot(p, 4, 1000);
    assert.equal(r.ok, true);
    assert.equal(ender(p).getItem(3), undefined);
    assert.deepEqual(lockedIdx(p), range(4, 26));
    assert.equal(unlockedCount(p), 4);
    assert.ok(nextSlot(p).price > 1000);
    assert.equal(buySlot(p, 5, nextSlot(p).price).ok, true);
    assert.equal(getMoney(p), 10000 - 1000 - slotPrice(5));
});

test("not enough money: refused cleanly, nothing changes", () => {
    const p = newPlayer(10);
    join(p);
    const res = buySlot(p, 4, 1000);
    assert.equal(res.ok, false);
    assert.match(res.reason, /costs \$1,000/);
    assert.equal(getMoney(p), 10);
    assert.equal(unlockedCount(p), 3);
    assert.ok(isLock(ender(p).getItem(3)));
});

test("a lock item in the inventory or on the ground is removed; its slot locks again", () => {
    const p = newPlayer(0);
    join(p);
    const stack = ender(p).getItem(12);
    ender(p).setItem(12, undefined); // a touch tap moved it into the inventory
    inv(p).setItem(5, stack);
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(5), slot: 5, inventoryType: "Inventory" });
    assert.equal(inv(p).getItem(5), undefined);
    assert.ok(isLock(ender(p).getItem(12)));
    // and the slow sweep catches one without the event
    inv(p).setItem(7, slots.lockStack(3));
    __harness.runTicks(120);
    assert.equal(inv(p).getItem(7), undefined);
    const drop = dim.spawnItem(slots.lockStack(3), { x: 0.5, y: 65, z: 0.5 });
    __harness.fireAfter("entitySpawn", { entity: drop, cause: "Spawned" });
    assert.equal(drop.isValid, false);
    assert.equal(isIllegalId(LOCK_ITEM), false, "the anti-cheat never takes it");
});

test("click with enough money: chest closed, grid confirm, Buy unlocks the next slot", async () => {
    const p = newPlayer(5000);
    join(p);
    const chestAt = { x: 3, y: 65, z: 3 };
    __harness.setBlock("minecraft:overworld", chestAt, "minecraft:ender_chest");
    __harness.setAimedBlock(p, dim.getBlock(chestAt));
    p._cursor = ender(p).getItem(15); // clicked slot 16 - the NEXT slot (4) is what is offered
    ender(p).setItem(15, undefined);
    __uiHarness.respond(p, { canceled: true, reason: FormCancelationReason.UserBusy }); // chest still closing
    __uiHarness.respond(p, { selection: 9 }); // row 2, column 0 = green
    assert.equal(checkCursor(p), "offered");
    assert.equal(p._cursor, undefined, "the lock item left the cursor");
    assert.ok(isLock(ender(p).getItem(15)), "the clicked slot is locked again");
    assert.equal(dim.getBlock(chestAt).typeId, "minecraft:air", "the ender chest is swapped out to close the screen");
    await settle(30);
    assert.equal(dim.getBlock(chestAt).typeId, "minecraft:ender_chest", "and put back");
    assert.equal(unlockedCount(p), 4);
    assert.equal(getMoney(p), 4000);
    assert.equal(ender(p).getItem(3), undefined);
    assert.ok(p.messages.some((m) => m.includes("slot 4 unlocked")));
    assert.equal(__uiHarness.hasUnansweredForm(), false);
});

test("click without enough money: a message with the price and the shortfall, no form", async () => {
    const p = newPlayer(250);
    join(p);
    p._cursor = slots.lockStack(8);
    assert.equal(checkCursor(p), "poor");
    await settle(5);
    assert.equal(p._cursor, undefined);
    assert.ok(p.messages.some((m) => m.includes("costs $1,000") && m.includes("$750 more")), p.messages.join("\n"));
    assert.match(p.hud.actionBar, /\$750 more/);
    assert.equal(__uiHarness.pendingCount(), 0);
    assert.equal(__uiHarness.hasUnansweredForm(), false);
    assert.equal(unlockedCount(p), 3);
});

test("the grid: 27 tiles row by row - 4 green, the lock, 4 red; middle re-asks, red cancels", async () => {
    const p = newPlayer(5000);
    const seen = __uiHarness.discover(p);
    const done = askBuy(p, 4, 1000);
    const form = await seen;
    assert.equal(await done, false);
    assert.equal(form.buttons.length, 27);
    form.buttons.forEach((b, i) => {
        const col = i % 9;
        assert.equal(b.icon, col <= 3 ? BUY_ICON : col === 4 ? LOCK_ICON : CANCEL_ICON, `tile ${i}`);
        assert.equal(gridTile(i), col <= 3 ? "buy" : col === 4 ? "lock" : "cancel");
    });
    assert.match(form.title, /BUY ENDER CHEST SLOT\?/);
    assert.match(form.body, /slot §e4/);
    __uiHarness.respond(p, { selection: 13 }); // middle of row 2 = the lock: asked again
    __uiHarness.respond(p, { selection: 26 }); // red
    assert.equal(await askBuy(p, 4, 1000), false);
    __uiHarness.respond(p, { selection: 21 }); // row 3, column 3 = green
    assert.equal(await askBuy(p, 4, 1000), true);
});

test("admin off switch: every lock item out, players' items untouched; back on locks again", () => {
    const p = newPlayer();
    join(p);
    ender(p).setItem(1, new ItemStack("minecraft:gold_ingot", 9));
    setEchestCfg({ enabled: false });
    syncAll();
    assert.deepEqual(lockedIdx(p), []);
    assert.equal(ender(p).getItem(1)?.amount, 9);
    p._cursor = slots.lockStack(5);
    assert.equal(onLockPicked(p), "off");
    assert.equal(p._cursor, undefined);
    setEchestCfg({ enabled: true });
    syncAll();
    assert.deepEqual(lockedIdx(p), range(3, 26));
    assert.equal(ender(p).getItem(1)?.amount, 9);
});

test("all 27 slots = no lock items, nothing to buy", () => {
    const p = newPlayer(1e9);
    join(p);
    setUnlockedCount(p, 27);
    slots.syncPlayer(p);
    assert.deepEqual(lockedIdx(p), []);
    assert.equal(nextSlot(p), undefined);
    p._cursor = slots.lockStack(3);
    assert.equal(onLockPicked(p), "full");
    assert.equal(buySlot(p, 28, 0).ok, false);
});

test("/reset puts the slots back to the start; the menu lists Ender Chest Slots under Gens & Shop", () => {
    const p = newPlayer(1e6);
    join(p);
    setUnlockedCount(p, 10);
    slots.syncPlayer(p);
    const out = resetPlayer({ id: p.id, name: p.name, player: p }, ["echest"]);
    assert.deepEqual(out.failed, []);
    assert.equal(unlockedCount(p), echestCfg().start);
    assert.deepEqual(lockedIdx(p), range(3, 26));
    const entry = playerEntries(p).find((e) => e.key === "echest:Ender Chest Slots");
    assert.equal(entry?.group, "shop");
});

await run();
