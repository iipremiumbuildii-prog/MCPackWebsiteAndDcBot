// core/genitem.js - items that came out of a generator carry one lore line, and that line is what
// makes them sellable - at the price of what THAT gen produces, whatever the item became since
// (eco/sell.js priceIdOf). gens writes it, eco reads it. Players cannot edit lore in survival.
//
// A gen evolved to a higher TIER (V2..V5, gens/levels.js tierOf) says so at the end of the line -
// "From: Coal Ore Generator V2" - and its items sell for TIER_BONUS more per tier (eco/sell.js).
// Items of different tiers therefore do not stack; that is fine, they are worth different money.
export const GEN_LORE_PREFIX = "§r§7§oFrom: §f§o";
const GEN_LORE_SUFFIX = " Generator";
// ItemStack.setLore: at most 50 characters a line, or it throws.
const LORE_MAX = 50;

// --- tiers -------------------------------------------------------------------------------------------
/** The highest tier a record, an egg or a lore line can carry (the admin's max is at most this). */
export const TIER_MAX = 9;
/** What each tier above V1 adds: +20% sell price of its drops and +20% Auto Miner speed (V5 = +80%). */
export const TIER_BONUS = 0.2;

/** A tier as stored anywhere, sanitised: a whole number 1..TIER_MAX; missing or nonsense = 1. */
export function cleanTier(n) {
    const t = Math.floor(Number(n));
    return Number.isFinite(t) && t > 1 ? Math.min(TIER_MAX, t) : 1;
}

/** 1 at V1, 1.2 at V2 ... 1.8 at V5: the sell AND miner-speed multiplier of a tier. */
export function tierFactor(tier) {
    return Math.round((1 + TIER_BONUS * (cleanTier(tier) - 1)) * 100) / 100;
}

/** " V2" for a tier above 1, "" for V1 - what every gen name gets appended. */
export function tierSuffix(tier) {
    const t = cleanTier(tier);
    return t > 1 ? ` V${t}` : "";
}

/** "Coal Ore Generator V2" / "Coal Ore Generator": how a gen is named everywhere. */
export function genTitle(typeName, tier = 1) {
    return `${typeName}${GEN_LORE_SUFFIX}${tierSuffix(tier)}`;
}

// --- the lore line -------------------------------------------------------------------------------------

export function genLore(typeName, tier = 1) {
    const line = `${GEN_LORE_PREFIX}${genTitle(typeName, tier)}`;
    if (line.length <= LORE_MAX || cleanTier(tier) === 1) return line;
    // A name at the 24-character limit (gens/blockrules.js NAME_MAX) has no room for " V2" after
    // " Generator": the word goes, the tier stays ("From: <name> V2" - parseTag reads both forms).
    return `${GEN_LORE_PREFIX}${typeName}${tierSuffix(tier)}`;
}

export function isGenItem(itemStack) {
    if (!itemStack) return false;
    try {
        return itemStack.getLore().some((line) => line.startsWith(GEN_LORE_PREFIX));
    } catch {
        return false;
    }
}

export function tagGenItem(itemStack, typeName, tier = 1) {
    itemStack.setLore([genLore(typeName, tier)]);
    return itemStack;
}

const TIER_TAIL = / V([2-9])$/;

// "Coal Ore Generator V2" -> { name: "Coal Ore", tier: 2 }; "Coal Ore Generator" -> tier 1. The tier is
// only ever the LAST word, after " Generator" (or in its place, for a long name), so a gen an admin
// named "Coal V2" still reads as "Coal V2" at V1.
function parseTag(text) {
    let name = text;
    let tier = 1;
    const m = TIER_TAIL.exec(name);
    if (m) {
        tier = cleanTier(m[1]);
        name = name.slice(0, -m[0].length);
    }
    if (name.endsWith(GEN_LORE_SUFFIX)) name = name.slice(0, -GEN_LORE_SUFFIX.length);
    return { name, tier };
}

function tagOf(itemStack) {
    if (!itemStack) return undefined;
    try {
        const line = itemStack.getLore().find((l) => l.startsWith(GEN_LORE_PREFIX));
        return line ? parseTag(line.slice(GEN_LORE_PREFIX.length)) : undefined;
    } catch {
        return undefined;
    }
}

/** The gen name an item's tag carries ("Coal Ore" from "From: Coal Ore Generator V2"), or undefined. */
export function genNameOf(itemStack) {
    return tagOf(itemStack)?.name;
}

/** The tier of the gen an item came from: 2 for "From: Coal Ore Generator V2", 1 for V1 or no tag. */
export function genTierOf(itemStack) {
    return tagOf(itemStack)?.tier ?? 1;
}

// How a gen name becomes the item id that gen produces. gens/ registers it (this file and eco/, which
// prices a tagged item by it, never import gens/).
/** @type {(name: string) => string | undefined} */
let productOfName = () => undefined;

export function setGenProductResolver(fn) {
    if (typeof fn === "function") productOfName = fn;
}

/** The item id the gen named in this item's tag produces; undefined without a tag or for a gen that is gone. */
export function taggedProductOf(itemStack) {
    const name = genNameOf(itemStack);
    if (!name) return undefined;
    try {
        return productOfName(name) || undefined;
    } catch {
        return undefined;
    }
}
