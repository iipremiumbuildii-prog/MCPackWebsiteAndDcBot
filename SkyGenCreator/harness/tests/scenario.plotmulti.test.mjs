// MULTI-UPGRADE. The owner: "add a multi upgrade feature to the plot so you can upgrade it multiple
// times at once". Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotmulti.test.mjs
//
// On the shipped 6x6 base area (15 upgrades to 64x64). Covered: the price of a batch is the sum of
// each level's own price, and the sizes are the builder's; 1, 3 and all 15 at once (charged once
// for the total, one ring a tick, level / region / manifest / deny ring right after); the Upgrade
// Plot screen - "Upgrade once", "Max affordable", "Choose how many" (the slider's label lists every
// step's new size and TOTAL, the confirm shows "3 upgrades: 6x6 -> 18x18 for $X") - with every
// button line within 24; a second request while a batch runs refused; not enough money for the
// total refused with nothing charged; a ring refused by an unloaded chunk (6 of 9 built, exactly 3
// refunded, the 7th builds later exactly once); a ring that failed half-way (deny ring of the level
// the plot is at laid again, the next upgrade leaves no deny inside); the low-ground space
// (groundY -57) to 64x64 in batches; team plots (owner only, like a single upgrade); an owner who
// leaves mid-batch paid on their next join; a restart mid-batch refunding what it had not built.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { BlockVolume } from "../mock/server.js";
import { ActionFormData, MessageFormData, ModalFormData } from "../mock/server-ui.js";
import { __harness, __uiHarness, boot, dim, flush, join, leave, loadPack, makeTeam, peekForm, plain, rejoin, said } from "./plotlib.mjs";

let mods = await loadPack();
boot(mods, { baseWidth: 0 }); // the shipped 6x6 base area: 15 upgrades to 64
const { plots, claim, saves, grid } = mods;
const upgradePlot = await import("../../BP/scripts/plots/upgrade_plot.js");
const upgradeBuild = await import("../../BP/scripts/plots/upgrade_build.js");
const menuClaim = await import("../../BP/scripts/plots/menu_claim.js");
const jobs = await import("../../BP/scripts/plots/jobs.js");
const { getRegion } = await import("../../BP/scripts/world/regions.js");
const SPAWN = { x: 20000, y: 65, z: 20000 };
mods.warps.setSpawn(dim().id, SPAWN, { x: 0, y: 0 });
plots.setCfg("autosaveSeconds", 1e9); // no autosave job may make a space busy under a test

const FLOOR = -64;
const GRASS = "minecraft:grass_block";
const EDGE = "minecraft:green_concrete";
const DENY = "minecraft:deny";
const type = (x, y, z) => dim().getBlock({ x, y, z })?.typeId;
const fill = (a, b, block) => dim().fillBlocks(new BlockVolume(a, b), block);
const width = (s) => s.max.x - s.min.x + 1;
const money = (p) => mods.money.getMoney(p);
const fmt = (n) => mods.money.fmtMoney(n);
/** The price of `n` upgrades from `from`, each at its own level's price. */
function cost(from, n) {
    let t = 0;
    for (let i = 0; i < n; i++) t += upgradeBuild.upgradeCost(from + i);
    return t;
}
let nextX = 200000; // a multiple of 16: every cell below starts on a chunk corner

// Every form the pack shows, as declared (the confirm's body, the slider's label).
const shown = [];
for (const C of [ActionFormData, MessageFormData, ModalFormData]) {
    const show = C.prototype.show;
    C.prototype.show = function (p) {
        shown.push(this);
        return show.call(this, p);
    };
}

/** The void-flat look: grass groundY-4..groundY over allow (as deep as the world goes). */
function lay(slot) {
    const g = slot.groundY;
    const c = slot.cell;
    if (g - 5 >= FLOOR) fill({ x: c.x, y: g - 5, z: c.z }, { x: c.x + 63, y: g - 5, z: c.z + 63 }, "minecraft:allow");
    fill({ x: c.x, y: Math.max(FLOOR, g - 4), z: c.z }, { x: c.x + 63, y: g, z: c.z + 63 }, GRASS);
    slot.clean = true;
    return slot;
}
function newSpace(g = 64) {
    const res = grid.createSpaceAt(dim(), { x: (nextX += 128), y: g, z: 200000 }, 0);
    assert.ok(res.ok, res.error);
    return lay(res.plot);
}
/** A space as the admin tool placed them before placement asked for room under every upgrade. */
function oldSpace(g) {
    const box = grid.spaceBoundsAt({ x: (nextX += 128), y: g, z: 200000 }, dim().id);
    const res = plots.createPlot(dim().id, box.min, box.max, 0, 1, { cell: box.cell, groundY: g });
    assert.ok(res.ok, res.error);
    return lay(res.plot);
}
function finish(start) {
    let out;
    const res = start((r) => (out = r));
    if (res && res.ok === false) return res;
    for (let i = 0; i < 4000 && out === undefined; i++) __harness.runTicks(1);
    return out ?? { ok: false, error: "the job never finished" };
}
/** A new player with a claimed plot. */
function owner(name, space = newSpace()) {
    const p = join(name);
    p.location = { ...SPAWN };
    const res = finish((done) => claim.requestLoad(p, space, done));
    assert.equal(res.ok, true, `${name} claims: ${res.error ?? res.reason}`);
    return { p, S: space };
}
/** requestUpgrades run to the end: { res, out, ticks, levels (after each tick) }. */
function batch(p, n, slot, expect) {
    let out;
    const res = upgradePlot.requestUpgrades(p, n, (o) => (out = o), expect);
    if (!res.ok) return { res };
    const levels = [];
    let ticks = 0;
    for (; ticks < 400 && out === undefined; ticks++) {
        __harness.runTicks(1);
        levels.push(slot.level ?? 0);
    }
    return { res, out, ticks, levels };
}
const pick = (o) => o && { ok: o.ok, built: o.built, asked: o.asked, refunded: o.refunded, level: o.level, w: o.w, d: o.d };

/** Deny under the whole edge ring at the plot's allow level, and none inside the plot. */
function denyRightFor(s) {
    const y = Math.max(FLOOR, upgradeBuild.floorY(s.groundY, s.level ?? 0));
    const edge = [];
    for (let i = s.min.x; i <= s.max.x; i++) edge.push([i, s.min.z], [i, s.max.z]);
    for (let k = s.min.z; k <= s.max.z; k++) edge.push([s.min.x, k], [s.max.x, k]);
    const missing = edge.filter(([x, z]) => type(x, y, z) !== DENY).map(([x, z]) => `${x},${y},${z}`);
    const inside = [];
    for (let x = s.min.x + 1; x < s.max.x; x++) {
        for (let z = s.min.z + 1; z < s.max.z; z++) {
            for (let yy = Math.max(FLOOR, s.groundY - 25); yy <= s.groundY; yy++) if (type(x, yy, z) === DENY) inside.push(`${x},${yy},${z}`);
        }
    }
    return { missing: missing.slice(0, 5), inside: inside.slice(0, 5) };
}
function assertConsistent(p, s, key, level) {
    const w = 6 + 4 * Math.min(level, 14) + (level >= 15 ? 2 : 0);
    assert.equal(s.level ?? 0, level, "level");
    assert.equal(width(s), w, "width");
    assert.equal(s.min.x, s.cell.x + (64 - w) / 2, "centred in the cell");
    const r = getRegion(s.region);
    assert.deepEqual([r.min.x, r.max.x, r.min.z, r.max.z], [s.min.x, s.max.x, s.min.z, s.max.z], "the protected region is the build area");
    const m = saves.manifestOf(key);
    assert.deepEqual([m.level, m.area.w, m.area.d], [level, w, w], "the save knows the level and width");
    assert.deepEqual(denyRightFor(s), { missing: [], inside: [] }, "the deny ring is under the edge, nowhere inside");
}

test("a batch's price is the sum of each level's own price; the sizes are the builder's", () => {
    const box = { min: { x: 29, z: 29 }, max: { x: 34, z: 34 } };
    const path = upgradePlot.upgradePath(box, 0);
    assert.deepEqual(path.map((s) => s.w), [10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58, 62, 64]);
    assert.deepEqual(path.map((s) => s.level), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    for (let n = 1; n <= 15; n++) assert.equal(upgradePlot.batchCost(path, n), cost(0, n), `${n} upgrades`);
    assert.ok(Math.abs(upgradePlot.batchCost(path, 15) - 500_000_000) < 1000, "6x6 -> 64x64 is the owner's $500M");
    assert.equal(upgradePlot.affordableUpgrades(path, cost(0, 3)), 3);
    assert.equal(upgradePlot.affordableUpgrades(path, cost(0, 3) - 1), 2);
    assert.equal(upgradePlot.affordableUpgrades(path, 0), 0);
    assert.equal(upgradePlot.affordableUpgrades(path, 1e12), 15);
    const from3 = upgradePlot.upgradePath({ min: { x: 23, z: 23 }, max: { x: 40, z: 40 } }, 3);
    assert.deepEqual([from3.length, from3[0].w, from3[0].cost, from3.at(-1).w], [12, 22, upgradeBuild.upgradeCost(3), 64]);
    const tall = upgradePlot.upgradePath({ min: { x: 0, z: 0 }, max: { x: 5, z: 9 } }, 0);
    assert.deepEqual([tall.length, tall.at(-1).w, tall.at(-1).d], [14, 60, 64], "a 6x10 plot stops when its longer side is 64");
});

let A;
let AS;
test("3 upgrades at once: the total checked and charged once, one ring a tick, then 18x18 at level 3", () => {
    ({ p: A, S: AS } = owner("Triple"));
    const S = AS;
    mods.money.setMoney(A, cost(0, 3) + 7);
    const { res, out, levels } = batch(A, 3, S);
    assert.equal(res.ok, true, res.error);
    assert.deepEqual([res.count, res.total, res.from, res.to], [3, cost(0, 3), { w: 6, d: 6 }, { w: 18, d: 18 }]);
    assert.deepEqual(pick(out), { ok: true, built: 3, asked: 3, refunded: 0, level: 3, w: 18, d: 18 });
    assert.ok(levels.every((l, i) => i === 0 || l - levels[i - 1] <= 1), `one ring a tick: ${levels}`);
    assert.equal(money(A), 7, "charged exactly the sum, nothing refunded");
    assert.equal(upgradePlot.openBatchOf(A.id), undefined, "the ledger is empty again");
    assertConsistent(A, S, A.id, 3);
    assert.equal(type(S.min.x, S.groundY, S.min.z), EDGE, "the new edge");
    assert.equal(type(S.min.x + 2, S.groundY, S.min.z + 2), GRASS, "the old edges are grass now");
});

test("1 upgrade: a batch of one, then the one-tap path - level 5; a choice made at an older level is refused", () => {
    mods.money.setMoney(A, cost(3, 2));
    const one = batch(A, 1, AS);
    assert.equal(one.res.ok, true, one.res.error);
    assert.deepEqual(pick(one.out), { ok: true, built: 1, asked: 1, refunded: 0, level: 4, w: 22, d: 22 });
    const tap = upgradePlot.requestUpgrade(A, { level: 4 });
    assert.deepEqual([tap.ok, tap.level, tap.width, tap.depth, tap.cost], [true, 5, 26, 26, upgradeBuild.upgradeCost(4)]);
    assert.equal(money(A), 0);
    assertConsistent(A, AS, A.id, 5);
    mods.money.setMoney(A, 1e10);
    const stale = upgradePlot.requestUpgrades(A, 2, () => undefined, { level: 3 });
    assert.equal(stale.ok, false);
    assert.match(stale.error, /changed since you chose/);
    assert.match(upgradePlot.requestUpgrade(A, { level: 4 }).error, /changed since you chose/);
    assert.equal(money(A), 1e10, "nothing charged");
});

test("a second upgrade while a batch runs is refused (busy) and charges nothing; nothing is built twice", async () => {
    mods.money.setMoney(A, 1e10);
    let out;
    const res = upgradePlot.requestUpgrades(A, 4, (o) => (out = o));
    assert.equal(res.ok, true, res.error);
    const after = money(A);
    assert.equal(after, 1e10 - cost(5, 4));
    const seen = A.messages.length;
    await menuClaim.confirmUpgrade(A, () => undefined);
    assert.match(plain(A.messages.slice(seen).join(" ")), /being upgraded right now/, "no Upgrade Plot screen while a batch runs");
    const refusals = [];
    for (let i = 0; i < 400 && out === undefined; i++) {
        refusals.push(upgradePlot.requestUpgrade(A), upgradePlot.requestUpgrades(A, 2, () => assert.fail("a refused batch never finishes")));
        __harness.runTicks(1);
    }
    assert.ok(refusals.length >= 8);
    for (const r of refusals) assert.match(r.error ?? "", /busy/, JSON.stringify(r));
    assert.equal(money(A), after, "the refused ones took nothing");
    assert.deepEqual(pick(out), { ok: true, built: 4, asked: 4, refunded: 0, level: 9, w: 42, d: 42 });
    assertConsistent(A, AS, A.id, 9);
    __harness.runTicks(40);
    assert.equal(AS.level, 9, "no ring was queued behind it");
});

test("not enough for the TOTAL: refused, nothing charged, nothing queued; bad counts refused", () => {
    const { p: P, S } = owner("ShortOfCash");
    mods.money.setMoney(P, cost(0, 3) - 1);
    const res = upgradePlot.requestUpgrades(P, 3, () => assert.fail("never queued"));
    assert.equal(res.ok, false);
    assert.equal(plain(res.error), `3 upgrades cost ${plain(fmt(cost(0, 3)))} — you have ${plain(fmt(cost(0, 3) - 1))}.`);
    assert.equal(money(P), cost(0, 3) - 1, "nothing charged");
    assert.equal(jobs.isBusy(S.id), false, "nothing queued");
    assert.equal(upgradePlot.openBatchOf(P.id), undefined, "nothing on the ledger");
    for (const n of [0, -1, 1.5, "x"]) assert.match(upgradePlot.requestUpgrades(P, n, () => undefined).error, /1 or more/);
    assert.match(upgradePlot.requestUpgrades(P, 16, () => undefined).error, /Only 15 upgrades more fit/);
    __harness.runTicks(10);
    assert.deepEqual([S.level ?? 0, width(S), money(P)], [0, 6, cost(0, 3) - 1]);
});

test("the Upgrade Plot screen: Upgrade once / Max affordable / Choose how many, every button line within 24", async () => {
    const { p: P } = owner("ScreenReader");
    mods.money.setMoney(P, cost(0, 5) + 1);
    const d = await peekForm(P, () => menuClaim.confirmUpgrade(P, () => undefined));
    assert.equal(d.title, "Upgrade Plot");
    const texts = d.buttons.map((b) => b.text);
    assert.deepEqual(texts, [
        `§aUpgrade once\n§710x10 for ${fmt(upgradeBuild.upgradeCost(0))}`,
        "§eMax affordable\n§75 upgrades → 26x26",
        "§bChoose how many\n§71 to 15 at once",
        "§l« Back",
    ]);
    for (const line of texts.flatMap((t) => t.split("\n"))) assert.ok(plain(line).length <= 24, `"${plain(line)}" is ${plain(line).length} characters`);
    assert.match(plain(d.body), /Build area: 6x6 \(15 more to 64x64\)/);
    assert.match(plain(d.body), /Upgrades done: 0 of 15/);
    // At the last upgrade only "Upgrade once" is left, and its line still fits with a $M price.
    const last = upgradePlot.upgradePath({ min: { x: 1, z: 1 }, max: { x: 62, z: 62 } }, 14)[0];
    assert.ok(`${last.w}x${last.d} for ${plain(fmt(last.cost))}`.length <= 24);
});

test("Choose how many: the slider lists each step's size and TOTAL; 3 chosen -> 6x6 → 18x18, built", async () => {
    const { p: P, S } = owner("Chooser");
    const start = cost(0, 5) + 1;
    mods.money.setMoney(P, start);
    shown.length = 0;
    __uiHarness.pick(P, "§bChoose how many\n§71 to 15 at once");
    __uiHarness.respond(P, { formValues: [3] });
    __uiHarness.respond(P, { selection: 1 }); // "Upgrade x3"
    await menuClaim.confirmUpgrade(P, () => undefined);
    await flush();
    const slider = shown.find((f) => f instanceof ModalFormData)._fields[0];
    assert.deepEqual([slider.kind, slider.min, slider.max, slider.valueStep, slider.defaultValue], ["slider", 1, 15, 1, 5], "starts at what the balance covers");
    const lines = String(slider.label).split("\n");
    for (let n = 1; n <= 15; n++) {
        const w = 6 + 4 * Math.min(n, 14) + (n === 15 ? 2 : 0);
        const line = lines.find((l) => plain(l).startsWith(`${n} upgrade${n === 1 ? "" : "s"}:`));
        assert.equal(plain(line), `${n} upgrade${n === 1 ? "" : "s"}: 6x6 → ${w}x${w} for ${plain(fmt(cost(0, n)))}`);
        assert.ok(line.startsWith(n <= 5 ? "§f" : "§c"), `${n}: red when the balance does not cover it`);
        assert.ok(plain(line).length <= 100);
    }
    const ask = shown.find((f) => f instanceof MessageFormData);
    assert.equal(plain(ask._body.split("\n")[0]), `3 upgrades: 6x6 → 18x18 for ${plain(fmt(cost(0, 3)))}`);
    assert.equal(ask._button2, "Upgrade x3");
    const told = P.messages.map(plain);
    assert.ok(told.some((m) => m.endsWith(`Building 3 upgrades: 6x6 → 18x18. Charged ${plain(fmt(cost(0, 3)))}.`)), told.join(" | "));
    assert.equal(money(P), start - cost(0, 3), "charged at once, for the total");
    for (let i = 0; i < 20 && (S.level ?? 0) < 3; i++) __harness.runTicks(1);
    __harness.runTicks(2);
    assertConsistent(P, S, P.id, 3);
    assert.ok(said(P, /Plot upgraded 3 times: it is 18x18 now\./));
});

test("Max affordable: all 15 at once through the screen - 6x6 → 64x64 for the sum, balance 0", async () => {
    const { p: P, S } = owner("Maxer");
    mods.money.setMoney(P, cost(0, 15));
    shown.length = 0;
    __uiHarness.pick(P, "§eMax affordable\n§715 upgrades → 64x64");
    __uiHarness.respond(P, { selection: 1 });
    await menuClaim.confirmUpgrade(P, () => undefined);
    await flush();
    const ask = shown.find((f) => f instanceof MessageFormData);
    assert.equal(plain(ask._body.split("\n")[0]), `15 upgrades: 6x6 → 64x64 for ${plain(fmt(cost(0, 15)))}`);
    assert.match(plain(ask._body), /Upgrades 1-15 of 15/);
    assert.equal(ask._button2, "Upgrade x15");
    assert.equal(money(P), 0);
    for (let i = 0; i < 60 && (S.level ?? 0) < 15; i++) __harness.runTicks(1);
    __harness.runTicks(2);
    assertConsistent(P, S, P.id, 15);
    assert.equal(S.min.y, S.groundY - 6 - 15, "the region reaches the deeper ground");
    assert.ok(said(P, /Plot upgraded 15 times: it is 64x64 now\./));
    const before = P.messages.length;
    await menuClaim.confirmUpgrade(P, () => undefined);
    assert.match(P.messages.slice(before).map(plain).join(" | "), /already as big as it can get \(64x64\)/, "no screen once it is 64x64");
});

test("a ring refused by an unloaded chunk (chosen on the screen): 6 of 9 built, exactly the other 3 refunded; the 7th builds later, once", async () => {
    const { p: P, S } = owner("Partial");
    assert.equal(S.cell.x % 16, 0);
    // The cell's chunk (0,1): no ring up to level 6 (30 wide) reaches it, level 7 (34 wide) does,
    // and slotLoaded's probes (the cell's corners and middle) do not.
    const chunk = [dim().id, S.cell.x / 16, S.cell.z / 16 + 1];
    __harness.markUnloaded(...chunk);
    mods.money.setMoney(P, cost(0, 9) + 3);
    __uiHarness.pick(P, "§bChoose how many\n§71 to 15 at once");
    __uiHarness.respond(P, { formValues: [9] });
    __uiHarness.respond(P, { selection: 1 });
    await menuClaim.confirmUpgrade(P, () => undefined);
    assert.equal(money(P), 3, "the total of 9 charged once");
    const open = upgradePlot.openBatchOf(P.id);
    assert.deepEqual(open.costs, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((l) => upgradeBuild.upgradeCost(l)), "the ledger holds each level's price");
    for (let i = 0; i < 100 && (jobs.isBusy(S.id) || upgradePlot.openBatchOf(P.id)); i++) __harness.runTicks(1);
    assert.equal(money(P), 3 + cost(6, 3), "paid for the 6 built, nothing else");
    assertConsistent(P, S, P.id, 6);
    assert.equal(type(S.min.x - 2, S.groundY, S.cell.z + 40), GRASS, "the 7th ring's edge was never started");
    const told = P.messages.map(plain).join(" | ");
    assert.ok(
        told.includes(`Only 6 of 9 upgrades could be built (it is 30x30 now). You are too far from your plot`) &&
            told.includes(`${plain(fmt(cost(6, 3)))} for the other 3 upgrades is back in your balance.`),
        told,
    );
    __harness.markLoaded(...chunk);
    mods.money.setMoney(P, upgradeBuild.upgradeCost(6));
    const next = batch(P, 1, S);
    assert.deepEqual(pick(next.out), { ok: true, built: 1, asked: 1, refunded: 0, level: 7, w: 34, d: 34 });
    assert.equal(money(P), 0);
    assertConsistent(P, S, P.id, 7);
});

test("a ring that fails half-way: 2 of 5 built, 3 refunded, the level-2 deny ring laid again; the next upgrade leaves no deny inside", () => {
    const { p: P, S } = owner("HalfWay");
    mods.money.setMoney(P, cost(0, 5));
    const d = dim();
    const real = d.fillBlocks;
    let calls = 0;
    let failAt = Infinity;
    d.fillBlocks = function (...args) {
        if (++calls === failAt) throw new Error("injected: the engine refused this fill");
        return real.apply(this, args);
    };
    let out;
    try {
        const res = upgradePlot.requestUpgrades(P, 5, (o) => (out = o));
        assert.equal(res.ok, true, res.error);
        for (let i = 0; i < 100 && (S.level ?? 0) < 2; i++) __harness.runTicks(1);
        assert.equal(S.level, 2);
        failAt = calls + 3; // ring 3: its allow layer and the old floor turned to grass are done, then a throw
        for (let i = 0; i < 100 && out === undefined; i++) __harness.runTicks(1);
    } finally {
        d.fillBlocks = real;
    }
    assert.deepEqual(pick(out), { ok: false, built: 2, asked: 5, refunded: cost(2, 3), level: 2, w: 14, d: 14 });
    assert.match(out.error, /could not be finished/);
    assert.equal(money(P), cost(2, 3));
    assertConsistent(P, S, P.id, 2); // includes: deny under the whole level-2 edge again
    const again = upgradePlot.requestUpgrade(P);
    assert.equal(again.ok, true, again.error);
    assertConsistent(P, S, P.id, 3);
});

test("low ground (groundY -57, the owner's space): 3 then the other 12 at once - the ground stops at the world floor", () => {
    const L = join("LowBatch");
    L.location = { ...SPAWN };
    const S = oldSpace(-57);
    const res = finish((done) => claim.requestLoad(L, S, done));
    assert.equal(res.ok, true, res.error);
    mods.money.setMoney(L, cost(0, 15));
    const first = batch(L, 3, S);
    assert.deepEqual(pick(first.out), { ok: true, built: 3, asked: 3, refunded: 0, level: 3, w: 18, d: 18 });
    assert.equal(upgradePlot.upgradeInfo(L).afford, 12);
    const rest = batch(L, 12, S);
    assert.deepEqual(pick(rest.out), { ok: true, built: 12, asked: 12, refunded: 0, level: 15, w: 64, d: 64 });
    assert.equal(money(L), 0);
    assertConsistent(L, S, L.id, 15);
    assert.equal(S.min.y, FLOOR, "the region stops at the floor");
    const mid = { x: S.cell.x + 32, z: S.cell.z + 32 };
    assert.deepEqual([type(mid.x, FLOOR, mid.z), type(mid.x, FLOOR + 1, mid.z), type(S.min.x, FLOOR, S.min.z + 4)], ["minecraft:allow", GRASS, DENY]);
    const bad = __harness.getWarnings().filter((w) => /InvalidArgumentError|outside the height range|world bounds/.test(w));
    assert.deepEqual(bad, []);
});

test("team plots: the owner buys a batch for the team; a member is refused exactly like a single upgrade", async () => {
    const boss = join("TeamBoss");
    const mate = join("TeamMate");
    for (const p of [boss, mate]) p.location = { ...SPAWN };
    await makeTeam(mods, boss, "Batchers", [mate]);
    const key = mods.keys.plotKeyOf(boss.id);
    assert.ok(key.startsWith("team:"));
    const S = newSpace();
    assert.equal(finish((done) => claim.requestLoad(boss, S, done)).ok, true);
    mods.money.setMoney(mate, 1e9);
    const single = upgradePlot.requestUpgrade(mate);
    const many = upgradePlot.requestUpgrades(mate, 2, () => assert.fail("never queued"));
    assert.match(single.error, /Only the team owner/);
    assert.equal(many.error, single.error);
    assert.equal(money(mate), 1e9);
    const before = mate.messages.length;
    await menuClaim.confirmUpgrade(mate, () => undefined);
    assert.match(plain(mate.messages.slice(before).join(" ")), /Only the team owner \(TeamBoss\)/, "no screen for a member");
    mods.money.setMoney(boss, cost(0, 2));
    const { out } = batch(boss, 2, S);
    assert.deepEqual(pick(out), { ok: true, built: 2, asked: 2, refunded: 0, level: 2, w: 14, d: 14 });
    assertConsistent(boss, S, key, 2);
});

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

test("the owner leaves mid-batch (before its first tick): what could not be built is owed and paid on their next join", () => {
    const { p: P, S } = owner("Leaver");
    engineName(P);
    const chunk = [dim().id, S.cell.x / 16, S.cell.z / 16 + 1];
    __harness.markUnloaded(...chunk);
    mods.money.setMoney(P, cost(0, 9));
    let out;
    assert.equal(upgradePlot.requestUpgrades(P, 9, (o) => (out = o)).ok, true);
    assert.equal(money(P), 0);
    leave(P);
    for (let i = 0; i < 100 && out === undefined; i++) __harness.runTicks(1);
    assert.deepEqual(pick(out), { ok: false, built: 6, asked: 9, refunded: cost(6, 3), level: 6, w: 30, d: 30 });
    assert.equal(upgradePlot.owedRefundOf(P.id), cost(6, 3), "kept for them");
    __harness.markLoaded(...chunk);
    rejoin(P);
    assert.equal(money(P), cost(6, 3), "paid on join");
    assert.equal(upgradePlot.owedRefundOf(P.id), 0);
    assert.ok(said(P, /is back in your balance: plot upgrades that could not be built/));
    rejoin(P);
    assert.equal(money(P), cost(6, 3), "and only once");
});

test("a restart mid-batch: the rings built stay, the levels not built yet are refunded once", async () => {
    const { p: P, S } = owner("Restarter");
    mods.money.setMoney(P, cost(0, 5));
    assert.equal(upgradePlot.requestUpgrades(P, 5, () => assert.fail("the job does not survive a restart")).ok, true);
    for (let i = 0; i < 50 && (S.level ?? 0) < 2; i++) __harness.runTicks(1);
    assert.equal(S.level, 2);
    assert.deepEqual(upgradePlot.openBatchOf(P.id).costs, [2, 3, 4].map((l) => upgradeBuild.upgradeCost(l)));
    __harness.fireShutdown();
    __harness.reloadScripts();
    mods = await loadPack("?sgreload=2");
    boot(mods, { startup: false, baseWidth: 0 });
    const up2 = await import("../../BP/scripts/plots/upgrade_plot.js?sgreload=2");
    assert.equal(money(P), cost(2, 3), "refunded at start-up");
    assert.equal(up2.openBatchOf(P.id), undefined);
    assert.ok(said(P, /is back in your balance: plot upgrades a restart stopped/));
    const slot = mods.plots.slotOf(P.id);
    assert.deepEqual([slot.level, width(slot), mods.saves.manifestOf(P.id).level], [2, 14, 2]);
    __harness.runTicks(40);
    assert.equal(mods.plots.slotOf(P.id).level, 2, "nothing more is built");
    mods.money.setMoney(P, upgradeBuild.upgradeCost(2));
    assert.equal(up2.requestUpgrade(P).ok, true, "and the next upgrade is level 3");
    assert.equal(mods.plots.slotOf(P.id).level, 3);
});

test("no scheduled callback threw; no form was left unanswered", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure());
});

await run();
