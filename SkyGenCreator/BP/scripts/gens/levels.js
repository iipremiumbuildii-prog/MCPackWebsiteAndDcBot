import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { cleanTier, genTitle, TIER_MAX, tierFactor } from "../core/genitem.js";
import { fmtMoney } from "../core/money.js";
import { settings } from "../core/settings.js";
import { getStat } from "../core/stats.js";
import { clamp, commas, duration, prettyId, roundMoney } from "../core/util.js";
import { getPrice } from "../eco/prices.js";
import { defaultDelayTicks, getGenType, MAX_DELAY_TICKS, MIN_DELAY_TICKS } from "./registry.js";
import { markDirty } from "./storage.js";

// Per-gen upgrades: level (speed), storage level (capacity), auto miner (produces without a
// player). All of it lives in the gen's own record next to the existing short keys, so a gen that
// travels with a portable plot carries its upgrades automatically (plots/saves.js snapshots the
// whole record):
//   l = level            (missing = 0)      s = storage level   (missing = 0)
//   m = auto miner (1)   (missing = none)   c = stored count    (missing = 0)
//   p = auto miner switched off (1)          (missing = running)
//   u = last accrual clock reading          k = which clock produced `u` ("w" wall | "p" playtime)
//   f = the part of an item the auto miner has made but not finished (0 < f < 1, missing = 0):
//       a gen whose break gives 4-9 banks 6.5 a batch on average, so `c` stays whole items
//   v = tier (missing = 1 = "V1"): Evolve, at max level, raises it - same gen, same level, storage and
//       miner - to V2..V5; each tier above 1 sells its drops for +20% and runs the miner +20% faster
// A record written before this feature existed has none of them and reads as level 0 / no miner /
// empty storage / V1, which is exactly what a live world full of old gens needs.
const MIN_TICKS = MIN_DELAY_TICKS; // 0.25 s: a gen can never be faster than this, whatever the admin sets

export const LEVEL_DEFAULTS = {
    genMaxLevel: 5,
    genSpeedFactor: 0.85,
    genLevelCostBase: 1.25,
    genLevelCostGrowth: 2,
    genStorageBase: 1152,
    genMaxStorageLevel: 3,
    genStorageCostBase: 1.2,
    genStorageCostGrowth: 2,
    genAutoMinerCostFactor: 3,
    // The auto miner is idle income, so it works this many times SLOWER than a player mining the
    // same gen by hand. At 1 a $450 miner on a coal gen banked $4,600 every half hour.
    genAutoMinerSlowdown: 8,
    genAutoMinerOffline: true, // false = the auto miner only runs while the owner is online
    genClaimMode: "cash", // "cash" | "items"
    // Tiers (Evolve): see tierCost() for why these numbers.
    genMaxTier: 5,
    genTierCostBase: 20,
    genTierCostGrowth: 2,
};

// The admin panel writes these into the shared settings store, so a stored value can be anything;
// every read is sanitised here rather than at a hundred call sites.
function num(key) {
    const v = Number(settings()[key] ?? LEVEL_DEFAULTS[key]);
    return Number.isFinite(v) ? v : Number(LEVEL_DEFAULTS[key]);
}

export function genOpts() {
    return {
        maxLevel: clamp(Math.floor(num("genMaxLevel")), 0, 50),
        speedFactor: clamp(num("genSpeedFactor"), 0.05, 1),
        levelCostBase: Math.max(0, num("genLevelCostBase")),
        levelCostGrowth: clamp(num("genLevelCostGrowth"), 1, 100),
        storageBase: Math.max(1, Math.floor(num("genStorageBase"))),
        maxStorageLevel: clamp(Math.floor(num("genMaxStorageLevel")), 0, 20),
        storageCostBase: Math.max(0, num("genStorageCostBase")),
        storageCostGrowth: clamp(num("genStorageCostGrowth"), 1, 100),
        autoMinerCostFactor: Math.max(0, num("genAutoMinerCostFactor")),
        autoMinerSlowdown: clamp(num("genAutoMinerSlowdown"), 1, 1000),
        autoMinerOffline: settings().genAutoMinerOffline !== false,
        claimMode: settings().genClaimMode === "items" ? "items" : "cash",
        maxTier: clamp(Math.floor(num("genMaxTier")), 1, TIER_MAX), // 1 = Evolve switched off
        tierCostBase: Math.max(0, num("genTierCostBase")),
        tierCostGrowth: clamp(num("genTierCostGrowth"), 1, 100),
    };
}

// --- reading a record ---------------------------------------------------------------------------

export function levelOf(rec) {
    return Math.max(0, Math.floor(rec?.l ?? 0));
}

export function storageLevelOf(rec) {
    return Math.max(0, Math.floor(rec?.s ?? 0));
}

export function hasAutoMiner(rec) {
    return !!rec?.m;
}

// Installed AND switched on. A running auto miner is the only way the gen produces - the block is
// never broken for it, and nobody may break it by hand until the miner is switched off.
export function minerOn(rec) {
    return !!rec?.m && !rec?.p;
}

export function storedOf(rec) {
    return Math.max(0, Math.floor(rec?.c ?? 0));
}

/** The gen's tier: 1 (V1, every record from before tiers) .. TIER_MAX. Never lowered by the admin's max. */
export function tierOf(rec) {
    return cleanTier(rec?.v);
}

/** "Coal Ore Generator V2" - the name of this gen, tier included (V1: "Coal Ore Generator"). */
export function genLabel(rec, type = getGenType(rec?.t)) {
    return genTitle(type?.name ?? prettyId(rec?.t ?? "gen"), tierOf(rec));
}

export function capacityOf(rec, opts = genOpts()) {
    return opts.storageBase * Math.pow(2, Math.min(storageLevelOf(rec), opts.maxStorageLevel));
}

// Only owned block gens hold anything: public gens belong to nobody and drop-mode machines throw
// their product on the floor (see droppers.js).
export function usesStorage(rec, type) {
    return !!rec?.o && type?.mode !== "drop";
}

// --- prices --------------------------------------------------------------------------------------

// Every ladder is priced off the type's own egg price. A type that is not sold (price 0 - the legacy
// gens kept for worlds that have them, and the unobtainable pack gens) is priced like the sold gen its
// `next` names (tools/gen_roster.mjs: the first sold gen that earns at least as much), 97% of it;
// otherwise an old netherite gen got its Auto Miner for $3,000. With no such gen it is treated as a
// 1000-dollar gen. (`next` is only this price anchor now - gens no longer turn into other gens.)
export function basePrice(type) {
    if (type?.price > 0) return type.price;
    const next = type?.next ? getGenType(type.next) : undefined;
    if (next?.price > 0) return roundMoney(next.price * 0.97);
    return 1000;
}

// What it costs to go from `level` to `level + 1`.
export function levelCost(type, level) {
    const o = genOpts();
    return roundMoney(basePrice(type) * o.levelCostBase * Math.pow(o.levelCostGrowth, Math.max(0, level)));
}

export function storageCost(type, level) {
    const o = genOpts();
    return roundMoney(basePrice(type) * o.storageCostBase * Math.pow(o.storageCostGrowth, Math.max(0, level)));
}

export function autoMinerCost(type) {
    return roundMoney(basePrice(type) * genOpts().autoMinerCostFactor);
}

// --- tiers (Evolve) -------------------------------------------------------------------------------
// At max level a gen can Evolve: it stays the same gen with the same level, storage, Auto Miner and
// on/off switch, and only its tier goes up, V1 -> V2 -> ... -> V5 (genMaxTier). Each tier above V1
// adds TIER_BONUS (core/genitem.js, +20%) to the sell price of its drops and to its Auto Miner's speed.
//
// What going from `tier` to `tier + 1` costs: the gen's own egg price P x 20 x 2^(tier - 1), so
//     V2 = 20P   V3 = 40P   V4 = 80P   V5 = 160P       (300P from V1 to V5)
// Why (tools/gen_roster.mjs: an egg P costs 10-20 minutes of mining the gen below it; the 5 speed
// levels cost 1.25P..20P, 38.75P in all, and pay back through the Auto Miner in ~14 days of wall
// clock, median over the 396 sold gens):
//   * V2 = 20P is exactly what the last speed level (L4 -> L5) costs, so it reads as "one more
//     upgrade after max level", not a new ladder. Its +44% Auto Miner output (x1.2 speed x1.2 price)
//     pays it back in ~9 days (3.6-16 days over the roster): a better deal than the levels were, so it
//     is worth going for - the meaningful, not absurd, first goal.
//   * doubling each tier (the level ladder's own x2) makes V3 about as good a deal as the levels
//     (~15 days) and V4/V5 long-term goals (~27 / ~47 days to pay back), since each tier adds a
//     little less on top of the one before. As a player climbs the ladder (+2.5% a gen, a gen every
//     10-20 minutes) an old gen's P becomes cheap, which is when V5 on it becomes realistic.
// Worked examples (default roster): Coal Ore, egg $2,820: V2 $56,400, V3 $112,800, V4 $225,600,
// V5 $451,200. Cobblestone, egg $79.15: V2 $1,583, V3 $3,166, V4 $6,332, V5 $12,664.
// The admin can change the 20 and the 2 (Admin > Gens > Levels & Auto Miner).
export function tierCost(type, tier) {
    const o = genOpts();
    return roundMoney(basePrice(type) * o.tierCostBase * Math.pow(o.tierCostGrowth, Math.max(0, cleanTier(tier) - 1)));
}

/** Whether this gen may Evolve right now: at max level and below the admin's max tier. */
export function canEvolve(rec, o = genOpts()) {
    return levelOf(rec) >= o.maxLevel && tierOf(rec) < o.maxTier;
}

/** "+20%" - what a tier adds over V1, as a percentage. */
export function tierBonusText(tier) {
    return `+${Math.round((tierFactor(tier) - 1) * 100)}%`;
}

// --- speed ----------------------------------------------------------------------------------------

// The ONE place a type's own speed is read: the auto miner's pace (tickDelay / minerSeconds), the gen
// menu and the admin ladder all come through here, so they cannot disagree. Hand-mined gens do not
// wait on it - they respawn at once (delayOf). A block type set to "use the default" follows the
// admin's default miner time (Admin > Gens > Miner Times); a drop machine keeps its own interval.
export function baseTicks(type) {
    if (!type) return 40;
    const own = type.mode === "drop" ? type.interval : type.defaultDelay ? defaultDelayTicks() : type.delay;
    return Math.max(1, Math.floor(own));
}

// 60 -> "3", 50 -> "2.5", 5 -> "0.25"
export function fmtSecs(ticks) {
    return String(Math.round((ticks / 20) * 100) / 100);
}

/** "2.5", "2,5s", "3600" -> ticks; NaN when it is not a time between 0.25 s and one hour. */
export function parseSeconds(text) {
    const m = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*s?\s*$/i.exec(String(text ?? "").replace(",", "."));
    if (!m) return NaN;
    const secs = parseFloat(m[1]);
    if (!(secs >= MIN_DELAY_TICKS / 20) || secs > MAX_DELAY_TICKS / 20) return NaN;
    return clamp(Math.round(secs * 20), MIN_DELAY_TICKS, MAX_DELAY_TICKS);
}

// The auto miner's pace at this level (in hand-mining ticks; minerSeconds adds the slowdown). The
// owner wants ONE speed upgrade and it is the auto miner's - levels never change the regrow time.
export function tickDelay(type, level) {
    const o = genOpts();
    const ticks = Math.round(baseTicks(type) * Math.pow(o.speedFactor, clamp(level, 0, o.maxLevel)));
    return Math.max(MIN_TICKS, ticks);
}

// A hand-mined gen comes straight back - the owner wants no regrow cooldown ("just make it
// automatically respawn"). One tick lets the game finish the break first. baseTicks() is now only
// the auto miner's pace.
export const RESPAWN_TICKS = 1;

export function delayOf(type, rec) {
    return RESPAWN_TICKS;
}

// --- server events (added for server/boosts.js) ---------------------------------------------------
// A "double drops" event makes mine.js hand out one extra copy of each drop. It comes from a source
// server/ registers, so this file never imports server/. The auto miner and drop machines are
// deliberately NOT boosted: their output is worked out lazily from elapsed time (accrue), where a
// factor that is only true right now would pay the boost for hours it was not running.
let eventSource = { doubleDrops: () => false };

export function setGenEventSource(src) {
    eventSource = { doubleDrops: src?.doubleDrops ?? (() => false) };
}

export function genDoubleDrops() {
    try {
        return eventSource.doubleDrops() === true;
    } catch (e) {
        warnThrottled("gens.doubleDrops", e);
        return false;
    }
}

// The respawn time a gen mined right now gets.
export function respawnDelay(type, rec) {
    return delayOf(type, rec);
}

// Seconds between two auto-miner batches at this level (hand-mining speed x the slowdown), and a
// tier's +20% a tier faster (V2 = 1.2x as many batches: every / 1.2).
export function minerSeconds(type, level, tier = 1) {
    return ((tickDelay(type, level) / 20) * genOpts().autoMinerSlowdown) / tierFactor(tier);
}

// A drop-mode machine's (admin opt-in) interval in ticks: its level's pace, a tier's +20% faster.
export function machineTicks(type, level, tier = 1) {
    return Math.max(MIN_TICKS, Math.round(tickDelay(type, level) / tierFactor(tier)));
}

// What one production gives. `amount` is the AVERAGE count of a break and may have a fraction
// (lapis ore 4-9 -> 6.5, redstone ore 4-5 -> 4.5): the auto miner banks exactly that on average,
// carrying the fraction in the record (accrue), so it earns what the gen is priced at.
export function productOf(type) {
    return {
        id: type?.product || type?.block || "minecraft:cobblestone",
        amount: amountOf(type?.productAmount),
    };
}

/** A product amount as stored on a type: at least 1, to 1/100 of an item; nonsense reads as 1. */
export function amountOf(n) {
    const v = Number(n ?? 1);
    return Number.isFinite(v) && v > 1 ? Math.round(v * 100) / 100 : 1;
}

export function productPrice(type) {
    return getPrice(productOf(type).id);
}

// --- the clock ------------------------------------------------------------------------------------

// Wall-clock seconds. Injectable so the accrual tests can jump hours ahead without sleeping.
let wallClock = () => Date.now();

export function setWallClock(fn) {
    wallClock = typeof fn === "function" ? fn : () => Date.now();
}

function ownerOnline(ownerId) {
    if (!ownerId) return undefined;
    for (const p of world.getAllPlayers()) {
        if (p.id === ownerId) return p;
    }
    return undefined;
}

// { k, t } in SECONDS, or undefined when this gen has no usable clock right now (owner-online
// mode with the owner offline - the stored count is simply shown as it was).
function clockFor(rec) {
    if (genOpts().autoMinerOffline) return { k: "w", t: Math.floor(wallClock() / 1000) };
    const owner = ownerOnline(rec?.o);
    if (!owner) return undefined;
    return { k: "p", t: Math.max(0, Math.floor(getStat(owner, "playtime"))) };
}

// Forget when this gen last produced, so the next accrue() starts counting from now. Used when a
// gen is parked in an unloaded plot (it must not be paid for the time it spent in a box) and when
// the auto miner is bought or the gen changes type. The unfinished part of an item goes too (it is
// less than one item, and after a type change it would be the old product's).
export function resetAccrual(rec) {
    if (!rec) return;
    delete rec.u;
    delete rec.k;
    delete rec.f;
}

// The unfinished part of an item a record carries: 0 <= f < 1.
function fractionOf(rec) {
    const f = Number(rec?.f ?? 0);
    return Number.isFinite(f) && f > 0 && f < 1 ? f : 0;
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

/**
 * Bring a gen's storage up to date and return what is in it. Nothing here runs per tick: the
 * elapsed time since the last reading is turned into whole production batches in one step, capped
 * at the gen's capacity, whenever anyone looks at the gen (menu, claim, pick-up, plot save).
 * @param {any} rec  the gen record (mutated in place)
 * @param {string} [key] its posKey, so the shard is marked dirty when something changed
 */
export function accrue(rec, key) {
    const stored = storedOf(rec);
    if (!rec || !minerOn(rec)) return stored; // no miner, or switched off: nothing is produced
    const type = getGenType(rec.t);
    if (!type) return stored;
    const clock = clockFor(rec);
    if (!clock) return stored; // owner offline in owner-online mode: show the last known count

    // First look, or the admin switched the clock: re-stamp and credit nothing.
    if (rec.k !== clock.k || typeof rec.u !== "number") {
        rec.u = clock.t;
        rec.k = clock.k;
        if (key) markDirty(key);
        return stored;
    }
    const cap = capacityOf(rec);
    // Full, or the clock moved backwards (a world clock change): just follow the clock.
    if (stored >= cap || clock.t < rec.u) {
        if (rec.u !== clock.t) {
            rec.u = clock.t;
            if (key) markDirty(key);
        }
        return Math.min(stored, cap);
    }
    const every = minerSeconds(type, levelOf(rec), tierOf(rec)); // seconds per batch
    const batches = Math.floor((clock.t - rec.u) / every);
    if (batches <= 0) return stored;
    // Whole items go into storage; the unfinished part of one (an average of 6.5 a batch) waits in
    // `f` for the next batch. A full storage keeps no fraction.
    const made = batches * productOf(type).amount + fractionOf(rec);
    const whole = Math.floor(made + 1e-9);
    const next = Math.min(cap, stored + whole);
    rec.c = next;
    const rest = Math.round((made - whole) * 1e4) / 1e4;
    if (next < cap && rest > 0) rec.f = rest;
    else delete rec.f;
    // Carry the unfinished part of the current batch over; once full the clock just follows along
    // so an offline week does not bank more than one storage worth.
    rec.u = next >= cap ? clock.t : round2(rec.u + batches * every);
    if (key) markDirty(key);
    return next;
}

// Take items out of storage after they have actually been paid for.
export function takeStored(rec, count, key) {
    const have = storedOf(rec);
    const taken = clamp(Math.floor(count), 0, have);
    if (taken <= 0) return 0;
    if (have - taken <= 0) delete rec.c;
    else rec.c = have - taken;
    if (key) markDirty(key);
    return taken;
}

// --- admin preview ---------------------------------------------------------------------------------

// The whole price ladder of one type as text, so an admin editing the numbers can see what they
// just did to the economy.
export function ladderText(typeId) {
    const type = getGenType(typeId);
    if (!type) return "";
    const o = genOpts();
    const levels = [];
    for (let n = 0; n < o.maxLevel; n++) levels.push(`L${n + 1} ${fmtMoney(levelCost(type, n))}`);
    const slots = [];
    for (let n = 0; n < o.maxStorageLevel; n++) {
        slots.push(`L${n + 1} ${fmtMoney(storageCost(type, n))} §7(${commas(o.storageBase * Math.pow(2, n + 1))})`);
    }
    const tiers = [];
    for (let n = 1; n < o.maxTier; n++) tiers.push(`V${n + 1} ${fmtMoney(tierCost(type, n))}`);
    const price = productPrice(type);
    return [
        `§f${type.name} §7(egg ${fmtMoney(type.price)}, each ${price > 0 ? fmtMoney(price) : "§cunsellable§7"})`,
        `§7Level: §f${levels.join(" §7· §f") || "§7none"}`,
        `§7Storage: §f${slots.join(" §7· §f") || "§7none"}`,
        `§7Evolve (at L${o.maxLevel}): §f${tiers.join(" §7· §f") || "§7off"}`,
        `§7Auto Miner §f${fmtMoney(autoMinerCost(type))}§7, 1 every ${minerSeconds(type, 0).toFixed(1)}s at L0 » ${minerSeconds(type, o.maxLevel).toFixed(1)}s at L${o.maxLevel}`,
        `§7Auto Miner fills L0 storage in §f${duration(minerSeconds(type, 0) * (o.storageBase / productOf(type).amount))}`,
        `§7Full storage at L0: §f${commas(o.storageBase)} ${prettyId(productOf(type).id)}§7 = §f${fmtMoney(o.storageBase * price)}`,
    ].join("\n");
}
