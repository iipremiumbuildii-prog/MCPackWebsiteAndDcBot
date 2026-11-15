// Money with cents: the helpers in core/util.js, the wallet in core/money.js, the sg_money mirror,
// selling with a sub-cent carry, /pay, the Gen Shop and a few other paths that used to floor.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.cents.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, world, __harness as H } from "../mock/server.js";

const util = await import("../../BP/scripts/core/util.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
const { getStat, initStats } = await import("../../BP/scripts/core/stats.js");
const money = await import("../../BP/scripts/core/money.js");
const { giveReward } = await import("../../BP/scripts/core/rewards.js");
const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
await import("../../BP/scripts/market/index.js");
const { setPrice, getPrice } = await import("../../BP/scripts/eco/prices.js");
const sell = await import("../../BP/scripts/eco/sell.js");
const genshop = await import("../../BP/scripts/eco/genshop.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const ah = await import("../../BP/scripts/market/ah.js");
const coinflip = await import("../../BP/scripts/market/coinflip.js");
const { setMcfg } = await import("../../BP/scripts/market/config.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
initStats();
money.initMoney();
for (const id of ["eco", "gens", "market"]) getModule(id).init();

const { fmtMoney, getMoney, setMoney, addMoney, takeMoney, canAfford, affordCount, MAX_MONEY } = money;
const inv = (p) => p.getComponent("minecraft:inventory").container;
const genStack = (id, amount) => tagGenItem(new ItemStack(id, amount), "Cobblestone");
function clean(label = "") {
    const ex = H.getExceptions();
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}
let n = 0;
const newPlayer = (name = `Cents${++n}`) => H.addPlayer({ name, location: { x: 0, y: 70, z: 0 } });

// --- helpers ---------------------------------------------------------------------------------------

test("roundMoney / floorMoney / toCents: whole cents, never float noise", () => {
    assert.equal(util.roundMoney(0.1 + 0.2), 0.3);
    assert.equal(util.roundMoney(64 * 0.05), 3.2);
    assert.equal(util.roundMoney(3 * 12.4), 37.2);
    assert.equal(util.roundMoney(1.005), 1.01, "half a cent rounds up, as on paper");
    assert.equal(util.roundMoney(12.344), 12.34);
    assert.equal(util.roundMoney(-2.505), -2.51, "negatives round away from zero");
    assert.ok(Number.isNaN(util.roundMoney(NaN)) && Number.isNaN(util.roundMoney(Infinity)));
    assert.equal(util.floorMoney(0.29), 0.29, "0.29 x 100 is 28.999999999999996 in floats - still 29 cents");
    assert.equal(util.floorMoney(370.3799), 370.37);
    assert.equal(util.floorMoney((12345.67 * 3) / 100), 370.37);
    assert.equal(util.toCents(12.4), 1240);
    assert.equal(util.toCents(0.07), 7);
    assert.ok(Number.isSafeInteger(util.toCents(MAX_MONEY)), "cents are exact up to MAX_MONEY");
    assert.equal(affordCount(24.8, 12.4), 2, "counted in cents, not 24.8 / 12.4 floored");
    assert.equal(affordCount(24.79, 12.4), 1);
    assert.equal(affordCount(100, 0), 0);
});

test("fmtMoney: $1,250 for whole dollars, two cent digits when there are cents, compact from $1M", () => {
    assert.equal(settings().currency, "$");
    assert.equal(fmtMoney(1250), "$1,250");
    assert.equal(fmtMoney(1234.5), "$1,234.50", "always two cent digits, never $1,234.5");
    assert.equal(fmtMoney(0.05), "$0.05");
    assert.equal(fmtMoney(0.1 + 0.2), "$0.30");
    assert.equal(fmtMoney(12.4), "$12.40");
    assert.equal(fmtMoney(100), "$100", "whole amounts have no .00 - every old price reads as before");
    assert.equal(fmtMoney(0), "$0");
    assert.equal(fmtMoney(999999.99), "$999,999.99");
    assert.equal(fmtMoney(3420000), "$3.42M");
    assert.equal(fmtMoney(-12.5), "$-12.50");
    assert.equal(util.moneyNum(1250.75), "1,250.75");
});

test("parseAmount: cents and shorthand accepted, finer than a cent / garbage refused", () => {
    const ok = {
        "12.5": 12.5, "12.50": 12.5, "0.05": 0.05, ".5": 0.5, "1500": 1500, "1.5k": 1500, "1.2k": 1200,
        "1.2345k": 1234.5, "1.23456k": 1234.56, "2m": 2000000, "1,250.75": 1250.75, "$3.20": 3.2,
        " 7 ": 7, "2.500": 2.5, "0": 0, "-50": -50, "0.00": 0,
    };
    for (const [text, want] of Object.entries(ok)) assert.equal(util.parseAmount(text), want, `parseAmount(${JSON.stringify(text)})`);
    for (const bad of ["0.001", "0.005", "1.2345678k", "12.345", "abc", "", ".", "$", "k", "1e5", "1,5", "12,34", "1.2.3", "--5", undefined, null]) {
        assert.ok(Number.isNaN(util.parseAmount(bad)), `parseAmount(${JSON.stringify(bad)}) must be NaN`);
    }
    assert.ok(util.parseAmount("999t") > MAX_MONEY, "too big still parses, so callers can say 'more than the economy can count'");
    // Counts stay whole numbers.
    assert.equal(util.parseCount("2.7"), 2);
    assert.equal(util.parseCount("1.5k"), 1500);
    assert.ok(Number.isNaN(util.parseCount("abc")));
});

// --- the wallet ---------------------------------------------------------------------------------------

test("wallet: cents in, cents out, never float noise in storage; an old whole-dollar balance is unchanged", () => {
    const p = newPlayer();
    p.setDynamicProperty("sg:bal", 1500); // a balance saved before cents existed
    assert.equal(getMoney(p), 1500);
    for (let i = 0; i < 10; i++) addMoney(p, 0.1, false);
    assert.equal(getMoney(p), 1501, "ten times $0.10 is exactly $1");
    assert.equal(p.getDynamicProperty("sg:bal"), 1501, "what is stored is exact too");
    assert.equal(takeMoney(p, 0.3), true);
    assert.equal(getMoney(p), 1500.7);
    assert.equal(takeMoney(p, 1500.71), false, "one cent short");
    assert.equal(canAfford(p, 1500.7), true);
    assert.equal(canAfford(p, 1500.705), false, "a price is charged to the nearest cent: $1,500.71");
    assert.equal(takeMoney(p, 1500.7), true);
    assert.equal(getMoney(p), 0);
    setMoney(p, 12.3456);
    assert.equal(getMoney(p), 12.35);
    // Stored floats with more digits (a hand-edited property) read back to the cent.
    p.setDynamicProperty("sg:bal", 0.30000000000000004);
    assert.equal(getMoney(p), 0.3);
    clean();
});

test("the earned stat adds up in cents too", () => {
    const p = newPlayer();
    for (let i = 0; i < 30; i++) addMoney(p, 0.1); // counted as earned
    assert.equal(getStat(p, "earned"), 3);
});

test("sg_money stays an integer score: whole dollars rounded DOWN; two-way edits keep the cents", () => {
    const p = newPlayer();
    setMoney(p, 12.99);
    H.runTicks(20);
    const obj = world.scoreboard.getObjective(settings().moneyObjective);
    assert.equal(obj.getScore(p), 12);
    assert.ok(Number.isInteger(obj.getScore(p)));
    setMoney(p, 13.01);
    H.runTicks(20);
    assert.equal(obj.getScore(p), 13);
    setSetting("moneyMirror", "two-way");
    H.runTicks(20);
    obj.setScore(p, 20); // a command block pays $7
    H.runTicks(20);
    assert.equal(getMoney(p), 20.01, "the outside +7 lands on top of the cents");
    assert.equal(obj.getScore(p), 20);
    setSetting("moneyMirror", "write");
    clean();
});

// --- selling --------------------------------------------------------------------------------------------

test("prices keep cents; a $0.05 item sells for exactly what 64 of them are worth, one at a time or all at once", () => {
    setPrice("minecraft:cobblestone", 0.05);
    assert.equal(getPrice("minecraft:cobblestone"), 0.05);
    setPrice("minecraft:cobblestone", 0.0512);
    assert.equal(getPrice("minecraft:cobblestone"), 0.05, "a typed price is snapped to the cent");
    const a = newPlayer();
    const b = newPlayer();
    const startA = getMoney(a);
    const startB = getMoney(b);
    const r = sell.sellStacks(a, [genStack("minecraft:cobblestone", 64)]);
    assert.equal(r.total, 3.2);
    assert.equal(getMoney(a), startA + 3.2);
    let paid = 0;
    for (let i = 0; i < 64; i++) paid += sell.sellStacks(b, [genStack("minecraft:cobblestone", 1)]).total;
    assert.equal(util.roundMoney(paid), 3.2);
    assert.equal(getMoney(b), util.roundMoney(startB + 3.2));
    clean();
});

test("a sub-cent multiplier carries the fraction of a cent to the next sale (Auto-Sell, /sell hand)", () => {
    const p = newPlayer("Boosted");
    sell.addSellMultiplierSource((pl) => (pl.name === "Boosted" ? 1.25 : 1));
    assert.equal(sell.sellMultiplier(p), 1.25);
    const start = getMoney(p);
    // $0.05 x 1.25 = $0.0625 an item: 64 single sales must pay $4.00, not 64 x $0.06 = $3.84.
    for (let i = 0; i < 64; i++) sell.sellStacks(p, [genStack("minecraft:cobblestone", 1)]);
    assert.equal(getMoney(p), util.roundMoney(start + 4));
    // /sell hand goes through the same carry.
    const before = getMoney(p);
    for (let i = 0; i < 16; i++) {
        inv(p).setItem(0, genStack("minecraft:cobblestone", 1));
        p.selectedSlotIndex = 0;
        assert.equal(H.runCommand(p, "sell hand").status, 0);
        H.runTicks(1);
    }
    assert.equal(getMoney(p), util.roundMoney(before + 1), "16 x $0.0625 = $1.00 exactly");
    clean();
});

// --- commands and shops ------------------------------------------------------------------------------------

test("/pay moves cents exactly and refuses finer than a cent", () => {
    const a = newPlayer("PayA");
    const b = newPlayer("PayB");
    setMoney(a, 100);
    setMoney(b, 0);
    assert.equal(H.runCommand(a, "pay PayB 12.50").status, 0);
    H.runTicks(1);
    assert.equal(getMoney(a), 87.5);
    assert.equal(getMoney(b), 12.5);
    H.runCommand(a, "pay PayB 0.001");
    H.runTicks(1);
    assert.equal(getMoney(a), 87.5, "0.001 is refused, nothing moves");
    assert.ok(a.messages.some((m) => m.includes("is not a valid amount")));
    H.runCommand(a, "pay PayB 1.5k");
    H.runTicks(1);
    assert.equal(getMoney(a), 87.5, "cannot afford $1,500");
    clean();
});

test("Gen Shop: an egg priced $12.40 - afford count, cost and charge all in cents", () => {
    registry.editGenType("coal", { price: 12.4 });
    const t = registry.getGenType("coal");
    assert.equal(t.price, 12.4, "the gen registry keeps the cents");
    const p = newPlayer();
    setMoney(p, 37.2);
    genshop.buy(p, "coal", 3, 12.4);
    assert.equal(getMoney(p), 0, "3 x $12.40 = $37.20, all of it");
    assert.ok(p.messages.some((m) => m.includes("$37.20")), p.messages.join(" | "));
    setMoney(p, 37.19);
    genshop.buy(p, "coal", 3, 12.4);
    assert.equal(getMoney(p), 37.19, "one cent short buys nothing");
    clean();
});

test("money rewards keep cents", () => {
    const p = newPlayer();
    setMoney(p, 0);
    assert.equal(giveReward(p, { type: "money", amount: 2.75 }), true);
    assert.equal(getMoney(p), 2.75);
});

test("auction house: 5% commission to the cent, and a coinflip pot splits into winnings + tax exactly", () => {
    assert.equal(ah.commissionOf(250), 12.5);
    assert.equal(ah.commissionOf(0.99), 0.04, "5% of $0.99 = $0.0495, rounded down: the seller keeps the fraction");
    setMcfg("cfMin", 0.01); // the default minimum stake is $100
    const a = newPlayer("FlipA");
    const b = newPlayer("FlipB");
    setMoney(a, 10.1);
    setMoney(b, 10.1);
    const c = coinflip.createFlip(a, 10.05);
    assert.ok(c.ok, c.error);
    assert.equal(getMoney(a), 0.05);
    const j = coinflip.joinFlip(b, c.flip.id, 10.05);
    assert.ok(j.ok, j.error);
    coinflip.settleFlip(c.flip.id);
    H.runTicks(40);
    const total = util.roundMoney(getMoney(a) + getMoney(b));
    // pot $20.10, 5% tax = $1.005 -> $1.00 (down to the cent); the winner gets $19.10
    assert.equal(total, util.roundMoney(0.05 + 0.05 + 19.1));
    clean();
});

await run();
