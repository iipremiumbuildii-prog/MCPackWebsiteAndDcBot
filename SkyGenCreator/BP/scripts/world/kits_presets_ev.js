// world/kits_presets_ev.js - what each preset kit's contents are worth, from this pack's own prices.
// Pure: it imports only data and the crate presets' value tables (no world access), so tests and tools
// can run it. kits_presets_data.js has the table and the reasoning; scenario.kits_presets checks it.
import { ENCHANTED_VALUE, ITEM_VALUE, enchantKey } from "../crates/presets_ev.js";
import { USG_GEN_TYPES } from "../gens/defaults_usg.js";
import { PRESET_KITS } from "./kits_presets_data.js";

const E = (id, level) => ({ id: `minecraft:${id}`, level });
const shopTool = (material, price) => ({
    [`minecraft:${material}_pickaxe`]: price,
    [`minecraft:${material}_axe`]: price,
    [`minecraft:${material}_sword`]: price,
    [`minecraft:${material}_shovel`]: price / 2,
    [`minecraft:${material}_hoe`]: price / 2,
});

// One item's worth = eco/shop.js DEFAULT_SHOP price / amount (the test re-checks every number against
// the shop). The crate presets' table (crates/presets_ev.js) comes first: its food, XP, armour and the
// boss summons (their gate's challenge price) are the same items.
export const KIT_ITEM_VALUE = {
    ...ITEM_VALUE,
    ...shopTool("wooden", 40),
    ...shopTool("stone", 120),
    ...shopTool("iron", 1200),
    ...shopTool("diamond", 9000),
    "minecraft:bow": 1500,
    "minecraft:arrow": 640 / 64,
    "minecraft:bread": 40 / 16,
    "minecraft:oak_planks": 60 / 64,
    "minecraft:glass": 120 / 64,
    "minecraft:scaffolding": 80 / 64,
    "minecraft:sand": 40 / 64,
    "minecraft:dirt": 30 / 64,
    "minecraft:iron_helmet": 3000,
    "minecraft:iron_leggings": 5000,
    "minecraft:iron_boots": 2500,
};

/** Enchanted gear: the matching eco/shop.js ENCHANTED_TOOLS entry (same item, same enchantments). */
export const KIT_ENCHANTED_VALUE = {
    ...ENCHANTED_VALUE,
    [enchantKey({ typeId: "minecraft:diamond_shovel", enchants: [E("efficiency", 5), E("unbreaking", 3)] })]: 60000,
};

// The Starter kit's leather armour is sold nowhere: it is the built-in starter kit's own (kit_rules.js),
// handed out free by the Kit Box with Curse of Vanishing, so it is worth nothing in money.
export const STARTER_ONLY_VALUE = {
    "minecraft:leather_helmet": 0,
    "minecraft:leather_chestplate": 0,
    "minecraft:leather_leggings": 0,
    "minecraft:leather_boots": 0,
};

const DEFAULT_GEN_PRICE = (id) => USG_GEN_TYPES.find((g) => g.id === id)?.price ?? NaN;

/**
 * Money value of one kit entry ({ typeId, amount, enchants? } or { egg, amount }). `genPrice(id)`
 * prices an egg. NaN = unknown (the test fails on it, so every preset entry must be priced here).
 */
export function entryValue(entry, genPrice = DEFAULT_GEN_PRICE, starter = false) {
    const n = Math.max(1, Math.floor(Number(entry?.amount) || 1));
    if (entry?.egg) return genPrice(entry.egg) * n;
    if (entry?.enchants?.length) return (KIT_ENCHANTED_VALUE[enchantKey(entry)] ?? NaN) * n;
    const unit = KIT_ITEM_VALUE[entry?.typeId] ?? (starter ? STARTER_ONLY_VALUE[entry?.typeId] : undefined);
    return (unit ?? NaN) * n;
}

/** Every entry of a kit: its items, then its armour. */
export function kitEntries(kit) {
    return [...(kit?.items ?? []), ...Object.values(kit?.armor ?? {})];
}

/** What a kit's contents cost to buy one by one. */
export function kitValue(kit, genPrice) {
    const starter = kit?.id === "starter";
    return kitEntries(kit).reduce((s, e) => s + entryValue(e, genPrice, starter), 0);
}

/** Rows for a report: [{ id, name, cost, value, ratio, cooldown, about }], cheapest first (the data order). */
export function kitTable(genPrice) {
    return PRESET_KITS.map((k) => {
        const value = kitValue(k, genPrice);
        return {
            id: k.id,
            name: k.name,
            cost: k.cost,
            value: Math.round(value),
            ratio: k.cost > 0 ? Math.round((k.cost / value) * 100) / 100 : 0,
            cooldown: k.cooldown,
            about: k.about,
        };
    });
}
