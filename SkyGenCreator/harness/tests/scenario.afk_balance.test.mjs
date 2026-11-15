// The AFK lucky roll's balance over five player stages (the coordinator's setups, on the real pack code).
// The lucky roll's average value per hour must sit between 1x and 3x the player's own gen income (Auto
// Miner pace). Keys count at their crate's EV (crates/presets_ev.js), a gen egg at its gen's shop price.
// A player whose gens earn less than the money-prize floor's income (12 x $25 = $300/h at the defaults)
// is paid the floor, not their income, so the band is measured against that floor income for them. Even
// with no floor a 3-dirt-gen player sits at ~3.25x, because the coarse dirt egg ($42) dwarfs their $2.62
// money prize. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.afk_balance.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import * as L from "./afk_lib.mjs";

const { power, store, newPlayer, giveGens } = L;
const shop = L.genShopTypes();
const MAXL = L.genOpts().maxLevel;

const SETUPS = [
    { name: "new", opts: {}, gen: "dirt", count: 3, level: 0 },
    { name: "early", opts: { rank: "miner" }, gen: shop[30].id, count: 10, level: 0 },
    { name: "mid", opts: { rank: "tycoon" }, gen: shop[100].id, count: 25, level: 3 },
    { name: "midplus", opts: { rank: "mogul", rebirth: 2 }, gen: shop[200].id, count: 25, level: 5 },
    { name: "late", opts: { rank: "legend", rebirth: 10 }, gen: shop[350].id, count: 25, level: MAXL },
];
const players = SETUPS.map((s) => {
    const p = newPlayer(`Bal_${s.name}`, s.opts);
    giveGens(p, s.gen, s.count, s.level);
    return { ...s, p };
});

function measure(s) {
    const cfg = store.afkCfg();
    const pc = power.powerCfg(cfg);
    const minutes = (Number(cfg.intervalSeconds) || 300) / 60;
    const odds = power.luckyOdds(s.p, cfg, pc);
    const gens = odds.summary.incomePerMin * 60;
    const roll = power.rollValue(odds, cfg, pc) * (60 / minutes);
    const floorIncome = pc.moneyMult > 0 ? (pc.minMoney / (minutes * pc.moneyMult)) * 60 : Infinity;
    return { odds, gens, roll, floorBound: odds.money <= pc.minMoney, ref: Math.max(gens, floorIncome) };
}

const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const rows = new Map();

test("the five stages: lucky-roll value per hour is 1x - 3x gen income (the floor income for a floor-bound player)", () => {
    for (const s of players) {
        const m = measure(s);
        rows.set(s.name, m);
        console.log(
            `# ${s.name.padEnd(8)} score ${String(m.odds.score).padStart(3)}  gens ${usd(m.gens).padStart(11)}/h  prize ${usd(m.odds.money).padStart(8)}  ` +
                `roll ${usd(m.roll).padStart(11)}/h  = ${(m.roll / m.gens).toFixed(2)}x gens${m.floorBound ? `, ${(m.roll / m.ref).toFixed(2)}x the floor income ${usd(m.ref)}/h` : ""}`,
        );
        assert.ok(m.roll >= m.gens, `${s.name}: at least 1x gen income (${usd(m.roll)} vs ${usd(m.gens)})`);
        assert.ok(m.roll <= 3 * m.ref, `${s.name}: at most 3x (${usd(m.roll)} vs ${usd(m.ref)})`);
    }
    assert.equal(rows.get("new").floorBound, true, "3 dirt gens earn under the floor: the $25 prize is the floor");
    for (const name of ["early", "mid", "midplus", "late"]) assert.equal(rows.get(name).floorBound, false, `${name}: paid from its own income, strict band`);
});

test("late game keeps every key at its full, score-tilted chance (a = 1)", () => {
    const { odds } = rows.get("late");
    assert.ok(odds.rows.every((r) => r.afford === 1));
    assert.deepEqual(odds.rarity.map((x) => x.toFixed(9)), power.rarityOdds(odds.score).map((x) => x.toFixed(9)));
});

test("early players' keys are capped: worth per hour stays a small multiple of their own income", () => {
    for (const name of ["new", "early"]) {
        const { odds, ref } = rows.get(name);
        const perHour = 12;
        let keys = 0;
        for (const r of odds.rows) {
            for (const g of power.rewardsOfPrize(r.prize, odds.summary, undefined, undefined, r.withKey)) {
                if (g.type === "key") keys += (r.pct / 100) * odds.value(g.crate) * (g.amount ?? 1) * perHour;
            }
        }
        assert.ok(keys <= 2 * ref, `${name}: keys ${usd(keys)}/h vs ${usd(ref)}/h`);
    }
});

await run();
