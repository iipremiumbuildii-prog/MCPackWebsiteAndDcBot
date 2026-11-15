// Builds catalog_a.json: USG generators whose function name starts with A-L.
// Input: extract_a.json (from extract_a.mjs). Hand-checked mapping table below.
// Conventions agreed with usg-catalog-b (see report): map by the gen's NAME when the legacy data value disagrees,
// notes prefixes "ORIGINAL MISMATCH:" (data value places another block) / "ORIGINAL BROKEN:" (id never existed),
// proposal = null for full/shape, notes = "" when clean.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = JSON.parse(fs.readFileSync(path.join(here, 'extract_a.json'), 'utf8'));

const M = {}; // fn -> { block, item, kind, name, notes, proposal }
const mc = s => (s == null ? null : 'minecraft:' + s);
function put(fn, block, item, kind, name, notes = '', proposal = null) {
  if (M[fn]) throw new Error('dup mapping ' + fn);
  M[fn] = { block: mc(block), item: mc(item), kind, name, notes, proposal };
}
const full = (fn, id, name, notes) => put(fn, id, id, 'full', name, notes);
const shape = (fn, id, name, notes) => put(fn, id, id, 'shape', name, notes);

// ---- colour families (legacy colour data: 0 white .. 15 black; 8 = light gray "silver") ----
const COLORS = {
  Black: ['black', 'Black'], Blue: ['blue', 'Blue'], Brown: ['brown', 'Brown'], Cyan: ['cyan', 'Cyan'],
  Gray: ['gray', 'Gray'], Green: ['green', 'Green'], LightBlue: ['light_blue', 'Light Blue'],
  LightGray: ['light_gray', 'Light Gray'], Lime: ['lime', 'Lime'],
};
for (const [pre, [c, C]] of Object.entries(COLORS)) {
  shape(pre + 'Carpet', c + '_carpet', C + ' Carpet');
  full(pre + 'Concrete', c + '_concrete', C + ' Concrete');
  full(pre + 'Concretepowder', c + '_concrete_powder', C + ' Concrete Powder');
  // light gray glazed terracotta keeps the legacy id "silver_glazed_terracotta" in 1.26.51
  full(pre + 'GlazedTerracotta', (c === 'light_gray' ? 'silver' : c) + '_glazed_terracotta', C + ' Glazed Terracotta');
  full(pre + 'HardenedClay', c + '_terracotta', C + ' Terracotta');
  full(pre + 'ShulkerBlock', c + '_shulker_box', C + ' Shulker Box');
  full(pre + 'StainedGlass', c + '_stained_glass', C + ' Stained Glass');
  shape(pre + 'StainedGlassPane', c + '_stained_glass_pane', C + ' Stained Glass Pane');
  full(pre + 'Wool', c + '_wool', C + ' Wool');
}
M.CyanConcretepowder.notes = 'ORIGINAL MISMATCH: command uses concrete_powder data 8 = LIGHT GRAY (cyan is 9), so the original Cyan gen made the same block as LightGrayConcretepowder. Mapped to cyan by name so the two gens stay distinct.';
M.LightGrayGlazedTerracotta.notes = 'Modern id is still minecraft:silver_glazed_terracotta (no light_gray_glazed_terracotta id exists in 1.26.51).';

// ---- wood families (legacy wood_type data: 0 oak,1 spruce,2 birch,3 jungle,4 acacia,5 dark_oak) ----
const WOODS = { Acacia: ['acacia', 'Acacia'], Birch: ['birch', 'Birch'], DarkOak: ['dark_oak', 'Dark Oak'], Jungle: ['jungle', 'Jungle'] };
const woodNote = (w, W) => `Legacy "wood" is Bedrock's 6-sided bark block = modern minecraft:${w}_wood ("${W} Wood"). ` +
  `The Java-1.12 list this pack copied called the LOG "${W} Wood"; alt minecraft:${w}_log.`;
for (const [pre, [w, W]] of Object.entries(WOODS)) {
  shape(pre + 'DoorBlock', w + '_door', W + ' Door', 'Door BLOCK; the door item has the same id.');
  shape(pre + 'Fence', w + '_fence', W + ' Fence');
  shape(pre + 'FenceGate', w + '_fence_gate', W + ' Fence Gate');
  full(pre + 'Leaves', w + '_leaves', W + ' Leaves');
  shape(pre + 'Sapling', w + '_sapling', W + ' Sapling');
  full(pre + 'Wood', w + '_wood', W + ' Wood', woodNote(w, W));
  put('Double' + pre + 'WoodSlab', w + '_double_slab', w + '_slab', 'full', W + ' Double Slab',
    `No double-slab item exists; item = the single ${W} Slab (breaking a double slab drops 2 slabs, so consider giving 2).`);
}
// names that do not follow the family pattern
full('AcaciaWoodPlank', 'acacia_planks', 'Acacia Planks');
full('BirchWoodPlank', 'birch_planks', 'Birch Planks');
full('DarkOakWoodPlank', 'dark_oak_planks', 'Dark Oak Planks');
shape('AcaciaWoodSlab', 'acacia_slab', 'Acacia Slab');
shape('BirchWoodSlab', 'birch_slab', 'Birch Slab');
shape('DarkOakWoodSlab', 'dark_oak_slab', 'Dark Oak Slab');
shape('JungleWoodSlab', 'jungle_slab', 'Jungle Slab');
shape('AcaciaWoodStairs', 'acacia_stairs', 'Acacia Stairs');
shape('BirchWoodStairs', 'birch_stairs', 'Birch Stairs');
shape('DarkOakStairs', 'dark_oak_stairs', 'Dark Oak Stairs');
shape('JungleWoodStairs', 'jungle_stairs', 'Jungle Stairs');
put('DoubleOakWoodSlab', 'oak_double_slab', 'oak_slab', 'full', 'Oak Double Slab',
  'No double-slab item exists; item = the single Oak Slab (breaking a double slab drops 2 slabs, so consider giving 2).');
put('DoubleSpruceWoodSlab', 'spruce_double_slab', 'spruce_slab', 'full', 'Spruce Double Slab',
  'No double-slab item exists; item = the single Spruce Slab (breaking a double slab drops 2 slabs, so consider giving 2).');

// ---- stone-slab doubles (Bedrock stone_slab_type: 0 smooth_stone,1 sandstone,2 wood,3 cobblestone,4 brick,5 stone_brick,6 quartz,7 nether_brick) ----
const dslab = (fn, base, Name, extra = '') => put(fn, base + '_double_slab', base + '_slab', 'full', Name + ' Double Slab',
  (extra ? extra + ' ' : '') + `No double-slab item exists; item = the single ${Name} Slab (breaking a double slab drops 2 slabs, so consider giving 2).`);
dslab('DoubleBrickSlab', 'brick', 'Brick');
dslab('DoubleCobblestoneSlab', 'cobblestone', 'Cobblestone');
dslab('DoubleNetherBrickSlab', 'nether_brick', 'Nether Brick',
  'ORIGINAL MISMATCH: double_stone_block_slab data 6 is QUARTZ in Bedrock (the pack used Java order where 6 = nether brick), so the original gen made quartz double slabs. Mapped by name.');
dslab('DoubleQuartzSlab', 'quartz', 'Quartz',
  'ORIGINAL MISMATCH: double_stone_block_slab data 7 is NETHER BRICK in Bedrock (the pack used Java order where 7 = quartz), so the original gen made nether brick double slabs. Mapped by name.');
dslab('DoubleRedSandstoneSlab', 'red_sandstone', 'Red Sandstone');
dslab('DoubleSandstoneSlab', 'sandstone', 'Sandstone');
dslab('DoubleStoneBrickSlab', 'stone_brick', 'Stone Brick');
dslab('DoubleStoneSlab', 'smooth_stone', 'Smooth Stone',
  'Legacy double_stone_block_slab data 0 = smooth stone (Bedrock lang "Smooth Stone Slab"); the plain-stone variant is minecraft:normal_stone_double_slab / normal_stone_slab if the owner means cobble-less "Stone Slab".');
dslab('DoubleWoodenSlab', 'petrified_oak', 'Petrified Oak',
  'Legacy double_stone_block_slab data 2 = the "wood" STONE slab = petrified oak (looks like oak, mines like stone; Bedrock lang calls it "Wooden Slab"). Not a duplicate of DoubleOakWoodSlab (that is oak_double_slab).');

// ---- single slabs / stairs ----
shape('BrickSlab', 'brick_slab', 'Brick Slab');
shape('CobbblestoneSlab', 'cobblestone_slab', 'Cobblestone Slab', 'Function name typo "Cobbblestone" in the source pack.');
shape('BrickStairs', 'brick_stairs', 'Brick Stairs');

// ---- stone variants ----
full('Andesite', 'andesite', 'Andesite');
full('Diorite', 'diorite', 'Diorite');
full('Granite', 'granite', 'Granite');
full('Cobblestone', 'cobblestone', 'Cobblestone');
shape('CobblestoneWall', 'cobblestone_wall', 'Cobblestone Wall');
full('ChiseledStoneBricks', 'chiseled_stone_bricks', 'Chiseled Stone Bricks');
full('CrackedStoneBricks', 'cracked_stone_bricks', 'Cracked Stone Bricks');
full('CobblestoneMonsterEgg', 'infested_cobblestone', 'Infested Cobblestone', 'Silverfish hides inside; breaking it in survival spawns a silverfish and drops nothing (silk touch gives the block).');
full('ChiseledStoneBrickMonsterEgg', 'infested_chiseled_stone_bricks', 'Infested Chiseled Stone Bricks', 'Silverfish hides inside; breaking it in survival spawns a silverfish and drops nothing (silk touch gives the block).');
full('CrackedStoneBrickMonsterEgg', 'infested_cracked_stone_bricks', 'Infested Cracked Stone Bricks', 'Silverfish hides inside; breaking it in survival spawns a silverfish and drops nothing (silk touch gives the block).');
full('Bricks', 'brick_block', 'Bricks', 'Modern id is still minecraft:brick_block in 1.26.51.');
full('ChiseledQuartzBlock', 'chiseled_quartz_block', 'Chiseled Quartz Block');
full('HopperQuartzBlock', 'quartz_block', 'Block of Quartz',
  'Odd source name "HopperQuartzBlock" but the command places a plain Block of Quartz (quartz_block data 0). The pack has no separate QuartzBlock gen and no Hopper gen, so this looks like two list entries merged; treat it as the Block of Quartz gen.');
full('ChiseledRedSandstone', 'chiseled_red_sandstone', 'Chiseled Red Sandstone');
full('ChiseledSandstone', 'chiseled_sandstone', 'Chiseled Sandstone');
full('DarkPrismarine', 'dark_prismarine', 'Dark Prismarine',
  'ORIGINAL MISMATCH: prismarine data 2 is PRISMARINE BRICKS in Bedrock (0 rough, 1 dark, 2 bricks; the pack used Java order where 2 = dark), so the original gen made prismarine bricks. Mapped by name.');
full('EndStone', 'end_stone', 'End Stone');
full('EndStoneBricks', 'end_bricks', 'End Stone Bricks', 'Modern id is minecraft:end_bricks.');
full('Bedrock', 'bedrock', 'Bedrock', 'Unbreakable in survival; item obtainable only via commands/creative.');

// ---- dirt / natural ----
full('CoarseDirt', 'coarse_dirt', 'Coarse Dirt');
full('Dirt', 'dirt', 'Dirt');
full('Grass', 'grass_block', 'Grass Block', 'Legacy id "grass" = the grass BLOCK (modern minecraft:grass_block), not the plant (that is short_grass).');
put('GrassPath', 'grass_path', 'grass_path', 'shape', 'Dirt Path', 'Modern id is still minecraft:grass_path (display name "Dirt Path"). Item exists but is not in the creative menu; placed paths revert to dirt when a solid block is on top. Alt item minecraft:dirt.');
put('Farmland', 'farmland', 'farmland', 'shape', 'Farmland', 'Item exists but is not in the creative menu; placed farmland dries back to dirt without water/crops and turns to dirt when jumped on. Alt item minecraft:dirt.');
full('Gravel', 'gravel', 'Gravel');
full('Clay', 'clay', 'Clay', 'Clay BLOCK; breaking it drops 4 clay_ball.');
full('Ice', 'ice', 'Ice');
put('FrostedIce', 'frosted_ice', 'frosted_ice', 'full', 'Frosted Ice', 'minecraft:frosted_ice IS in the 1.26.51 item list (not in creative); placed frosted ice melts to water within seconds-minutes. Alt item minecraft:ice.');
full('BoneBlock', 'bone_block', 'Bone Block');
full('HayBale', 'hay_block', 'Hay Bale');
full('Glowstone', 'glowstone', 'Glowstone', 'Breaking it drops glowstone_dust; the block item is minecraft:glowstone.');
full('HardenedClay', 'hardened_clay', 'Terracotta', 'Modern id is still minecraft:hardened_clay (display name "Terracotta").');

// ---- ores & mineral blocks ----
full('CoalOre', 'coal_ore', 'Coal Ore');
full('DiamondOre', 'diamond_ore', 'Diamond Ore');
full('EmeraldOre', 'emerald_ore', 'Emerald Ore');
full('GoldOre', 'gold_ore', 'Gold Ore');
full('IronOre', 'iron_ore', 'Iron Ore');
full('LapisLazuliOre', 'lapis_ore', 'Lapis Lazuli Ore');
full('BlockofCoal', 'coal_block', 'Block of Coal');
full('DiamondBlock', 'diamond_block', 'Block of Diamond');
full('EmeraldBlock', 'emerald_block', 'Block of Emerald');
full('GoldBlock', 'gold_block', 'Block of Gold');
full('IronBlock', 'iron_block', 'Block of Iron');
full('LapizLazuliBlock', 'lapis_block', 'Block of Lapis Lazuli', 'Function name typo "Lapiz" in the source pack.');

// ---- plants ----
shape('Allium', 'allium', 'Allium');
shape('AzureBluet', 'azure_bluet', 'Azure Bluet');
shape('BlueOrchid', 'blue_orchid', 'Blue Orchid');
shape('Dandelion', 'dandelion', 'Dandelion');
shape('Lilac', 'lilac', 'Lilac', 'Two blocks tall.');
shape('LargeFern', 'large_fern', 'Large Fern', 'Two blocks tall.');
shape('DoubleTallgrass', 'tall_grass', 'Tall Grass', 'Legacy double_plant data 2 = two-block tall grass = modern minecraft:tall_grass (the one-block plant is short_grass).');
shape('Fern', 'fern', 'Fern', 'Legacy tallgrass data 2 = fern.');
shape('DeadBush', 'deadbush', 'Dead Bush');
shape('DeadShrub', 'deadbush', 'Dead Bush', 'DUPLICATE: identical command to DeadBush (setblock deadbush), so both gens make the same product. (Legacy tallgrass data 0 "Shrub" was not used.)');
shape('BrownMushroom', 'brown_mushroom', 'Brown Mushroom');
full('BrownMushroomBlock', 'brown_mushroom_block', 'Brown Mushroom Block', 'Legacy data 0 places the all-pores variant (lang "Mushroom"); the item places the all-cap variant. Breaking it drops 0-2 brown_mushroom without silk touch.');
shape('Cactus', 'cactus', 'Cactus', 'Pops off if a block is beside it; needs sand to be placed by a player.');
shape('ChorusFlower', 'chorus_flower', 'Chorus Flower', 'Pops off unless it sits on end stone / chorus plant.');
shape('Cobweb', 'web', 'Cobweb', 'Modern id is still minecraft:web. Breaking without shears/silk touch drops string.');
put('Cocoa', 'cocoa', 'cocoa_beans', 'shape', 'Cocoa', 'Crop block; placer item is minecraft:cocoa_beans. Needs a jungle log beside it, so a setblock on top of a gen pops off and drops beans.');
put('Carrots', 'carrots', 'carrot', 'shape', 'Carrots', 'Crop block; placer item (and produce) is minecraft:carrot.');
put('BeetrootBlock', 'beetroot', 'beetroot_seeds', 'shape', 'Beetroot', 'Crop block; placer item is minecraft:beetroot_seeds (an age-0 crop drops only seeds). Produce alternative: minecraft:beetroot.');
put('LilyPad', 'waterlily', 'waterlily', 'shape', 'Lily Pad', 'Modern id is still minecraft:waterlily. Only survives on water.');
// (saplings/leaves/wood/doors/fences come from the wood family loop)

// ---- utility / redstone / misc ----
shape('ActivatorRail', 'activator_rail', 'Activator Rail');
shape('DetectorRail', 'detector_rail', 'Detector Rail');
shape('Anvil', 'anvil', 'Anvil');
full('Beacon', 'beacon', 'Beacon');
full('Barrier', 'barrier', 'Barrier', 'Technical block: invisible unless held, unbreakable in survival; item obtainable only via commands/creative.');
put('Bed', 'bed', 'bed', 'shape', 'Bed', 'Item minecraft:bed with data 0 is the White Bed (colour is item data / block entity). Two blocks long.');
full('Bookshelff', 'bookshelf', 'Bookshelf', 'Function name typo "Bookshelff" in the source pack. Breaking without silk touch drops 3 books.');
shape('BrewingStand', 'brewing_stand', 'Brewing Stand', 'Item id is minecraft:brewing_stand in 1.26.51.');
put('CakeBlock', 'cake', 'cake', 'shape', 'Cake', 'Cake BLOCK; item has the same id.');
shape('Cauldron', 'cauldron', 'Cauldron', 'Item id is minecraft:cauldron in 1.26.51.');
full('ChainCommandBlock', 'chain_command_block', 'Chain Command Block', 'Operator/creative-only block; useless to survival players.');
full('CommandBlock', 'command_block', 'Command Block', 'Operator/creative-only block; useless to survival players.');
shape('Chest', 'chest', 'Chest');
full('CraftingTable', 'crafting_table', 'Crafting Table');
shape('DaylightSensor', 'daylight_detector', 'Daylight Detector');
put('InvertedDaylightSensor', 'daylight_detector_inverted', 'daylight_detector', 'shape', 'Inverted Daylight Detector',
  'SHARED ITEM: daylight_detector_inverted has no item; it is a Daylight Detector toggled by interacting, so item = minecraft:daylight_detector (same product as DaylightSensor). Vanilla lang name "Daylight Detector Inverted".');
full('Dispenser', 'dispenser', 'Dispenser');
full('Dropper', 'dropper', 'Dropper');
shape('DragonEgg', 'dragon_egg', 'Dragon Egg', 'Has gravity and teleports when hit.');
shape('EnchantmentTable', 'enchanting_table', 'Enchanting Table');
shape('EnderChest', 'ender_chest', 'Ender Chest', 'Breaking without silk touch drops 8 obsidian.');
shape('EndPortalFrame', 'end_portal_frame', 'End Portal Frame', 'Unbreakable in survival; item obtainable only via commands/creative.');
shape('EndRod', 'end_rod', 'End Rod');
put('FreestandingBanner', 'standing_banner', 'banner', 'shape', 'Banner',
  'Standing banner BLOCK; item is minecraft:banner (Bedrock banner item data 0 = BLACK banner, 15 = white). Same item as the Wallmountedbanner gen. Two blocks tall.');
full('Furnace', 'furnace', 'Furnace');
full('Glass', 'glass', 'Glass', 'Breaking without silk touch drops nothing.');
shape('GlassPane', 'glass_pane', 'Glass Pane', 'Breaking without silk touch drops nothing.');
shape('IronBars', 'iron_bars', 'Iron Bars');
shape('IronDoorBlock', 'iron_door', 'Iron Door', 'Door BLOCK; the door item has the same id.');
shape('IronTrapdoor', 'iron_trapdoor', 'Iron Trapdoor');
full('Jukebox', 'jukebox', 'Jukebox');
shape('Lever', 'lever', 'Lever');
shape('flowerpot', 'flower_pot', 'Flower Pot', 'Lower-case function name "flowerpot" in the source pack.');

// ---- no item form ----
put('Air', 'air', null, 'noitem', 'Air', 'Air has no item; the original gen just keeps the space above it empty.',
  'none - nothing sensible; air has no item and a gen that yields nothing has no value (if a product is mandatory, the lead must pick a placeholder).');
put('Fire', 'fire', null, 'noitem', 'Fire', '',
  'minecraft:fire_charge - the item that places fire when used (flint_and_steel also places fire but is a tool with durability).');
put('FlowingLava', 'flowing_lava', null, 'noitem', 'Lava', 'SHARED PRODUCT: same proposal as the StillLava gen (lava).',
  'minecraft:lava_bucket - the item that places lava.');
put('FlowingWater', 'flowing_water', null, 'noitem', 'Water', 'SHARED PRODUCT: same proposal as the StillWater gen (water).',
  'minecraft:water_bucket - the item that places water.');
put('EndPortal', 'end_portal', null, 'noitem', 'End Portal', 'End portal blocks have no item and are only made by filling 12 frames with eyes.',
  'minecraft:ender_eye - the item that activates an End Portal (the frame itself already has its own EndPortalFrame gen).');
put('EndGateway', null, null, 'broken', 'End Gateway',
  'ORIGINAL BROKEN: the function is only "say endgateway generator doesnt work" - it never placed anything. minecraft:end_gateway exists in-game (lang tile.end_gateway.name) but is NOT in vanilla-data 1.26.51 MinecraftBlockTypes and has no item, so block = null.',
  'minecraft:ender_pearl - thematic stand-in (gateways are entered by throwing an ender pearl); no real item form exists. Use "none" and drop the gen if the owner prefers.');

// ---------------------------------------------------------------------------------------------
const out = [];
const missing = [];
for (const e of ext) {
  const m = M[e.fn];
  if (!m) { missing.push(e.fn); continue; }
  out.push({ usg: e.usg, fn: e.fn, command: e.command, name: m.name, block: m.block, item: m.item, kind: m.kind,
    proposal: (m.kind === 'noitem' || m.kind === 'broken') ? m.proposal : null, notes: m.notes || '' });
}
const extra = Object.keys(M).filter(fn => !ext.some(e => e.fn === fn));
if (missing.length || extra.length) {
  console.error('missing mappings:', missing.join(', ') || '-');
  console.error('mappings for unknown fns:', extra.join(', ') || '-');
  process.exit(1);
}
fs.writeFileSync(path.join(here, 'catalog_a.json'), JSON.stringify(out, null, 2) + '\n');
console.log('wrote catalog_a.json with', out.length, 'entries');
