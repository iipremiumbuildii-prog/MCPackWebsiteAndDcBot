// Scenario tests for the AFK lucky roll (koth/afk_power.js, afk_power_admin.js, the AFK Rewards
// screen): the power score from rank / rebirth / gens, the odds shift it buys, the key cap (a key prize
// keeps a = min(1, keyAfford x money prize / its keys' worth) of its chance), rewards on schedule (never
// faster than the interval - re-entering, relogging), money scaled to gen income and capped, crate keys
// from the preset crates (money when a crate is missing), the gen upgrade egg, the jackpot, the screen
// showing exactly the roll's odds, and the admin settings. The balance band over five player stages is
// scenario.afk_balance. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.afk_power.test.mjs
// NOT covered: how the chat lines look on a real screen.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import * as L from "./afk_lib.mjs";

const { __harness, __uiHarness, boss, power, store, sec, put, IN, OFF, newPlayer, giveGens, getMoney, msgs, keysOf, plain } = L;
const crates = await import("../../BP/scripts/crates/store.js");
const { evTable } = await import("../../BP/scripts/crates/presets_ev.js");

const shop = L.genShopTypes();
const CHEAP = shop[0];
const TOP = shop[shop.length - 1];
const MID = shop[Math.floor((shop.length - 1) / 2)];
const MAXL = L.genOpts().maxLevel;
const KEYS = { common: "common", rare: "rare", epic: "epic", legendary: "legendary" };
const NO_CAP = 10000; // a keyAfford so high every key keeps its full chance: the plain tilted table
const at = (cum) => () => cum; // a fixed dice

/** Roll one prize for p with a fixed dice; returns the result and puts the dice back. */
function rollWith(p, x) {
    power.setAfkRandom(at(x));
    try {
        return power.rollAfkPrize(p);
    } finally {
        power.setAfkRandom(undefined);
    }
}
/** Run fn with the key cap lifted, then put the default back. */
function uncapped(fn) {
    power.setPowerCfg({ keyAfford: NO_CAP });
    try {
        return fn();
    } finally {
        power.setPowerCfg({ keyAfford: undefined });
    }
}
function said(p, re) {
    return msgs(p).some((m) => re.test(m));
}

// ------------------------------------------------------------------------------------- the score
let rookie;
let late;
test("power score: a fresh Rookie with nothing scores 0; rank, rebirth and gens each add their part", () => {
    rookie = newPlayer("Rookie");
    assert.deepEqual(power.powerScore(rookie), { score: 0, parts: { rank: 0, rebirth: 0, gens: 0, best: 0 }, rankName: "Rookie", level: 0, gens: 0 });
    const ranked = newPlayer("Ranked", { rank: "legend" });
    assert.equal(power.powerScore(ranked).parts.rank, 25, "top rank = 25");
    const tycoon = newPlayer("Tycoon", { rank: "tycoon" });
    assert.equal(power.powerScore(tycoon).parts.rank, 15, "rank 4 of 6 = 25 x 3/5");
    const reborn = newPlayer("Reborn", { rebirth: 5 });
    assert.equal(power.powerScore(reborn).parts.rebirth, 12.5, "rebirth 5 of max 10 = 12.5");
    const genner = newPlayer("Genner");
    giveGens(genner, CHEAP.id, 1);
    const one = power.powerScore(genner);
    assert.equal(one.gens, 1);
    assert.equal(one.parts.gens, 0.6, "1 gen of 25 = 0.6");
    assert.equal(one.parts.best, 0, "the cheapest gen at level 0, V1 is quality 0");
    giveGens(genner, TOP.id, 1);
    assert.equal(power.powerScore(genner).parts.best, 24.5, "the dearest gen in the shop = 35 x 0.7");
});

test("power score: Legend, rebirth 10, 25 top gens at max level and tier = 100 (the cap)", () => {
    late = newPlayer("Late", { rank: "legend", rebirth: 10 });
    giveGens(late, TOP.id, 25, MAXL, 9);
    const ps = power.powerScore(late);
    assert.deepEqual(ps.parts, { rank: 25, rebirth: 25, gens: 15, best: 35 });
    assert.equal(ps.score, 100);
    giveGens(late, TOP.id, 10, MAXL, 9);
    assert.equal(power.powerScore(late).score, 100, "never above 100");
});

test("the mid-game example from the formula comment: Tycoon, 12 gens, best half way up at level 3 = 38", () => {
    const mid = newPlayer("Mid", { rank: "tycoon" });
    giveGens(mid, CHEAP.id, 11);
    giveGens(mid, MID.id, 1, 3);
    const ps = power.powerScore(mid);
    assert.equal(ps.parts.gens, 7.2);
    assert.ok(Math.abs(ps.parts.best - 15.4) <= 0.6, `best gen part ~15.4 (got ${ps.parts.best})`);
    assert.ok(ps.score >= 37 && ps.score <= 39, `~38 (got ${ps.score})`);
});

// ------------------------------------------------------------------------------------- the odds
test("odds before the key cap: the base table adds up to 100%; a higher score moves chance from Common to every rarer tier", () => {
    const o0 = power.rarityOdds(0);
    const o50 = power.rarityOdds(50);
    const o100 = power.rarityOdds(100);
    for (const o of [o0, o50, o100]) assert.ok(Math.abs(o.reduce((a, b) => a + b, 0) - 100) < 1e-9);
    assert.deepEqual(o0.map((p) => Math.round(p * 10) / 10), [70, 17, 9, 2.5, 1.5], "score 0: the base weights");
    assert.ok(o50[0] < o0[0] && o100[0] < o50[0], "Common shrinks");
    for (let r = 2; r <= 4; r++) assert.ok(o100[r] > o50[r] && o50[r] > o0[r], `rarity ${r} grows`);
    assert.ok(Math.abs(o100[4] - 13.04) < 0.05, `Legendary at score 100 ~13% (got ${o100[4]})`);
    const flat = power.rarityOdds(100, { ...power.powerCfg(), maxShift: 0 });
    assert.deepEqual(flat, o0, "max odds shift 0 = everyone gets the base table");
});

test("key cap: a key prize keeps a = min(1, 2 x money prize / its keys' worth) of its weight; the rest goes mostly to money", () => {
    const value = power.keyValuer();
    const presets = evTable();
    for (const id of Object.values(KEYS)) assert.ok(Math.abs(value(id) - presets[id]) < 1e-6, `${id}: worth = the preset crate's EV per key`);
    const odds = power.luckyOdds(rookie);
    assert.equal(power.powerCfg().keyAfford, 2, "default keyAfford 2");
    assert.equal(odds.money, 25, "no gens: the $25 floor");
    const row = (id, withKey = true) => odds.rows.find((r) => r.prize.id === id && r.withKey === withKey);
    assert.ok(Math.abs(row("key1").afford - 50 / value("common")) < 1e-9, "Common Key: 2 x $25 / one key's worth");
    assert.ok(Math.abs(row("key2").afford - 50 / (2 * value("common"))) < 1e-9, "2 Common Keys: both keys' worth");
    assert.ok(Math.abs(row("legend").afford - 50 / value("legendary")) < 1e-9);
    assert.equal(row("pay", false).afford, 1, "money prizes are never capped");
    assert.ok(Math.abs(odds.rows.reduce((s, r) => s + r.pct, 0) - 100) < 1e-9, "normalised");
    const flat = power.oddsAt(0);
    const pct = (rows, id) => rows.filter((r) => r.prize.id === id).reduce((s, r) => s + r.pct, 0);
    assert.ok(pct(odds.rows, "pay") > pct(flat, "pay") + 5, "Payday took most of what the keys lost");
    assert.ok(pct(odds.rows, "key1") < 1, "a $25 income: Common Key under 1%");
    const lateOdds = power.luckyOdds(late);
    assert.ok(lateOdds.rows.every((r) => r.afford === 1), "late game: every key at full chance (a = 1)");
    assert.deepEqual(lateOdds.rarity.map((x) => x.toFixed(9)), power.rarityOdds(100).map((x) => x.toFixed(9)), "late game: the plain tilted odds");
});

test("the jackpot always pays its 20x money; its key comes with chance a (the same cap)", () => {
    const odds = power.luckyOdds(rookie);
    const a = 50 / power.keyValuer()("legendary");
    const withKey = odds.rows.find((r) => r.prize.id === "jackpot" && r.withKey);
    const moneyOnly = odds.rows.find((r) => r.prize.id === "jackpot" && !r.withKey);
    assert.ok(Math.abs(withKey.weight - 0.5 * a) < 1e-12 && Math.abs(moneyOnly.weight - 0.5 * (1 - a)) < 1e-12, "weight split by a");
    const before = getMoney(rookie);
    const keysBefore = keysOf(rookie, "legendary");
    const r = rollWith(rookie, 0.99999); // the very end of the dice: the money-only jackpot
    assert.equal(r.prize.id, "jackpot");
    assert.equal(r.row.withKey, false);
    assert.equal(getMoney(rookie) - before, 25 * 20, "20 x the $25 money prize");
    assert.equal(keysOf(rookie, "legendary"), keysBefore, "no Legendary key on a $25 income");
});

test("the roll draws from exactly the rows luckyOdds() reports: a dice in a row's slice gives that row", () => {
    for (const p of [rookie, late]) {
        const odds = power.luckyOdds(p);
        let cum = 0;
        for (const row of odds.rows) {
            const lo = cum;
            cum += row.pct / 100;
            if (!(row.pct > 1e-6)) continue;
            const r = rollWith(p, (lo + cum) / 2);
            assert.equal(r.prize.id, row.prize.id, `${p.name}: the middle of ${row.prize.id}'s slice`);
            assert.equal(r.row.withKey, row.withKey, `${p.name} ${row.prize.id}: with key ${row.withKey}`);
        }
    }
});

test("odds in practice: over 600 seeded rolls, the 100-score player lands Rare-or-better far more than the 0-score one", () => {
    const count = (p, seed) => {
        power.setAfkRandom(L.lcg(seed));
        let good = 0;
        try {
            for (let i = 0; i < 600; i++) if (power.rollAfkPrize(p).prize.rarity >= 2) good++;
        } finally {
            power.setAfkRandom(undefined);
        }
        return good;
    };
    const low = count(rookie, 7);
    const high = count(late, 7);
    assert.ok(low >= 15 && low <= 55, `score 0, keys capped: ~5% Rare+ (got ${low}/600)`);
    assert.ok(high >= 230 && high <= 330, `score 100: ~43% Rare+ (got ${high}/600)`);
    assert.ok(high > 3 * low, `far more at 100 (${high} vs ${low})`);
});

test("a key's worth is the LIVE crate's EV: an admin's edit counts; a crate the pack cannot price falls back to the preset EV", () => {
    const saved = crates.getCrate("common").rewards.map((r) => ({ ...r }));
    try {
        crates.setRewards("common", [
            { type: "money", amount: 100, weight: 3 },
            { type: "money", amount: 500, weight: 1 },
        ]);
        assert.equal(power.keyValuer()("common"), 200, "(100 x 3 + 500) / 4");
        crates.setRewards("common", [{ type: "command", command: "say hi", weight: 1 }]);
        assert.ok(Math.abs(power.keyValuer()("common") - evTable().common) < 1e-6, "nothing priceable: the preset's EV");
    } finally {
        crates.setRewards("common", saved);
    }
    assert.ok(Math.abs(power.keyValuer()("common") - evTable().common) < 1e-6, "restored");
});

// ------------------------------------------------------------------------------------- the prizes
test("money prize: the $25 floor with no gens; gen income x interval minutes with gens; the cap late game", () => {
    const pc = power.powerCfg();
    assert.equal(pc.minMoney, 25, "default floor $25");
    assert.equal(power.baseMoney(power.genSummary(rookie)), 25, "no gens: the floor");
    const mid = newPlayer("Earner");
    giveGens(mid, MID.id, 3, 2);
    const s = power.genSummary(mid);
    assert.ok(s.incomePerMin > 0);
    const expect = Math.min(pc.maxMoney, Math.max(pc.minMoney, s.incomePerMin * 5));
    assert.ok(Math.abs(power.baseMoney(s) - expect) < 0.02, `income ${s.incomePerMin}/min x 5 min`);
    const capped = power.genSummary(late);
    assert.ok(capped.incomePerMin * 5 > pc.maxMoney, "sanity: the late player's gens make more than the cap");
    assert.equal(power.baseMoney(capped), pc.maxMoney, "capped at $250,000");
    const before = getMoney(rookie);
    const r = rollWith(rookie, 0.1); // Payday
    assert.equal(r.prize.id, "pay");
    assert.equal(getMoney(rookie) - before, 25);
});

test("key prizes give the preset crates' keys (Common, Rare, Epic, Legendary) - cap lifted, plain base table", () => {
    for (const id of Object.values(KEYS)) assert.ok(L.getCrate(id), `preset crate "${id}" installed`);
    const p = newPlayer("Keys");
    const cases = [
        [0.6, "key1", "common", 1], // 52..70 (cumulative % at score 0)
        [0.8, "key2", "common", 2], // 80..87
        [0.9, "rare", "rare", 1], // 87..93
        [0.97, "epic", "epic", 1], // 96..98.5
        [0.99, "legend", "legendary", 1], // 98.5..99.5
    ];
    uncapped(() => {
        for (const [x, prize, crate, n] of cases) {
            const before = keysOf(p, crate);
            const r = rollWith(p, x);
            assert.equal(r.prize.id, prize, `dice ${x}`);
            assert.equal(keysOf(p, crate) - before, n, `${n} ${crate} key(s)`);
        }
    });
});

test("jackpot with its key: 20x the money prize and a key; Gen Upgrade: one egg of the next gen up from the best", () => {
    const p = newPlayer("Lucky");
    giveGens(p, CHEAP.id, 2);
    uncapped(() => {
        const before = getMoney(p);
        const r = rollWith(p, 0.999);
        assert.equal(r.prize.id, "jackpot");
        assert.equal(r.row.withKey, true);
        assert.equal(getMoney(p) - before, power.baseMoney(power.genSummary(p)) * 20);
        assert.equal(keysOf(p, "legendary"), 1);
        const g = rollWith(p, 0.95);
        assert.equal(g.prize.id, "gen");
    });
    const eggs = L.stacks(p).filter((s) => L.isGenEgg(s));
    assert.equal(eggs.length, 1);
    assert.equal(L.eggTypeOf(eggs[0]), shop[1].id, "the gen above their cheapest one");
    assert.equal(power.upgradeGenFor(power.genSummary(late)).id, TOP.id, "at the top: the top gen again");
    assert.equal(power.upgradeGenFor(power.genSummary(rookie)).id, CHEAP.id, "no gens: the cheapest");
});

test("a key prize whose crate is gone (or set to none) pays money instead", () => {
    power.setPowerCfg({ keys: { ...power.powerCfg().keys, rare: "", epic: "deleted_crate" } });
    const p = newPlayer("NoKey");
    uncapped(() => {
        let before = getMoney(p);
        rollWith(p, 0.9);
        assert.equal(getMoney(p) - before, 50, "Rare Key -> 2x the $25 money prize");
        before = getMoney(p);
        rollWith(p, 0.97);
        assert.equal(getMoney(p) - before, 50, "Epic Key -> 2x the money prize");
    });
    assert.equal(keysOf(p, "rare") + keysOf(p, "epic"), 0);
    const odds = power.luckyOdds(p);
    assert.equal(odds.rows.find((r) => r.prize.id === "rare").afford, 1, "a key prize that pays money is not capped");
    power.setPowerCfg({ keys: undefined });
    assert.equal(power.powerCfg().keys.rare, "rare", "back to the presets");
});

// ------------------------------------------------------------------------------------- the schedule
test("on schedule: every 5 minutes in the zone = the normal reward + one lucky roll; nothing before", () => {
    const p = newPlayer("Sched");
    power.setAfkRandom(L.lcg(99));
    try {
        put(p, IN);
        sec(299);
        assert.equal(getMoney(p), 0);
        assert.equal(L.getStat(p, "afkpaid"), 0);
        sec(1);
        assert.equal(L.getStat(p, "afkpaid"), 1);
        assert.ok(getMoney(p) >= 1000, "at least the $1,000 list reward");
        assert.ok(said(p, /^\[AFK\] AFK reward: \+\$1,000/), msgs(p).join("|"));
        assert.ok(said(p, /^\[AFK\] Lucky roll \(power 0\): /), msgs(p).join("|"));
        sec(300);
        assert.equal(L.getStat(p, "afkpaid"), 2);
        assert.equal(msgs(p).filter((m) => /Lucky roll/.test(m)).length, 2, "exactly one roll per payout");
    } finally {
        power.setAfkRandom(undefined);
        put(p, OFF);
    }
});

test("no farming: going in and out of the zone or relogging never pays faster than the interval", () => {
    const p = newPlayer("Farmer");
    // in for 100 s, out for 1 s, six times over: never a full interval in one go
    for (let i = 0; i < 6; i++) {
        put(p, IN);
        sec(100);
        put(p, OFF);
        sec(1);
    }
    assert.equal(L.getStat(p, "afkpaid"), 0, "re-entering restarts the clock");
    // a relog mid-countdown: the clock starts over too
    put(p, IN);
    sec(250);
    __harness.removePlayer(p);
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    sec(5);
    __harness.rejoinPlayer(p);
    sec(299);
    assert.equal(L.getStat(p, "afkpaid"), 0, "the 250 s before the relog did not count");
    sec(1);
    assert.equal(L.getStat(p, "afkpaid"), 1);
    // straight after a payout, a relog cannot pay again early
    __harness.removePlayer(p);
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    __harness.rejoinPlayer(p);
    sec(299);
    assert.equal(L.getStat(p, "afkpaid"), 1);
    sec(1);
    assert.equal(L.getStat(p, "afkpaid"), 2, "one full interval later");
    put(p, OFF);
});

// ------------------------------------------------------------------------------------- screens
test("the AFK Rewards screen shows exactly the odds the roll uses (luckyOdds), key cap included", async () => {
    const line = (p) => power.luckyOdds(p).rarity.map((x, i) => `${power.RARITIES[i].name} ${power.pctText(x)}`).join(", ");
    const seen = __uiHarness.discover(late);
    await L.kothPlayer.openAfkPlayer(late, undefined);
    const body = plain((await seen).body);
    assert.match(body, /Power score: 100\/100 \(rank 25 \+ rebirth 25 \+ gens 15 \+ best gen 35\)/);
    assert.ok(body.includes("Common 38%, Uncommon 18%, Rare 20%, Epic 11%, Legendary 13%"), "late game: the tilted table, nothing capped");
    assert.ok(body.includes(line(late)));
    assert.match(body, /Money prize now: \$250,000/);
    const low = __uiHarness.discover(rookie);
    await L.kothPlayer.openAfkPlayer(rookie, undefined);
    const lowBody = plain((await low).body);
    assert.ok(lowBody.includes(line(rookie)), `the capped odds: ${line(rookie)}\n${lowBody}`);
    assert.ok(!lowBody.includes("Common 70%, Uncommon 17%, Rare 9.0%, Epic 2.5%, Legendary 1.5%"), "not the uncapped table");
    assert.match(lowBody, /Power score: 0\/100.*\nEvery reward also rolls.*\nCommon \d+%/);
    assert.match(lowBody, /Money prize now: \$25 \(/);
});

test("admin: Lucky roll settings change the money multiplier, the floor, the cap, the odds shift and the key cap", async () => {
    await L.drive(async () => {
        __uiHarness.pick(boss, "Lucky roll\n§7power odds, money, keys");
        __uiHarness.pick(boss, "Settings\n§7on/off, money, odds");
        __uiHarness.respond(boss, { formValues: [true, "2", "100", "1000000", 20, "3"] });
        __uiHarness.respond(boss, { canceled: true }); // Lucky roll screen
        __uiHarness.respond(boss, { canceled: true }); // AFK admin
        await L.afkAdmin.openAfkAdmin(boss, undefined);
    }, "lucky roll settings");
    const pc = power.powerCfg();
    assert.deepEqual([pc.enabled, pc.moneyMult, pc.minMoney, pc.maxMoney, pc.maxShift, pc.keyAfford], [true, 2, 100, 1000000, 2, 3]);
    assert.ok(power.rarityOdds(100)[4] > 20, "a bigger shift: Legendary over 20% at 100");
    assert.equal(power.baseMoney(power.genSummary(rookie)), 100, "the new floor");
    const legend = power.luckyOdds(rookie).rows.find((r) => r.prize.id === "legend");
    assert.ok(Math.abs(legend.afford - (3 * 100) / power.keyValuer()("legendary")) < 1e-9, "the key cap uses keyAfford 3");
    for (const [bad, re] of [
        [[true, "1", "250", "1,000,000,000,000,000", 10, "2"], /money prize limits must be numbers/],
        [[true, "1", "250", "250000", 10, "lots"], /key cap must be a number from 0 to 10000/],
    ]) {
        await L.drive(async () => {
            __uiHarness.pick(boss, "Lucky roll\n§7power odds, money, keys");
            __uiHarness.pick(boss, "Settings\n§7on/off, money, odds");
            __uiHarness.respond(boss, { formValues: bad });
            __uiHarness.respond(boss, { canceled: true });
            __uiHarness.respond(boss, { canceled: true });
            await L.afkAdmin.openAfkAdmin(boss, undefined);
        }, "bad setting");
        assert.ok(said(boss, re), String(re));
    }
    assert.deepEqual([power.powerCfg().maxMoney, power.powerCfg().keyAfford], [1000000, 3], "refused: nothing changed");
    power.setPowerCfg({ moneyMult: undefined, minMoney: undefined, maxMoney: undefined, maxShift: undefined, keyAfford: undefined });
    assert.deepEqual([power.powerCfg().minMoney, power.powerCfg().keyAfford], [25, 2], "back to the defaults");
});

test("admin: the Lucky roll screen explains the key cap and shows what each key is worth", async () => {
    const seen = __uiHarness.discover(boss);
    await L.powerAdmin.openPowerAdmin(boss, undefined);
    const body = plain((await seen).body);
    assert.match(body, /Key cap: x2 - a key prize has its full chance only once 2 x the player's money prize covers/);
    assert.match(body, new RegExp(`Worth per key now: .*\\$${Math.round(power.keyValuer()("legendary")).toLocaleString("en-US")}`));
});

test("admin: Key prizes picks the crate per slot; 'None' pays money; switching the roll off stops it", async () => {
    const list = crates.listCrates();
    const idx = (id) => list.findIndex((c) => c.id === id) + 1;
    await L.drive(async () => {
        __uiHarness.pick(boss, "Lucky roll\n§7power odds, money, keys");
        __uiHarness.pick(boss, "Key prizes\n§7which crate each");
        __uiHarness.respond(boss, { formValues: [idx("common"), idx("rare"), 0, idx("legendary"), idx("mythic")] });
        __uiHarness.respond(boss, { canceled: true });
        __uiHarness.respond(boss, { canceled: true });
        await L.afkAdmin.openAfkAdmin(boss, undefined);
    }, "key prizes");
    assert.deepEqual(power.powerCfg().keys, { common: "common", rare: "rare", epic: "", legendary: "legendary", jackpot: "mythic" });
    power.setPowerCfg({ enabled: false });
    assert.equal(power.rollAfkPrize(rookie), undefined, "off: no roll");
    const p = newPlayer("Plain");
    put(p, IN);
    sec(300);
    assert.equal(getMoney(p), 1000, "just the normal list reward");
    assert.ok(!msgs(p).some((m) => /Lucky roll/.test(m)));
    put(p, OFF);
});

test("nothing in koth/ threw or logged a failure", () => {
    const mine = (x) => /koth/i.test(String(x?.stack ?? x));
    assert.deepEqual(__harness.getExceptions().filter(mine).map(String), []);
    assert.deepEqual(__harness.getWarnings().filter((w) => /\[SkyGen\] koth/.test(String(w))), []);
    void store;
});

await run();
