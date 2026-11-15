// crates/presets_data.js - the preset crate set (Admin > Crates > Add Preset Crates, and the one-time
// auto-install on a world with no crates: crates/presets.js). PURE DATA: no imports, no world access,
// so any module (koth/afk rewards, tests) may import it.
//
// THE LADDER (ids are final - other modules hand these keys out):
//   daily      the free Discord daily key crate (its name contains "Daily", so discord/daily.js picks it)
//   common -> rare -> epic -> legendary -> mythic     each a step up the gen ladder (gens/defaults_usg.js)
//   boss       a side branch: class dust, boss summon items, boss-fight supplies
//
// BALANCE (crates/presets_ev.js computes it; scenario.crates_presets checks it). Every reward is
// valued at what it costs in THIS pack with in-game money: money at face value, gen eggs at their Gen
// Shop price, vanilla items at the starter shop's price (eco/shop.js DEFAULT_SHOP), perk passes at the
// Perk Shop's pass price, class dust at $50 (a boss gate challenge costs $42-50 per dust of the boss's
// pool, bosses/gates_data.js + data.js), summon items at their gate's challenge price, and a key at its
// crate's EV.
//
//   crate      key price   EV per key   price / EV   gen tier of its eggs
//   Daily      not sold     $679         -            common (free once a day, so below Common)
//   Common     $2,000       $1,455       1.37x        uncommon
//   Rare       $7,500       $5,593       1.34x        rare
//   Epic       $38,000      $28,917      1.31x        epic
//   Legendary  $160,000     $120,823     1.32x        legendary
//   Mythic     $650,000     $482,907     1.35x        mythic (+ a 2% secret egg)
//   Boss       $250,000     $187,737     1.33x        - (124-372 dust for YOUR class, 8-summon
//                                                        stacks, Sharp V sword, Keep Inventory, money)
// Each tier is worth ~4-5x the one below, like the gen ladder's rarity bands (~5x a band). The Boss
// crate is a premium side branch between Legendary and Mythic.
// (exact figures: presets_ev.js presetTable(), printed by the test). Bought keys are a money SINK:
// the price is always above the EV, so buying keys never makes money on average.
//
// FAIRNESS (keys may one day be sold for real money - Minecraft usage guidelines): nothing in any crate
// is exclusive. Every reward can be bought in game with money (shop items with the same or better
// enchantments, Gen Shop eggs, Perk Shop passes) or earned in play (class dust from bosses, summons
// via boss gates). A higher tier gives MORE of the same things, never a power item a lower tier or the
// shops cannot give. No custom-enchanted, over-max or crate-only gear. Keys only ever point UP the
// ladder (Daily -> Common/Rare, Common -> Rare, ... Legendary -> Mythic); Mythic and Boss give no
// keys, so there is no loop. The test enforces all of this.

export const PRESET_KEY_TIERS = {
    daily: "daily",
    common: "common",
    rare: "rare",
    epic: "epic",
    legendary: "legendary",
    mythic: "mythic",
    boss: "boss",
};
/** The paid ladder, cheapest first. */
export const PRESET_LADDER = ["common", "rare", "epic", "legendary", "mythic"];
/** World dynamic property: the preset set was auto-installed (or skipped) on this world once. */
export const PRESET_FLAG = "sg:crates_presets_auto";

// --- reward builders -------------------------------------------------------------------------------
const money = (amount, weight) => ({ type: "money", amount, weight });
const egg = (gen, amount, weight) => ({ type: "egg", gen, amount, weight });
const key = (crate, amount, weight) => ({ type: "key", crate, amount, weight });
const dust = (amount, weight) => ({ type: "classdust", amount, weight });
const pass = (perk, level, hours, weight) => ({ type: "perk", perk, level, hours, weight });
const E = (id, level) => ({ id: `minecraft:${id}`, level });
function item(typeId, amount, weight, extra = {}) {
    return { type: "item", item: { typeId: `minecraft:${typeId}`, amount, ...extra }, weight };
}
function gear(typeId, nameTag, enchants, weight) {
    return { type: "item", item: { typeId: `minecraft:${typeId}`, amount: 1, nameTag, enchants }, weight };
}
// The SkyGen summons stack to 16 (BP/items/bosses_new/summon_*.json), so one reward can give several.
function summon(typeId, amount, weight) {
    return { type: "item", item: { typeId, amount }, weight };
}

const HOW = "Keys come from the Discord daily reward, AFK rewards, quests, votes and events";

// colour codes from crates/store.js COLOURS (never §0/§1/§4/§5/§8: the dark forms cannot show them)
export const PRESET_CRATES = [
    {
        id: "daily",
        name: "Daily Crate",
        colour: "§b",
        keyPrice: 0, // the Discord link reward: not for sale unless an admin sets a price
        broadcastBelow: 2,
        howTo: "Link your Discord account to get a free Daily Key every day.",
        rewards: [
            money(250, 30),
            money(600, 18),
            money(1500, 6),
            egg("oak_leaves", 2, 14),
            egg("wheat", 2, 8),
            item("cooked_beef", 16, 14),
            item("experience_bottle", 8, 8),
            item("golden_apple", 1, 4),
            gear("iron_pickaxe", "§fIron Pickaxe §7Eff II", [E("efficiency", 2), E("unbreaking", 2)], 2),
            key("common", 1, 6),
            key("rare", 1, 1),
            money(5000, 1),
        ],
    },
    {
        id: "common",
        name: "Common Crate",
        colour: "§a",
        keyPrice: 2000,
        broadcastBelow: 2,
        howTo: `${HOW}, or buy them here.`,
        rewards: [
            money(500, 25),
            money(1250, 15),
            money(3000, 6),
            egg("snow", 2, 8),
            egg("acacia_wood", 1, 12),
            item("cooked_beef", 32, 12),
            item("experience_bottle", 16, 6),
            item("golden_apple", 2, 4),
            gear("iron_pickaxe", "§fIron Pickaxe §7Eff II", [E("efficiency", 2), E("unbreaking", 2)], 3),
            item("iron_chestplate", 1, 3),
            key("rare", 1, 2),
            money(10000, 1),
        ],
    },
    {
        id: "rare",
        name: "Rare Crate",
        colour: "§9",
        keyPrice: 7500,
        broadcastBelow: 2,
        howTo: `${HOW}, or buy them here.`,
        rewards: [
            money(2500, 50),
            money(6000, 30),
            money(15000, 10),
            egg("chiseled_red_sandstone", 1, 24),
            egg("magenta_wool", 1, 12),
            item("diamond_sword", 1, 8),
            gear("diamond_pickaxe", "§bDiamond Pickaxe §7Eff III", [E("efficiency", 3), E("unbreaking", 2)], 4),
            item("golden_apple", 4, 16),
            item("enchanting_table", 1, 12),
            item("experience_bottle", 32, 16),
            dust(8, 12),
            key("epic", 1, 3),
            money(40000, 2),
        ],
    },
    {
        id: "epic",
        name: "Epic Crate",
        colour: "§d",
        keyPrice: 38000,
        broadcastBelow: 2,
        howTo: `${HOW}, or buy them here.`,
        rewards: [
            money(12000, 50),
            money(30000, 30),
            money(75000, 10),
            egg("orange_concrete_powder", 1, 24),
            egg("cyan_terracotta", 1, 12),
            item("diamond_chestplate", 1, 10),
            gear("diamond_pickaxe", "§bDiamond Pickaxe §7Eff V", [E("efficiency", 5), E("unbreaking", 3)], 4),
            gear("diamond_axe", "§bDiamond Axe §7Eff V", [E("efficiency", 5), E("unbreaking", 3)], 4),
            item("golden_apple", 8, 16),
            pass("haste", 3, 1, 12),
            dust(16, 12),
            key("legendary", 1, 2),
            money(200000, 2),
        ],
    },
    {
        id: "legendary",
        name: "Legendary Crate",
        colour: "§6",
        keyPrice: 160000,
        broadcastBelow: 2,
        howTo: `${HOW}, or buy them here.`,
        rewards: [
            money(60000, 50),
            money(150000, 30),
            money(350000, 10),
            egg("magenta_stained_glass_pane", 1, 24),
            egg("gray_stained_glass_pane", 1, 12),
            gear("diamond_sword", "§bDiamond Sword §7Sharp V", [E("sharpness", 5), E("unbreaking", 3)], 10),
            gear("diamond_pickaxe", "§bDiamond Pickaxe §7Fortune", [E("efficiency", 5), E("unbreaking", 3), E("fortune", 3)], 4),
            pass("autosell", 1, 1, 16),
            pass("keepinv", 1, 24, 6),
            item("golden_apple", 16, 12),
            dust(32, 10),
            key("mythic", 1, 2),
            money(1000000, 1),
        ],
    },
    {
        id: "mythic",
        name: "Mythic Crate",
        colour: "§c",
        keyPrice: 650000,
        broadcastBelow: 3,
        howTo: `${HOW}, or buy them here.`,
        rewards: [
            money(250000, 50),
            money(600000, 30),
            money(1500000, 10),
            egg("orange_glazed_terracotta", 1, 24),
            egg("quartz_double_slab", 1, 12),
            egg("white_shulker_box", 1, 2),
            gear("netherite_pickaxe", "§dNetherite Pickaxe §7Mending", [E("efficiency", 5), E("unbreaking", 3), E("mending", 1)], 6),
            gear("diamond_pickaxe", "§bDiamond Pickaxe §7Fortune", [E("efficiency", 5), E("unbreaking", 3), E("fortune", 3)], 10),
            pass("keepinv", 1, 24, 12),
            pass("autosell", 1, 3, 16),
            dust(64, 10),
            money(5000000, 1),
        ],
    },
    {
        // A premium key between Legendary and Mythic (the owner: "boss keys need to cost more, alot
        // more"). The forge (classes/forge_data.js) takes 124 dust to max ONE piece, for every class;
        // Ironroot's weapon + 4 armour is 364, Cinderscribe's three staves 372 - so the dust rolls max
        // one, two or three pieces. Dust is valued at the boss-gate price ($50), so most of the EV is
        // the money, the 24h Keep Inventory pass and the shop's best sword - no cheap filler.
        id: "boss",
        name: "Boss Crate",
        colour: "§e",
        keyPrice: 250000,
        broadcastBelow: 3,
        howTo: "Buy Boss keys here, or win them in events. Class dust is always for YOUR class.",
        rewards: [
            dust(124, 16), // max one piece
            dust(248, 9), // max two pieces
            dust(372, 3), // max three: all of Cinderscribe's, Ironroot's weapon + armour
            summon("sg:summon_wraith", 8, 6),
            summon("sg:summon_colossus", 8, 6),
            item("golden_apple", 64, 10),
            gear("diamond_sword", "§bDiamond Sword §7Sharp V", [E("sharpness", 5), E("unbreaking", 3)], 8),
            pass("keepinv", 1, 24, 8),
            money(150000, 30),
            money(300000, 22),
            money(750000, 8),
            money(2500000, 1),
        ],
    },
];

/** A deep copy of one preset (installing must never let a crate share arrays with this table). */
export function presetById(id) {
    const p = PRESET_CRATES.find((c) => c.id === id);
    return p ? JSON.parse(JSON.stringify(p)) : undefined;
}
