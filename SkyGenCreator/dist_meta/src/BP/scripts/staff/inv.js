// staff/inv.js - look inside an online player's inventory, armour and offhand, and take, copy or
// clear a stack (/invsee <player> list, or Staff > Online Players > a player > Inventory; admins'
// plain /invsee opens a real chest screen instead, staff/invsee_chest.js). Drawn like a
// chest: the casino's grid9 layout (casino/look.js + RP/ui/server_form.json), rows of 9 item icons
// with the stack size on each, on two pages; without the resource pack the same form is a plain
// list of icon buttons, which still works. The ender chest is not shown here (only Discord's /invsee
// reads it, through the beta's minecraft:ender_inventory): admins get a blind /replaceitem wipe of it.
import { EquipmentSlot, world } from "@minecraft/server";
import { casinoTitle } from "../casino/look.js";
import { isAdmin } from "../core/perm.js";
import { confirm, err, menu, ok } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { categoryOf, iconOf } from "../world/kit_rules.js";
import { snapshotItem } from "../world/kits.js";
import { adminAct, onlineById, requireStaff, staffAct } from "./config.js";
import { addLog } from "./logs.js";
import { protectionError } from "./players.js";

// `empty` = the outline the game itself draws in that slot while it is empty.
const EQUIP = [
    { slot: EquipmentSlot.Head, where: "Helmet slot", empty: "textures/ui/empty_armor_slot_helmet" },
    { slot: EquipmentSlot.Chest, where: "Chestplate slot", empty: "textures/ui/empty_armor_slot_chestplate" },
    { slot: EquipmentSlot.Legs, where: "Leggings slot", empty: "textures/ui/empty_armor_slot_leggings" },
    { slot: EquipmentSlot.Feet, where: "Boots slot", empty: "textures/ui/empty_armor_slot_boots" },
    { slot: EquipmentSlot.Offhand, where: "Offhand", empty: "textures/ui/empty_armor_slot_shield" },
];

// ---------------------------------------------------------------------------------------------
// Tile icons. kit_rules.js knows the starter-kit items and gives anything else its category's icon
// (every pickaxe a wooden one); these add the gear and gen loot a SkyGen inventory is full of. All
// written out in full (never built from the id) so scenario.icons.test.mjs checks each one exists.
// ---------------------------------------------------------------------------------------------
const TOOL_KINDS = ["pickaxe", "axe", "shovel", "hoe", "sword"];
const TOOLS = {
    stone: ["textures/items/stone_pickaxe", "textures/items/stone_axe", "textures/items/stone_shovel", "textures/items/stone_hoe", "textures/items/stone_sword"],
    copper: ["textures/items/copper_pickaxe", "textures/items/copper_axe", "textures/items/copper_shovel", "textures/items/copper_hoe", "textures/items/copper_sword"],
    iron: ["textures/items/iron_pickaxe", "textures/items/iron_axe", "textures/items/iron_shovel", "textures/items/iron_hoe", "textures/items/iron_sword"],
    golden: ["textures/items/gold_pickaxe", "textures/items/gold_axe", "textures/items/gold_shovel", "textures/items/gold_hoe", "textures/items/gold_sword"],
    diamond: ["textures/items/diamond_pickaxe", "textures/items/diamond_axe", "textures/items/diamond_shovel", "textures/items/diamond_hoe", "textures/items/diamond_sword"],
    netherite: ["textures/items/netherite_pickaxe", "textures/items/netherite_axe", "textures/items/netherite_shovel", "textures/items/netherite_hoe", "textures/items/netherite_sword"],
};
const ARMOUR_KINDS = ["helmet", "chestplate", "leggings", "boots"];
const ARMOUR = {
    chainmail: ["textures/items/chainmail_helmet", "textures/items/chainmail_chestplate", "textures/items/chainmail_leggings", "textures/items/chainmail_boots"],
    copper: ["textures/items/copper_helmet", "textures/items/copper_chestplate", "textures/items/copper_leggings", "textures/items/copper_boots"],
    golden: ["textures/items/gold_helmet", "textures/items/gold_chestplate", "textures/items/gold_leggings", "textures/items/gold_boots"],
    diamond: ["textures/items/diamond_helmet", "textures/items/diamond_chestplate", "textures/items/diamond_leggings", "textures/items/diamond_boots"],
    netherite: ["textures/items/netherite_helmet", "textures/items/netherite_chestplate", "textures/items/netherite_leggings", "textures/items/netherite_boots"],
};
const GEAR_RE = /^minecraft:([a-z]+)_([a-z]+)$/;
export const ITEM_ICONS = Object.freeze({
    "minecraft:diamond": "textures/items/diamond", "minecraft:emerald": "textures/items/emerald", "minecraft:coal": "textures/items/coal",
    "minecraft:charcoal": "textures/items/charcoal", "minecraft:iron_ingot": "textures/items/iron_ingot", "minecraft:gold_ingot": "textures/items/gold_ingot",
    "minecraft:copper_ingot": "textures/items/copper_ingot", "minecraft:netherite_ingot": "textures/items/netherite_ingot", "minecraft:netherite_scrap": "textures/items/netherite_scrap",
    "minecraft:raw_iron": "textures/items/raw_iron", "minecraft:raw_gold": "textures/items/raw_gold", "minecraft:raw_copper": "textures/items/raw_copper",
    "minecraft:iron_nugget": "textures/items/iron_nugget", "minecraft:gold_nugget": "textures/items/gold_nugget", "minecraft:quartz": "textures/items/quartz",
    "minecraft:redstone": "textures/items/redstone_dust", "minecraft:lapis_lazuli": "textures/items/dye_powder_blue", "minecraft:amethyst_shard": "textures/items/amethyst_shard",
    "minecraft:glowstone_dust": "textures/items/glowstone_dust", "minecraft:clay_ball": "textures/items/clay_ball", "minecraft:brick": "textures/items/brick",
    "minecraft:prismarine_shard": "textures/items/prismarine_shard", "minecraft:prismarine_crystals": "textures/items/prismarine_crystals", "minecraft:nether_star": "textures/items/nether_star",
    "minecraft:blaze_rod": "textures/items/blaze_rod", "minecraft:ghast_tear": "textures/items/ghast_tear", "minecraft:slime_ball": "textures/items/slimeball",
    "minecraft:gunpowder": "textures/items/gunpowder", "minecraft:string": "textures/items/string", "minecraft:bone": "textures/items/bone",
    "minecraft:feather": "textures/items/feather", "minecraft:leather": "textures/items/leather", "minecraft:flint": "textures/items/flint",
    "minecraft:stick": "textures/items/stick", "minecraft:paper": "textures/items/paper", "minecraft:sugar": "textures/items/sugar",
    "minecraft:egg": "textures/items/egg", "minecraft:wheat": "textures/items/wheat", "minecraft:wheat_seeds": "textures/items/seeds_wheat",
    "minecraft:potato": "textures/items/potato", "minecraft:melon_slice": "textures/items/melon", "minecraft:beetroot": "textures/items/beetroot",
    "minecraft:rotten_flesh": "textures/items/rotten_flesh", "minecraft:spider_eye": "textures/items/spider_eye", "minecraft:snowball": "textures/items/snowball",
    "minecraft:ender_pearl": "textures/items/ender_pearl", "minecraft:ender_eye": "textures/items/ender_eye", "minecraft:experience_bottle": "textures/items/experience_bottle",
    "minecraft:totem_of_undying": "textures/items/totem", "minecraft:elytra": "textures/items/elytra", "minecraft:enchanted_golden_apple": "textures/items/apple_golden",
    "minecraft:golden_carrot": "textures/items/carrot_golden", "minecraft:book": "textures/items/book_normal", "minecraft:enchanted_book": "textures/items/book_enchanted",
    "minecraft:name_tag": "textures/items/name_tag", "minecraft:crossbow": "textures/items/crossbow_standby", "minecraft:trident": "textures/items/trident",
    "minecraft:mace": "textures/items/mace", "minecraft:lava_bucket": "textures/items/bucket_lava", "minecraft:milk_bucket": "textures/items/bucket_milk",
    "minecraft:potion": "textures/items/potion_bottle_drinkable", "minecraft:cooked_cod": "textures/items/fish_cooked",
    "minecraft:stone": "textures/blocks/stone", "minecraft:grass_block": "textures/blocks/grass_side_carried", "minecraft:gravel": "textures/blocks/gravel",
    "minecraft:deepslate": "textures/blocks/deepslate/deepslate", "minecraft:sandstone": "textures/blocks/sandstone_normal", "minecraft:glass": "textures/blocks/glass",
    "minecraft:obsidian": "textures/blocks/obsidian", "minecraft:crying_obsidian": "textures/blocks/crying_obsidian", "minecraft:netherrack": "textures/blocks/netherrack",
    "minecraft:end_stone": "textures/blocks/end_stone", "minecraft:clay": "textures/blocks/clay", "minecraft:ice": "textures/blocks/ice",
    "minecraft:glowstone": "textures/blocks/glowstone", "minecraft:bookshelf": "textures/blocks/bookshelf", "minecraft:tnt": "textures/blocks/tnt_side",
    "minecraft:beacon": "textures/blocks/beacon", "minecraft:ender_chest": "textures/blocks/ender_chest_front", "minecraft:ancient_debris": "textures/blocks/ancient_debris_side",
    "minecraft:coal_ore": "textures/blocks/coal_ore", "minecraft:iron_ore": "textures/blocks/iron_ore", "minecraft:gold_ore": "textures/blocks/gold_ore",
    "minecraft:copper_ore": "textures/blocks/copper_ore", "minecraft:diamond_ore": "textures/blocks/diamond_ore", "minecraft:emerald_ore": "textures/blocks/emerald_ore",
    "minecraft:lapis_ore": "textures/blocks/lapis_ore", "minecraft:redstone_ore": "textures/blocks/redstone_ore", "minecraft:coal_block": "textures/blocks/coal_block",
    "minecraft:iron_block": "textures/blocks/iron_block", "minecraft:gold_block": "textures/blocks/gold_block", "minecraft:copper_block": "textures/blocks/copper_block",
    "minecraft:diamond_block": "textures/blocks/diamond_block", "minecraft:emerald_block": "textures/blocks/emerald_block", "minecraft:lapis_block": "textures/blocks/lapis_block",
    "minecraft:redstone_block": "textures/blocks/redstone_block", "minecraft:netherite_block": "textures/blocks/netherite_block", "minecraft:amethyst_block": "textures/blocks/amethyst_block",
    "minecraft:quartz_block": "textures/blocks/quartz_block_side",
});
// The pack's own items (BP/items), each with the icon it has in a real inventory - every player
// carries sg:menu, so without this the first tile anyone sees would be a chest. From each item's
// minecraft:icon through RP/textures/item_texture.json (scenario.staff_invsee checks they match).
export const CUSTOM_ICONS = Object.freeze({
    "sg:admin_panel": "textures/items/admin_panel", "sg:brush": "textures/items/brush", "sg:camera_wand": "textures/items/camera_wand",
    "sg:class_shrine_tool": "textures/items/blaze_rod", "sg:class_sigil": "textures/items/echo_shard", "sg:crusader_battleaxe": "textures/items/crusader/crusader_battleaxe",
    "sg:crusader_boots": "textures/items/crusader/crusader_boots", "sg:crusader_chestplate": "textures/items/crusader/crusader_chestplate", "sg:crusader_helm": "textures/items/crusader/crusader_helm",
    "sg:crusader_leggings": "textures/items/crusader/crusader_leggings", "sg:crusader_mace": "textures/items/crusader/crusader_mace", "sg:crusader_spear": "textures/items/crusader/crusader_spear",
    "sg:crusader_sword": "textures/items/crusader/crusader_sword", "sg:crusader_warhammer": "textures/items/crusader/crusader_warhammer", "sg:dust_cinderscribe": "textures/items/class_dust/dust_cinderscribe",
    "sg:dust_galeborn": "textures/items/class_dust/dust_galeborn", "sg:dust_gapwalker": "textures/items/class_dust/dust_gapwalker", "sg:dust_hollowborn": "textures/items/class_dust/dust_hollowborn",
    "sg:dust_hushblade": "textures/items/class_dust/dust_hushblade", "sg:dust_ironroot": "textures/items/class_dust/dust_ironroot", "sg:dust_starwright": "textures/items/class_dust/dust_starwright",
    "sg:floating_text": "textures/items/name_tag", "sg:fog_dome_wand": "textures/items/fog_dome_wand", "sg:gen_amethyst": "textures/items/gen_amethyst",
    "sg:gen_clay": "textures/items/gen_clay", "sg:gen_coal": "textures/items/gen_coal", "sg:gen_coal_dropper": "textures/items/gen_coal_dropper",
    "sg:gen_cobblestone": "textures/items/gen_cobblestone", "sg:gen_copper": "textures/items/gen_copper", "sg:gen_custom": "textures/items/gen_custom",
    "sg:gen_diamond": "textures/items/gen_diamond", "sg:gen_diamond_dropper": "textures/items/gen_diamond_dropper", "sg:gen_emerald": "textures/items/gen_emerald",
    "sg:gen_emerald_dropper": "textures/items/gen_emerald_dropper", "sg:gen_glowstone": "textures/items/gen_glowstone", "sg:gen_gold": "textures/items/gen_gold",
    "sg:gen_gold_dropper": "textures/items/gen_gold_dropper", "sg:gen_iron": "textures/items/gen_iron", "sg:gen_iron_dropper": "textures/items/gen_iron_dropper",
    "sg:gen_lapis": "textures/items/gen_lapis", "sg:gen_melon": "textures/items/gen_melon", "sg:gen_nether_gold": "textures/items/gen_nether_gold",
    "sg:gen_netherite": "textures/items/gen_netherite", "sg:gen_oak_log": "textures/items/gen_oak_log", "sg:gen_obsidian": "textures/items/gen_obsidian",
    "sg:gen_pumpkin": "textures/items/gen_pumpkin", "sg:gen_quartz": "textures/items/gen_quartz", "sg:gen_redstone": "textures/items/gen_redstone",
    "sg:gen_stone": "textures/items/gen_stone", "sg:invsee_boots": "textures/ui/empty_armor_slot_boots", "sg:invsee_chestplate": "textures/ui/empty_armor_slot_chestplate",
    "sg:invsee_close": "textures/blocks/barrier", "sg:invsee_ender": "textures/blocks/ender_chest_front", "sg:invsee_filler": "textures/blocks/glass_gray",
    "sg:invsee_helmet": "textures/ui/empty_armor_slot_helmet", "sg:invsee_info": "textures/items/book_written", "sg:invsee_inv": "textures/blocks/chest_front",
    "sg:invsee_leggings": "textures/ui/empty_armor_slot_leggings", "sg:invsee_locked": "textures/items/locked_slot", "sg:invsee_next": "textures/ui/arrow_right",
    "sg:invsee_offhand": "textures/ui/empty_armor_slot_shield", "sg:invsee_prev": "textures/ui/arrow_left", "sg:km_staff": "textures/km/items/gu_staff", "sg:km_staff2": "textures/km/items/gu_staff2",
    "sg:km_staff3": "textures/km/items/gu_staff3", "sg:locked_slot": "textures/items/locked_slot", "sg:menu": "textures/items/menu",
    "sg:plot_select_wand": "textures/items/plot_select_wand", "sg:pulse_dust": "textures/items/pulse_dust", "sg:sell_wand": "textures/items/sell_wand",
    "sg:sorc_axe": "textures/items/sorc/sorc_axe", "sg:sorc_blade": "textures/items/sorc/sorc_blade", "sg:sorc_bow": "textures/items/sorc/sorc_bow",
    "sg:sorc_scythe": "textures/items/sorc/sorc_scythe", "sg:sorc_staff": "textures/items/sorc/sorc_staff", "sg:summon_colossus": "textures/items/bosses_new/summon_colossus",
    "sg:summon_wraith": "textures/items/bosses_new/summon_wraith", "sg:wand": "textures/items/wand", "sg:zone_wand": "textures/items/zone_wand",
    "tnt:botas_end": "textures/bosses/items2/botas", "tnt:cabesa_end": "textures/bosses/items2/capacete", "tnt:calsa_end": "textures/bosses/items2/calca",
    "tnt:cristal_renacimento": "textures/bosses/items/cristal_renacimento", "tnt:daga": "textures/bosses/items/daga", "tnt:escudo": "textures/bosses/items/escudo",
    "tnt:espada": "textures/bosses/items/espada", "tnt:espada_end": "textures/bosses/items2/espada", "tnt:foice": "textures/bosses/items2/foice",
    "tnt:invocar_boss": "textures/bosses/items/invocar_boss", "tnt:invocar_boss_golem_shadow": "textures/bosses/items/invocar_boss_golem_shadow", "tnt:katana": "textures/bosses/items/katana",
    "tnt:lanca": "textures/bosses/items2/lanca", "tnt:luva": "textures/bosses/items2/luva", "tnt:martelo": "textures/bosses/items2/martelo",
    "tnt:minerio": "textures/bosses/items/minerio", "tnt:olho_boss": "textures/bosses/items/olho_boss", "tnt:peito_end": "textures/bosses/items2/peitoral",
    "tnt:portal": "textures/bosses/items2/portal", "tnt:sword_shadow": "textures/bosses/items/sword_shadow", "tnt:sword_shadow_ativo": "textures/bosses/items/sword_shadow",
});
// A gen egg (gens/eggs.js) with no icon of its own above: a gen block item (sg:genblock_<id>).
const GEN_EGG_RE = /^sg:gen(?:block)?_/;
export const GEN_EGG_ICON = "textures/items/egg"; // the Gen Shop's icon too

/** The icon an item's tile shows: the tables above, a gen egg, else kit_rules.js (its icon or its category's). */
export function tileIcon(stack) {
    const id = stack.typeId;
    const listed = ITEM_ICONS[id] ?? CUSTOM_ICONS[id];
    if (listed) return listed;
    const gear = GEAR_RE.exec(id);
    const icon = gear && (TOOLS[gear[1]]?.[TOOL_KINDS.indexOf(gear[2])] ?? ARMOUR[gear[1]]?.[ARMOUR_KINDS.indexOf(gear[2])]);
    if (icon) return icon;
    if (GEN_EGG_RE.test(id)) return GEN_EGG_ICON;
    return iconOf(id, categoryOf(id, stack));
}

// ---------------------------------------------------------------------------------------------
// The chest grid: 27 tiles, 3 rows of 9, on two pages laid out like the game's inventory screen
//   page 1: the hotbar (slots 0-8) over inventory row 1 (slots 9-17)
//   page 2: inventory row 2 (slots 18-26) over row 3 (slots 27-35)
// with the same bottom row on both: helmet, chestplate, leggings, boots, offhand, then the page
// arrow, Clear all, Wipe ender chest (admins) and Back / Close. Always exactly 27 buttons: never
// pass back / closeText to menu() here, it would add a 28th tile the grid has no row for.
// ---------------------------------------------------------------------------------------------
export const GRID_TILES = 27;
export const INV_PAGES = [
    { first: 0, shows: "hotbar (top row) and inventory row 1" },
    { first: 18, shows: "inventory rows 2 and 3" },
];
const ROW_SLOTS = 18; // inventory slots per page: the two rows above the bottom row
export const EMPTY_SLOT_ICON = "textures/ui/cell_image"; // the game's own empty inventory cell
const NEXT_ICON = "textures/ui/arrow_right";
const PREV_ICON = "textures/ui/arrow_left";
const CLEAR_ICON = "textures/ui/trash_default";
const WIPE_ICON = "textures/blocks/ender_chest_front";
const CLOSE_ICON = "textures/blocks/barrier";
// The tiny labels on the control tiles (exported so tests can find them).
export const INV_TILES = { page: (n) => `Page ${n}`, clear: "§cClear", wipe: "§cWipe", back: "Back", close: "Close" };

function slotName(i) {
    return i < 9 ? `Hotbar ${i + 1}` : `Inventory slot ${i + 1}`;
}

// One stack: its icon, and its size when more than one (the game draws a lone item without a number).
function stackTile(staff, t, ref, where, stack, again) {
    const expect = { typeId: stack.typeId, amount: stack.amount, nameTag: stack.nameTag };
    return { text: stack.amount > 1 ? String(stack.amount) : "", icon: tileIcon(stack), run: staffAct(staff, () => openStack(staff, t, ref, where, expect, again)) };
}

// An empty slot draws as one; tapping it just draws the grid again. No text and no icon = a cell
// the grid hides (RP/ui/server_form.json), for a control this staff member does not get.
const emptyTile = (icon, again) => ({ text: "", icon, run: again });
const blankTile = (again) => ({ text: "", run: again });

/** The 27 tiles of `page` (INV_PAGES), and how many stacks the player carries in all. */
function gridTiles(staff, t, target, page, back, again) {
    const c = target.getComponent("minecraft:inventory")?.container;
    const eq = target.getComponent("minecraft:equippable");
    const size = c?.size ?? 0;
    const items = Array.from({ length: size }, (_, i) => c.getItem(i));
    const worn = EQUIP.map((e) => eq?.getEquipment(e.slot));
    const stacks = items.filter(Boolean).length + worn.filter(Boolean).length;
    const tiles = [];
    for (let i = INV_PAGES[page].first; i < INV_PAGES[page].first + ROW_SLOTS; i++) {
        if (i >= size) tiles.push(blankTile(again));
        else if (items[i]) tiles.push(stackTile(staff, t, { kind: "slot", key: i }, slotName(i), items[i], again));
        else tiles.push(emptyTile(EMPTY_SLOT_ICON, again));
    }
    EQUIP.forEach((e, k) => tiles.push(worn[k] ? stackTile(staff, t, { kind: "equip", key: e.slot }, e.where, worn[k], again) : emptyTile(e.empty, again)));
    const other = (page + 1) % INV_PAGES.length;
    tiles.push({ text: INV_TILES.page(other + 1), icon: other > page ? NEXT_ICON : PREV_ICON, run: () => openInventory(staff, t, back, other) });
    tiles.push(stacks > 0 ? { text: INV_TILES.clear, icon: CLEAR_ICON, run: staffAct(staff, () => clearAllFlow(staff, t, again)) } : blankTile(again));
    tiles.push(isAdmin(staff) ? { text: INV_TILES.wipe, icon: WIPE_ICON, run: adminAct(staff, () => wipeEnderFlow(staff, t, again)) } : blankTile(again));
    tiles.push(back ? { text: INV_TILES.back, icon: CLOSE_ICON, run: back } : { text: INV_TILES.close, icon: CLOSE_ICON });
    return { tiles, stacks };
}

// A "ref" names one place: { kind: "slot", key: index } or { kind: "equip", key: EquipmentSlot }.
function getStack(target, ref) {
    if (ref.kind === "slot") return target.getComponent("minecraft:inventory")?.container?.getItem(ref.key);
    return target.getComponent("minecraft:equippable")?.getEquipment(ref.key);
}

function setStack(target, ref, stack) {
    if (ref.kind === "slot") target.getComponent("minecraft:inventory")?.container?.setItem(ref.key, stack);
    else target.getComponent("minecraft:equippable")?.setEquipment(ref.key, stack);
}

function giveTo(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function label(stack) {
    const snap = snapshotItem(stack);
    const name = snap.nameTag ? `${snap.nameTag}§r` : prettyId(snap.typeId);
    const ench = snap.enchants.map((e) => `${prettyId(e.id)} ${e.level}`).join(", ");
    return { name, ench, snap };
}

// What the grid was drawn from. The form can sit open while the player moves things around, so
// every action checks the slot still holds this before touching it.
function sameAs(stack, expect) {
    return !!stack && stack.typeId === expect.typeId && stack.amount === expect.amount && (stack.nameTag ?? "") === (expect.nameTag ?? "");
}

// Moderators may look at a staff member's inventory but not take from or clear it.
function refused(staff, t) {
    const why = protectionError(staff, t);
    if (why) err(staff, why);
    return !!why;
}

// Only the grid says so: every screen below goes `back` to the grid, which would say it a second time.
function liveTarget(staff, t) {
    const target = onlineById(t.id);
    if (!target) err(staff, `${t.name} is offline. Inventories can only be read while the player is online.`);
    return target;
}

/** The chest grid of `t` ({ id, name }) at `page` (0 or 1). `back` (optional) = the Back tile; without it, Close. */
export function openInventory(staff, t, back, page = 0) {
    if (!requireStaff(staff)) return undefined;
    const target = liveTarget(staff, t);
    if (!target) return back?.();
    page = Math.min(Math.max(Math.trunc(Number(page)) || 0, 0), INV_PAGES.length - 1);
    const again = () => openInventory(staff, t, back, page);
    const { tiles, stacks } = gridTiles(staff, t, target, page, back, again);
    return menu(staff, {
        title: casinoTitle("grid9", `${target.name}'s Inventory ${page + 1}/${INV_PAGES.length}`),
        // short: the felt above a grid9 form is under 100px tall (less on a phone), the rest scrolls
        body: [
            `§f${stacks} stack(s) in all§7 - tap one to take, copy or clear it.`,
            `§fPage ${page + 1}/${INV_PAGES.length}: §7${INV_PAGES[page].shows}.`,
            `§7Bottom row: armour, offhand, other page, clear all, ${isAdmin(staff) ? "ender chest wipe, " : ""}${back ? "back" : "close"}.`,
        ].join("\n"),
        buttons: tiles, // exactly GRID_TILES - no back / closeText (see INV_PAGES)
    });
}

// `back` = the grid (it tells the staff member when the player has left since).
function openStack(staff, t, ref, where, expect, back) {
    const target = onlineById(t.id);
    if (!target) return back();
    const stack = getStack(target, ref);
    if (!sameAs(stack, expect)) {
        err(staff, "That slot changed since the grid was drawn - here it is again.");
        return back();
    }
    const { name, ench, snap } = label(stack);
    const lines = [
        `§7Item: §f${prettyId(snap.typeId)} §8(${snap.typeId})`,
        `§7Amount: §f${snap.amount}`,
        `§7Where: §f${where}`,
        snap.nameTag && `§7Name: §f${snap.nameTag}`,
        ench && `§7Enchantments: §f${ench}`,
        snap.lore.length > 0 && `§7Lore:\n§f${snap.lore.join("\n")}`,
    ].filter(Boolean);
    // Stale-form safe: each action re-reads the slot at the moment it is tapped.
    const still = () => {
        const now = onlineById(t.id);
        const s = now && getStack(now, ref);
        if (now && !sameAs(s, expect)) err(staff, "That slot changed before you tapped - nothing was done.");
        return now && sameAs(s, expect) ? { now, s } : undefined;
    };
    return menu(staff, {
        title: name,
        body: lines.join("\n"),
        buttons: [
            {
                text: "§aTake this stack\n§8into your inventory",
                run: staffAct(staff, () => {
                    if (refused(staff, t)) return back();
                    const hit = still();
                    if (!hit) return back();
                    setStack(hit.now, ref, undefined);
                    giveTo(staff, hit.s);
                    addLog("mod", staff.name, `took ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
                    ok(staff, `Took ${hit.s.amount}x ${prettyId(hit.s.typeId)} from ${hit.now.name}.`);
                    return back();
                }),
            },
            isAdmin(staff) && {
                text: "§bCopy to me\n§8they keep it (admins)",
                run: adminAct(staff, () => {
                    const hit = still();
                    if (!hit) return back();
                    giveTo(staff, hit.s.clone());
                    addLog("mod", staff.name, `copied ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
                    ok(staff, `Copied ${hit.s.amount}x ${prettyId(hit.s.typeId)} into your inventory.`);
                    return back();
                }),
            },
            { text: "§cClear it", run: staffAct(staff, () => clearFlow(staff, t, ref, expect, still, back)) },
        ],
        back,
    });
}

async function clearFlow(staff, t, ref, expect, still, back) {
    const yes = await confirm(staff, "Clear this stack?", `§7Delete §f${expect.amount}x ${prettyId(expect.typeId)}§7 from ${t.name}? This cannot be undone.`, "Delete it");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    if (refused(staff, t)) return back();
    const hit = still();
    if (!hit) return back();
    setStack(hit.now, ref, undefined);
    addLog("mod", staff.name, `cleared ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
    ok(staff, "Stack deleted.");
    return back();
}

async function clearAllFlow(staff, t, back) {
    const yes = await confirm(staff, "Clear everything?", `§7Delete §cevery§7 item ${t.name} carries, armour and offhand included? This cannot be undone.`, "Delete all");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    if (refused(staff, t)) return back();
    const target = onlineById(t.id);
    if (!target) return back();
    target.getComponent("minecraft:inventory")?.container?.clearAll();
    const eq = target.getComponent("minecraft:equippable");
    for (const { slot } of EQUIP) eq?.setEquipment(slot, undefined);
    addLog("mod", staff.name, `cleared the whole inventory of ${target.name}`);
    ok(staff, `${target.name}'s inventory, armour and offhand are empty.`);
    return back();
}

// The ender chest is not shown here (see the top); /replaceitem overwrites its 27 slots blind.
async function wipeEnderFlow(staff, t, back) {
    const yes = await confirm(
        staff,
        "Wipe ender chest?",
        `§7Overwrite all 27 ender chest slots of ${t.name} with air using the vanilla /replaceitem command. The ender chest is not shown here, so you cannot see what is deleted. This cannot be undone.`,
        "Wipe it",
    );
    if (!yes) return back();
    const target = onlineById(t.id);
    if (!target) return back();
    const name = target.name.replace(/"/g, "");
    const dim = world.getDimension("minecraft:overworld");
    let done = 0;
    for (let i = 0; i < 27; i++) {
        try {
            done += dim.runCommand(`replaceitem entity "${name}" slot.enderchest ${i} air`).successCount > 0 ? 1 : 0;
        } catch (e) {
            err(staff, `The game rejected /replaceitem: ${e?.message ?? e}`);
            break;
        }
    }
    addLog("mod", staff.name, `wiped the ender chest of ${target.name} (${done}/27 slots accepted)`);
    if (done) ok(staff, `Ender chest wiped (${done}/27 slots accepted by the game).`);
    else err(staff, "The game did not accept the wipe - nothing was changed.");
    return back();
}
