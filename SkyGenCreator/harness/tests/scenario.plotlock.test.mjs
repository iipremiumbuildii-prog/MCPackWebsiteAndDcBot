// Paid plot CLOSING (plots/lock.js) and what visitors may use (plots/protect.js).
// Run:  node --import ./harness/register.mjs harness/tests/scenario.plotlock.test.mjs
//
// Covered: an OPEN plot - a visitor walks in and uses a door and a lever, but a chest, a crafting
// table, a gen and building are refused (and an item in hand still counts as building); closing
// for 30 minutes through Plot Settings charges the formula price shown on the confirm, and is
// refused when the owner cannot afford it; a CLOSED plot - the visitor still walks in (the notice
// says "Closed for 30m"), doors, levers and chests are refused, members, trusted players and admins
// are not affected; adding time costs the difference and is capped at 8 hours; the plot reopens by
// itself when the (wall-clock) time runs out; "Open Now" with no refund; a price left open on the
// confirm is worked out again at payment (never more than shown); the close form and the admin
// screen name what the game cannot stop instead of promising "nothing at all"; the admin price
// settings; a team plot's closing is shared by the team and only the team owner may change it.
// The clock is Date.now(), frozen here and moved by hand.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import {
    ItemStack,
    __harness,
    __uiHarness,
    at,
    blocked,
    boot,
    dim,
    flush,
    genAt,
    join,
    loadPack,
    makeTeam,
    peekForm,
    placeAndGo,
    plain,
    said,
    settle,
    stand,
    tapBlock,
} from "./plotlib.mjs";

let clock = Date.now();
Date.now = () => clock;
const MIN = 60000;

const mods = await loadPack();
boot(mods);
const { plots, claim, keys, saves, grid, money, settingsMenu } = mods;
const lock = await import("../../BP/scripts/plots/lock.js");
// The shipped default is $15,000 an hour (the owner); these tests pin the $5,000 table they were written for.
assert.equal(lock.DEFAULT_PRICE_PER_HOUR, 15000);
lock.setLockPrices(5000, 1.2);
const { openPlotsAdmin } = await import("../../BP/scripts/plots/admin.js");

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
for (let i = 0; i < 4; i++) assert.ok(grid.createSpaceAt(dim(), { x: 3000 + i * 128, y: 64, z: 3000 }, 0).ok); // one 64-block cell each, with room

// The formula, written out independently of lock.js: $5,000 x (hours) ^ 1.2, to the cent.
const formula = (min, pph = 5000, steep = 1.2) => Math.round(pph * Math.pow(min / 60, steep) * 100) / 100;
const cents = (n) => Math.round(n * 100) / 100;

const alice = join("Alice");
const vic = join("Vic"); // the visitor
const tina = join("Tina"); // trusted on Alice's plot
const bob = join("Bob"); // owner of a team plot
const carl = join("Carl"); // Bob's team mate
const boss = join("Boss", { op: true });
const slotA = placeAndGo(mods, alice);
const keyA = keys.plotKeyOf(alice.id);
const door = at(slotA, { x: 3, y: 6, z: 3 });
const lever = at(slotA, { x: 4, y: 6, z: 3 });
const chest = at(slotA, { x: 8, y: 6, z: 8 });
const table = at(slotA, { x: 9, y: 6, z: 8 });
dim().setBlockType(door, "minecraft:wooden_door");
dim().setBlockType(lever, "minecraft:lever");
dim().setBlockType(chest, "minecraft:chest");
dim().setBlockType(table, "minecraft:crafting_table");

/** One tap with a fresh refusal throttle: { cancelled, text of what the player was told }. */
function tap(player, pos, item) {
    settle(41);
    player.messages.length = 0;
    const cancelled = tapBlock(player, pos, item);
    settle(1);
    return { cancelled, said: player.messages.map(plain).join(" | ") };
}

function walkIn(player, slot) {
    player.location = { x: 0.5, y: 65, z: 0.5 };
    settle(12);
    stand(player, slot);
    settle(12);
}

/** Plot Settings > Close Plot / Add Closing Time, the slider, then the confirm (true = pay). */
async function closeViaSettings(player, minutes, pay = true) {
    const d = await peekForm(player, () => settingsMenu.openPlotSettings(player, () => undefined));
    const button = d.buttons.find((b) => /Close Plot|Add Closing Time/.test(b.text));
    assert.ok(button, d.buttons.map((b) => b.text).join(" | "));
    __uiHarness.pick(player, button.text);
    __uiHarness.respond(player, { formValues: [minutes] });
    __uiHarness.respond(player, { selection: pay ? 1 : 0 });
    __uiHarness.respond(player, { canceled: true }); // Plot Settings opens again
    await settingsMenu.openPlotSettings(player, () => undefined);
    await flush();
}

test("an OPEN plot: a visitor walks in, uses a door and a lever; chest, crafting table, gen and building are refused", async () => {
    assert.equal(lock.isClosed(keyA), false, "every plot starts open");
    walkIn(vic, slotA);
    assert.equal(plots.plotAt(dim(), vic.location)?.id, slotA.id, "the visitor is on the plot");
    assert.equal(plain(vic.hud.actionBar), "Visiting Alice's plot - look, don't touch");
    assert.equal(tap(vic, door).cancelled, false, "a door opens");
    assert.equal(tap(vic, lever).cancelled, false, "a lever flips");
    const c = tap(vic, chest);
    assert.equal(c.cancelled, true, "a chest does not open");
    assert.match(c.said, /That belongs to Alice - ask them to trust you/);
    const t = tap(vic, table);
    assert.equal(t.cancelled, true, "nor does anything else that is not a door, gate, button or lever");
    assert.match(t.said, /Visitors may only use doors, gates, buttons and levers on Alice's plot/);
    const gen = genAt(mods, slotA, { x: 6, y: 5, z: 6 }, alice);
    assert.equal(tap(vic, gen).cancelled, true, "a gen's panel does not open");
    assert.equal(blocked(vic, gen, false), true, "and it cannot be mined");
    assert.equal(blocked(vic, at(slotA, { x: 5, y: 7, z: 5 })), true, "no building or breaking");
    assert.equal(tap(vic, door, new ItemStack("minecraft:stone", 1)).cancelled, true, "an item in hand may be a placement: refused, as before");
    assert.equal(tap(alice, chest).cancelled, false, "the owner opens her chest");
    assert.equal(lock.lockStatus(keyA), "§aOpen");
});

test("the close form shows the formula and the price table; the confirm shows the exact price", async () => {
    const d = await peekForm(alice, () => lock.openClosePlot(alice, keyA, () => undefined));
    assert.equal(d.title, "Close Plot");
    const f = d.fields[0];
    assert.equal(f.kind, "slider");
    assert.deepEqual([f.min, f.max, f.valueStep], [5, 480, 5], "5 minutes to 8 hours in 5-minute steps");
    const label = plain(f.label);
    assert.match(label, /Price = \$5,000 x \(hours\) \^ 1\.2/);
    assert.match(label, /5m \$253\.49, 30m \$2,176\.38, 1h \$5,000, 2h \$11,486\.98, 4h \$26,390\.16, 8h \$60,628\.66/);
    // Only what the plot really does: no promise the game cannot keep, and the limits named.
    assert.doesNotMatch(label, /cannot use anything/);
    assert.match(label, /While it is closed, visitors can still walk in and look, but every click is refused \(doors, buttons, levers, containers, gens\) and nothing can be shot or thrown from inside\./);
    assert.match(label, /The game cannot stop pressure plates, or an arrow or wind charge sent in from outside the plot\./);
    assert.equal(lock.closePrice(5), formula(5));
    assert.equal(lock.closePrice(480), formula(480));

    __uiHarness.respond(alice, { formValues: [30] });
    const pending = lock.openClosePlot(alice, keyA, () => undefined);
    const confirm = await __uiHarness.discover(alice); // the confirm, looked at and closed
    await pending;
    assert.match(plain(confirm.body), /Close it to visitors for 30m\./);
    assert.match(plain(confirm.body), /Price: \$2,176\.38/);
    assert.equal(plain(confirm.button2), "Pay $2,176.38");
    assert.equal(lock.isClosed(keyA), false, "nothing was paid for");
});

test("closing for 30 minutes charges the formula price, and is refused when the owner cannot afford it", async () => {
    money.setMoney(alice, 1000);
    alice.messages.length = 0;
    await closeViaSettings(alice, 30);
    assert.ok(said(alice, /You need \$2,176\.38 to close it for 30m - you have \$1,000\./), alice.messages.join(" | "));
    assert.equal(money.getMoney(alice), 1000, "nothing was taken");
    assert.equal(lock.isClosed(keyA), false);

    money.setMoney(alice, 10000);
    vic.messages.length = 0;
    await closeViaSettings(alice, 30);
    assert.equal(money.getMoney(alice), cents(10000 - formula(30)), "charged $2,176.38");
    assert.ok(said(alice, /Paid \$2,176\.38\. Your plot is closed to visitors for 30m\./), alice.messages.join(" | "));
    assert.equal(keys.closedUntilOf(keyA), clock + 30 * MIN, "wall-clock ms, stored with the plot's rules");
    assert.equal(saves.manifestOf(keyA).rules.closedUntil, clock + 30 * MIN, "in the plot's manifest, keyed by its plot key");
    assert.ok(said(vic, /Alice's plot is now closed for 30m: visitors can look, but not touch/), vic.messages.join(" | "));
    const d = await peekForm(alice, () => settingsMenu.openPlotSettings(alice, () => undefined));
    assert.match(plain(d.body), /Visitors: Closed for 30m - they can look, not touch/);
    assert.ok(d.buttons.some((b) => plain(b.text) === "Add Closing Time\nclosed for 30m"), d.buttons.map((b) => b.text).join(" | "));
    assert.ok(d.buttons.some((b) => /^Open Now/.test(b.text)));
});

test("a CLOSED plot: the visitor still walks in, but door, lever and chest are refused; members, trusted and admins are not", async () => {
    assert.ok(claim.trustPlayer(alice, tina).ok);
    walkIn(vic, slotA);
    assert.equal(plots.plotAt(dim(), vic.location)?.id, slotA.id, "still allowed in");
    assert.equal(plain(vic.hud.actionBar), "Visiting Alice's plot — Closed for 30m - look, don't touch");
    const d = tap(vic, door);
    assert.equal(d.cancelled, true, "the door stays shut");
    assert.match(d.said, /Alice's plot is closed for 30m: visitors can look, but not touch/);
    assert.equal(tap(vic, lever).cancelled, true, "the lever too");
    assert.equal(tap(vic, chest).cancelled, true, "and the chest");
    assert.equal(blocked(vic, at(slotA, { x: 5, y: 7, z: 5 })), true, "and building");
    for (const p of [alice, tina, boss]) {
        assert.equal(tap(p, door).cancelled, false, `${p.name} uses the door`);
        assert.equal(tap(p, chest).cancelled, false, `${p.name} opens the chest`);
    }
    assert.match(plain(claim.describeMyPlot(alice)), /Visitors: Closed for 30m/);
});

test("adding time costs the difference and is capped at 8 hours", async () => {
    money.setMoney(alice, 200000);
    await closeViaSettings(alice, 60);
    const firstAdd = cents(formula(90) - formula(30));
    assert.equal(money.getMoney(alice), cents(200000 - firstAdd), "the price of 1h30 minus the price of the 30m left");
    assert.equal(lock.closedLeftMs(keyA), 90 * MIN);

    const q = lock.quoteClose(keyA, 480);
    assert.equal(q.add, 390, "asking for 8 more hours adds only what fits under 8 hours");
    assert.equal(q.capped, true);
    const before = money.getMoney(alice);
    await closeViaSettings(alice, 480);
    assert.equal(lock.closedLeftMs(keyA), 480 * MIN, "8 hours left, no more");
    assert.equal(money.getMoney(alice), cents(before - cents(formula(480) - formula(90))));
    assert.equal(
        cents(firstAdd + formula(480) - formula(90) + formula(30)),
        formula(480),
        "bought in pieces, 8 hours costs what it costs in one go",
    );

    alice.messages.length = 0;
    const still = money.getMoney(alice);
    await lock.openClosePlot(alice, keyA, () => undefined);
    assert.ok(said(alice, /already closed for 8h - 8h is the most at a time/), alice.messages.join(" | "));
    assert.equal(money.getMoney(alice), still);
    assert.equal(lock.closePlot(alice, keyA, 5).ok, false, "the logic refuses it too");
});

test("the plot opens again by itself when the time runs out (wall-clock, no timer)", () => {
    clock += 479 * MIN;
    assert.equal(lock.isClosed(keyA), true);
    assert.equal(lock.lockStatus(keyA), "§cClosed for 1m");
    clock += MIN;
    assert.equal(lock.isClosed(keyA), false, "exactly on time");
    assert.equal(lock.lockStatus(keyA), "§aOpen");
    walkIn(vic, slotA);
    assert.equal(plain(vic.hud.actionBar), "Visiting Alice's plot - look, don't touch");
    assert.equal(tap(vic, door).cancelled, false, "doors work again");
    assert.equal(tap(vic, chest).cancelled, true, "chests never do");
});

test("Open Now reopens early, with no refund; only the owner may", async () => {
    money.setMoney(alice, 1000);
    await closeViaSettings(alice, 5);
    assert.equal(money.getMoney(alice), cents(1000 - formula(5)), "5 minutes: $253.49");
    assert.equal(lock.isClosed(keyA), true);
    const paid = money.getMoney(alice);
    __uiHarness.pick(alice, "Open Now\n§7no refund");
    __uiHarness.respond(alice, { selection: 1 }); // "Open now"
    __uiHarness.respond(alice, { canceled: true }); // Plot Settings again
    await settingsMenu.openPlotSettings(alice, () => undefined);
    await flush();
    assert.equal(lock.isClosed(keyA), false);
    assert.equal(money.getMoney(alice), paid, "nothing refunded");
    assert.ok(said(alice, /open to visitors again/), alice.messages.join(" | "));
    assert.equal(lock.openNow(alice, keyA).ok, false, "already open");
    assert.equal(tap(vic, door).cancelled, false);
});

test("a price left open on the confirm is worked out again at payment: never more than shown, less when time has passed", () => {
    const pay = (q) => {
        const before = money.getMoney(alice);
        const out = lock.closePlot(alice, keyA, q.add, q);
        assert.equal(out.ok, true, out.error);
        assert.equal(cents(before - money.getMoney(alice)), out.price, "charged what it says");
        return out.price;
    };
    money.setMoney(alice, 100000);

    // 3 minutes left, +5 quoted ($308.23); the old closing runs out while the confirm is open.
    keys.setClosedUntil(keyA, clock + 3 * MIN);
    const q1 = lock.quoteClose(keyA, 5);
    assert.equal(q1.price, cents(formula(8) - formula(3)));
    clock += 4 * MIN;
    assert.equal(pay(q1), formula(5), "a fresh 5-minute close, at its own price ($253.49)");
    assert.equal(lock.closedLeftMs(keyA), 5 * MIN, "5 minutes from now");

    // Still closed, one minute on the confirm: the price of 4 minutes left + 5, not 5 left + 5.
    const q2 = lock.quoteClose(keyA, 5);
    assert.equal(q2.price, cents(formula(10) - formula(5)));
    clock += MIN;
    assert.equal(pay(q2), cents(formula(9) - formula(4)));
    assert.equal(lock.closedLeftMs(keyA), 9 * MIN);

    // An admin raises the prices while the confirm is open: the player still pays what was shown.
    const q3 = lock.quoteClose(keyA, 5);
    assert.ok(lock.setLockPrices(20000, 1.2).ok);
    assert.equal(pay(q3), q3.price);
    assert.ok(lock.setLockPrices(5000, 1.2).ok);
    assert.equal(lock.closedLeftMs(keyA), 14 * MIN);

    // Someone else changed the closing meanwhile: nothing charged, try again.
    const q4 = lock.quoteClose(keyA, 5);
    keys.setClosedUntil(keyA, clock + 20 * MIN);
    const before = money.getMoney(alice);
    const out = lock.closePlot(alice, keyA, q4.add, q4);
    assert.equal(out.ok, false);
    assert.match(out.error, /changed while you were choosing/);
    assert.equal(money.getMoney(alice), before);
    keys.setClosedUntil(keyA, 0);
    assert.equal(lock.isClosed(keyA), false);
});

test("Admin > Plots > Plot closing prices: price of an hour and steepness", async () => {
    assert.deepEqual(lock.lockPrices(), { pricePerHour: 5000, steepness: 1.2 }, "the pinned test prices");
    __uiHarness.pick(boss, "Plot closing prices\n§8what owners pay to close");
    __uiHarness.pick(boss, "Change prices\n§7price of 1h, steepness");
    __uiHarness.respond(boss, { formValues: ["10,000", "1.5"] });
    __uiHarness.respond(boss, { canceled: true }); // the prices screen again
    await openPlotsAdmin(boss, () => undefined);
    await flush();
    assert.deepEqual(lock.lockPrices(), { pricePerHour: 10000, steepness: 1.5 });
    assert.equal(lock.closePrice(30), formula(30, 10000, 1.5));
    assert.equal(lock.closePrice(480), formula(480, 10000, 1.5));
    assert.equal(lock.quoteClose(keyA, 60).price, 10000);

    boss.messages.length = 0;
    __uiHarness.pick(boss, "Change prices\n§7price of 1h, steepness");
    __uiHarness.respond(boss, { formValues: ["5000", "7"] });
    __uiHarness.respond(boss, { canceled: true });
    await lock.openLockPrices(boss, () => undefined);
    await flush();
    assert.ok(said(boss, /steepness must be between 1 and 3/), boss.messages.join(" | "));
    assert.deepEqual(lock.lockPrices(), { pricePerHour: 10000, steepness: 1.5 }, "a bad value changes nothing");

    const d = await peekForm(boss, () => lock.openLockPrices(boss, () => undefined));
    assert.match(plain(d.body), /Price = \$10,000 x \(hours\) \^ 1\.5/);
    assert.doesNotMatch(plain(d.body), /not use anything/);
    assert.match(plain(d.body), /every click is refused[^\n]*\nThe game cannot stop pressure plates, or an arrow or wind charge sent in from outside the plot\./);
    __uiHarness.pick(boss, d.buttons.find((b) => /Reset to defaults/.test(b.text)).text);
    __uiHarness.respond(boss, { canceled: true });
    await lock.openLockPrices(boss, () => undefined);
    assert.deepEqual(lock.lockPrices(), { pricePerHour: 15000, steepness: 1.2 }, "the shipped defaults: $15,000 an hour");
    lock.setLockPrices(5000, 1.2); // back to the table the tests below were written for
});

test("a team plot: the team owner closes it, every member sees it, and nobody else may change it", async () => {
    await makeTeam(mods, bob, "Night Owls", [carl]);
    const slotB = placeAndGo(mods, bob);
    const keyB = keys.plotKeyOf(bob.id);
    assert.equal(keys.plotKeyOf(carl.id), keyB);
    const tchest = at(slotB, { x: 8, y: 6, z: 8 });
    const tdoor = at(slotB, { x: 3, y: 6, z: 3 });
    dim().setBlockType(tchest, "minecraft:chest");
    dim().setBlockType(tdoor, "minecraft:wooden_door");

    carl.messages.length = 0;
    __uiHarness.pick(carl, "Close Plot\n§7Pay: look, don't touch");
    __uiHarness.respond(carl, { canceled: true }); // refused at once: Plot Settings again
    await settingsMenu.openPlotSettings(carl, () => undefined);
    await flush();
    assert.ok(said(carl, /Only the team owner \(Bob\) can do that/), carl.messages.join(" | "));
    assert.equal(lock.isClosed(keyB), false);

    money.setMoney(bob, 5000);
    await closeViaSettings(bob, 15);
    assert.equal(money.getMoney(bob), cents(5000 - formula(15)), "the owner pays");
    assert.equal(saves.manifestOf(keyB).rules.closedUntil, clock + 15 * MIN, "stored under the team's plot key");
    assert.ok(said(carl, /Bob closed the team plot to visitors: closed for 15m/), carl.messages.join(" | "));
    const d = await peekForm(carl, () => settingsMenu.openPlotSettings(carl, () => undefined));
    assert.match(plain(d.body), /Visitors: Closed for 15m/, "the team shares it");
    assert.equal(lock.isClosed(keyA), false, "Alice's plot is not affected");

    walkIn(vic, slotB);
    assert.match(plain(vic.hud.actionBar), /Visiting Night Owls's plot — Closed for 15m/);
    assert.equal(tap(vic, tdoor).cancelled, true, "visitors use nothing");
    assert.equal(tap(carl, tchest).cancelled, false, "a member is not affected");

    carl.messages.length = 0;
    const res = lock.openNow(carl, keyB);
    assert.equal(res.ok, false);
    assert.match(plain(res.error), /Only the team owner \(Bob\)/);
    assert.equal(lock.openNow(bob, keyB).ok, true);
    assert.ok(said(carl, /Bob opened the team plot to visitors again/), carl.messages.join(" | "));
});

test("closing is refused while plot visiting is off for the whole server", () => {
    plots.setCfg("visitsEnabled", false);
    const res = lock.closePlot(alice, keyA, 30);
    assert.equal(res.ok, false);
    assert.match(res.error, /Plot visiting is turned off on this server/);
    plots.setCfg("visitsEnabled", true);
});

test("no scheduled callback threw, no form went unanswered", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
});

await run();
