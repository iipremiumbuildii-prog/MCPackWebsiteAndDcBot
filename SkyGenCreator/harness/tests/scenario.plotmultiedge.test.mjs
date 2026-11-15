// MULTI-UPGRADE, the edges a review found (scenario.plotmulti covers the feature itself). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotmultiedge.test.mjs
//
// The mock's Player.name never throws and its rejoin reuses the same object; the engine's name
// throws on a player who has left, and a relog is a NEW Player object. Both are modelled here.
// Covered: the owner leaves before the batch's first tick (nothing stuck: built, bookkept, the
// ledger empty); a relog mid-batch (the refund and the message reach the new object); an owner who
// cannot afford it is never teleported, and a slider pick above the balance is refused before the
// confirm; no ring built at all (the message has no "other"); a Money reset drops an owed refund and
// a running batch's refund; a restart while the owner is offline is told as a restart on join.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { BlockVolume } from "../mock/server.js";
import { uiManager } from "../mock/server-ui.js";
import { __harness, __uiHarness, boot, dim, flush, join, leave, loadPack, plain, rejoin, said } from "./plotlib.mjs";

let mods = await loadPack();
boot(mods, { baseWidth: 0 }); // the shipped 6x6 base area: 15 upgrades to 64
const { claim, grid } = mods;
const upgradePlot = await import("../../BP/scripts/plots/upgrade_plot.js");
const upgradeBuild = await import("../../BP/scripts/plots/upgrade_build.js");
const menuClaim = await import("../../BP/scripts/plots/menu_claim.js");
const jobs = await import("../../BP/scripts/plots/jobs.js");
const coreReset = await import("../../BP/scripts/core/reset.js");
const { settings } = await import("../../BP/scripts/core/settings.js");
const SPAWN = { x: 20000, y: 65, z: 20000 };
mods.warps.setSpawn(dim().id, SPAWN, { x: 0, y: 0 });
mods.plots.setCfg("autosaveSeconds", 1e9);

const GRASS = "minecraft:grass_block";
const fill = (a, b, block) => dim().fillBlocks(new BlockVolume(a, b), block);
const money = (p) => mods.money.getMoney(p);
const fmt = (n) => plain(mods.money.fmtMoney(n));
const CHOOSE = "§bChoose how many\n§71 to 15 at once";
function cost(from, n) {
    let t = 0;
    for (let i = 0; i < n; i++) t += upgradeBuild.upgradeCost(from + i);
    return t;
}
let nextX = 400000; // a multiple of 16: every cell starts on a chunk corner

function newSpace() {
    const res = grid.createSpaceAt(dim(), { x: (nextX += 128), y: 64, z: 400000 }, 0);
    assert.ok(res.ok, res.error);
    const s = res.plot;
    const c = s.cell;
    fill({ x: c.x, y: 59, z: c.z }, { x: c.x + 63, y: 59, z: c.z + 63 }, "minecraft:allow");
    fill({ x: c.x, y: 60, z: c.z }, { x: c.x + 63, y: 64, z: c.z + 63 }, GRASS);
    s.clean = true;
    return s;
}
function owner(name) {
    const S = newSpace();
    const p = join(name);
    p.location = { ...SPAWN };
    let out;
    claim.requestLoad(p, S, (r) => (out = r));
    for (let i = 0; i < 4000 && out === undefined; i++) __harness.runTicks(1);
    assert.equal(out?.ok, true, `${name} claims`);
    return { p, S };
}
/** A chunk of the cell by its index (0..3 on each axis). slotLoaded probes (0|3, 0|3) and (1, 1). */
const chunkOf = (S, i, k) => [dim().id, S.cell.x / 16 + i, S.cell.z / 16 + k];
/** The engine's Player.name "can throw" (2.11 typings): on a player who has left it does. */
function engineName(p) {
    const name = p.name;
    Object.defineProperty(p, "name", {
        configurable: true,
        enumerable: true,
        get() {
            if (!p.isValid) throw new Error("InvalidEntityError: the player has left the game");
            return name;
        },
    });
    return p;
}
/** A relog as the engine does it: a NEW Player object, same id, same saved data (dynamic properties). */
function relog(old, name) {
    const p = __harness.addPlayer({ name, id: old.id, location: { ...SPAWN } });
    p._dyn = old._dyn;
    p._tags = old._tags;
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(1);
    return p;
}
/** Buy `n` through the Upgrade Plot screen: Choose how many -> n -> "Upgrade xN". */
async function buyOnScreen(p, n) {
    __uiHarness.pick(p, CHOOSE);
    __uiHarness.respond(p, { formValues: [n] });
    __uiHarness.respond(p, { selection: 1 });
    await menuClaim.confirmUpgrade(p, () => undefined);
    await flush();
}
function runUntilSettled(key, slot) {
    for (let i = 0; i < 200 && (upgradePlot.openBatchOf(key) || jobs.isBusy(slot.id)); i++) __harness.runTicks(1);
}

test("the owner leaves before the batch's first tick: every ring built and bookkept, nothing stuck", async () => {
    const { p: P, S } = owner("EarlyLeaver");
    engineName(P);
    mods.money.setMoney(P, cost(0, 3));
    await buyOnScreen(P, 3);
    assert.equal(money(P), 0, "charged");
    assert.ok(upgradePlot.openBatchOf(P.id), "queued, not started");
    leave(P);
    runUntilSettled(P.id, S);
    assert.equal(upgradePlot.openBatchOf(P.id), undefined, "the ledger is empty: the plot is not locked");
    const m = mods.saves.manifestOf(P.id);
    assert.deepEqual([m.level, m.area.w], [3, 18], "all 3 bookkept");
    assert.equal(upgradePlot.owedRefundOf(P.id), 0, "nothing to refund");
    const bad = __harness.getWarnings().filter((w) => /InvalidEntityError/.test(w));
    assert.deepEqual(bad, [], "the batch never read the departed player");
    rejoin(P);
    __harness.runTicks(5);
    assert.equal(money(P), 0);
});

test("a relog mid-batch (a new Player object): the refund and the message reach the new one", async () => {
    const { p: P, S } = owner("Relogger");
    engineName(P);
    const chunk = chunkOf(S, 0, 1); // level 7 (34 wide) reaches it; no probe is in it
    __harness.markUnloaded(...chunk);
    mods.money.setMoney(P, cost(0, 9) + 3);
    await buyOnScreen(P, 9);
    assert.equal(money(P), 3);
    __harness.runTicks(2);
    leave(P);
    const P2 = relog(P, "Relogger");
    runUntilSettled(P.id, S);
    __harness.markLoaded(...chunk);
    assert.equal(S.level, 6);
    assert.equal(money(P2), 3 + cost(6, 3), "the other 3 are back, on the new object");
    assert.equal(upgradePlot.owedRefundOf(P.id), 0, "paid, not owed");
    const told = P2.messages.map(plain).join(" | ");
    assert.ok(told.includes("Only 6 of 9 upgrades could be built (it is 30x30 now).") && told.includes(`${fmt(cost(6, 3))} for the other 3 upgrades is back in your balance.`), told);
});

test("cannot afford it: a far owner is never teleported - Upgrade once, and a slider pick above the balance", async () => {
    const { p: P, S } = owner("Skint");
    const middle = chunkOf(S, 1, 1); // the middle probe: the plot counts as too far to build on
    __harness.markUnloaded(...middle);
    assert.equal(jobs.slotLoaded(S), false);
    mods.money.setMoney(P, upgradeBuild.upgradeCost(0) - 1);
    __uiHarness.respond(P, { selection: 0 }); // "Upgrade once"
    await menuClaim.confirmUpgrade(P, () => undefined);
    await flush();
    __harness.runTicks(250);
    assert.deepEqual(P.location, SPAWN, "not moved");
    assert.ok(!said(P, /Taking you to your plot/));
    assert.ok(said(P, new RegExp(`The next upgrade costs ${fmt(upgradeBuild.upgradeCost(0)).replace("$", "\\$")}`)), P.messages.join(" | "));

    mods.money.setMoney(P, cost(0, 2));
    const seen = P.messages.length;
    await buyOnScreen(P, 5); // lines 3.. are red; 5 is picked anyway
    uiManager.closeAllForms(P); // the "Upgrade x5" answer queued for a confirm that never showed
    __harness.runTicks(250);
    const told = P.messages.slice(seen).map(plain).join(" | ");
    assert.ok(told.includes(`5 upgrades cost ${fmt(cost(0, 5))} — you have ${fmt(cost(0, 2))}.`), told);
    assert.deepEqual(P.location, SPAWN, "not moved");
    assert.ok(!/Taking you|Building/.test(told), told);
    assert.equal(money(P), cost(0, 2), "nothing charged");
    __harness.markLoaded(...middle);
});

test("no ring could be built: the whole total comes back and the message has no 'other'", async () => {
    const { p: P, S } = owner("NoneBuilt");
    const chunk = chunkOf(S, 2, 2); // the first ring (10 wide, cell 27..36) reaches it; no probe does
    __harness.markUnloaded(...chunk);
    assert.equal(jobs.slotLoaded(S), true);
    mods.money.setMoney(P, cost(0, 3));
    await buyOnScreen(P, 3);
    assert.equal(money(P), 0);
    runUntilSettled(P.id, S);
    __harness.markLoaded(...chunk);
    assert.equal(S.level ?? 0, 0);
    assert.equal(money(P), cost(0, 3), "all of it back");
    const line = P.messages.map(plain).find((m) => m.includes("No upgrade could be built"));
    assert.ok(line, P.messages.join(" | "));
    assert.ok(line.endsWith(`${fmt(cost(0, 3))} is back in your balance.`), line);
    assert.ok(!line.includes("other"), line);
});

test("a Money reset drops the refund: a batch running during it refunds nothing into the new balance", async () => {
    const start = settings().startingBalance;
    const { p: P, S } = owner("ResetMid");
    const chunk = chunkOf(S, 0, 1);
    __harness.markUnloaded(...chunk);
    mods.money.setMoney(P, cost(0, 9) + 3);
    await buyOnScreen(P, 9);
    __harness.runTicks(2);
    coreReset.resetPlayer({ id: P.id, name: "ResetMid", player: P }, ["money"]);
    assert.equal(money(P), start);
    runUntilSettled(P.id, S);
    assert.equal(S.level, 6, "the rings paid for before the reset are still built");
    assert.equal(money(P), start, "no refund from before the reset");
    assert.equal(upgradePlot.owedRefundOf(P.id), 0);
    const told = P.messages.map(plain).join(" | ");
    assert.ok(told.includes("Only 6 of 9 upgrades could be built") && !told.includes("back in your balance"), told);

    // Offline: the refund is owed, then the reset (waiting for their join) drops it before it is paid.
    const { p: Q, S: T } = owner("ResetOwed");
    const qchunk = chunkOf(T, 0, 1);
    __harness.markUnloaded(...qchunk);
    mods.money.setMoney(Q, cost(0, 9));
    assert.equal(upgradePlot.requestUpgrades(Q, 9, () => undefined).ok, true);
    leave(Q);
    runUntilSettled(Q.id, T);
    assert.equal(upgradePlot.owedRefundOf(Q.id), cost(6, 3), "owed");
    coreReset.resetPlayer({ id: Q.id, name: "ResetOwed" }, ["money"]);
    rejoin(Q);
    assert.equal(money(Q), start, "the starting balance, nothing on top");
    assert.equal(upgradePlot.owedRefundOf(Q.id), 0);
    assert.ok(!said(Q, /back in your balance/));
    __harness.markLoaded(...chunk);
    __harness.markLoaded(...qchunk);
});

test("a restart while the owner is offline: on their join the refund is told as a restart's", async () => {
    const { p: P, S } = owner("AwayAtRestart");
    mods.money.setMoney(P, cost(0, 5));
    assert.equal(upgradePlot.requestUpgrades(P, 5, () => assert.fail("the job does not survive a restart")).ok, true);
    for (let i = 0; i < 50 && (S.level ?? 0) < 2; i++) __harness.runTicks(1);
    assert.equal(S.level, 2);
    leave(P);
    __harness.fireShutdown();
    __harness.reloadScripts();
    mods = await loadPack("?sgreload=2");
    boot(mods, { startup: false, baseWidth: 0 });
    const up2 = await import("../../BP/scripts/plots/upgrade_plot.js?sgreload=2");
    assert.equal(up2.owedRefundOf(P.id), cost(2, 3), "owed: nobody to pay at start-up");
    rejoin(P);
    assert.equal(money(P), cost(2, 3));
    assert.ok(said(P, /is back in your balance: plot upgrades a restart stopped/), P.messages.join(" | "));
    assert.equal(up2.owedRefundOf(P.id), 0);
});

test("no scheduled callback threw; no form was left unanswered", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
});

await run();
