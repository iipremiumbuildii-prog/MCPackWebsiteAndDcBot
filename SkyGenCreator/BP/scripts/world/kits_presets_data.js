// world/kits_presets_data.js - the preset kit set (Admin > Rewards & Events > Kits > Add Preset Kits,
// and the one-time auto-install on every world: world/kits_presets.js). PURE DATA: no imports, no world
// access, so tests and tools may import it.
//
// THE LADDER (cheapest first; a kit is keyed by its name, lower-cased - kits.js):
//   Starter      free, the pack's own starter kit (kit_rules.js DEFAULT_STARTER, the same items the Kit
//                Box hands out): saved as "starter", so it is also the first-join gift
//   Survivor     stone tools and food - the first thing worth buying
//   Farmer       an iron hoe, food and four crop gens (wheat, carrots, potatoes)
//   Builder      a few stacks of building blocks and iron building tools
//   Miner        the shop's Efficiency II iron pickaxe and iron tools
//   Warrior      full iron armour, iron sword, bow and arrows, golden apples
//   Boss Hunter  boss-fight supplies: diamond sword and chestplate, apples, XP, a Wraith summon
//   Champion     the Sharpness V diamond sword, armour and a stack of golden apples
//   Excavator    the Fortune III diamond pickaxe with Efficiency V diamond axe and shovel
//   Legend       the Mending netherite pickaxe, Fortune and Sharpness V gear, a mythic Cake gen
//
// BALANCE (world/kits_presets_ev.js values a kit; scenario.kits_presets checks it). Every item is worth
// what it costs in THIS pack with in-game money: vanilla items at the starter shop's price (eco/shop.js
// DEFAULT_SHOP), enchanted gear at the shop's matching Enchanted Tools entry, gen eggs at their Gen
// Shop price, boss summons at their gate's challenge price. A paid kit costs ~89% of its contents
// (a small discount for buying it in one go), so a higher price always buys proportionally more:
//
//   kit          price        contents     price / value   cooldown
//   Starter      free         $200         -               1 day
//   Survivor     $500         $580         0.86            1 hour
//   Farmer       $1,650       $1,849       0.89            1 day (it holds gens)
//   Builder      $2,300       $2,550       0.90            6 hours
//   Miner        $7,000       $7,880       0.89            12 hours
//   Warrior      $20,000      $22,500      0.89            12 hours
//   Boss Hunter  $68,000      $76,280      0.89            1 day
//   Champion     $192,000     $215,600     0.89            1 day
//   Excavator    $515,000     $574,000     0.90            2 days
//   Legend       $2,400,000   $2,688,500   0.89            3 days
// (exact figures: kits_presets_ev.js kitTable(), printed by the test, with the world's live gen prices.)
// Against the pack's money scale - ranks Miner $5k ... Legend $50M, gen income ~$30/h to $2M+/h - the
// early kits are a few hours of a new player's income and Legend is about an hour of a late game.
//
// FAIRNESS (as the preset crates): nothing in a kit is exclusive. Every item is one the starter shop
// sells with the same enchantments (or a Gen Shop egg, or a boss summon a gate sells), enchantments
// never above vanilla max, no names or lore of our own. The Starter kit is the one exception: it is
// the pack's built-in starter kit (wooden tools, leather armour, bread - kit_rules.js puts Curse of
// Vanishing and the Starter Kit line on it), which the Kit Box already gives without limit.
// Nothing a kit holds sells back for more than the kit costs (eco/price_table.js; the test checks).

/** World dynamic property: the preset kit set was auto-installed (or skipped) on this world once. */
export const KIT_PRESET_FLAG = "sg:kits_presets_auto";

const HOUR = 3600;
const DAY = 24 * HOUR;
const E = (id, level) => ({ id: `minecraft:${id}`, level });
/** A plain shop item. */
const item = (id, amount = 1) => ({ typeId: id.includes(":") ? id : `minecraft:${id}`, amount });
/** Shop gear with exactly the shop entry's enchantments. */
const gear = (id, enchants) => ({ typeId: `minecraft:${id}`, amount: 1, enchants });
/** A gen egg; kits_presets.js makes the real egg item (gens/registry.js makeGenEgg) when it installs. */
const egg = (gen, amount = 1) => ({ egg: gen, amount });

const EFF5 = [E("efficiency", 5), E("unbreaking", 3)];
const SHARP5 = [E("sharpness", 5), E("unbreaking", 3)];
const FORTUNE = [E("efficiency", 5), E("unbreaking", 3), E("fortune", 3)];
const IRON_SET = { Head: item("iron_helmet"), Chest: item("iron_chestplate"), Legs: item("iron_leggings"), Feet: item("iron_boots") };
const DIAMOND_CHEST_SET = { ...IRON_SET, Chest: item("diamond_chestplate") };

export const PRESET_KITS = [
    {
        id: "starter",
        name: "Starter",
        cost: 0,
        cooldown: DAY,
        about: "wooden tools, leather armour, bread",
        // kit_rules.js DEFAULT_STARTER, written out (this file has no imports); the test checks they match.
        items: [item("wooden_pickaxe"), item("wooden_axe"), item("wooden_shovel"), item("wooden_hoe"), item("wooden_sword"), item("bread", 16)],
        armor: { Head: item("leather_helmet"), Chest: item("leather_chestplate"), Legs: item("leather_leggings"), Feet: item("leather_boots") },
    },
    {
        id: "survivor",
        name: "Survivor",
        cost: 500,
        cooldown: HOUR,
        about: "stone tools and food",
        items: [item("stone_pickaxe"), item("stone_axe"), item("stone_shovel"), item("stone_sword"), item("bread", 32), item("cooked_beef", 16)],
        armor: {},
    },
    {
        id: "farmer",
        name: "Farmer",
        cost: 1650,
        cooldown: DAY,
        about: "iron hoe, food, 4 crop gens",
        items: [item("iron_hoe"), egg("wheat", 2), egg("carrots"), egg("potatoes"), item("bread", 64), item("cooked_beef", 32)],
        armor: {},
    },
    {
        id: "builder",
        name: "Builder",
        cost: 2300,
        cooldown: 6 * HOUR,
        about: "building blocks, iron axe and shovel",
        items: [
            item("oak_planks", 64),
            item("oak_planks", 64),
            item("oak_planks", 64),
            item("oak_planks", 64),
            item("glass", 64),
            item("glass", 64),
            item("scaffolding", 64),
            item("sand", 64),
            item("dirt", 64),
            item("iron_axe"),
            item("iron_shovel"),
            item("stone_pickaxe"),
        ],
        armor: {},
    },
    {
        id: "miner",
        name: "Miner",
        cost: 7000,
        cooldown: 12 * HOUR,
        about: "Efficiency II iron pickaxe, iron tools",
        items: [gear("iron_pickaxe", [E("efficiency", 2), E("unbreaking", 2)]), item("iron_axe"), item("iron_shovel"), item("bread", 32)],
        armor: {},
    },
    {
        id: "warrior",
        name: "Warrior",
        cost: 20000,
        cooldown: 12 * HOUR,
        about: "iron armour, sword, bow, golden apples",
        items: [item("iron_sword"), item("bow"), item("arrow", 64), item("golden_apple", 2), item("cooked_beef", 32)],
        armor: IRON_SET,
    },
    {
        id: "boss_hunter",
        name: "Boss Hunter",
        cost: 68000,
        cooldown: DAY,
        about: "boss-fight supplies and a Wraith summon",
        items: [
            item("diamond_sword"),
            item("bow"),
            item("arrow", 64),
            item("arrow", 64),
            item("golden_apple", 8),
            item("experience_bottle", 32),
            item("sg:summon_wraith"),
        ],
        armor: DIAMOND_CHEST_SET,
    },
    {
        id: "champion",
        name: "Champion",
        cost: 192000,
        cooldown: DAY,
        about: "Sharpness V diamond sword, armour, 32 golden apples",
        items: [
            gear("diamond_sword", SHARP5),
            item("bow"),
            item("arrow", 64),
            item("arrow", 64),
            item("golden_apple", 32),
            item("experience_bottle", 32),
            item("cooked_beef", 64),
        ],
        armor: DIAMOND_CHEST_SET,
    },
    {
        id: "excavator",
        name: "Excavator",
        cost: 515000,
        cooldown: 2 * DAY,
        about: "Fortune III pickaxe, Efficiency V axe and shovel",
        items: [
            gear("diamond_pickaxe", FORTUNE),
            gear("diamond_axe", EFF5),
            gear("diamond_shovel", EFF5),
            item("golden_apple", 16),
            item("experience_bottle", 64),
        ],
        armor: {},
    },
    {
        id: "legend",
        name: "Legend",
        cost: 2400000,
        cooldown: 3 * DAY,
        about: "Mending netherite pickaxe, top gear, a mythic Cake gen",
        items: [
            gear("netherite_pickaxe", [E("efficiency", 5), E("unbreaking", 3), E("mending", 1)]),
            gear("diamond_pickaxe", FORTUNE),
            gear("diamond_sword", SHARP5),
            egg("cake"),
            item("golden_apple", 64),
            item("experience_bottle", 64),
            item("experience_bottle", 64),
        ],
        armor: DIAMOND_CHEST_SET,
    },
];

/** A deep copy of one preset (installing must never let a kit share arrays with this table). */
export function presetKitById(id) {
    const p = PRESET_KITS.find((k) => k.id === id);
    return p ? JSON.parse(JSON.stringify(p)) : undefined;
}
