// gens/genloot.js - what a gen BLOCK drops. A gen block (sg:genblock_<gen id>, made by
// tools/make_genblocks.mjs; registry.js placedBlockOf) has an empty loot table, so the game drops
// nothing when one breaks. The drop is worked out here instead, by vanilla's rules for the gen type's
// block (gens/drops.js, generated with the roster): nothing without the right tool, the block itself
// with Silk Touch when vanilla does that, else `item` x min..max with Fortune on top. Pure item work -
// nothing here touches the world, so gens/drops_give.js decides where the stacks go.
import { ItemStack, ItemTypes } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { withNamespace } from "../core/util.js";
import { GEN_DROPS } from "./drops.js";
import { GEN_BLOCKS } from "./genblocks.js";
import { getGenType } from "./registry.js";

export const GEN_BLOCK_PREFIX = "sg:genblock_";
// An admin can give a custom type any product amount; a break never makes more than a full inventory.
const MAX_ITEMS = 64 * 36;
const MAX_ENCHANT_LEVEL = 10;

let rules = GEN_DROPS;
let random = Math.random;
let typeOfBlock; // gen block id -> gen type id

/** Tests seed the rolls so a count range can be asserted. */
export function setLootRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

/** Tests may swap in their own rule table; no argument puts gens/drops.js back. */
export function setDropRules(table) {
    rules = table && typeof table === "object" ? table : GEN_DROPS;
}

export function isGenBlockId(id) {
    return typeof id === "string" && id.startsWith(GEN_BLOCK_PREFIX);
}

/**
 * The vanilla block a gen block stands for (the block of the gen type it belongs to - GEN_BLOCKS is
 * keyed by gen type id), e.g. the coal gen's block -> "minecraft:coal_ore". Any other id, or a gen
 * block this pack does not list, comes back as it is.
 */
export function vanillaBlockOf(id) {
    if (!isGenBlockId(id)) return id;
    typeOfBlock ??= new Map(Object.entries(GEN_BLOCKS).map(([typeId, gen]) => [gen, typeId]));
    const typeId = typeOfBlock.get(id);
    return (typeId && getGenType(typeId)?.block) || id;
}

function same(a, b) {
    return !a || (!!b && withNamespace(a) === withNamespace(b));
}

/**
 * The drop rule for a gen type: its own entry in gens/drops.js (keyed by type id) while that entry
 * still fits the type - the same block and the same product (an admin can edit either in game) - else
 * the type's own product x productAmount, which is also what an admin-made gen gets. A gen always
 * breaks into its own product. -> { item, min, max, fortune?, cap?, silk? }
 */
export function dropRuleOf(type) {
    const own = rules?.[type?.id];
    if (own && same(own.block, type.block) && same(own.item, type.product)) return own;
    // productAmount is an average and may be x.5 (lapis 6.5): the rolls floor..ceil keep that average
    const amount = Math.max(1, Number(type?.productAmount) || 1);
    return { item: type?.product, min: Math.floor(amount), max: Math.ceil(amount) };
}

/** The level of an enchantment on the tool (0 = none). An enchanted book is not a tool. */
export function enchantLevel(stack, id) {
    if (!stack || stack.typeId === "minecraft:enchanted_book") return 0;
    try {
        const level = Math.floor(stack.getComponent("minecraft:enchantable")?.getEnchantment(id)?.level ?? 0);
        return Number.isFinite(level) ? Math.max(0, Math.min(MAX_ENCHANT_LEVEL, level)) : 0;
    } catch {
        return 0; // no enchantments readable: treat it as a plain tool
    }
}

// A uniform whole number lo..hi (both included).
function between(lo, hi) {
    const a = Math.max(0, Math.floor(Number(lo) || 0));
    const b = Math.max(a, Math.floor(Number(hi) || 0));
    return Math.min(b, a + Math.floor(random() * (b - a + 1)));
}

/**
 * Vanilla's ore Fortune: with level L the drop is x1 with a 2/(L+2) chance, else x2..x(L+1), each
 * of those with a 1/(L+2) chance.
 */
export function oreMultiplier(level) {
    return Math.max(0, between(0, level + 1) - 1) + 1;
}

/** `count` of an item as ItemStacks the game accepts: split at the item's own max stack size. */
export function stacksOf(itemId, count) {
    const out = [];
    let left = Math.min(MAX_ITEMS, Math.floor(Number(count) || 0));
    if (!itemId || left <= 0) return out;
    let per;
    try {
        if (!ItemTypes.get(itemId)) throw new Error(`${itemId} is not an item in this game`);
        per = Math.max(1, new ItemStack(itemId, 1).maxAmount);
    } catch (e) {
        warnThrottled("gens.loot.item", e); // not an item in this game: nothing can be made
        return out;
    }
    while (left > 0) {
        const n = Math.min(per, left);
        try {
            out.push(new ItemStack(itemId, n));
        } catch (e) {
            warnThrottled("gens.loot.item", e);
            break;
        }
        left -= n;
    }
    return out;
}

/**
 * What breaking a gen block of `type` with `tool` drops, as fresh ItemStacks. `harvested` = the tool
 * suits the block (gens/tools.js canHarvest); without that vanilla drops nothing, Silk Touch or not.
 */
export function rollDrops(type, tool, harvested) {
    if (!type || !harvested) return [];
    const rule = dropRuleOf(type);
    if (rule.silk === "self" && enchantLevel(tool, "minecraft:silk_touch") > 0) return stacksOf(type.block, 1);
    if (!rule.item) return []; // glass, ice...: only Silk Touch gets anything
    let count = between(rule.min, rule.max);
    const fortune = enchantLevel(tool, "minecraft:fortune");
    if (rule.fortune === "ore" && fortune > 0) count *= oreMultiplier(fortune);
    if (rule.fortune === "add") {
        if (fortune > 0) count += between(0, fortune);
        if (rule.cap > 0) count = Math.min(count, rule.cap);
    }
    return stacksOf(rule.item, count);
}
