// Builds tools/usg/catalog_b.json: every USG generator whose function name starts with M-Z,
// mapped to the MODERN (1.26.51) block + item it stands for. Run validate_b.mjs afterwards.
// Usage: node tools/usg/build_catalog_b.mjs
import fs from 'node:fs';
import path from 'node:path';
import { HERE, loadFunctions, loadBlocks, loadUsgLang, isHalfB } from './lib_b.mjs';

const mc = (id) => (id ? `minecraft:${id}` : null);
// F = full cube, S = shape (non-full), N = no item form, B = original gen broken beyond repair
const F = 'full', S = 'shape', N = 'noitem';
// e(block, item, kind, name, notes, proposal); item "=" means same id as the block
const e = (block, item, kind, name, notes = '', proposal = null) => ({
  block: mc(block), item: item === '=' ? mc(block) : mc(item), kind, name, notes, proposal,
});

const MIS = 'ORIGINAL MISMATCH: ';
const DBL = 'double slab has no item form; item = the single slab (breaking a double slab drops 2).';
const OP = 'operator/creative-only block: the item exists but only works for operators with cheats on.';

const T = {
  MagmaBlock: e('magma', '=', F, 'Magma Block'),
  MelonBlock: e('melon_block', '=', F, 'Melon'),
  MelonStem: e('melon_stem', 'melon_seeds', S, 'Melon Stem', 'stem block has no item; melon_seeds is the item that plants it.'),
  MobHead: e('skeleton_skull', '=', S, 'Skeleton Skull', 'legacy "skull" block with no tile data = skeleton skull; modern flattened id skeleton_skull.'),
  MonsterSpawner: e('mob_spawner', '=', F, 'Monster Spawner', 'empty spawner (no mob set). The mob_spawner item exists but is creative-only in vanilla (never drops, even with silk touch).'),
  MossStone: e('mossy_cobblestone', '=', F, 'Mossy Cobblestone', '"Moss Stone" is the old name of Mossy Cobblestone.'),
  MossyCobblestoneWall: e('mossy_cobblestone_wall', '=', S, 'Mossy Cobblestone Wall', 'legacy cobblestone_wall 1 = mossy.'),
  MossyStoneBrickMonsterEgg: e('infested_mossy_stone_bricks', '=', F, 'Infested Mossy Stone Brick', 'legacy monster_egg 3 = mossy stone brick; vanilla lang spells it "Brick" (singular).'),
  MossyStoneBricks: e('mossy_stone_bricks', '=', F, 'Mossy Stone Bricks', 'legacy stonebrick 1.'),
  Mycelium: e('mycelium', '=', F, 'Mycelium'),
  NetherBrick: e('nether_brick', '=', F, 'Nether Bricks', 'the block minecraft:nether_brick (lang "Nether Bricks"); not minecraft:netherbrick, which is the Nether Brick ingot item.'),
  NetherBrickFence: e('nether_brick_fence', '=', S, 'Nether Brick Fence'),
  NetherBrickSlab: e('nether_brick_slab', '=', S, 'Nether Brick Slab', MIS + 'Bedrock legacy stone_block_slab 6 = QUARTZ slab (7 = nether brick); the pack used the Java order. Mapped by name; the original gen actually placed a quartz slab.'),
  NetherBrickStairs: e('nether_brick_stairs', '=', S, 'Nether Brick Stairs'),
  NetherPortal: e('portal', null, N, 'Nether Portal', 'portal block has no item form; a lone setblock portal block breaks on the next neighbour update (no obsidian frame). Lang calls it "Portal".',
    'minecraft:crying_obsidian - purple portal-looking obsidian, stackable, and no other USG gen makes it (plain obsidian would duplicate the Obsidian gen; flint_and_steel does not stack).'),
  NetherQuartzOre: e('quartz_ore', '=', F, 'Nether Quartz Ore'),
  NetherWart: e('nether_wart', '=', S, 'Nether Wart', 'crop block; the nether_wart item is also its planter (plant on soul sand).'),
  NetherWartBlock: e('nether_wart_block', '=', F, 'Nether Wart Block'),
  Netherrack: e('netherrack', '=', F, 'Netherrack'),
  NoteBlock: e('noteblock', '=', F, 'Note Block'),
  OakFence: e('oak_fence', '=', S, 'Oak Fence'),
  OakFenceGate: e('fence_gate', '=', S, 'Oak Fence Gate', 'the oak fence gate id is still minecraft:fence_gate.'),
  OakLeaves: e('oak_leaves', '=', F, 'Oak Leaves', 'legacy leaves 0.'),
  OakSapling: e('oak_sapling', '=', S, 'Oak Sapling', 'legacy sapling 0.'),
  OakWood: e('oak_wood', '=', F, 'Oak Wood', 'legacy Bedrock "wood" = the 6-sided bark block, which is what "Oak Wood" means today. The Java-1.12 list this pack copied called the LOG "Oak Wood"; alt minecraft:oak_log.'),
  OakWoodPlank: e('oak_planks', '=', F, 'Oak Planks', 'legacy planks 0.'),
  OakWoodSlab: e('oak_slab', '=', S, 'Oak Slab', 'legacy wooden_slab 0.'),
  OakWoodsStairs: e('oak_stairs', '=', S, 'Oak Stairs'),
  Obisidian: e('obsidian', '=', F, 'Obsidian', 'function/gen name is misspelled "Obisidian" in the pack.'),
  Observer: e('observer', '=', F, 'Observer'),
  OrangeTulip: e('orange_tulip', '=', S, 'Orange Tulip', 'legacy red_flower 5.'),
  OxeyeDaisy: e('oxeye_daisy', '=', S, 'Oxeye Daisy', 'legacy red_flower 8.'),
  PackedIce: e('packed_ice', '=', F, 'Packed Ice'),
  Peony: e('peony', '=', S, 'Peony', 'legacy double_plant 5 (two blocks tall).'),
  PillarQuartzBlock: e('quartz_pillar', '=', F, 'Quartz Pillar', 'legacy quartz_block 2 = lines/pillar.'),
  PinkTulip: e('pink_tulip', '=', S, 'Pink Tulip', 'legacy red_flower 7.'),
  Piston: e('piston', '=', F, 'Piston', 'full cube while retracted.'),
  Podzol: e('podzol', '=', F, 'Podzol'),
  PolishedAndesite: e('polished_andesite', '=', F, 'Polished Andesite', 'legacy stone 6.'),
  PolishedGranite: e('polished_granite', '=', F, 'Polished Granite', 'legacy stone 2.'),
  Poppy: e('poppy', '=', S, 'Poppy', 'legacy red_flower 0.'),
  Potatoes: e('potatoes', 'potato', S, 'Potatoes', 'crop block has no item; the potato item plants it.'),
  PoweredRail: e('golden_rail', '=', S, 'Powered Rail', 'modern id is still minecraft:golden_rail.'),
  Prismarine: e('prismarine', '=', F, 'Prismarine', 'legacy prismarine 0.'),
  PrismarineBricks: e('prismarine_bricks', '=', F, 'Prismarine Bricks', MIS + 'Bedrock legacy prismarine 1 = DARK prismarine (2 = bricks); the pack used the Java order. Mapped by name; the original gen actually placed dark prismarine.'),
  Pumpkin: e('pumpkin', '=', F, 'Pumpkin', 'uncarved pumpkin.'),
  PumpkinStem: e('pumpkin_stem', 'pumpkin_seeds', S, 'Pumpkin Stem', 'stem block has no item; pumpkin_seeds is the item that plants it.'),
  PurpurBlock: e('purpur_block', '=', F, 'Purpur Block'),
  PurpurDoubleSlab: e('purpur_double_slab', 'purpur_slab', F, 'Purpur Double Slab', MIS + 'Bedrock legacy double_stone_block_slab2 4 = PRISMARINE BRICK double slab (1 = purpur). Mapped by name; the original gen actually placed a prismarine brick double slab. ' + DBL + ' Same item as the PurpurSlab gen.'),
  PurpurPillar: e('purpur_pillar', '=', F, 'Purpur Pillar', MIS + 'Bedrock legacy purpur_block 1 = the unused "chiseled" purpur (looks like a plain purpur block); the pillar is 2. Mapped by name.'),
  PurpurSlab: e('purpur_slab', '=', S, 'Purpur Slab', MIS + 'Bedrock legacy stone_block_slab2 4 = PRISMARINE BRICK slab (1 = purpur). Mapped by name; the original gen actually placed a prismarine brick slab.'),
  PurpurStairs: e('purpur_stairs', '=', S, 'Purpur Stairs'),
  QuartzSlab: e('quartz_slab', '=', S, 'Quartz Slab', MIS + 'Bedrock legacy stone_block_slab 7 = NETHER BRICK slab (6 = quartz); the pack used the Java order. Mapped by name; the original gen actually placed a nether brick slab.'),
  QuartzStairs: e('quartz_stairs', '=', S, 'Quartz Stairs'),
  RedMushroom: e('red_mushroom', '=', S, 'Red Mushroom'),
  RedMushroomBlock: e('red_mushroom_block', '=', F, 'Red Mushroom Block', 'setblock with legacy data 0 shows pores on every face; the item places the all-cap variant.'),
  RedNetherBrick: e('red_nether_brick', '=', F, 'Red Nether Bricks'),
  RedSand: e('red_sand', '=', F, 'Red Sand', 'legacy sand 1.'),
  RedSandstone: e('red_sandstone', '=', F, 'Red Sandstone'),
  RedSandstoneSlab: e('red_sandstone_slab', '=', S, 'Red Sandstone Slab', 'legacy stone_block_slab2 0.'),
  RedSandstoneStairs: e('red_sandstone_stairs', '=', S, 'Red Sandstone Stairs'),
  RedTulip: e('red_tulip', '=', S, 'Red Tulip', 'legacy red_flower 4.'),
  RedstoneBlock: e('redstone_block', '=', F, 'Block of Redstone'),
  RedstoneComparator: e('unpowered_comparator', 'comparator', S, 'Redstone Comparator', 'block unpowered_comparator has no item; the comparator item places it (item lang "Comparator").'),
  RedstoneLamp: e('redstone_lamp', '=', F, 'Redstone Lamp'),
  RedstoneOre: e('redstone_ore', '=', F, 'Redstone Ore', 'item = the ore block itself (silk-touch form); mined normally it drops redstone, the RedstoneWire gen product.'),
  RedstoneRepeater: e('unpowered_repeater', 'repeater', S, 'Redstone Repeater', 'block unpowered_repeater has no item; the repeater item places it.'),
  RedstoneTorch: e('redstone_torch', '=', S, 'Redstone Torch'),
  RedstoneWire: e('redstone_wire', 'redstone', S, 'Redstone Dust', 'wire block has no item; the redstone (Redstone Dust) item places it.'),
  RepeatingCommandBlock: e('repeating_command_block', '=', F, 'Repeating Command Block', OP),
  RoseBush: e('rose_bush', '=', S, 'Rose Bush', 'legacy double_plant 4 (two blocks tall).'),
  Sand: e('sand', '=', F, 'Sand'),
  Sandstone: e('sandstone', '=', F, 'Sandstone'),
  SandstoneSlab: e('sandstone_slab', '=', S, 'Sandstone Slab', 'legacy stone_block_slab 1.'),
  SandstoneStairs: e('sandstone_stairs', '=', S, 'Sandstone Stairs'),
  SeaLantern: e('sea_lantern', '=', F, 'Sea Lantern'),
  SlimeBlock: e('slime', '=', F, 'Slime Block'),
  SmoothRedSandstone: e('smooth_red_sandstone', '=', F, 'Smooth Red Sandstone', MIS + 'legacy red_sandstone 2 is the old "smooth" texture that is today\'s CUT red sandstone (true smooth = 3). Mapped by name; alt minecraft:cut_red_sandstone.'),
  SmoothSandstone: e('smooth_sandstone', '=', F, 'Smooth Sandstone', MIS + 'legacy sandstone 2 is the old "smooth" texture that is today\'s CUT sandstone (true smooth = 3). Mapped by name; alt minecraft:cut_sandstone.'),
  Snow: e('snow_layer', '=', S, 'Snow', 'the thin snow layer (legacy snow_layer, lang "Snow"); the SnowBlock gen is the full block.'),
  SnowBlock: e('snow', '=', F, 'Snow Block', 'Bedrock id minecraft:snow is the full snow block.'),
  SoulSand: e('soul_sand', '=', F, 'Soul Sand'),
  Sponge: e('sponge', '=', F, 'Sponge'),
  SpruceDoorBlock: e('spruce_door', '=', S, 'Spruce Door', 'door block; the spruce_door item places it.'),
  SpruceFence: e('spruce_fence', '=', S, 'Spruce Fence'),
  SpruceFenceGate: e('spruce_fence_gate', '=', S, 'Spruce Fence Gate'),
  SpruceLeaves: e('spruce_leaves', '=', F, 'Spruce Leaves', 'legacy leaves 1.'),
  SpruceSapling: e('spruce_sapling', '=', S, 'Spruce Sapling', 'legacy sapling 1.'),
  SpruceWood: e('spruce_wood', '=', F, 'Spruce Wood', 'legacy wood 1 = spruce bark block (see OakWood note); alt minecraft:spruce_log.'),
  SpruceWoodPlank: e('spruce_planks', '=', F, 'Spruce Planks', 'legacy planks 1.'),
  SpruceWoodSlab: e('spruce_slab', '=', S, 'Spruce Slab', 'legacy wooden_slab 1.'),
  SpruceWoodStairs: e('spruce_stairs', '=', S, 'Spruce Stairs'),
  StandingSign: e('standing_sign', 'oak_sign', S, 'Oak Sign', 'minecraft:standing_sign is the oak floor sign; the oak_sign item places it.'),
  StickyPiston: e('sticky_piston', '=', F, 'Sticky Piston', 'full cube while retracted.'),
  StillLava: e('lava', null, N, 'Lava', 'source lava block has no item form. Same proposal as the A-half FlowingLava gen (flowing_lava).',
    'minecraft:lava_bucket - the only item that places lava (stacks to 1; bucket is kept when emptied, so the gen could also refill empty buckets).'),
  StillWater: e('water', null, N, 'Water', 'source water block has no item form. Same proposal as the A-half FlowingWater gen (flowing_water).',
    'minecraft:water_bucket - the only item that places water (stacks to 1).'),
  StoneBrickMonsterEgg: e('infested_stone_bricks', '=', F, 'Infested Stone Bricks', 'legacy monster_egg 2.'),
  StoneBrickSlab: e('stone_brick_slab', '=', S, 'Stone Brick Slab', 'legacy stone_block_slab 5.'),
  StoneBrickStairs: e('stone_brick_stairs', '=', S, 'Stone Brick Stairs'),
  StoneBricks: e('stone_bricks', '=', F, 'Stone Bricks', 'legacy stonebrick 0.'),
  StoneButton: e('stone_button', '=', S, 'Stone Button'),
  StoneMonsterEgg: e('infested_stone', '=', F, 'Infested Stone', 'legacy monster_egg 0.'),
  StonePressurePlate: e('stone_pressure_plate', '=', S, 'Stone Pressure Plate'),
  StoneSlab: e('smooth_stone_slab', '=', S, 'Smooth Stone Slab', 'legacy stone_block_slab 0 = smooth stone slab (old lang "Stone Slab"); minecraft:normal_stone_slab is the other, plain-stone "Stone Slab".'),
  StructureBlock: e('structure_block', '=', F, 'Structure Block', OP),
  StructureVoid: e('structure_void', '=', S, 'Structure Void', 'invisible, no collision; the item is creative-only. Kind shape because it is not a visible cube.'),
  SugarCanes: e('reeds', 'sugar_cane', S, 'Sugar Cane', 'Bedrock block id is still minecraft:reeds; the sugar_cane item places it.'),
  Sunflower: e('sunflower', '=', S, 'Sunflower', 'legacy double_plant 0 (two blocks tall).'),
  TNT: e('tnt', '=', F, 'TNT'),
  Torch: e('torch', '=', S, 'Torch'),
  TrappedChest: e('trapped_chest', '=', S, 'Trapped Chest'),
  Tripwire: e('trip_wire', 'string', S, 'Tripwire', 'ORIGINAL BROKEN: (probable, untested) the pack uses "tripwire", but the legacy Bedrock id was "tripWire" (lang key tile.tripWire; now minecraft:trip_wire), so unless the command parser ignored case the original failed. Tripwire has no item of its own; string places it.'),
  TripwireHook: e('tripwire_hook', '=', S, 'Tripwire Hook'),
  Vines: e('vine', '=', S, 'Vines'),
  Wallmountedbanner: e('wall_banner', 'banner', S, 'Wall Banner', 'ORIGINAL BROKEN: the command places "wall_banned" (typo, no such block). Intended block = minecraft:wall_banner, which has no item; the banner item (plain = White Banner) places it. Same item as the A-half FreestandingBanner gen (standing_banner).'),
  WeightedPressurePlateheavy: e('heavy_weighted_pressure_plate', '=', S, 'Heavy Weighted Pressure Plate'),
  WeightedPressurePlatelight: e('light_weighted_pressure_plate', '=', S, 'Light Weighted Pressure Plate'),
  WetSponge: e('wet_sponge', '=', F, 'Wet Sponge', 'legacy sponge 1.'),
  WheatCrops: e('wheat', 'wheat_seeds', S, 'Wheat Crops', 'crop block (lang "Crops") has no item; wheat_seeds plants it. Produce alternative: minecraft:wheat.'),
  WhiteTulip: e('white_tulip', '=', S, 'White Tulip', 'legacy red_flower 6.'),
  WoodenButton: e('wooden_button', '=', S, 'Oak Button', 'minecraft:wooden_button is the oak button.'),
  WoodenPressurePlate: e('wooden_pressure_plate', '=', S, 'Oak Pressure Plate', 'minecraft:wooden_pressure_plate is the oak pressure plate.'),
  WoodenSlab: e('petrified_oak_slab', '=', S, 'Petrified Oak Slab', 'legacy stone_block_slab 2 = the stone-family "wooden" slab (looks like an oak slab, mined with a pickaxe); not the same as the OakWoodSlab gen (minecraft:oak_slab).'),
  WoodenTrapdoor: e('trapdoor', '=', S, 'Oak Trapdoor', 'minecraft:trapdoor is the oak trapdoor.'),
  polishedDiorite: e('polished_diorite', '=', F, 'Polished Diorite', 'legacy stone 4. Function name starts lower-case.'),
  stone: e('stone', '=', F, 'Stone', 'function name is lower-case "stone".'),
};

// 9 dyed families x 7 colours (legacy data value = colour index)
const COLORS = { Magenta: ['magenta', 2], Orange: ['orange', 1], Pink: ['pink', 6], Purple: ['purple', 10], Red: ['red', 14], White: ['white', 0], Yellow: ['yellow', 4] };
for (const [C, [c, dv]] of Object.entries(COLORS)) {
  T[`${C}Carpet`] = e(`${c}_carpet`, '=', S, `${C} Carpet`);
  T[`${C}Concrete`] = e(`${c}_concrete`, '=', F, `${C} Concrete`);
  T[`${C}Concretepowder`] = e(`${c}_concrete_powder`, '=', F, `${C} Concrete Powder`, `legacy concrete_powder ${dv}.`);
  T[`${C}GlazedTerracotta`] = e(`${c}_glazed_terracotta`, '=', F, `${C} Glazed Terracotta`);
  T[`${C}HardenedClay`] = e(`${c}_terracotta`, '=', F, `${C} Terracotta`, `legacy stained_hardened_clay ${dv} ("Hardened Clay" is the old name of Terracotta).`);
  T[`${C}ShulkerBlock`] = e(`${c}_shulker_box`, '=', F, `${C} Shulker Box`, 'placed empty.');
  T[`${C}StainedGlass`] = e(`${c}_stained_glass`, '=', F, `${C} Stained Glass`, `legacy stained_glass ${dv}.`);
  T[`${C}StainedGlassPane`] = e(`${c}_stained_glass_pane`, '=', S, `${C} Stained Glass Pane`, `legacy stained_glass_pane ${dv}.`);
  T[`${C}Wool`] = e(`${c}_wool`, '=', F, `${C} Wool`);
}

// ---- assemble ----
const functions = loadFunctions();
const blocks = loadBlocks();
const usgLang = loadUsgLang();
const byCallLower = new Map(); // lower-case function name -> [block ids]
for (const [id, b] of blocks) for (const c of b.calls) {
  const k = c.toLowerCase();
  if (!byCallLower.has(k)) byCallLower.set(k, []);
  byCallLower.get(k).push(id);
}

const fns = [...functions.keys()].filter(isHalfB).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
const out = [];
const missing = [];
for (const fn of fns) {
  const spec = T[fn];
  if (!spec) { missing.push(fn); continue; }
  const users = byCallLower.get(fn.toLowerCase()) || [];
  const canonical = `skygenhub:generator_${fn.toLowerCase()}v4`;
  const usg = users.includes(canonical) ? canonical : users[0] || null;
  const extra = [];
  const aliases = users.filter((u) => u !== usg);
  for (const a of aliases) extra.push(`ALIAS BLOCK: ${a} (lang "${usgLang.get(a) || '?'}", runs "function ${blocks.get(a).calls.join(', ')}") is a second generator block for this same function, also in the give-all list; not a separate gen.`);
  const caseBad = usg && !blocks.get(usg).calls.includes(fn) ? blocks.get(usg).calls.find((c) => c.toLowerCase() === fn.toLowerCase()) : null;
  if (caseBad) extra.push(`Its generator block ${usg} runs "function ${caseBad}" but the file is "${fn}" (case differs).`);
  if (!usg) extra.push('NO GENERATOR BLOCK runs this function.');
  const notes = [spec.notes, ...extra].filter(Boolean).join(' ');
  out.push({ usg, fn, command: functions.get(fn), name: spec.name, block: spec.block, item: spec.item, kind: spec.kind, proposal: spec.proposal, notes });
}
const unused = Object.keys(T).filter((k) => !functions.has(k));
if (missing.length || unused.length) {
  console.log('table/function mismatch. missing specs:', missing, 'specs with no function:', unused);
  process.exit(1);
}
const file = path.join(HERE, 'catalog_b.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${out.length} entries to ${file}`);
