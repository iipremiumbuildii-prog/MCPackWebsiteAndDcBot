// tools/genblock_rules.mjs - the few choices behind a gen block's look, light and sound
// (tools/make_genblocks.mjs reads them, tools/verify_genblocks.mjs checks against them). Every gen block
// simply wears the vanilla textures of its block (`type.block`): the six faces vanilla's blocks.json gives
// it (genblock_lib facesOf). These rules only cover what that alone gets wrong. Keys are vanilla block ids
// without "minecraft:", except GEN_ITEM / GEN_LIGHT, which are by gen id.

const WATER = "#44aff5"; // the default water colour of the game
const REDSTONE = "#e61a1a"; // redstone dust as the inventory shows it (the block texture is grey)
const STEM = "#60e70c"; // a growing melon / pumpkin stem (the block texture is grey)

/**
 * Where the gen blocks sit in the creative inventory: one collapsible "Generators" group (a custom
 * group, BP/item_catalog/crafting_item_catalog.json - format 1.21.60+, Microsoft Learn "Crafting Item
 * Catalog") at the end of the Items tab, next to the pack's other items. Each block's own
 * menu_category says the same, so the catalog never "changes" it (that would log a content warning).
 * `name` is also the lang key of the group's hover text (RP/texts/en_US.lang, genblocks section).
 */
export const CREATIVE_GROUP = { category: "items", name: "sg:itemGroup.name.generators", label: "Generators", icon: "diamond" };

/** Whether a gen's block is in the creative menu: the gens the Gen Shop sells, not the legacy ones. */
export const inCreative = (type) => Number(type.price) > 0 && !type.legacy;

/**
 * Gens shown by a vanilla ITEM icon on all six faces (alpha_test) instead of their block's textures, by
 * gen id: a stand-in block (the End Gateway gen stands as minecraft:end_portal_frame - vanilla-data has no
 * end_gateway block) shows what the gen gives. Blocks with no block texture at all (air) fall back to
 * their item / product icon by themselves.
 */
export const GEN_ITEM = {
    end_gateway: "ender_pearl",
};

/**
 * Blocks whose blocks.json texture is only a particle stand-in (the game draws them as a model or an
 * entity), shown by their vanilla item icon instead. The value is the item atlas name.
 */
export const ITEM_LOOK = {
    // new ItemStack("minecraft:bed") is data 0: the WHITE bed (bed#0 = textures/items/bed_white)
    bed: "bed#0",
    // the sign block's texture is plain oak planks
    standing_sign: "sign",
};

/**
 * The atlas variation a block's faces use, by block: blocks.json names one texture set for several blocks
 * (every door is "door_lower" / "door_upper", variation 0 = oak), picked by the block's data in game. The
 * mushroom blocks use 14, the all-cap block the inventory shows (0 is the all-pores inside). Crops use
 * "last", their fully grown stage (stage 0 is a few tiny sprouts). The melon / pumpkin stems keep 0, the
 * straight stem (their last is the bent stem attached to a fruit).
 */
export const VARIANT = {
    spruce_door: 1, birch_door: 2, jungle_door: 3, acacia_door: 4, dark_oak_door: 5, iron_door: 6,
    brown_mushroom_block: 14, red_mushroom_block: 14,
    wheat: "last", carrots: "last", potatoes: "last", beetroot: "last", cocoa: "last", nether_wart: "last",
    sweet_berry_bush: "last", torchflower_crop: "last", pitcher_crop: "last",
};
/** Crops: verify_genblocks fails when one of these is not shown fully grown (VARIANT "last"). */
export const CROPS = ["wheat", "carrots", "potatoes", "beetroot", "cocoa", "nether_wart", "sweet_berry_bush", "torchflower_crop", "pitcher_crop"];

/**
 * Faces replaced by another vanilla terrain texture, by block: blocks.json lists model parts under face
 * names (the cauldron's "east" is its water), which on a plain cube would be wrong.
 */
export const FACE_OVERRIDE = {
    cauldron: { south: "cauldron_side", east: "cauldron_side", west: "cauldron_side" },
};

/**
 * Terrain textures the game colours at run time (biome water, redstone power): multiplied by this colour,
 * as the atlas' own tint_color would. Keys are terrain short names.
 */
export const TINT = {
    still_water_grey: WATER,
    flowing_water_grey: WATER,
    redstone_dust_cross: REDSTONE,
    redstone_dust_line: REDSTONE,
    pumpkin_stem: STEM,
    melon_stem: STEM,
};

/** Light by gen id, beating LIGHT (by block) - the same reason as GEN_ITEM: a vanilla End Gateway emits 15. */
export const GEN_LIGHT = {
    end_gateway: 15,
};

/** Item ids whose item atlas icon has another name (the product fallback of an item-icon gen). */
export const ITEM_ICON = {
    wheat_seeds: "seeds_wheat", beetroot_seeds: "seeds_beetroot", melon_seeds: "seeds_melon", pumpkin_seeds: "seeds_pumpkin",
    cocoa_beans: "dye_powder#3", redstone: "redstone_dust", sugar_cane: "reeds", glass_bottle: "potion_bottle_empty",
};
/** The item atlas name of an item id's icon. */
export const iconOf = (itemId) => {
    const id = String(itemId).replace(/^minecraft:/, "");
    return ITEM_ICON[id] ?? id;
};

/**
 * Light a gen block gives off: the block's own light in Bedrock, as a placed block has it (minecraft.wiki
 * "Light", checked 2026-09-25). The enchanting table is 7: Bedrock lowered it from 12 in 1.17.30 (Java
 * raised its own to 7 in 1.18 to match). Stand-in blocks: GEN_LIGHT.
 */
export const LIGHT = {
    glowstone: 15, sea_lantern: 15, shroomlight: 15, lit_pumpkin: 15, ochre_froglight: 15, verdant_froglight: 15,
    pearlescent_froglight: 15, beacon: 15, conduit: 15, lantern: 15, campfire: 15, lava: 15, flowing_lava: 15, fire: 15,
    lit_redstone_lamp: 15, end_portal: 15, torch: 14, end_rod: 14, crying_obsidian: 10, soul_lantern: 10,
    soul_torch: 10, soul_campfire: 10, soul_fire: 10, portal: 11, redstone_torch: 7, magma: 3, sculk_catalyst: 6,
    enchanting_table: 7, ender_chest: 7, glow_lichen: 7, brewing_stand: 1, dragon_egg: 1, end_portal_frame: 1,
    brown_mushroom: 1, redstone_ore: 0, light_block: 15,
};

/**
 * Sounds by block where vanilla's blocks.json has none or the wrong one for a gen block. Any other block
 * takes its blocks.json sound (old camelCase keys such as "seaLantern" included: genblock_lib blockEntry),
 * else DEFAULT_SOUND - the game's own default for a block that lists none (stairs, bricks, the enchanting
 * table, the ender chest, the flower pot, redstone wire... all sound like stone). Never "metal" by accident:
 * verify_genblocks fails on a metal sound vanilla does not give.
 */
export const DEFAULT_SOUND = "stone";
export const SOUND = {
    water: "stone", flowing_water: "stone", lava: "stone", flowing_lava: "stone",
};
