// tools/roster_data.mjs - the hand-kept facts tools/gen_roster.mjs builds the gen roster from. Pure
// data and lookups, no side effects, so harness tests can import it too.
//
//   LEGACY      the 112 gens every world may already have placed. Ids are permanent (gen records
//               and eggs carry them). Those whose block is one of the USG gens become that USG gen;
//               the rest stay as working-but-not-sold `legacy: true` gens.
//   USG_ORDER   the owner's "Ultimate SkyGen Generator Pack V2" gens (by USG function name), in
//               ladder order, cheapest first. Gens in USG_LOCKED are not placed by hand: their
//               product is another gen's item x2, so the tool slots them in where that value falls.
//   UNOBTAINABLE_GENS  pack gens whose block survival cannot get: priced on the ladder, then hidden.
//   hardnessOf  the vanilla destroy time of a block (what the gen block's mining time is made of).
//   oreDrop     what an ore gen drops: the mineral, vanilla count range and Fortune rule.
//   vanillaTool which tool a block needs and whether a fist / wrong tool gets nothing (tools.js
//               must agree - checked on every run and by harness/tests).

// [id, block (no namespace), name, colors of the legacy sg:gen_<id> egg icon (oldest 25 only)]
// In the order of the old ladder (cheapest first) - a legacy gen's old place picks its new value.
// The name is the block's vanilla Bedrock name (tools/usg/vanilla_en_US.lang) when that fits the
// 24 characters a gen name may have, else LEGACY_FULL_NAME holds the full one. A legacy gen a USG
// gen took over is named by the USG catalog instead (the same vanilla name).
export const LEGACY = [
    ["cobblestone", "cobblestone", "Cobblestone", ["#7f7f7f", "#5a5a5a"]],
    ["stone", "stone", "Stone", ["#8a8a8a", "#6e6e6e"]],
    ["andesite", "andesite", "Andesite"],
    ["diorite", "diorite", "Diorite"],
    ["granite", "granite", "Granite"],
    ["polished_andesite", "polished_andesite", "Polished Andesite"],
    ["polished_diorite", "polished_diorite", "Polished Diorite"],
    ["polished_granite", "polished_granite", "Polished Granite"],
    ["mossy_cobblestone", "mossy_cobblestone", "Mossy Cobblestone"],
    ["smooth_stone", "smooth_stone", "Smooth Stone"],
    ["oak_log", "oak_log", "Oak Log", ["#6b5232", "#b8945f"]],
    ["pumpkin", "pumpkin", "Pumpkin", ["#d47a1c", "#8f4d0c"]],
    ["hay_block", "hay_block", "Hay Bale"],
    ["birch_log", "birch_log", "Birch Log"],
    ["dried_kelp", "dried_kelp_block", "Dried Kelp Block"],
    ["spruce_log", "spruce_log", "Spruce Log"],
    ["coal", "coal_ore", "Coal Ore", ["#7f7f7f", "#2b2b2b"]],
    ["stone_bricks", "stone_bricks", "Stone Bricks"],
    ["sandstone", "sandstone", "Sandstone"],
    ["red_sandstone", "red_sandstone", "Red Sandstone"],
    ["tuff", "tuff", "Tuff"],
    ["clay", "clay", "Clay", ["#9ea4b0", "#868c99"]],
    ["calcite", "calcite", "Calcite"],
    ["mossy_stone_bricks", "mossy_stone_bricks", "Mossy Stone Bricks"],
    ["melon", "melon_block", "Melon", ["#6f9a1e", "#3e6b12"]],
    ["cracked_stone_bricks", "cracked_stone_bricks", "Cracked Stone Bricks"],
    ["copper", "copper_ore", "Copper Ore", ["#7f7f7f", "#e0734d"]],
    ["dripstone", "dripstone_block", "Dripstone Block"],
    ["moss_block", "moss_block", "Moss Block"],
    ["deepslate", "deepslate", "Deepslate"],
    ["iron", "iron_ore", "Iron Ore", ["#7f7f7f", "#d8af93"]],
    ["jungle_log", "jungle_log", "Jungle Log"],
    ["dark_oak_log", "dark_oak_log", "Dark Oak Log"],
    ["acacia_log", "acacia_log", "Acacia Log"],
    ["cut_sandstone", "cut_sandstone", "Cut Sandstone"],
    ["chiseled_stone_bricks", "chiseled_stone_bricks", "Chiseled Stone Bricks"],
    ["cherry_log", "cherry_log", "Cherry Log"],
    ["mangrove_log", "mangrove_log", "Mangrove Log"],
    ["bamboo_block", "bamboo_block", "Block of Bamboo"],
    ["mud_bricks", "mud_bricks", "Mud Bricks"],
    ["packed_mud", "packed_mud", "Packed Mud"],
    ["bricks", "brick_block", "Bricks"],
    ["gold", "gold_ore", "Gold Ore", ["#7f7f7f", "#fcee4b"]],
    ["nether_gold", "nether_gold_ore", "Nether Gold Ore", ["#723232", "#fcee4b"]],
    ["netherrack", "netherrack", "Netherrack"],
    ["polished_tuff", "polished_tuff", "Polished Tuff"],
    ["basalt", "basalt", "Basalt"],
    ["tuff_bricks", "tuff_bricks", "Tuff Bricks"],
    ["blackstone", "blackstone", "Blackstone"],
    ["soul_soil", "soul_soil", "Soul Soil"],
    ["redstone", "redstone_ore", "Redstone Ore", ["#7f7f7f", "#ff1a1a"]],
    ["crimson_stem", "crimson_stem", "Crimson Stem"],
    ["lapis", "lapis_ore", "Lapis Lazuli Ore", ["#7f7f7f", "#2a5bd7"]],
    ["polished_deepslate", "polished_deepslate", "Polished Deepslate"],
    ["warped_stem", "warped_stem", "Warped Stem"],
    ["polished_basalt", "polished_basalt", "Polished Basalt"],
    ["coal_dropper", "coal_block", "Block of Coal", ["#1c1c1c", "#4a4a4a"]],
    ["deepslate_bricks", "deepslate_bricks", "Deepslate Bricks"],
    ["glowstone", "glowstone", "Glowstone", ["#8a6a36", "#ffd98a"]],
    ["prismarine", "prismarine", "Prismarine"],
    ["smooth_basalt", "smooth_basalt", "Smooth Basalt"],
    ["amethyst", "amethyst_block", "Block of Amethyst", ["#7b5bb5", "#c9a6f5"]],
    ["deepslate_tiles", "deepslate_tiles", "Deepslate Tiles"],
    ["end_stone", "end_stone", "End Stone"],
    ["purpur", "purpur_block", "Purpur Block"],
    ["diamond", "diamond_ore", "Diamond Ore", ["#7f7f7f", "#4aedd9"]],
    ["quartz", "quartz_ore", "Nether Quartz Ore", ["#723232", "#eae5de"]],
    ["bone_block", "bone_block", "Bone Block"],
    ["polished_blackstone", "polished_blackstone", "Polished Blackstone"],
    ["nether_bricks", "nether_brick", "Nether Bricks"],
    ["iron_dropper", "iron_block", "Block of Iron", ["#d8d8d8", "#a8a8a8"]],
    ["prismarine_bricks", "prismarine_bricks", "Prismarine Bricks"],
    ["dark_prismarine", "dark_prismarine", "Dark Prismarine"],
    ["red_nether_bricks", "red_nether_brick", "Red Nether Bricks"],
    ["emerald", "emerald_ore", "Emerald Ore", ["#7f7f7f", "#17dd62"]],
    ["nether_wart_block", "nether_wart_block", "Nether Wart Block"],
    ["raw_copper_block", "raw_copper_block", "Block of Raw Copper"],
    ["blackstone_bricks", "polished_blackstone_bricks", "Blackstone Bricks"],
    ["redstone_block", "redstone_block", "Block of Redstone"],
    ["lapis_block", "lapis_block", "Block of Lapis Lazuli"],
    ["warped_wart_block", "warped_wart_block", "Warped Wart Block"],
    ["quartz_block", "quartz_block", "Block of Quartz"],
    ["raw_iron_block", "raw_iron_block", "Block of Raw Iron"],
    ["end_bricks", "end_bricks", "End Stone Bricks"],
    ["gold_dropper", "gold_block", "Block of Gold", ["#f9d849", "#d19a1e"]],
    ["honeycomb_block", "honeycomb_block", "Honeycomb Block"],
    ["waxed_copper", "waxed_copper", "Block of Copper"],
    ["purpur_pillar", "purpur_pillar", "Purpur Pillar"],
    ["lodestone", "lodestone", "Lodestone"],
    ["quartz_bricks", "quartz_bricks", "Quartz Bricks"],
    ["raw_gold_block", "raw_gold_block", "Block of Raw Gold"],
    ["chiseled_quartz", "chiseled_quartz_block", "Chiseled Quartz Block"],
    ["exposed_copper", "waxed_exposed_copper", "Exposed Copper"],
    ["obsidian", "obsidian", "Obsidian", ["#15101f", "#3b2754"]],
    ["smooth_quartz", "smooth_quartz", "Smooth Quartz Block"],
    ["diamond_dropper", "diamond_block", "Block of Diamond", ["#62ede4", "#2cb9ae"]],
    ["crying_obsidian", "crying_obsidian", "Crying Obsidian"],
    ["weathered_copper", "waxed_weathered_copper", "Weathered Copper"],
    ["emerald_dropper", "emerald_block", "Block of Emerald", ["#2dd36a", "#14913f"]],
    ["netherite", "ancient_debris", "Ancient Debris", ["#5e4740", "#3a2b2a"]],
    ["oxidized_copper", "waxed_oxidized_copper", "Oxidized Copper"],
    ["oxidized_cut_copper", "waxed_oxidized_cut_copper", "Oxidized Cut Copper"],
    ["copper_grate", "waxed_oxidized_copper_grate", "Oxidized Copper Grate"],
    ["crimson_hyphae", "crimson_hyphae", "Crimson Hyphae"],
    ["warped_hyphae", "warped_hyphae", "Warped Hyphae"],
    ["tinted_glass", "tinted_glass", "Tinted Glass"],
    ["resin", "resin_block", "Block of Resin"],
    ["resin_bricks", "chiseled_resin_bricks", "Chiseled Resin Bricks"],
    ["chiseled_copper", "waxed_oxidized_chiseled_copper", "Oxidized Chiseled Copper"],
    ["conduit", "conduit", "Conduit"],
    ["heavy_core", "heavy_core", "Heavy Core"],
    ["netherite_block", "netherite_block", "Block of Netherite"],
];

// The full vanilla name of a legacy gen's block where its `name` is not that: over 24 characters,
// or the waxed copper family, which is named by its look (every one of them is a WAXED block).
// It becomes the type's `fullName` (the gen block's hover name has no length limit).
export const LEGACY_FULL_NAME = {
    blackstone_bricks: "Polished Blackstone Bricks", waxed_copper: "Waxed Block of Copper", exposed_copper: "Waxed Exposed Copper",
    weathered_copper: "Waxed Weathered Copper", oxidized_copper: "Waxed Oxidized Copper", oxidized_cut_copper: "Waxed Oxidized Cut Copper",
    copper_grate: "Waxed Oxidized Copper Grate", chiseled_copper: "Waxed Oxidized Chiseled Copper",
};

const COLOURS = ["White", "Orange", "Magenta", "LightBlue", "Yellow", "Lime", "Pink", "Gray", "LightGray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black"];
const each = (suffix) => COLOURS.map((c) => c + suffix);
// a, b, c... -> a1, b1, c1, a2, b2... so a colour family is spread evenly over a stretch of the ladder
const zip = (...lists) => {
    const out = [];
    for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
    return out;
};

// The ladder, cheapest first, by USG function name. Plants and dirt at the bottom; then wood,
// stone crafts, wool, sandstone, ores, terracotta, the Nether, redstone, concrete and glass,
// quartz and prismarine, glazed terracotta and the End, rare items; the technical blocks (air,
// fire, portals, command blocks, bedrock...) are the "secret" top. Glass sits right above sand
// on purpose: the Auto-Smelt perk turns sand into glass, so glass must not be worth much more.
// Block of Gold, Diamond Ore and Emerald Ore sit with the diamond and emerald blocks, above the
// rare items (a flower pot or a cake must not sell for more than a diamond).
// The very top is the gens whose block is hard to mine (hardness factor > 1), in hardness order.
export const USG_ORDER = [
    // --- ground and plants
    "Dirt", "CoarseDirt", "Grass", "Sand", "RedSand", "Glass", "Gravel", "Cobblestone", "stone",
    "Dandelion", "Poppy", "OakSapling", "Fern", "DeadBush", "OakWood", "OakLeaves",
    "SpruceSapling", "BirchSapling", "Granite", "Diorite", "Andesite", "SpruceWood", "BirchWood",
    "SpruceLeaves", "BirchLeaves", "OakWoodPlank", "SpruceWoodPlank", "BirchWoodPlank",
    "SugarCanes", "Cactus", "WheatCrops", "Carrots", "Potatoes", "BeetrootBlock", "PumpkinStem", "MelonStem", "Cocoa",
    "Clay", "BlueOrchid", "Allium", "AzureBluet", "RedTulip", "OrangeTulip", "WhiteTulip", "PinkTulip", "OxeyeDaisy",
    "DoubleTallgrass", "LargeFern", "Sunflower", "Lilac", "RoseBush", "Peony",
    "LilyPad", "Vines", "BrownMushroom", "RedMushroom", "BrownMushroomBlock", "RedMushroomBlock",
    "Pumpkin", "MelonBlock", "SnowBlock", "Snow", "Ice",
    "Torch", "CraftingTable", "OakWoodSlab", "OakWoodsStairs", "OakFence", "WoodenButton", "WoodenPressurePlate",
    // --- the other woods and what is made of wood and cobblestone
    "JungleSapling", "AcaciaSapling", "DarkOakSapling", "JungleWood", "AcaciaWood", "DarkOakWood",
    "JungleLeaves", "AcaciaLeaves", "DarkOakLeaves", "AcaciaWoodPlank", "DarkOakWoodPlank",
    "SpruceWoodSlab", "BirchWoodSlab", "JungleWoodSlab", "AcaciaWoodSlab", "DarkOakWoodSlab",
    "SpruceWoodStairs", "BirchWoodStairs", "JungleWoodStairs", "AcaciaWoodStairs", "DarkOakStairs",
    "SpruceFence", "BirchFence", "JungleFence", "AcaciaFence", "DarkOakFence",
    "OakFenceGate", "SpruceFenceGate", "BirchFenceGate", "JungleFenceGate", "AcaciaFenceGate", "DarkOakFenceGate",
    "WoodenTrapdoor", "SpruceDoorBlock", "BirchDoorBlock", "JungleDoorBlock", "AcaciaDoorBlock", "DarkOakDoorBlock",
    "StandingSign", "Chest", "Bed", "HayBale", "Farmland", "GrassPath",
    "MossStone", "CobblestoneWall", "MossyCobblestoneWall", "CobbblestoneSlab", "StoneBricks", "StoneButton", "StonePressurePlate", "Furnace",
    "PolishedGranite", "polishedDiorite", "PolishedAndesite",
    // --- coal and iron, sandstone, bricks, stone bricks, wool, simple redstone
    "CoalOre", "IronOre",
    "Sandstone", "ChiseledSandstone", "SmoothSandstone", "SandstoneSlab", "SandstoneStairs",
    "RedSandstone", "ChiseledRedSandstone", "SmoothRedSandstone", "RedSandstoneSlab", "RedSandstoneStairs",
    "Bricks", "BrickSlab", "BrickStairs",
    "MossyStoneBricks", "CrackedStoneBricks", "ChiseledStoneBricks", "StoneBrickSlab", "StoneBrickStairs", "StoneSlab", "WoodenSlab",
    "GlassPane",
    ...zip(each("Wool"), each("Carpet")),
    "Bookshelff", "Lever", "RedstoneTorch", "TripwireHook", "Tripwire", "Cobweb",
    "ActivatorRail", "DetectorRail", "PoweredRail", "RedstoneWire", "NoteBlock", "Jukebox", "BoneBlock", "Sponge", "WetSponge",
    // --- terracotta and concrete powder, the deeper ores, the Nether, redstone machines
    "HardenedClay",
    ...zip(each("HardenedClay"), each("Concretepowder")),
    "GoldOre", "LapisLazuliOre", "BlockofCoal",
    "Netherrack", "SoulSand", "NetherWart", "Glowstone", "MagmaBlock", "NetherBrick", "NetherBrickFence", "NetherBrickSlab",
    "NetherBrickStairs", "NetherWartBlock", "RedNetherBrick", "NetherQuartzOre",
    "RedstoneLamp", "RedstoneRepeater", "RedstoneComparator", "DaylightSensor", "Dropper", "Dispenser",
    "Observer", "Piston", "StickyPiston", "WeightedPressurePlatelight",
    // --- concrete, stained glass, quartz, iron, prismarine
    ...zip(each("Concrete"), each("StainedGlass"), each("StainedGlassPane")),
    "HopperQuartzBlock", "ChiseledQuartzBlock", "PillarQuartzBlock", "QuartzSlab", "QuartzStairs",
    "IronBlock", "IronBars", "IronDoorBlock", "IronTrapdoor", "WeightedPressurePlateheavy", "Cauldron",
    "Prismarine", "PrismarineBricks", "DarkPrismarine", "SeaLantern",
    "Mycelium", "Podzol", "PackedIce", "SlimeBlock",
    // --- glazed terracotta, precious blocks, the End, rare items
    ...each("GlazedTerracotta"),
    "LapizLazuliBlock", "RedstoneBlock",
    "EndStone", "EndStoneBricks", "PurpurBlock", "PurpurPillar", "PurpurSlab", "PurpurStairs", "EndRod", "ChorusFlower",
    "TNT", "Anvil", "BrewingStand", "EnchantmentTable", "flowerpot", "MobHead", "CakeBlock", "FreestandingBanner", "TrappedChest",
    "FrostedIce", "StoneMonsterEgg", "CobblestoneMonsterEgg", "StoneBrickMonsterEgg", "MossyStoneBrickMonsterEgg", "CrackedStoneBrickMonsterEgg", "ChiseledStoneBrickMonsterEgg",
    ...each("ShulkerBlock"),
    "GoldBlock", "DiamondOre", "EmeraldOre", "DiamondBlock", "EmeraldBlock",
    // --- technical and unobtainable blocks: the secret top
    "Air", "Fire", "StructureVoid", "MonsterSpawner", "DragonEgg", "Beacon",
    // hardness factor > 1 (stand-in hardness for the unbreakable ones - see hardnessOf)
    "EnderChest", "FlowingWater", "FlowingLava", "Obisidian", "Bedrock", "Barrier", "EndPortalFrame", "CommandBlock",
    "ChainCommandBlock", "RepeatingCommandBlock", "StructureBlock", "NetherPortal", "EndPortal", "EndGateway",
];

// Gens that can only give ANOTHER gen's item: every double slab (Bedrock has no double slab item),
// the second of two gens that make the same thing, and the redstone ore (its mineral is also the
// Redstone Dust gen's item). They give `count` of the base gen's item, so their value per break is
// that count x the base's price - gen_roster slots each one in where that value falls.
//   fn: [base fn, count (expected per break)]
export const USG_LOCKED = {
    DoubleOakWoodSlab: ["OakWoodSlab", 2], DoubleSpruceWoodSlab: ["SpruceWoodSlab", 2], DoubleBirchWoodSlab: ["BirchWoodSlab", 2],
    DoubleJungleWoodSlab: ["JungleWoodSlab", 2], DoubleAcaciaWoodSlab: ["AcaciaWoodSlab", 2], DoubleDarkOakWoodSlab: ["DarkOakWoodSlab", 2],
    DoubleCobblestoneSlab: ["CobbblestoneSlab", 2], DoubleStoneSlab: ["StoneSlab", 2], DoubleWoodenSlab: ["WoodenSlab", 2],
    DoubleSandstoneSlab: ["SandstoneSlab", 2], DoubleRedSandstoneSlab: ["RedSandstoneSlab", 2], DoubleBrickSlab: ["BrickSlab", 2],
    DoubleStoneBrickSlab: ["StoneBrickSlab", 2], DoubleNetherBrickSlab: ["NetherBrickSlab", 2], DoubleQuartzSlab: ["QuartzSlab", 2],
    PurpurDoubleSlab: ["PurpurSlab", 2],
    DeadShrub: ["DeadBush", 2], InvertedDaylightSensor: ["DaylightSensor", 2], Wallmountedbanner: ["FreestandingBanner", 2],
    StillWater: ["FlowingWater", 2], StillLava: ["FlowingLava", 2],
    RedstoneOre: ["RedstoneWire", 4.5], // 4-5 redstone (+Fortune), the vanilla ore drop
};

// Gens (by gen id) whose block survival can never obtain - the owner: "the blocks that aren't possible
// to get in vanilla, like bedrock and command blocks, take them out of the shop and sell". The ladder is
// priced WITH them (so no other gen's price moves), then they are hidden: price 0, `legacy: true` +
// `unobtainable: true` (not in the Gen Shop or the creative menu, never another gen's `next`), their `next`
// the first sold gen paying as much per second (else the top one), like a legacy gen. A product that is
// one of these gens' own blocks (bedrock, farmland, petrified oak slab...) loses its sell price; the
// others (glass bottle, fire charge, buckets, crying obsidian, ender eye / pearl) keep theirs.
// A legacy gen standing on one of these blocks or on CREATIVE_ONLY_BLOCKS is treated the same way.
export const UNOBTAINABLE_GENS = [
    "farmland", "grass_path", "petrified_oak_slab", "petrified_oak_double_slab", "frosted_ice",
    "infested_stone", "infested_cobblestone", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks", "infested_chiseled_stone_bricks",
    "air", "fire", "structure_void", "mob_spawner", "flowing_water", "flowing_lava", "bedrock", "barrier", "end_portal_frame",
    "command_block", "chain_command_block", "repeating_command_block", "structure_block", "portal", "end_portal", "end_gateway", "water", "lava",
];
export const CREATIVE_ONLY_BLOCKS = "jigsaw light_block allow deny border_block reinforced_deepslate budding_amethyst spawner trial_spawner".split(" ");

// A gen is named after its block's vanilla Bedrock name: the catalog's, or VANILLA_NAME where the
// catalog's is not what Bedrock 1.26 calls it (tools/usg/vanilla_en_US.lang). A name longer than the
// 24 characters a gen name may have (it rides on every product's lore line) is shortened - NAME_OVERRIDE,
// else "Block of X" -> "X Block", "X Stained Glass Pane" -> "X Glass Pane" - and the full vanilla name
// becomes the type's `fullName` (the gen block's hover name, which has no length limit).
export const VANILLA_NAME = {
    // what `new ItemStack(id)` gives: a bed / banner item of data 0 is the WHITE bed / the BLACK banner
    Bed: "White Bed", FreestandingBanner: "Black Banner",
    // Bedrock's own wording (tile.daylight_detector_inverted.name, tile.monster_egg.*brick.name)
    InvertedDaylightSensor: "Daylight Detector Inverted", MossyStoneBrickMonsterEgg: "Infested Mossy Stone Brick",
    CrackedStoneBrickMonsterEgg: "Infested Cracked Stone Brick", ChiseledStoneBrickMonsterEgg: "Infested Chiseled Stone Brick",
};

// Names we choose instead: a unique name (two gens were both "Dead Bush" / "Water" / "Lava" /
// "Banner"), the owner's wording, or a short form of a vanilla name over 24 characters.
export const NAME_OVERRIDE = {
    DeadShrub: "Dead Shrub", FlowingWater: "Flowing Water", FlowingLava: "Flowing Lava", StillWater: "Water", StillLava: "Lava",
    Wallmountedbanner: "Black Wall Banner", EndGateway: "End Gateway", NetherPortal: "Nether Portal", Air: "Air", Fire: "Fire", MobHead: "Skeleton Skull",
    // short forms (the vanilla name is the fullName)
    InvertedDaylightSensor: "Inv. Daylight Detector", WeightedPressurePlateheavy: "Heavy Pressure Plate", WeightedPressurePlatelight: "Light Pressure Plate",
    DoubleWoodenSlab: "Petrified Oak Dbl Slab", DoubleRedSandstoneSlab: "Red Sandstone Dbl Slab",
    LightBlueConcretepowder: "Lt Blue Concrete Powder", LightGrayConcretepowder: "Lt Gray Concrete Powder",
    LightBlueGlazedTerracotta: "Light Blue Glazed Terra", LightGrayGlazedTerracotta: "Light Gray Glazed Terra", MagentaGlazedTerracotta: "Magenta Glazed Terra",
    MossyStoneBrickMonsterEgg: "Infested Mossy Bricks", CrackedStoneBrickMonsterEgg: "Infested Cracked Bricks",
    ChiseledStoneBrickMonsterEgg: "Infested Chiseled Bricks",
};

// Products the catalog left open or got wrong, decided by the lead: air has no item - "bottled air";
// the Wheat Crops and Beetroot gens give the crop their name promises (a ripe crop's produce), not seeds.
export const PRODUCT_OVERRIDE = { Air: "minecraft:glass_bottle", WheatCrops: "minecraft:wheat", BeetrootBlock: "minecraft:beetroot" };

// ------------------------------------------------------------------------------------------ hardness
// Vanilla destroy times of CURRENT Bedrock (the game is 1.26) - where Bedrock differs from Java it
// is Bedrock's: end stone bricks 0.8 (Java 3), every infested block 0.75 (Java: infested cobblestone
// 1), per minecraft.wiki's per-edition hardness rows; pistons are 1.5 since Bedrock 1.20.30 (Preview
// 1.20.20.21 raised them from 0.5, as Java 1.16 did). Re-checked 2026-09 against the gen review
// (tools/review/review_1..5). Blocks that cannot be
// mined in survival get a STAND-IN so their gen block can be: 50 for the unbreakable ones (bedrock,
// barrier, command/structure blocks, portal frame, portals) and liquids, 0 for air, fire and void.
export const STAND_IN_HARDNESS = {
    bedrock: 50, barrier: 50, end_portal_frame: 50, command_block: 50, chain_command_block: 50, repeating_command_block: 50,
    structure_block: 50, jigsaw: 50, portal: 50, end_portal: 50, end_gateway: 50,
    water: 50, flowing_water: 50, lava: 50, flowing_lava: 50, air: 0, fire: 0, soul_fire: 0, structure_void: 0, light_block: 0,
};

const H = {
    stone: 1.5, cobblestone: 2, mossy_cobblestone: 2, smooth_stone: 2, granite: 1.5, diorite: 1.5, andesite: 1.5,
    polished_granite: 1.5, polished_diorite: 1.5, polished_andesite: 1.5, stone_bricks: 1.5, mossy_stone_bricks: 1.5,
    cracked_stone_bricks: 1.5, chiseled_stone_bricks: 1.5,
    deepslate: 3, cobbled_deepslate: 3.5, polished_deepslate: 3.5, deepslate_bricks: 3.5, cracked_deepslate_bricks: 3.5,
    deepslate_tiles: 3.5, cracked_deepslate_tiles: 3.5, chiseled_deepslate: 3.5,
    tuff: 1.5, polished_tuff: 1.5, tuff_bricks: 1.5, chiseled_tuff: 1.5, chiseled_tuff_bricks: 1.5,
    calcite: 0.75, dripstone_block: 1.5, amethyst_block: 1.5,
    sandstone: 0.8, chiseled_sandstone: 0.8, cut_sandstone: 0.8, smooth_sandstone: 2,
    red_sandstone: 0.8, chiseled_red_sandstone: 0.8, cut_red_sandstone: 0.8, smooth_red_sandstone: 2,
    brick_block: 2, mud: 0.5, packed_mud: 1, mud_bricks: 1.5, resin_block: 0, resin_bricks: 1.5, chiseled_resin_bricks: 1.5,
    blackstone: 1.5, gilded_blackstone: 1.5, polished_blackstone: 2, chiseled_polished_blackstone: 1.5,
    polished_blackstone_bricks: 1.5, cracked_polished_blackstone_bricks: 1.5,
    basalt: 1.25, polished_basalt: 1.25, smooth_basalt: 1.25,
    netherrack: 0.4, crimson_nylium: 0.4, warped_nylium: 0.4, nether_brick: 2, red_nether_brick: 2,
    cracked_nether_bricks: 2, chiseled_nether_bricks: 2, soul_sand: 0.5, soul_soil: 0.5, magma: 0.5, glowstone: 0.3,
    shroomlight: 1, nether_wart_block: 1, warped_wart_block: 1,
    quartz_block: 0.8, chiseled_quartz_block: 0.8, quartz_pillar: 0.8, quartz_bricks: 0.8, smooth_quartz: 2,
    end_stone: 3, end_bricks: 0.8, purpur_block: 1.5, purpur_pillar: 1.5, // end stone bricks: Bedrock 0.8 (Java 3)
    prismarine: 1.5, prismarine_bricks: 1.5, dark_prismarine: 1.5, sea_lantern: 0.3,
    coal_ore: 3, iron_ore: 3, copper_ore: 3, gold_ore: 3, redstone_ore: 3, lapis_ore: 3, diamond_ore: 3, emerald_ore: 3,
    nether_gold_ore: 3, quartz_ore: 3, ancient_debris: 30,
    coal_block: 5, iron_block: 5, gold_block: 3, diamond_block: 5, emerald_block: 5, lapis_block: 3, redstone_block: 5,
    netherite_block: 50, raw_iron_block: 5, raw_copper_block: 5, raw_gold_block: 5,
    hardened_clay: 1.25, glass: 0.3, tinted_glass: 0.3, glass_pane: 0.3, ice: 0.5, packed_ice: 0.5, blue_ice: 2.8, frosted_ice: 0.5,
    dirt: 0.5, coarse_dirt: 0.5, dirt_with_roots: 0.5, podzol: 0.5, mycelium: 0.6, grass_block: 0.6, muddy_mangrove_roots: 0.7,
    farmland: 0.6, grass_path: 0.65, sand: 0.5, red_sand: 0.5, gravel: 0.6, clay: 0.6, snow: 0.2, snow_layer: 0.1,
    obsidian: 50, crying_obsidian: 50, sculk: 0.2, sculk_catalyst: 3,
    moss_block: 0.1, pale_moss_block: 0.1, sponge: 0.6, wet_sponge: 0.6, hay_block: 0.5, bone_block: 2, dried_kelp_block: 0.5,
    honeycomb_block: 0.6, slime: 0, melon_block: 1, pumpkin: 1, carved_pumpkin: 1, lit_pumpkin: 1,
    brown_mushroom_block: 0.2, red_mushroom_block: 0.2, mushroom_stem: 0.2,
    bookshelf: 1.5, chiseled_bookshelf: 1.5, crafting_table: 2.5, furnace: 3.5, blast_furnace: 3.5, smoker: 3.5, barrel: 2.5,
    loom: 2.5, smithing_table: 2.5, cartography_table: 2.5, fletching_table: 2.5, dispenser: 3.5, dropper: 3.5, observer: 3,
    crafter: 1.5, noteblock: 0.8, jukebox: 2, target: 0.5, redstone_lamp: 0.3, lodestone: 3.5, respawn_anchor: 50,
    beehive: 0.6, bee_nest: 0.3, piston: 1.5, sticky_piston: 1.5, creaking_heart: 10, conduit: 3, heavy_core: 10, // pistons: 1.5 since Bedrock 1.20.30
    // non-full blocks
    cactus: 0.4, cocoa: 0.2, vine: 0.2, chorus_flower: 0.4, web: 4, daylight_detector: 0.2, daylight_detector_inverted: 0.2,
    lever: 0.5, bed: 0.2, cake: 0.5, brewing_stand: 0.5, cauldron: 2, chest: 2.5, trapped_chest: 2.5, ender_chest: 22.5,
    anvil: 5, beacon: 3, enchanting_table: 5, dragon_egg: 3, mob_spawner: 5, iron_bars: 5, iron_door: 5, iron_trapdoor: 5,
    standing_banner: 1, wall_banner: 1, standing_sign: 1, oak_sign: 1, skeleton_skull: 1, skull: 1,
    cobblestone_wall: 2, mossy_cobblestone_wall: 2, nether_brick_fence: 2,
    brick_stairs: 2, stone_stairs: 2, normal_stone_stairs: 1.5, stone_brick_stairs: 1.5, mossy_stone_brick_stairs: 1.5,
    nether_brick_stairs: 2, sandstone_stairs: 0.8, red_sandstone_stairs: 0.8, quartz_stairs: 0.8, purpur_stairs: 1.5,
    // infested: Bedrock gives all of them the destroy time of its old monster_egg block, 0.75 (Java: cobblestone 1)
    infested_stone: 0.75, infested_cobblestone: 0.75, infested_stone_bricks: 0.75, infested_mossy_stone_bricks: 0.75,
    infested_cracked_stone_bricks: 0.75, infested_chiseled_stone_bricks: 0.75,
    tnt: 0, torch: 0, redstone_torch: 0, redstone_wire: 0, tripwire: 0, trip_wire: 0, tripwire_hook: 0, flower_pot: 0, end_rod: 0,
    unpowered_repeater: 0, unpowered_comparator: 0, repeater: 0, comparator: 0, waterlily: 0, reeds: 0, sugar_cane: 0,
    brown_mushroom: 0, red_mushroom: 0, nether_wart: 0, wheat: 0, carrots: 0, potatoes: 0, beetroot: 0, melon_stem: 0, pumpkin_stem: 0,
    deadbush: 0, short_dry_grass: 0, tall_dry_grass: 0, short_grass: 0, tall_grass: 0, fern: 0, large_fern: 0,
    sunflower: 0, lilac: 0, rose_bush: 0, peony: 0,
};
const WOODS = "oak spruce birch jungle acacia dark_oak mangrove cherry pale_oak bamboo crimson warped".split(" ");

/** The vanilla hardness of a block id (with or without namespace), or undefined when not known here. */
export function hardnessOf(blockId) {
    const id = String(blockId ?? "").replace(/^minecraft:/, "");
    if (id in STAND_IN_HARDNESS) return STAND_IN_HARDNESS[id];
    if (id in H) return H[id];
    const wooden = WOODS.some((w) => id.startsWith(w + "_") || id.startsWith("stripped_" + w + "_")) || id.startsWith("wooden_") || id === "trapdoor" || id === "fence_gate";
    if (/(^|_)(log|wood|planks|stem|hyphae)$/.test(id) || id === "bamboo_block" || id === "stripped_bamboo_block" || id === "bamboo_mosaic") return 2;
    if (/_door$/.test(id) || id === "trapdoor" || /_trapdoor$/.test(id)) return 3; // wooden (iron ones are listed above)
    if (/fence_gate$/.test(id) || /_fence$/.test(id)) return 2;
    if (/(^|_)leaves2?$/.test(id) || id === "leaves") return 0.2;
    if (/(^|_)sapling$/.test(id) || id === "sapling" || id === "bamboo_sapling") return 0;
    if (/_carpet$/.test(id)) return 0.1;
    if (/_stained_glass(_pane)?$/.test(id)) return 0.3;
    if (/_shulker_box$/.test(id)) return 2;
    if (/_wool$/.test(id)) return 0.8;
    if (/_concrete_powder$/.test(id)) return 0.5;
    if (/_concrete$/.test(id)) return 1.8;
    if (/_glazed_terracotta$/.test(id)) return 1.4;
    if (/_terracotta$/.test(id)) return 1.25;
    if (/_button$/.test(id) || /pressure_plate$/.test(id)) return 0.5;
    if (/(^|_)rail$/.test(id)) return 0.7;
    if (/(_double)?_slab$/.test(id)) return wooden ? 2 : 2; // Bedrock: every wooden and stone-type slab is 2
    if (/_stairs$/.test(id)) return wooden ? 2 : undefined;
    if (/_coral_block$/.test(id)) return 1.5;
    if (/_froglight$/.test(id)) return 0.3;
    if (/(^|_)(tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily_of_the_valley)$/.test(id)) return 0;
    if (/^deepslate_.*_ore$/.test(id)) return 4.5;
    if (/copper/.test(id) && !/ore/.test(id)) return 3;
    return undefined;
}

// Hard blocks pay more per block and regrow slower, so a slow block is not a trap. A late-game
// pickaxe mines anything up to hardness 9 about as fast as stone, so they all count as 1.
export const hardnessFactor = (h) => Math.max(1, h * 0.11);

// ------------------------------------------------------------------------------------------ ores
// What an ORE gen drops: its mineral, the vanilla count range, and the vanilla Fortune rule
// ("ore" = the ore multiplier, "add" = +0..level, capped at cap when there is one).
const ORE_DROPS = {
    coal_ore: { item: "coal", min: 1, max: 1, fortune: "ore" },
    iron_ore: { item: "raw_iron", min: 1, max: 1, fortune: "ore" },
    copper_ore: { item: "raw_copper", min: 2, max: 5, fortune: "ore" },
    gold_ore: { item: "raw_gold", min: 1, max: 1, fortune: "ore" },
    redstone_ore: { item: "redstone", min: 4, max: 5, fortune: "add" },
    lapis_ore: { item: "lapis_lazuli", min: 4, max: 9, fortune: "ore" },
    diamond_ore: { item: "diamond", min: 1, max: 1, fortune: "ore" },
    emerald_ore: { item: "emerald", min: 1, max: 1, fortune: "ore" },
    quartz_ore: { item: "quartz", min: 1, max: 1, fortune: "ore" },
    nether_gold_ore: { item: "gold_nugget", min: 2, max: 6, fortune: "ore" },
};
export function oreDrop(blockId) {
    const id = String(blockId ?? "").replace(/^minecraft:/, "").replace(/^deepslate_/, "");
    const d = ORE_DROPS[id];
    return d ? { ...d, item: `minecraft:${d.item}` } : undefined;
}

// ------------------------------------------------------------------------------------------ tools
// Which tool a block takes, vanilla: { kind, tier, needed } - tier 1 = any tool of that kind,
// needed = a fist or the wrong tool gets NOTHING (pickaxe blocks; a shovel for snow; shears for
// leaves, grass, dead bushes, vines and cobwebs, whose gen gives the block itself). undefined =
// anything goes. Checked against gens/tools.js for every gen on every run.
const PICK = (tier = 1, needed = true) => ({ kind: "pickaxe", tier, needed });
const TIER2 = /^(deepslate_)?(iron|copper|lapis)_ore$|^(iron|lapis|raw_iron|raw_copper)_block$|copper/;
const TIER3 = /^(deepslate_)?(gold|redstone|diamond|emerald)_ore$|^(gold|raw_gold|diamond|emerald)_block$/;
const TIER4 = new Set(["obsidian", "crying_obsidian", "ancient_debris", "netherite_block", "respawn_anchor"]);
const PICK_BY_HAND = new Set(["ice", "packed_ice", "blue_ice", "frosted_ice", "packed_mud", "conduit", "heavy_core", "piston", "sticky_piston", "stone_button"]);
const PICK_IDS = new Set(
    (
        "stone cobblestone mossy_cobblestone smooth_stone granite diorite andesite polished_granite polished_diorite polished_andesite " +
        "sandstone chiseled_sandstone cut_sandstone smooth_sandstone red_sandstone chiseled_red_sandstone cut_red_sandstone smooth_red_sandstone " +
        "brick_block nether_brick red_nether_brick netherrack magma quartz_block chiseled_quartz_block quartz_pillar smooth_quartz quartz_bricks " +
        "end_stone end_bricks purpur_block purpur_pillar prismarine prismarine_bricks dark_prismarine coal_ore deepslate_coal_ore nether_gold_ore " +
        "quartz_ore coal_block redstone_block hardened_clay furnace blast_furnace smoker dispenser dropper observer crafter hopper lodestone " +
        "bone_block stone_pressure_plate light_weighted_pressure_plate heavy_weighted_pressure_plate cauldron brewing_stand enchanting_table " +
        "ender_chest anvil mob_spawner iron_bars iron_door iron_trapdoor cobblestone_wall mossy_cobblestone_wall nether_brick_fence " +
        "deepslate cobbled_deepslate polished_deepslate deepslate_bricks cracked_deepslate_bricks deepslate_tiles cracked_deepslate_tiles " +
        "chiseled_deepslate tuff polished_tuff tuff_bricks chiseled_tuff chiseled_tuff_bricks calcite dripstone_block amethyst_block " +
        "blackstone gilded_blackstone polished_blackstone chiseled_polished_blackstone polished_blackstone_bricks cracked_polished_blackstone_bricks " +
        "basalt polished_basalt smooth_basalt mud_bricks resin_bricks chiseled_resin_bricks crimson_nylium warped_nylium " +
        "stone_bricks mossy_stone_bricks cracked_stone_bricks chiseled_stone_bricks cracked_nether_bricks chiseled_nether_bricks " +
        "stone_stairs normal_stone_stairs brick_stairs stone_brick_stairs nether_brick_stairs sandstone_stairs red_sandstone_stairs quartz_stairs purpur_stairs"
    ).split(" "),
);
const AXE_IDS = new Set(
    (
        "bookshelf chiseled_bookshelf crafting_table chest trapped_chest barrel loom smithing_table cartography_table fletching_table " +
        "noteblock jukebox beehive bee_nest pumpkin carved_pumpkin lit_pumpkin melon_block brown_mushroom_block red_mushroom_block " +
        "mushroom_stem daylight_detector daylight_detector_inverted standing_sign oak_sign standing_banner wall_banner chorus_flower cocoa creaking_heart " +
        "trapdoor fence_gate wooden_button wooden_pressure_plate bamboo_block stripped_bamboo_block bamboo_mosaic"
    ).split(" "),
);
const SHOVEL_IDS = new Set(
    "dirt coarse_dirt dirt_with_roots podzol mycelium grass_block muddy_mangrove_roots mud sand red_sand gravel clay soul_sand soul_soil farmland grass_path".split(" "),
);
const HOE_IDS = new Set("hay_block dried_kelp_block moss_block pale_moss_block nether_wart_block warped_wart_block shroomlight sponge wet_sponge sculk sculk_catalyst target".split(" "));
const SHEARS_NEEDED = new Set("web vine deadbush short_dry_grass tall_dry_grass short_grass tall_grass fern large_fern seagrass".split(" "));

// STAND-INS, not vanilla: blocks that cannot be mined in survival get obsidian's rule (diamond
// pickaxe) along with their stand-in hardness 50, so the top gens are mined like obsidian.
export const STAND_IN_TOOL = new Set(
    "bedrock barrier end_portal_frame command_block chain_command_block repeating_command_block structure_block jigsaw portal end_portal end_gateway water flowing_water lava flowing_lava".split(" "),
);

export function vanillaTool(blockId) {
    const id = String(blockId ?? "").replace(/^minecraft:/, "");
    if (TIER4.has(id) || STAND_IN_TOOL.has(id)) return PICK(4);
    if (TIER3.test(id)) return PICK(3);
    if (TIER2.test(id)) return PICK(2);
    if (PICK_BY_HAND.has(id)) return PICK(1, false);
    if (id === "snow" || id === "snow_layer") return { kind: "shovel", tier: 1, needed: true };
    if (SHEARS_NEEDED.has(id) || /(^|_)leaves2?$/.test(id)) return { kind: "shears", tier: 1, needed: true };
    if (/_wool$/.test(id)) return { kind: "shears", tier: 1, needed: false };
    if (PICK_IDS.has(id) || /_(concrete|terracotta|coral_block)$/.test(id) || /^infested_/.test(id) === false && /(_double)?_slab$/.test(id) && !isWooden(id)) {
        return PICK(1);
    }
    if (/(_shulker_box|(^|_)rail)$/.test(id)) return PICK(1, false);
    if (AXE_IDS.has(id) || isWooden(id)) return { kind: "axe", tier: 1, needed: false };
    if (SHOVEL_IDS.has(id) || /_concrete_powder$/.test(id)) return { kind: "shovel", tier: 1, needed: false };
    if (HOE_IDS.has(id)) return { kind: "hoe", tier: 1, needed: false };
    return undefined;
}

function isWooden(id) {
    if (id === "melon_stem" || id === "pumpkin_stem") return false; // plants, not logs
    if (/(^|_)(log|wood|planks|stem|hyphae)$/.test(id)) return true;
    if (id === "petrified_oak_slab" || id === "petrified_oak_double_slab") return false; // a stone slab that looks like wood
    return /(_door|_trapdoor|_fence|_fence_gate|_slab|_double_slab|_stairs|_button|_pressure_plate|_sign)$/.test(id) && WOODS.some((w) => id.startsWith(w + "_"));
}
