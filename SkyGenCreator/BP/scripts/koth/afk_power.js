// koth/afk_power.js - the AFK "lucky roll": on top of the normal AFK reward list (afk.js), every AFK
// payout rolls ONE prize from the table below, and the player's POWER SCORE tilts the odds toward the
// rarer prizes. Pure maths + one give(); afk.js calls rollAfkPrize() from payAfk().
//
// POWER SCORE (0 - 100, whole number), from four parts:
//   rank     25 x rankIndex / (ranks - 1)             (eco/ranks.js ladder order; Rookie 0 .. Legend 25)
//   rebirth  25 x min(1, prestige / prestigeMax)      (server/prestige.js; prestigeMax = its max, 10 if none)
//   gens     15 x min(1, gensOwned / 25)              (gens/registry.js countGens, parked plot gens included)
//   best gen 35 x quality of the player's best gen, quality 0..1 =
//              0.70 x (its place in the gen shop's price ladder, cheapest 0 .. dearest 1)
//            + 0.15 x level / maxLevel  +  0.15 x (tier - 1) / (TIER_MAX - 1)     (gens/levels.js)
//   Examples: a new Rookie with one cheapest gen = 1; Tycoon, no rebirth, 12 gens, best gen half way up
//   the shop at level 3 = 15 + 0 + 7.2 + 15.4 = 38; Legend, rebirth 10, 25+ gens, the top gen maxed = 100.
//
// ODDS: every prize has a rarity r (Common 0, Uncommon 1, Rare 2, Epic 3, Legendary 4) and a base
// weight (the table at score 0 - the weights add up to 100, so they ARE the percentages there).
//   weight = base x (1 + maxShift x score / 100) ^ r
// maxShift is admin-tunable (default 1): at score 100 every rarity step is 2x as likely as the one
// below it, so a Legendary prize goes from 1.5% (score 0) to about 13% (score 100). 0 = no shift.
//
// KEY CAP: a key is worth a fixed amount, so on a small income keys would swamp everything else. Each
// key prize's weight is also multiplied by its afford factor
//   a = min(1, keyAfford x moneyPrize / keyValue)
// keyValue = what the prize's keys are worth: amount x the EV of one opening of the LIVE crate
// (crates/presets_ev.js rewardValue; a reward it cannot price counts as 0), else the preset crate's EV,
// else the key's shop price. keyAfford is admin-tunable (default 2; 0 = no keys). The weights are then
// normalised, so what a key loses goes to the other prizes - nearly all of it to the money ones. The
// JACKPOT always pays its 20x money; its key comes with chance a. Late game a = 1: every key keeps its
// full, score-tilted chance. luckyOdds() is the ONE place the odds come from - the roll and the AFK
// Rewards screen both read it.
//
// MONEY: "gen income" = what the player's gens make a minute with their Auto Miner pace (product price
// x amount / gens/levels.js minerSeconds, per gen). A money prize = income x interval minutes x
// moneyMult x the prize's own multiplier, never below minMoney (default $25) and never above maxMoney
// (before that multiplier) - so it keeps up late game but cannot run away. moneyMult / minMoney /
// maxMoney are admin settings; so is the base interval (afk.js AFK Settings).
//
// KEYS: the key prizes use crate ids an admin can change (AFK Zones > Lucky roll); the defaults are the
// preset crates (crates/presets_data.js). A key whose crate does not exist pays the money prize instead.
import { getCrate, listCrates } from "../crates/store.js";
import { PRESET_KEY_TIERS } from "../crates/presets_data.js";
import { evTable, rewardValue } from "../crates/presets_ev.js";
import { TIER_MAX } from "../core/genitem.js";
import { describeReward, giveReward } from "../core/rewards.js";
import { floorMoney } from "../core/util.js";
import { genShopTypes } from "../eco/genshop.js";
import { getRank, listRanks } from "../eco/ranks.js";
import { basePrice, genOpts, levelOf, minerSeconds, productOf, productPrice, tierOf } from "../gens/levels.js";
import { countGens, getGenType } from "../gens/registry.js";
import { gensOf } from "../gens/storage.js";
import { prestigeCfg, prestigeLevel } from "../server/prestige.js";
import { afkCfg, setAfkCfg } from "./store.js";

export const RARITIES = [
    { name: "Common", colour: "§f" },
    { name: "Uncommon", colour: "§a" },
    { name: "Rare", colour: "§b" },
    { name: "Epic", colour: "§d" },
    { name: "Legendary", colour: "§6" },
];

export const GEN_TARGET = 25; // gens owned for the full 15 "gens" points

// The key slots the prizes use, and their preset defaults (there is no "uncommon" preset crate).
export const KEY_SLOTS = [
    { id: "common", label: "Common key prize", def: PRESET_KEY_TIERS.common },
    { id: "rare", label: "Rare key prize", def: PRESET_KEY_TIERS.rare },
    { id: "epic", label: "Epic key prize", def: PRESET_KEY_TIERS.epic },
    { id: "legendary", label: "Legendary key prize", def: PRESET_KEY_TIERS.legendary },
    { id: "jackpot", label: "Jackpot key (with the money)", def: PRESET_KEY_TIERS.legendary },
];

export const POWER_DEFAULTS = {
    enabled: true,
    moneyMult: 1, // x the gens' income for one interval
    minMoney: 25,
    maxMoney: 250000,
    maxShift: 1,
    keyAfford: 2, // a key prize has its full chance once keyAfford x the money prize covers its keys' value
};
export const POWER_LIMITS = { moneyMult: [0, 20], minMoney: [0, 1e9], maxMoney: [1, 1e12], maxShift: [0, 5], keyAfford: [0, 10000] };

// The prize table. `money`: x the money prize. `key`: a KEY_SLOTS id. `amount`: keys. `gen`: one gen
// egg of the next gen up the shop from the player's best (their best again at the top, the cheapest
// with none). Base weights add up to 100.
export const PRIZES = [
    { id: "pay", name: "Payday", rarity: 0, base: 52, money: 1 },
    { id: "key1", name: "Common Key", rarity: 0, base: 18, key: "common", amount: 1 },
    { id: "pay3", name: "Bonus Pay", rarity: 1, base: 10, money: 3 },
    { id: "key2", name: "2 Common Keys", rarity: 1, base: 7, key: "common", amount: 2 },
    { id: "rare", name: "Rare Key", rarity: 2, base: 6, key: "rare", amount: 1 },
    { id: "gen", name: "Gen Upgrade", rarity: 2, base: 3, gen: true },
    { id: "epic", name: "Epic Key", rarity: 3, base: 2.5, key: "epic", amount: 1 },
    { id: "legend", name: "Legendary Key", rarity: 4, base: 1, key: "legendary", amount: 1 },
    { id: "jackpot", name: "JACKPOT", rarity: 4, base: 0.5, money: 20, key: "jackpot", amount: 1 },
];

let random = Math.random;
/** Tests: a fixed dice. */
export function setAfkRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

function num(v, fallback, lim) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(lim[1], Math.max(lim[0], n)) : fallback;
}

export function powerCfg(cfg = afkCfg()) {
    const p = cfg.power && typeof cfg.power === "object" ? cfg.power : {};
    const keys = {};
    const raw = p.keys && typeof p.keys === "object" ? p.keys : {};
    for (const s of KEY_SLOTS) keys[s.id] = typeof raw[s.id] === "string" ? raw[s.id] : s.def;
    return {
        enabled: p.enabled !== false,
        moneyMult: num(p.moneyMult, POWER_DEFAULTS.moneyMult, POWER_LIMITS.moneyMult),
        minMoney: num(p.minMoney, POWER_DEFAULTS.minMoney, POWER_LIMITS.minMoney),
        maxMoney: num(p.maxMoney, POWER_DEFAULTS.maxMoney, POWER_LIMITS.maxMoney),
        maxShift: num(p.maxShift, POWER_DEFAULTS.maxShift, POWER_LIMITS.maxShift),
        keyAfford: num(p.keyAfford, POWER_DEFAULTS.keyAfford, POWER_LIMITS.keyAfford),
        keys, // slot -> crate id ("" = no key, pay money instead)
    };
}

export function setPowerCfg(patch) {
    const cur = afkCfg().power;
    setAfkCfg({ power: { ...(cur && typeof cur === "object" ? cur : {}), ...patch } });
}

// --- the score -------------------------------------------------------------------------------------

/** 0..1: where this gen type sits in the shop's price ladder (an unsold type by its price anchor). */
function ladderPlace(type, shop) {
    if (shop.length < 2) return shop.length ? 1 : 0;
    const price = basePrice(type);
    let below = 0;
    for (const t of shop) if (t.price < price) below++;
    const exact = shop.findIndex((t) => t.id === type.id);
    const idx = exact >= 0 ? exact : Math.min(shop.length - 1, below);
    return idx / (shop.length - 1);
}

/** Everything the score and the money prize need from the player's gens, in one pass. */
export function genSummary(player) {
    const shop = genShopTypes();
    const maxLevel = Math.max(1, genOpts().maxLevel);
    let best;
    let income = 0;
    for (const { rec } of gensOf(player.id)) {
        const type = getGenType(rec.t);
        if (!type) continue;
        const level = levelOf(rec);
        const tier = tierOf(rec);
        const q = 0.7 * ladderPlace(type, shop) + 0.15 * Math.min(1, level / maxLevel) + 0.15 * ((tier - 1) / (TIER_MAX - 1));
        if (!best || q > best.q) best = { q, type, level, tier };
        const secs = minerSeconds(type, level, tier);
        if (secs > 0) income += (productPrice(type) * productOf(type).amount * 60) / secs;
    }
    return { count: countGens(player.id), best, incomePerMin: Math.max(0, income) || 0, shop };
}

/** { score, parts: { rank, rebirth, gens, best }, rankName, level, gens } - see the top of the file. */
export function powerScore(player, summary = genSummary(player)) {
    const ladder = listRanks();
    const rank = getRank(player);
    const idx = Math.max(0, ladder.findIndex((r) => r.id === rank.id));
    const level = prestigeLevel(player);
    const pmax = Math.floor(Number(prestigeCfg().max)) > 0 ? Math.floor(Number(prestigeCfg().max)) : 10;
    const parts = {
        rank: ladder.length > 1 ? (25 * idx) / (ladder.length - 1) : 0,
        rebirth: 25 * Math.min(1, level / pmax),
        gens: 15 * Math.min(1, summary.count / GEN_TARGET),
        best: summary.best ? 35 * summary.best.q : 0,
    };
    for (const k of Object.keys(parts)) parts[k] = Math.round(parts[k] * 10) / 10;
    const score = Math.max(0, Math.min(100, Math.round(parts.rank + parts.rebirth + parts.gens + parts.best)));
    return { score, parts, rankName: rank.name, level, gens: summary.count };
}

// --- what a key is worth -----------------------------------------------------------------------------

let presetEvs; // the preset crates' EV per key (pure data, worked out once)
function presetEv(id) {
    if (!presetEvs) {
        try {
            presetEvs = evTable();
        } catch {
            presetEvs = {};
        }
    }
    const v = Number(presetEvs[id]);
    return Number.isFinite(v) && v > 0 ? v : 0;
}

/** A gen egg's worth: its gen's shop price (unsold types by their price anchor). */
export function genPrice(id) {
    const t = getGenType(id);
    return t ? basePrice(t) : NaN;
}

/**
 * A fresh value(crateId) -> money worth of one key: the EV of one opening of the live crate (a key inside
 * it at its own crate's EV; a reward rewardValue cannot price counts 0), else the preset's EV, else the
 * key's shop price, else 0 (not capped). Memoised for this one call's lifetime.
 */
export function keyValuer() {
    const crates = new Map(listCrates().map((c) => [c.id, c]));
    const memo = new Map();
    const busy = new Set();
    const weightOf = (r) => Math.max(0, Number(r?.weight ?? 1) || 0);
    const value = (id) => {
        if (memo.has(id)) return memo.get(id);
        const c = crates.get(id);
        if (!c || busy.has(id)) return 0;
        busy.add(id);
        const list = Array.isArray(c.rewards) ? c.rewards : [];
        const total = list.reduce((s, r) => s + weightOf(r), 0);
        let ev = 0;
        if (total > 0) {
            for (const r of list) {
                const v = rewardValue(r, value, genPrice);
                if (Number.isFinite(v) && v > 0) ev += (v * weightOf(r)) / total;
            }
        }
        busy.delete(id);
        if (!(ev > 0)) ev = presetEv(id) || (c.keyPrice > 0 ? c.keyPrice : 0);
        memo.set(id, ev);
        return ev;
    };
    return value;
}

// The crate a key prize gives, or undefined when its slot is off or the crate is gone (it pays money).
function keyCrateId(pc, prize) {
    const id = prize.key ? pc.keys[prize.key] : "";
    return id && getCrate(id) ? id : undefined;
}

/** The key cap a = min(1, keyAfford x money / worth of the prize's keys); 1 without a live key. */
export function affordOf(prize, money, pc, value) {
    const id = keyCrateId(pc, prize);
    if (!id) return 1;
    const worth = value(id) * (prize.amount ?? 1);
    return worth > 0 ? Math.max(0, Math.min(1, (pc.keyAfford * money) / worth)) : 1;
}

// --- odds --------------------------------------------------------------------------------------------

/**
 * [{ prize, weight, pct, afford, withKey }] at this score; `afford(prize)` is the key cap (default: none,
 * every key at full chance). The jackpot is two rows: with its key (weight x a), money only (x (1 - a)).
 * @param {number} score
 * @param {any} [pc]
 * @param {(prize: any) => number} [afford]
 */
export function oddsAt(score, pc = powerCfg(), afford = (_prize) => 1) {
    const f = 1 + pc.maxShift * (Math.max(0, Math.min(100, score)) / 100);
    const rows = [];
    for (const prize of PRIZES) {
        const w = prize.base * Math.pow(f, prize.rarity);
        const a = prize.key ? afford(prize) : 1;
        if (prize.key && prize.money) {
            rows.push({ prize, weight: w * a, afford: a, withKey: true, pct: 0 });
            rows.push({ prize, weight: w * (1 - a), afford: a, withKey: false, pct: 0 });
        } else {
            rows.push({ prize, weight: w * a, afford: a, withKey: !!prize.key, pct: 0 });
        }
    }
    const total = rows.reduce((s, r) => s + r.weight, 0);
    for (const r of rows) r.pct = total > 0 ? (r.weight / total) * 100 : 0;
    return rows;
}

/** Chance (%) of each rarity in these rows, Common first. */
export function rarityOf(rows) {
    const out = RARITIES.map(() => 0);
    for (const r of rows) out[r.prize.rarity] += r.pct;
    return out;
}

/** Chance (%) of each rarity at this score with every key at full chance (the admin preview). */
export function rarityOdds(score, pc = powerCfg()) {
    return rarityOf(oddsAt(score, pc));
}

export function pctText(p) {
    if (p > 0 && p < 0.05) return "<0.1%";
    return `${p < 10 ? (Math.round(p * 10) / 10).toFixed(1) : Math.round(p)}%`;
}

/** The money prize at multiplier 1 for this player right now. */
export function baseMoney(summary, cfg = afkCfg(), pc = powerCfg(cfg)) {
    const minutes = Math.max(30, Number(cfg.intervalSeconds) || 300) / 60;
    const raw = summary.incomePerMin * minutes * pc.moneyMult;
    return floorMoney(Math.min(pc.maxMoney, Math.max(pc.minMoney, raw))) || 0;
}

/**
 * THE odds of this player's next roll - rollAfkPrize() and the AFK Rewards screen both use this:
 * { summary, ps (powerScore), score, money (the money prize), value (keyValuer), rows, rarity }.
 */
export function luckyOdds(player, cfg = afkCfg(), pc = powerCfg(cfg)) {
    const summary = genSummary(player);
    const ps = powerScore(player, summary);
    const money = baseMoney(summary, cfg, pc);
    const value = keyValuer();
    const rows = oddsAt(ps.score, pc, (prize) => affordOf(prize, money, pc, value));
    return { summary, ps, score: ps.score, money, value, rows, rarity: rarityOf(rows) };
}

// The gen egg a Gen Upgrade prize gives: the next gen up from the best one, by shop price.
export function upgradeGenFor(summary) {
    const shop = summary.shop;
    if (!shop.length) return undefined;
    if (!summary.best) return shop[0];
    const price = basePrice(summary.best.type);
    return shop.find((t) => t.price > price) ?? shop[shop.length - 1];
}

function pick(rows) {
    const total = rows.reduce((s, r) => s + r.weight, 0);
    let n = random() * total;
    for (const r of rows) {
        if (!(r.weight > 0)) continue;
        n -= r.weight;
        if (n < 0) return r;
    }
    return [...rows].reverse().find((r) => r.weight > 0) ?? rows[0];
}

function keyReward(pc, slot, amount) {
    const id = pc.keys[slot];
    return id && getCrate(id) ? { type: "key", crate: id, amount } : undefined;
}

/** What a prize gives this player: a list of core/rewards.js rewards (never empty). */
export function rewardsOfPrize(prize, summary, cfg = afkCfg(), pc = powerCfg(cfg), withKey = true) {
    const money = baseMoney(summary, cfg, pc);
    const out = [];
    if (prize.money) out.push({ type: "money", amount: floorMoney(money * prize.money) });
    if (prize.key && withKey) {
        const k = keyReward(pc, prize.key, prize.amount ?? 1);
        if (k) out.push(k);
        else if (!prize.money) out.push({ type: "money", amount: floorMoney(money * 2 * (prize.amount ?? 1)) }); // no such crate
    }
    if (prize.gen) {
        const t = upgradeGenFor(summary);
        out.push(t ? { type: "egg", gen: t.id, amount: 1 } : { type: "money", amount: floorMoney(money * 3) });
    }
    return out;
}

/** The average money value of one roll with these odds (luckyOdds): keys at their worth, eggs at their price. */
export function rollValue(odds, cfg = afkCfg(), pc = powerCfg(cfg)) {
    let ev = 0;
    for (const r of odds.rows) {
        if (!(r.pct > 0)) continue;
        let v = 0;
        for (const g of rewardsOfPrize(r.prize, odds.summary, cfg, pc, r.withKey)) {
            const n = Math.max(1, Math.floor(Number(g.amount) || 1));
            if (g.type === "money") v += Number(g.amount) || 0;
            else if (g.type === "key") v += odds.value(g.crate) * n;
            else if (g.type === "egg") v += (genPrice(g.gen) || 0) * n;
        }
        ev += (r.pct / 100) * v;
    }
    return ev;
}

/**
 * Roll and give one lucky prize. Returns { prize, row, score, given: rewards[], text } or undefined when
 * the lucky roll is switched off. Money given here goes through the caller's withMoneyReason("afk").
 */
export function rollAfkPrize(player, cfg = afkCfg()) {
    const pc = powerCfg(cfg);
    if (!pc.enabled) return undefined;
    const odds = luckyOdds(player, cfg, pc);
    const row = pick(odds.rows);
    const prize = row.prize;
    const list = rewardsOfPrize(prize, odds.summary, cfg, pc, row.withKey);
    const given = list.filter((r) => giveReward(player, r));
    const rar = RARITIES[prize.rarity];
    const text = `${rar.colour}${prize.name}§7 (${rar.name}): ${given.map(describeReward).join("§7, ") || "§7nothing"}`;
    return { prize, row, score: odds.score, given, text };
}
