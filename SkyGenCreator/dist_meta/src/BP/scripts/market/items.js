// market/items.js - how the market sees an item: a JSON snapshot (kits.js shape plus durability
// damage and dye colour), a rebuild, an exact comparison, the rules for what may be sold or traded,
// and display text. Pure item logic: no Stores, no world writes.
import { BlockTypes, GameMode, ItemLockMode } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { commas, prettyId } from "../core/util.js";
import { isGenEgg } from "../gens/registry.js";
import { PROP as SG_ENCHANT_PROP } from "../sgenchant/item.js";
import { buildItem, snapshotItem } from "../world/kits.js";

// Items whose worth lives in data a snapshot cannot capture or rebuild in API 2.1.0 (container
// contents, potion/arrow/stew/horn variants, book pages, map ids, firework shapes, banner patterns,
// bucketed mobs, lodestone targets). Stored as JSON they would come back as a different, usually
// cheaper, item - and in a trade the other player cannot check what they are getting.
const UNSAFE = [
    /shulker_box$/,
    /bundle$/,
    /banner$/,
    /^minecraft:(potion|splash_potion|lingering_potion|tipped_arrow|ominous_bottle|suspicious_stew|goat_horn)$/,
    /^minecraft:(written_book|writable_book|filled_map|firework_rocket|firework_star|lodestone_compass)$/,
    /^minecraft:(axolotl_bucket|tropical_fish_bucket|tadpole_bucket|beehive|bee_nest|decorated_pot)$/,
];

const GEAR_RE =
    /(_pickaxe|_axe|_shovel|_hoe|_sword|_spear|_helmet|_chestplate|_leggings|_boots|_horse_armor|^minecraft:(bow|crossbow|trident|shield|shears|fishing_rod|flint_and_steel|elytra|mace|brush|turtle_helmet|wolf_armor|carrot_on_a_stick|warped_fungus_on_a_stick|spyglass))$/;
const FOOD_RE =
    /^minecraft:(apple|golden_apple|enchanted_golden_apple|bread|cookie|pumpkin_pie|carrot|golden_carrot|potato|baked_potato|poisonous_potato|beetroot|beetroot_soup|melon_slice|sweet_berries|glow_berries|chorus_fruit|dried_kelp|honey_bottle|mushroom_stew|rabbit_stew|rotten_flesh|spider_eye|tropical_fish|pufferfish|(cooked_)?(beef|porkchop|chicken|mutton|rabbit|cod|salmon))$/;

export const CATEGORIES = [
    { id: "all", name: "Everything" },
    { id: "blocks", name: "Blocks" },
    { id: "gear", name: "Tools & Armour" },
    { id: "food", name: "Food" },
    { id: "eggs", name: "Gen Eggs" },
    { id: "other", name: "Other" },
];

export function categoryName(id) {
    return CATEGORIES.find((c) => c.id === id)?.name ?? "Other";
}

function component(stack, id) {
    try {
        return stack.getComponent(id);
    } catch {
        return undefined; // a stack whose slot just went away
    }
}

// ---------------------------------------------------------------------------------------------
// Snapshot / rebuild / compare
// ---------------------------------------------------------------------------------------------

export function snap(stack) {
    const s = snapshotItem(stack);
    if (!s.nameTag) delete s.nameTag;
    const dur = /** @type {any} */ (component(stack, "minecraft:durability"));
    if (dur && dur.damage > 0) s.damage = dur.damage;
    const dye = /** @type {any} */ (component(stack, "minecraft:dyeable"));
    if (dye?.color) s.color = { red: dye.color.red, green: dye.color.green, blue: dye.color.blue };
    return s;
}

/** An ItemStack from a snapshot, or undefined when that item can no longer be made. */
export function build(s) {
    const stack = buildItem(s);
    if (!stack) return undefined;
    if (s.damage) {
        const dur = component(stack, "minecraft:durability");
        if (dur) dur.damage = Math.min(s.damage, dur.maxDurability);
    }
    if (s.color) {
        const dye = component(stack, "minecraft:dyeable");
        if (dye) dye.color = s.color;
    }
    return stack;
}

// Canonical text of a snapshot, so two of them compare exactly (enchantment order ignored).
export function itemKey(s) {
    const ench = [...(s.enchants ?? [])].map((e) => `${e.id}:${e.level}`).sort();
    const c = s.color ? [s.color.red, s.color.green, s.color.blue] : null;
    return JSON.stringify([s.typeId, s.amount, s.nameTag ?? "", s.lore ?? [], ench, s.damage ?? 0, c]);
}

export function sameItem(a, b) {
    return !!a && !!b && itemKey(a) === itemKey(b);
}

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

function hiddenData(stack) {
    if (UNSAFE.some((re) => re.test(stack.typeId))) {
        return `${prettyId(stack.typeId)} carries data the market cannot show or keep (contents, type, pages...), so it cannot be sold or traded here.`;
    }
    let dyn;
    try {
        dyn = stack.getDynamicPropertyIds();
    } catch {
        return "That item cannot be read right now."; // unreadable = unverifiable, so refused
    }
    // /sgenchant's SG enchants are kept in the lore as well (sgenchant/item.js), which the snapshot keeps.
    if (dyn.some((id) => id !== SG_ENCHANT_PROP)) return "That item carries add-on data the market cannot keep.";
    if (stack.lockMode && stack.lockMode !== ItemLockMode.none) return "Locked items cannot be sold or traded.";
    return undefined;
}

/** Why this stack cannot be traded player to player (the real stack moves, nothing is rebuilt). */
export function tradeUnsafeReason(stack) {
    return hiddenData(stack);
}

/**
 * Why this stack cannot be stored as a listing / collection-box entry. Beyond the trade rules the
 * snapshot is rebuilt and compared: whatever does not survive that exactly (an over-max /give
 * enchantment that would be clamped, damage the engine will not write back) is refused up front
 * instead of reaching the buyer as a different item.
 */
export function storeUnsafeReason(stack) {
    const hidden = hiddenData(stack);
    if (hidden) return hidden;
    const s = snap(stack);
    if (stack.typeId === "minecraft:enchanted_book" && !s.enchants.length) {
        return "The enchantments on that book cannot be read, so it cannot be listed.";
    }
    let back;
    try {
        back = build(s);
    } catch {
        back = undefined;
    }
    if (!back || !sameItem(snap(back), s)) {
        return "That item would not survive being stored exactly as it is (enchantments above the normal maximum, or durability), so it cannot be listed.";
    }
    return undefined;
}

// Creative players can make anything, so their items never enter the player economy.
export function creativeBlocked(player) {
    try {
        return player.getGameMode() === GameMode.Creative && !isAdmin(player);
    } catch {
        return false;
    }
}

export function categoryOf(stack) {
    if (isGenEgg(stack)) return "eggs";
    const id = stack.typeId;
    if (GEAR_RE.test(id) || component(stack, "minecraft:durability")) return "gear";
    if (FOOD_RE.test(id) || component(stack, "minecraft:food")) return "food";
    try {
        if (BlockTypes.get(id)) return "blocks";
    } catch {
        // an id the block registry rejects is simply not a block
    }
    return "other";
}

// ---------------------------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------------------------

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export function itemName(s) {
    return s.nameTag ? `${s.nameTag}§r` : prettyId(s.typeId);
}

export function itemLabel(s) {
    return `${commas(s.amount)}x ${itemName(s)}`;
}

export function enchantText(s) {
    return (s.enchants ?? []).map((e) => `${prettyId(e.id)} ${ROMAN[e.level] ?? e.level}`).join(", ");
}

// Readable lore only: the gen egg's hidden "§8#type" / "§8+upgrades" lines stay hidden.
export function loreText(s) {
    return (s.lore ?? []).filter((l) => !/^§8[#+]/.test(l)).slice(0, 4);
}

export function detailLines(s) {
    const lines = [`§f${itemLabel(s)}`];
    const ench = enchantText(s);
    if (ench) lines.push(`§7Enchantments: §d${ench}`);
    if (s.damage) lines.push(`§7Durability: §cused (${commas(s.damage)} damage)`);
    for (const l of loreText(s)) lines.push(`§8| §r${l}`);
    return lines;
}

// Strip colour codes for searching and sorting.
export function plain(text) {
    return String(text ?? "").replace(/§./g, "");
}

export function inventoryOf(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container;
    } catch {
        return undefined;
    }
}
