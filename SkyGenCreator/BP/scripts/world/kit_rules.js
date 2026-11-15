// world/kit_rules.js - what the Starter Kit is made of: the owner's rules for its items, the
// categories the Kit Box menu sorts them into, and the built-in kit a world without one uses.
// Pure item logic (no world access): kits.js applies the rules to the saved starter kit (the one
// new players get on their first join), kitbox.js to every item the Kit Box hands out.
//
// The rules (the owner's words: "each tool should be wooden efficiency and unbreaking 1 ... make
// sure everything in the starter kit has curse of vanishing"):
//   - every pickaxe, axe, shovel and hoe is WOODEN, and every sword and spear too (whatever
//     material the admin captured);
//   - Tools get Efficiency I + Unbreaking I (each where the item can take it - shears can take both,
//     a fishing rod only Unbreaking); Weapons get Unbreaking I (a sword cannot take Efficiency);
//   - EVERY item that can hold an enchantment gets Curse of Vanishing: tools, weapons, armour, bows,
//     shields, elytra... Items that cannot hold one at all - food, blocks, arrows, most misc items -
//     simply cannot;
//   - EVERY starter item, enchantable or not, carries the KIT_TAG lore line. It is what marks an item
//     as Starter Kit gear for the rest of the pack (the owner: "if they drop it, its gone" - the
//     vanish module reads it). Kit bread therefore does not stack with other bread; that is the point.
// Levels are set, not added: a diamond pickaxe with Efficiency V becomes a wooden one with
// Efficiency I. Any other enchantment the admin put on an item (Fortune, Mending...) stays.
import { BlockTypes, EnchantmentTypes } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";

/** The kit new players get on their first join (kits.js) and the Kit Box shows (kitbox.js). */
export const STARTER = "starter";

/**
 * The lore line every Starter Kit item carries - a whole line, exactly this text, never edited.
 * Other modules test for it with isKitItem() (any line, not only the last one: see withKitTag).
 */
export const KIT_TAG = "§8Starter Kit";

/** Bumped when the rules change, so an older world's saved starter kit is brought up to them again. */
export const KIT_RULES_VERSION = 2;

// ItemStack.setLore: at most 20 lines (of at most 50 characters).
const LORE_MAX_LINES = 20;
// Gen eggs ("§8#<id>", "§8+..."), crate keys ("§8#key:<id>") keep their hidden line LAST and are
// read from the end, so the kit line goes above any such tail.
const HIDDEN_TAIL = /^§8[#+]/;

/** `lore` with exactly one KIT_TAG line: above any hidden tail, else last. Never over the line limit. */
export function withKitTag(lore) {
    const out = (Array.isArray(lore) ? lore : []).filter((l) => l !== KIT_TAG);
    let at = out.length;
    while (at > 0 && HIDDEN_TAIL.test(String(out[at - 1]))) at--;
    out.splice(at, 0, KIT_TAG);
    // A full lore list gives up the readable line just above the tag (never a hidden one).
    while (out.length > LORE_MAX_LINES && at > 0) out.splice(--at, 1);
    return out.slice(0, LORE_MAX_LINES);
}

/** Is this stack Starter Kit gear (it carries the KIT_TAG line)? Never throws. */
export function isKitItem(stack) {
    try {
        return !!stack && stack.getLore().includes(KIT_TAG);
    } catch {
        return false; // a stack from a slot that just went away
    }
}

const MATERIAL = "(?:wooden|stone|copper|iron|golden|diamond|netherite)";
const TOOL_RE = new RegExp(`^minecraft:${MATERIAL}_(pickaxe|axe|shovel|hoe)$`);
const WEAPON_RE = new RegExp(`^minecraft:${MATERIAL}_(sword|spear)$`);
const OTHER_TOOLS =
    /^minecraft:(?:shears|flint_and_steel|fishing_rod|brush|carrot_on_a_stick|warped_fungus_on_a_stick|compass|recovery_compass|clock|spyglass|lead|bucket|[a-z_]+_bucket)$/;
const OTHER_WEAPONS = /^minecraft:(?:bow|crossbow|trident|mace|arrow|tipped_arrow|spectral_arrow)$/;
const ARMOR_RE = /^minecraft:(?:[a-z_]+_(?:helmet|chestplate|leggings|boots)|elytra|shield|wolf_armor)$/;
const FOOD_RE =
    /^minecraft:(?:apple|golden_apple|enchanted_golden_apple|bread|cookie|cake|pumpkin_pie|melon_slice|carrot|golden_carrot|potato|baked_potato|beetroot|beetroot_soup|mushroom_stew|rabbit_stew|suspicious_stew|sweet_berries|glow_berries|dried_kelp|honey_bottle|chorus_fruit|(?:cooked_)?(?:beef|porkchop|chicken|mutton|rabbit|cod|salmon)|tropical_fish|pufferfish|rotten_flesh|spider_eye|poisonous_potato)$/;

// Menu order. Only the categories the kit has items in are shown.
export const CATEGORIES = [
    { id: "tools", name: "Tools", icon: "textures/items/wood_pickaxe" },
    { id: "weapons", name: "Weapons", icon: "textures/items/wood_sword" },
    { id: "armor", name: "Armor", icon: "textures/items/leather_chestplate" },
    { id: "food", name: "Food", icon: "textures/items/bread" },
    { id: "blocks", name: "Blocks", icon: "textures/blocks/planks_oak" },
    { id: "misc", name: "Misc", icon: "textures/blocks/chest_front" },
];

// Button icons for the items a starter kit usually holds. Written out in full (never built from the
// id) so harness/tests/scenario.icons.test.mjs can check that every one exists in the game; any
// other item shows its category's icon.
const ICONS = {
    "minecraft:wooden_pickaxe": "textures/items/wood_pickaxe",
    "minecraft:wooden_axe": "textures/items/wood_axe",
    "minecraft:wooden_shovel": "textures/items/wood_shovel",
    "minecraft:wooden_hoe": "textures/items/wood_hoe",
    "minecraft:wooden_sword": "textures/items/wood_sword",
    "minecraft:leather_helmet": "textures/items/leather_helmet",
    "minecraft:leather_chestplate": "textures/items/leather_chestplate",
    "minecraft:leather_leggings": "textures/items/leather_leggings",
    "minecraft:leather_boots": "textures/items/leather_boots",
    "minecraft:iron_helmet": "textures/items/iron_helmet",
    "minecraft:iron_chestplate": "textures/items/iron_chestplate",
    "minecraft:iron_leggings": "textures/items/iron_leggings",
    "minecraft:iron_boots": "textures/items/iron_boots",
    "minecraft:bow": "textures/items/bow_standby",
    "minecraft:arrow": "textures/items/arrow",
    "minecraft:shears": "textures/items/shears",
    "minecraft:fishing_rod": "textures/items/fishing_rod_uncast",
    "minecraft:flint_and_steel": "textures/items/flint_and_steel",
    "minecraft:bucket": "textures/items/bucket_empty",
    "minecraft:water_bucket": "textures/items/bucket_water",
    "minecraft:bread": "textures/items/bread",
    "minecraft:apple": "textures/items/apple",
    "minecraft:golden_apple": "textures/items/apple_golden",
    "minecraft:cooked_beef": "textures/items/beef_cooked",
    "minecraft:cooked_porkchop": "textures/items/porkchop_cooked",
    "minecraft:cooked_chicken": "textures/items/chicken_cooked",
    "minecraft:baked_potato": "textures/items/potato_baked",
    "minecraft:carrot": "textures/items/carrot",
    "minecraft:cookie": "textures/items/cookie",
    "minecraft:torch": "textures/blocks/torch_on",
    "minecraft:oak_planks": "textures/blocks/planks_oak",
    "minecraft:oak_log": "textures/blocks/log_oak",
    "minecraft:oak_sapling": "textures/blocks/sapling_oak",
    "minecraft:dirt": "textures/blocks/dirt",
    "minecraft:sand": "textures/blocks/sand",
    "minecraft:cobblestone": "textures/blocks/cobblestone",
    "minecraft:crafting_table": "textures/blocks/crafting_table_front",
    "minecraft:chest": "textures/blocks/chest_front",
    "minecraft:furnace": "textures/blocks/furnace_front_off",
};

// Tools and Weapons get these on top of Curse of Vanishing (see the header).
// Namespaced ids, as eco/shop.js uses them (the ids MinecraftEnchantmentTypes lists).
const EXTRA = {
    tools: [["minecraft:efficiency", 1], ["minecraft:unbreaking", 1]],
    weapons: [["minecraft:unbreaking", 1]],
};
const VANISHING = "minecraft:vanishing";

// The kit a world without a kit named "starter" shows in its Kit Boxes (Admin > Rewards & Events >
// Kits > Create from my inventory, named "starter", replaces it). The enchantments and the KIT_TAG
// line come from the rules, on the way out.
export const DEFAULT_STARTER = {
    items: [
        { typeId: "minecraft:wooden_pickaxe", amount: 1 },
        { typeId: "minecraft:wooden_axe", amount: 1 },
        { typeId: "minecraft:wooden_shovel", amount: 1 },
        { typeId: "minecraft:wooden_hoe", amount: 1 },
        { typeId: "minecraft:wooden_sword", amount: 1 },
        { typeId: "minecraft:bread", amount: 16 },
    ],
    armor: {
        Head: { typeId: "minecraft:leather_helmet", amount: 1 },
        Chest: { typeId: "minecraft:leather_chestplate", amount: 1 },
        Legs: { typeId: "minecraft:leather_leggings", amount: 1 },
        Feet: { typeId: "minecraft:leather_boots", amount: 1 },
    },
};

/** The wooden version of a tool or weapon id (a stone pickaxe -> a wooden one); any other id as it is. */
export function woodenId(typeId) {
    const m = TOOL_RE.exec(typeId) ?? WEAPON_RE.exec(typeId);
    return m ? `minecraft:wooden_${m[1]}` : typeId;
}

function isBlock(typeId) {
    try {
        return !!BlockTypes.get(typeId);
    } catch {
        return false;
    }
}

function isFood(typeId, stack) {
    if (FOOD_RE.test(typeId)) return true;
    try {
        return !!stack?.getComponent("minecraft:food");
    } catch {
        return false;
    }
}

/** "tools" | "weapons" | "armor" | "food" | "blocks" | "misc". `stack` (optional) lets a modded food count as food. */
export function categoryOf(typeId, stack) {
    if (TOOL_RE.test(typeId) || OTHER_TOOLS.test(typeId)) return "tools";
    if (WEAPON_RE.test(typeId) || OTHER_WEAPONS.test(typeId)) return "weapons";
    if (ARMOR_RE.test(typeId)) return "armor";
    if (isFood(typeId, stack)) return "food";
    if (isBlock(typeId)) return "blocks";
    return "misc";
}

export function categoryById(id) {
    return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}

export function iconOf(typeId, category) {
    return ICONS[typeId] ?? categoryById(category).icon;
}

// Put `id` on the item at exactly `level`. Returns whether the item has it at that level afterwards.
// An enchantment the item cannot take (Efficiency on a fishing rod) is skipped; one it had at another
// level is put back if the new level cannot go on.
function setLevel(ench, id, level) {
    const type = EnchantmentTypes.get(id);
    if (!type) return false;
    const want = { type, level: Math.max(1, Math.min(level, type.maxLevel)) };
    let old;
    try {
        old = ench.getEnchantment(type);
        if (old?.level === want.level) return true;
        if (old) ench.removeEnchantment(type);
        if (!ench.canAddEnchantment(want)) {
            if (old) ench.addEnchantment(old);
            return false;
        }
        ench.addEnchantment(want);
        return true;
    } catch (e) {
        warnThrottled(`kitrules.${id}`, e);
        try {
            if (old && !ench.hasEnchantment(type)) ench.addEnchantment(old);
        } catch {
            // the item refuses its own old enchantment: nothing more to do
        }
        return false;
    }
}

/**
 * Apply the starter enchantments to `stack` in place. Returns true when it now holds Curse of
 * Vanishing, false for an item that cannot hold enchantments (food, blocks...).
 */
export function applyStarterEnchants(stack) {
    let ench;
    try {
        ench = stack.getComponent("minecraft:enchantable");
    } catch {
        return false;
    }
    if (!ench) return false;
    for (const [id, level] of EXTRA[categoryOf(stack.typeId, stack)] ?? []) setLevel(ench, id, level);
    return setLevel(ench, VANISHING, 1);
}
