// perkshop/catalog.js - what the Perk Shop sells, and what the admin changed about selling it.
//
// The perk LIST is code: every perk needs code behind it, so an admin cannot invent a new one. How a
// perk is SOLD is data: on/off, the price of each level, how many levels are for sale, timed passes
// and which ranks may buy it. Those are stored as overrides on top of the defaults below, so a
// default added in a later version reaches old worlds by itself.
//
// Default prices are pitched against the gen egg ladder (gens/defaults.js: cobble $100 ... diamond
// $300k ... netherite $12M) and the rank ladder (eco/ranks.js: $5k / $50k / $500k / $5M / $50M).
import { Store } from "../core/db.js";
import { MAX_MONEY, roundMoney } from "../core/money.js";

export const MAX_PASS_HOURS = 720; // 30 days: the longest one pass, or a stack of them, may run
const ROMAN = ["0", "I", "II", "III", "IV", "V"];

export function roman(n) {
    return ROMAN[n] ?? String(n);
}

// Sell Boost factor per level (index = level). Multiplied into eco/sell.js sellMultiplier().
export const SELL_BOOST = [1, 1.1, 1.25, 1.5];
// Double Drops chance per mined gen block (index = level).
export const DOUBLE_CHANCE = [0, 0.1, 0.2, 0.3];
// Magnet radius in blocks (index = level).
export const MAGNET_RADIUS = [0, 4, 8];

// { id, name, icon, max, prices[level-1], passes[{hours, price, level}], about, levels[level-1],
//   effect?: vanilla effect id (amplifier = level - 1) }
export const PERKS = [
    {
        id: "unbreakable",
        name: "Unbreakable Tools",
        icon: "textures/items/diamond_pickaxe",
        max: 2,
        // I ~ a Gold gen egg ($18k): a mid-game comfort. II adds armour, which also matters in PvP.
        prices: [25000, 150000],
        passes: [],
        about: "Your gear never wears out.",
        levels: [
            "The tool in your hand is repaired every time you use it.",
            "Your armour and shield are repaired too.",
        ],
    },
    {
        id: "autosell",
        name: "Auto-Sell",
        icon: "textures/items/emerald",
        max: 1,
        // A late-game sink (= an Emerald gen egg): it pays nothing extra, it saves inventory trips.
        prices: [750000],
        passes: [{ hours: 1, price: 50000, level: 1 }],
        about: "Gen drops you mine by hand are sold the moment you mine them, at your full sell multiplier. Drops that cannot be sold still go to your inventory.",
        levels: ["Sells your gen drops as you mine them."],
    },
    {
        id: "sellboost",
        name: "Sell Boost",
        icon: "textures/items/gold_ingot",
        max: 3,
        // Mirrors the rank ladder: each step costs what the matching rank-up costs and gives a
        // similar gain (Driller $50k = +14%, Tycoon $500k = +20%, Mogul $5M = +23%).
        prices: [50000, 500000, 5000000],
        passes: [],
        about: "Everything you sell pays more. Stacks with your rank, boosters, prestige and events.",
        levels: ["+10% on every sale.", "+25% on every sale.", "+50% on every sale."],
    },
    {
        id: "haste",
        name: "Haste",
        icon: "textures/ui/haste_effect",
        max: 3,
        effect: "haste",
        // The most useful perk for gens: III ~ a Diamond gen egg.
        prices: [12000, 75000, 400000],
        passes: [{ hours: 1, price: 25000, level: 3 }],
        about: "Mine and dig faster.",
        levels: ["Haste I - about 20% faster mining.", "Haste II - about 40% faster.", "Haste III - about 60% faster."],
    },
    {
        id: "speed",
        name: "Speed",
        icon: "textures/ui/speed_effect",
        max: 2,
        effect: "speed",
        prices: [5000, 40000],
        passes: [],
        about: "Walk and run faster.",
        levels: ["Speed I - 20% faster.", "Speed II - 40% faster."],
    },
    {
        id: "nightvision",
        name: "Night Vision",
        icon: "textures/ui/night_vision_effect",
        max: 1,
        effect: "night_vision",
        prices: [3000],
        passes: [],
        about: "See in the dark.",
        levels: ["Permanent night vision."],
    },
    {
        id: "jump",
        name: "Jump Boost",
        icon: "textures/ui/jump_boost_effect",
        max: 2,
        effect: "jump_boost",
        prices: [4000, 25000],
        passes: [],
        about: "Jump higher.",
        levels: ["Jump Boost I.", "Jump Boost II."],
    },
    {
        id: "fireres",
        name: "Fire Resistance",
        icon: "textures/ui/fire_resistance_effect",
        max: 1,
        effect: "fire_resistance",
        // Priced up because it also decides fights (lava, fire aspect, flame bows).
        prices: [50000],
        passes: [],
        about: "Fire and lava do not hurt you.",
        levels: ["Permanent fire resistance."],
    },
    {
        id: "waterbreath",
        name: "Water Breathing",
        icon: "textures/ui/water_breathing_effect",
        max: 1,
        effect: "water_breathing",
        prices: [5000],
        passes: [],
        about: "Breathe under water.",
        levels: ["Permanent water breathing."],
    },
    {
        id: "magnet",
        name: "Magnet",
        icon: "textures/items/compass_item",
        max: 2,
        prices: [30000, 150000],
        passes: [],
        about: "Items on the ground fly to you. Only items lying where you are allowed to build, never during a duel, and only once they are a second old - switch it off to drop something for a friend.",
        levels: ["Pulls items within 4 blocks.", "Pulls items within 8 blocks."],
    },
    {
        id: "doubledrops",
        name: "Double Drops",
        icon: "textures/items/diamond",
        max: 3,
        // +10/20/30% of hand-mined gen income on average. Cheaper per % than Sell Boost because it
        // only works on gens you mine by hand.
        prices: [50000, 400000, 3000000],
        passes: [],
        about: "A chance that a gen block you mine by hand drops everything twice.",
        levels: ["10% chance per gen block.", "20% chance per gen block.", "30% chance per gen block."],
    },
    {
        id: "autosmelt",
        name: "Auto-Smelt",
        icon: "textures/blocks/furnace_front_on",
        max: 1,
        // Raw metal -> ingot is worth ~1.5x at the default prices, but only on the Copper, Iron and
        // Gold tiers - so a mid-game price (just above a Lapis gen egg).
        prices: [150000],
        passes: [],
        about: "Gen drops you mine by hand come out smelted: raw iron, gold and copper become ingots, cobblestone becomes stone, sand becomes glass, logs become charcoal. Never turns a drop into something that sells for less. Still sellable.",
        levels: ["Smelts your gen drops as you mine them."],
    },
    {
        id: "keepinv",
        name: "Keep Inventory",
        icon: "textures/items/iron_chestplate",
        max: 1,
        // Permanent is late game (between a Quartz and an Obsidian egg); passes let anyone rent it.
        prices: [2500000],
        passes: [
            { hours: 1, price: 25000, level: 1 },
            { hours: 24, price: 250000, level: 1 },
        ],
        about: "When you die, everything you dropped comes back to you when you respawn. Does not apply in duels (they already give your gear back) or to the combat-log drop.",
        levels: ["Keep your items when you die."],
    },
];

const byId = new Map(PERKS.map((p) => [p.id, p]));

export function perkDef(id) {
    return byId.get(id);
}

export function perkIds() {
    return PERKS.map((p) => p.id);
}

// --- admin overrides ------------------------------------------------------------------------------
// { [perkId]: { enabled?, maxLevel?, prices?: number[], passes?: [{hours, price, level}], ranks?: string[] } }
const store = new Store("perkshop_cfg", () => ({}));
const memo = new Map(); // perkId -> merged config; cleared on every change (read on every mined block)

function intIn(v, lo, hi, fallback) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
}

function cleanPrice(v, fallback) {
    const n = roundMoney(Number(v)); // cents allowed
    return Number.isFinite(n) && n >= 0 && n <= MAX_MONEY ? n : fallback;
}

export function cleanPass(def, p) {
    if (!p || typeof p !== "object") return undefined;
    const hours = intIn(p.hours, 1, MAX_PASS_HOURS, undefined);
    const price = cleanPrice(p.price, undefined);
    const level = intIn(p.level ?? 1, 1, def.max, undefined);
    if (hours === undefined || price === undefined || level === undefined) return undefined;
    return { hours, price, level };
}

// The merged, sanitised settings of one perk. A hand-edited or corrupt override can never produce a
// NaN price or a level the code does not implement.
export function perkCfg(id) {
    const cached = memo.get(id);
    if (cached) return cached;
    const def = perkDef(id);
    if (!def) return undefined;
    const o = store.data[id] ?? {};
    const passes = Array.isArray(o.passes) ? o.passes : def.passes;
    const cfg = {
        id,
        enabled: o.enabled !== false,
        maxLevel: intIn(o.maxLevel, 1, def.max, def.max),
        prices: def.prices.map((p, i) => cleanPrice(Array.isArray(o.prices) ? o.prices[i] : undefined, p)),
        passes: passes.map((p) => cleanPass(def, p)).filter(Boolean),
        ranks: Array.isArray(o.ranks) ? o.ranks.filter((r) => typeof r === "string") : [],
    };
    memo.set(id, cfg);
    return cfg;
}

export function setPerkCfg(id, patch) {
    if (!perkDef(id)) return false;
    store.data[id] = { ...(store.data[id] ?? {}), ...patch };
    store.save();
    memo.delete(id);
    return true;
}

export function resetPerkCfg(id) {
    delete store.data[id];
    store.save();
    memo.delete(id);
}

export function levelPrice(cfg, level) {
    return cfg.prices[level - 1];
}

// What the whole ladder costs, for the admin price table.
export function ladderTotal(cfg) {
    return cfg.prices.slice(0, cfg.maxLevel).reduce((s, p) => s + p, 0);
}
