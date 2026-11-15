// Vanilla items whose picture is not simply textures/items/<item name>: the game maps these in its own code,
// so the names are listed here. Each candidate is an item atlas key (item_texture.json) or a file under
// textures/items/ ("spawn_eggs/spawn_egg_cow"); the first one the packs have wins. Checked against the
// 1.26.52 install: every vanilla item id resolves to a picture or (banners, heads, a few odd ones) a tile.

const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
const OLD_COLOR = { light_gray: "silver" };
const MATERIAL = { wooden: "wood", golden: "gold" };

const EXPLICIT = {
  baked_potato: "potato_baked",
  beef: "beef_raw",
  cooked_beef: "beef_cooked",
  chicken: "chicken_raw",
  cooked_chicken: "chicken_cooked",
  cod: "fish_raw",
  cooked_cod: "fish_cooked",
  salmon: "fish_salmon_raw",
  cooked_salmon: "fish_salmon_cooked",
  tropical_fish: "fish_clownfish_raw",
  pufferfish: "fish_pufferfish_raw",
  mutton: "mutton_raw",
  cooked_mutton: "mutton_cooked",
  porkchop: "porkchop_raw",
  cooked_porkchop: "porkchop_cooked",
  rabbit: "rabbit_raw",
  cooked_rabbit: "rabbit_cooked",
  beetroot_seeds: "seeds_beetroot",
  melon_seeds: "seeds_melon",
  pumpkin_seeds: "seeds_pumpkin",
  wheat_seeds: "seeds_wheat",
  bone_meal: ["dye_powder_white", "bone_meal"],
  cocoa_beans: "dye_powder_brown",
  ink_sac: "dye_powder_black",
  glow_ink_sac: "dye_powder_glow",
  lapis_lazuli: "dye_powder_blue",
  book: "book_normal",
  writable_book: "book_writable",
  written_book: "book_written",
  enchanted_book: "book_enchanted",
  bow: "bow_standby",
  crossbow: "crossbow_standby",
  minecart: "minecart_normal",
  chest_minecart: "minecart_chest",
  hopper_minecart: "minecart_hopper",
  tnt_minecart: "minecart_tnt",
  command_block_minecart: "minecart_command_block",
  clock: ["clock_item", "watch_atlas"],
  compass: ["compass_item", "compass_atlas"],
  recovery_compass: ["recovery_compass_item", "recovery_compass_atlas"],
  lodestone_compass: ["lodestonecompass_item", "lodestone_compass_atlas"],
  empty_map: "map_empty",
  filled_map: "map_filled",
  golden_apple: "apple_golden",
  enchanted_golden_apple: "apple_golden",
  golden_carrot: "carrot_golden",
  glistering_melon_slice: "melon_speckled",
  melon_slice: "melon",
  fermented_spider_eye: "spider_eye_fermented",
  fire_charge: "fireball",
  firework_rocket: "fireworks",
  firework_star: "fireworks_charge",
  glass_bottle: "potion_bottle_empty",
  potion: "potion_bottle_drinkable",
  splash_potion: "potion_bottle_splash",
  lingering_potion: "potion_bottle_lingering",
  poisonous_potato: "potato_poisonous",
  popped_chorus_fruit: "chorus_fruit_popped",
  redstone: "redstone_dust",
  slime_ball: "slimeball",
  sugar_cane: "reeds",
  totem_of_undying: "totem",
  turtle_scute: "turtle_shell_piece",
  oak_sign: "sign",
  dark_oak_sign: "sign_darkoak",
  bucket: "bucket_empty",
  tropical_fish_bucket: "bucket_tropical",
  milk_bucket: "bucket_milk",
  oak_boat: "boat_oak",
  dark_oak_boat: "boat_darkoak",
  iron_chain: "chain",
  experience_bottle: "experience_bottle",
  trial_key: "trial_key",
  zombie_pigman_spawn_egg: "spawn_eggs/spawn_egg_zombified_piglin",
  tropical_fish_spawn_egg: "spawn_eggs/spawn_egg_tropicalfish",
  shield: "shield",
  elytra: "elytra",
  fishing_rod: "fishing_rod_uncast",
  carrot_on_a_stick: "carrot_on_a_stick",
  nether_star: "nether_star",
  ender_eye: "ender_eye",
  ender_pearl: "ender_pearl",
};

/** The candidates for `name` (an item id without "minecraft:"), best first. */
export function itemCandidates(name) {
  const out = [];
  const add = (v) => {
    for (const c of Array.isArray(v) ? v : [v]) if (c && !out.includes(c)) out.push(c);
  };
  if (EXPLICIT[name]) add(EXPLICIT[name]);
  add(name);
  let m;
  if ((m = /^(wooden|golden)_(.+)$/.exec(name))) add(`${MATERIAL[m[1]]}_${m[2]}`);
  if ((m = /^(.+)_dye$/.exec(name)) && COLORS.includes(m[1])) add([`dye_powder_${m[1]}_new`, `dye_powder_${OLD_COLOR[m[1]] ?? m[1]}`]);
  if ((m = /^(.+)_bundle$/.exec(name)) && COLORS.includes(m[1])) add(`bundle_${m[1]}`);
  if ((m = /^(.+)_harness$/.exec(name)) && COLORS.includes(m[1])) add(`harness/harness_${m[1]}`);
  if ((m = /^(.+)_bed$/.exec(name)) && COLORS.includes(m[1])) add(`bed_${OLD_COLOR[m[1]] ?? m[1]}`);
  if ((m = /^(.+)_candle$/.exec(name)) && COLORS.includes(m[1])) add(`candles/${m[1]}_candle`);
  if (name === "candle") add("candles/candle");
  if ((m = /^music_disc_(.+)$/.exec(name))) add(`record_${m[1]}`);
  if ((m = /^(.+)_bucket$/.exec(name))) add(`bucket_${m[1]}`);
  if ((m = /^(oak|spruce|birch|jungle|acacia)_(boat|sign)$/.exec(name))) add(`${m[2]}_${m[1]}`);
  if ((m = /^(.+)_sign$/.exec(name)) && !/hanging/.test(name)) add([`${m[1]}_sign_item`, `sign_${m[1]}`]);
  if ((m = /^(.+)_spawn_egg$/.exec(name))) add([`spawn_eggs/spawn_egg_${m[1]}`, `egg_${m[1].replace(/_/g, "")}`]);
  if ((m = /^(wooden|golden|stone|iron|diamond|netherite|copper)_spear$/.exec(name))) add(`spear/${MATERIAL[m[1]] ?? m[1]}_spear`);
  if ((m = /^(.+)_nautilus_armor$/.exec(name))) add(`nautilus_armor/${MATERIAL[m[1]] ?? m[1]}_nautilus_armor`);
  if ((m = /^(.+)_(hanging_sign)$/.exec(name))) add(`${m[1]}_hanging_sign`);
  return out;
}

/** Item ids whose block lives under another blocks.json name (or looks like another block in the inventory). */
export const BLOCK_ALIAS = Object.freeze({
  "minecraft:grass_block": "minecraft:grass",
  "minecraft:tall_grass": "minecraft:short_grass",
  "minecraft:large_fern": "minecraft:fern",
  "minecraft:lily_pad": "minecraft:waterlily",
});

// Pictures the game draws from a model: a crop of the model's texture instead (x, y, w, h on a 64-wide
// texture): a mob head's face, the shield's front.
const face = (path, w = 8) => ({ path, crop: [8, 8, w, 8] });
export const CROPPED = Object.freeze({
  "minecraft:player_head": face("textures/entity/steve"),
  "minecraft:skeleton_skull": face("textures/entity/skulls/skeleton"),
  "minecraft:wither_skeleton_skull": face("textures/entity/skulls/wither_skeleton"),
  "minecraft:zombie_head": face("textures/entity/skulls/zombie"),
  "minecraft:creeper_head": face("textures/entity/skulls/creeper"),
  "minecraft:piglin_head": face("textures/entity/piglin/piglin", 10),
  "minecraft:shield": { path: "textures/entity/shield", crop: [1, 1, 12, 22] },
});

/** Leather (dyeable) pictures: drawn in the default leather brown, like an undyed item. */
export const DYED = Object.freeze({ color: "#a06540", re: /^(leather_(helmet|chestplate|leggings|boots|horse_armor)|wolf_armor_dyed)$/ });

/** Items that shine in game without carrying an enchantment. */
export const ALWAYS_GLINT = new Set([
  "minecraft:enchanted_golden_apple", "minecraft:enchanted_book", "minecraft:experience_bottle", "minecraft:nether_star", "minecraft:end_crystal",
]);
