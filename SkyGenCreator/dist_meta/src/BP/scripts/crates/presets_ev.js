// crates/presets_ev.js - what each preset crate is worth per key (expected value), from this pack's own
// prices. Pure: the only import is the gen roster data (no world access), so tests and tools can run it.
// presets_data.js has the table and the reasoning; scenario.crates_presets checks the numbers.
import { USG_GEN_TYPES } from "../gens/defaults_usg.js";
import { PRESET_CRATES } from "./presets_data.js";

/** Class dust in money: a boss gate challenge costs $42-50 per dust of the boss's pool (gate price /
 *  bosses/data.js pool: Demon King $500/12 ... Colossus $2,500/50) - the only money-to-dust route. */
export const DUST_VALUE = 50;

// One item's worth = eco/shop.js DEFAULT_SHOP price / amount (the test re-checks every shop number).
// Summon items: their boss gate's default challenge price (bosses/gates_data.js GATES).
export const ITEM_VALUE = {
    "minecraft:cooked_beef": 80 / 16,
    "minecraft:experience_bottle": 1000 / 16,
    "minecraft:golden_apple": 5000 / 4,
    "minecraft:iron_chestplate": 6000,
    "minecraft:diamond_chestplate": 40000,
    "minecraft:diamond_sword": 9000,
    "minecraft:enchanting_table": 2500,
    "sg:summon_wraith": 2000,
    "sg:summon_colossus": 2500,
};
/** Enchanted gear: the matching eco/shop.js ENCHANTED_TOOLS entry (same item, same enchantments). */
export const ENCHANTED_VALUE = {
    "minecraft:iron_pickaxe|efficiency:2,unbreaking:2": 6000,
    "minecraft:diamond_pickaxe|efficiency:3,unbreaking:2": 30000,
    "minecraft:diamond_pickaxe|efficiency:5,unbreaking:3": 120000,
    "minecraft:diamond_pickaxe|efficiency:5,fortune:3,unbreaking:3": 400000,
    "minecraft:netherite_pickaxe|efficiency:5,mending:1,unbreaking:3": 900000,
    "minecraft:diamond_axe|efficiency:5,unbreaking:3": 90000,
    "minecraft:diamond_sword|sharpness:5,unbreaking:3": 120000,
};
/** Perk Shop pass price per hour (perkshop/catalog.js passes). */
export const PASS_VALUE_PER_HOUR = { haste: 25000, autosell: 50000, keepinv: 250000 / 24 };

/** "minecraft:diamond_pickaxe|efficiency:5,unbreaking:3" - an item and its enchantments, sorted. */
export function enchantKey(item) {
    const list = (item?.enchants ?? []).map((e) => `${String(e.id).replace(/^minecraft:/, "")}:${e.level}`).sort();
    return `${item?.typeId}|${list.join(",")}`;
}

const DEFAULT_GEN_PRICE = (id) => USG_GEN_TYPES.find((g) => g.id === id)?.price ?? NaN;

/**
 * Money value of one reward. `keyValue(crateId)` prices a key; `genPrice(id)` an egg. NaN = unknown
 * (the test fails on it, so every preset reward must be priced here).
 */
export function rewardValue(r, keyValue, genPrice = DEFAULT_GEN_PRICE) {
    const n = Math.max(1, Math.floor(Number(r?.amount ?? r?.item?.amount ?? 1)));
    switch (r?.type) {
        case "money":
            return Number(r.amount);
        case "egg":
            return genPrice(r.gen) * n;
        case "key":
            return keyValue(r.crate) * n;
        case "classdust":
            return DUST_VALUE * n;
        case "perk":
            return (PASS_VALUE_PER_HOUR[r.perk] ?? NaN) * Math.max(1, Math.floor(Number(r.hours) || 0));
        case "item": {
            const it = r.item ?? {};
            if (it.enchants?.length) return ENCHANTED_VALUE[enchantKey(it)] ?? NaN;
            return (ITEM_VALUE[it.typeId] ?? NaN) * Math.max(1, Math.floor(Number(it.amount) || 1));
        }
        default:
            return NaN;
    }
}

/** Expected value of one opening: sum of value x chance. */
export function crateEV(crate, keyValue, genPrice) {
    const total = crate.rewards.reduce((s, r) => s + Math.max(0, r.weight ?? 1), 0);
    if (!(total > 0)) return 0;
    return crate.rewards.reduce((s, r) => s + (rewardValue(r, keyValue, genPrice) * Math.max(0, r.weight ?? 1)) / total, 0);
}

/**
 * EV of every crate in `crates` (default: the presets). Keys only point up the ladder, so a key's value
 * is the EV of its crate, computed first (recursion with a guard: a loop would be NaN, which fails the test).
 * Returns { id: ev }.
 */
export function evTable(crates = PRESET_CRATES, genPrice) {
    const byId = new Map(crates.map((c) => [c.id, c]));
    const memo = new Map();
    const busy = new Set();
    const ev = (id) => {
        if (memo.has(id)) return memo.get(id);
        const c = byId.get(id);
        if (!c || busy.has(id)) return NaN;
        busy.add(id);
        const v = crateEV(c, ev, genPrice);
        busy.delete(id);
        memo.set(id, v);
        return v;
    };
    return Object.fromEntries(crates.map((c) => [c.id, ev(c.id)]));
}

/** Rows for a report: [{ id, name, keyPrice, ev, ratio }]. */
export function presetTable(genPrice) {
    const evs = evTable(PRESET_CRATES, genPrice);
    return PRESET_CRATES.map((c) => ({
        id: c.id,
        name: c.name,
        keyPrice: c.keyPrice,
        ev: Math.round(evs[c.id]),
        ratio: c.keyPrice > 0 ? Math.round((c.keyPrice / evs[c.id]) * 100) / 100 : 0,
    }));
}
