// bosses/loot_data.js - the CLASS BEGINNER ITEMS a boss pays out (BOSSES_CONTRACT.md, agent DROPS).
//
// Every class has its OWN themed table of vanilla items with a class-coloured custom name and lore.
// A player who damaged the boss rolls on THEIR class's table: rolls = max(1, floor(share / 0.2)),
// share being their fraction (0..1) of the damage the boss took - so 1 roll below 40 %, up to 5
// rolls for a solo kill. DROPS-CORE (bosses/index.js) hands the stacks over; this file is pure data
// plus the roll, with no world access, so it is safe to import anywhere.
//
// Paid classes (real money) must never out-power free ones (Minecraft EULA): every table has the
// same seven slots with the same weights, and each entry's stackPower (POWER x amount, below) in a
// paid table is never above the same slot's in any free table - so a bigger stack or a better food
// counts too. harness/tests/scenario.bosses_loot.test.mjs enforces it.
import { ItemStack } from "@minecraft/server";
import { classById } from "../classes/data.js";

// A rough strength score for ONE item (damage / armour points / usefulness), only used to prove the
// paid-vs-free rule; a stack is worth POWER x amount (stackPower). Food is (hunger + saturation) / 10
// with Bedrock's values, so a better food scores higher. Every id a table uses must be listed here.
export const POWER = {
    "minecraft:iron_sword": 6,
    "minecraft:iron_axe": 6,
    "minecraft:bow": 6,
    "minecraft:shield": 4,
    "minecraft:iron_leggings": 5,
    "minecraft:chainmail_chestplate": 5,
    "minecraft:golden_chestplate": 5,
    "minecraft:chainmail_leggings": 4,
    "minecraft:carved_pumpkin": 1,
    "minecraft:iron_helmet": 2,
    "minecraft:iron_boots": 2,
    "minecraft:chainmail_helmet": 2,
    "minecraft:golden_helmet": 2,
    "minecraft:iron_pickaxe": 3,
    "minecraft:bread": 1.1, // 5 + 6.0
    "minecraft:baked_potato": 1.1, // 5 + 6.0
    "minecraft:cooked_salmon": 1.56, // 6 + 9.6
    "minecraft:cooked_chicken": 1.32, // 6 + 7.2
    "minecraft:cooked_mutton": 1.56, // 6 + 9.6
    "minecraft:cooked_rabbit": 1.1, // 5 + 6.0
    "minecraft:cooked_cod": 1.1, // 5 + 6.0
    "minecraft:pumpkin_pie": 1.28, // 8 + 4.8
    "minecraft:golden_carrot": 2.04, // 6 + 14.4
    "minecraft:experience_bottle": 1,
    "minecraft:arrow": 0.25,
    "minecraft:ender_pearl": 2,
    "minecraft:wind_charge": 2,
};

// What one table entry is worth as dropped: POWER x amount (rounded to 0.01 against float noise).
export function stackPower(entry) {
    return Math.round((POWER[entry?.id] ?? NaN) * (entry?.amount ?? 1) * 100) / 100;
}

// The seven slots, in table order, and how often each is rolled (out of 20). Same for every class.
export const SLOTS = [
    { slot: "weapon", weight: 2 },
    { slot: "guard", weight: 2 },
    { slot: "armour", weight: 3 },
    { slot: "cap", weight: 3 },
    { slot: "tool", weight: 3 },
    { slot: "food", weight: 4 },
    { slot: "utility", weight: 3 },
];

// e(id, name, flavour lines, amount). Names get the class colour; lore lines stay under 50 chars.
const e = (id, name, lore, amount = 1) => ({ id: `minecraft:${id}`, name, lore, amount });

export const BEGINNER_TABLES = {
    ironroot: [
        e("iron_axe", "Rootcleaver", ["An axe that fells nothing twice."]),
        e("shield", "Barkward", ["Oak heartwood, bound in iron."]),
        e("iron_leggings", "Rootbound Greaves", ["They hold. So do you."]),
        e("iron_helmet", "Stonecap Helm", ["Weathered like an old boulder."]),
        e("iron_pickaxe", "Deepdelver Pick", ["For roots that run through rock."]),
        e("bread", "Hearth Loaf", ["Baked at the Held Ground."], 8),
        e("golden_carrot", "Deeproot Carrot", ["Grown where the roots drink gold."], 4),
    ],
    cinderscribe: [
        e("iron_sword", "Emberbrand", ["Its edge remembers every fire."]),
        e("shield", "Singed Folio", ["A book cover, fireproofed twice."]),
        e("chainmail_chestplate", "Ashweave Robe", ["Rings woven like a scribe's knot."]),
        e("golden_helmet", "Cinder Circlet", ["Warm to the touch. Always."]),
        e("iron_pickaxe", "Smelter's Pick", ["Ore goes in, lessons come out."]),
        e("baked_potato", "Ember-Baked Potato", ["Cooked on a burning page."], 8),
        e("experience_bottle", "Bottled Insight", ["Ink of the Unburnt Library."], 4),
    ],
    gapwalker: [
        e("bow", "Farpost Longbow", ["Strung at the edge of the map."]),
        e("shield", "Waystone Buckler", ["Scratched with a hundred trails."]),
        e("iron_leggings", "Long-Road Leggings", ["Patched at every crossing."]),
        e("iron_boots", "Unfallen Boots", ["They have never touched bottom."]),
        e("iron_pickaxe", "Trailblazer Pick", ["Cuts a path where there is none."]),
        e("cooked_salmon", "Waypost Salmon", ["Caught on the far river."], 6),
        e("arrow", "Farpost Arrows", ["Fletched with gull feathers."], 16),
    ],
    hushblade: [
        e("iron_sword", "Quiet Edge", ["It never rings on the whetstone."]),
        e("shield", "Nightscreen", ["Painted the colour of nothing."]),
        e("chainmail_chestplate", "Silent Mail", ["Oiled rings. No sound at all."]),
        e("chainmail_helmet", "Veil Hood", ["What it hides is your business."]),
        e("iron_pickaxe", "Lockbreaker Pick", ["For vaults that are not yours."]),
        e("cooked_chicken", "Quiet Supper", ["Eaten in the dark, alone."], 6),
        e("ender_pearl", "Shadowstep Pearl", ["Be elsewhere. Quickly."], 2),
    ],
    hollowborn: [
        e("bow", "Tolling Bow", ["Each arrow sounds like a bell."]),
        e("shield", "Doorless Door", ["It opens onto nowhere."]),
        e("chainmail_leggings", "Gravecloth Greaves", ["Worn once already. By you."]),
        e("carved_pumpkin", "Hollow Mask", ["The face under it came back."]),
        e("iron_pickaxe", "Gravedigger's Pick", ["Digs down. You climbed up."]),
        e("pumpkin_pie", "Wake Pie", ["Served at your own funeral."], 4),
        e("arrow", "Tolling Arrows", ["For the Tolling Bow."], 16),
    ],
    galeborn: [
        e("iron_axe", "Squall Hatchet", ["Thrown weather, held in a haft."]),
        e("shield", "Stormguard", ["Rain beads off it, then lightning."]),
        e("iron_leggings", "Stormstride Greaves", ["Light as a gust, hard as hail."]),
        e("golden_helmet", "Galecrest Circlet", ["The wind walks with you."]),
        e("iron_pickaxe", "Thunderhead Pick", ["Strikes the same stone twice."]),
        e("cooked_rabbit", "Highland Hare", ["Caught running under the Eye."], 6),
        e("wind_charge", "Bottled Gale", ["Let it out. Hold on."], 2),
    ],
    starwright: [
        e("bow", "Starshot Bow", ["Aimed by the Last Lamp's light."]),
        e("shield", "Lampward", ["A lantern's glass, grown thick."]),
        e("golden_chestplate", "Lampbearer's Plate", ["Gilded, and polished to a gleam."]),
        e("golden_helmet", "Starlit Circlet", ["It hums when the stars come out."]),
        e("iron_pickaxe", "Wickcutter Pick", ["Mines by its own small light."]),
        e("cooked_cod", "Lantern-Smoked Cod", ["Smoked over a lamp's last flame."], 6),
        e("arrow", "Starshot Arrows", ["Tipped with a spark of dusk."], 16),
    ],
};

// Fraction of the boss's damage -> number of rolls: 1 below 40 %, then one per full 20 %, 5 max.
// (share * 5, not share / 0.2: 0.6 / 0.2 is 2.9999... in floating point.)
export function rollCount(share) {
    const s = Math.min(1, Math.max(0, Number(share) || 0));
    return Math.max(1, Math.floor(s * 5 + 1e-9));
}

const TOTAL_WEIGHT = SLOTS.reduce((n, s) => n + s.weight, 0);

// Weighted pick of one slot index; `rng` returns [0, 1) (Math.random by default, fixed in tests).
export function pickSlot(rng = Math.random) {
    let r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999) * TOTAL_WEIGHT;
    for (let i = 0; i < SLOTS.length; i++) {
        r -= SLOTS[i].weight;
        if (r < 0) return i;
    }
    return SLOTS.length - 1;
}

// One named, lored stack of a table entry for class `c` (classes/data.js entry).
export function makeBeginnerItem(c, entry) {
    const stack = new ItemStack(entry.id, entry.amount);
    stack.nameTag = `§r${c.color}${entry.name}`;
    stack.setLore([...entry.lore.map((l) => `§7${l}`), `${c.color}${c.name} beginner item`, "§7Boss drop"]);
    return stack;
}

/**
 * The beginner items one player earns for their share of a boss kill: rollCount(share) weighted
 * rolls on THEIR class's table. Unknown or missing class -> [] (classless players get none).
 * @param {string} classId
 * @param {number} share 0..1, this player's fraction of the boss's damage
 * @param {() => number} [rng]
 * @returns {import("@minecraft/server").ItemStack[]}
 */
export function rollBeginnerItems(classId, share, rng = Math.random) {
    const table = BEGINNER_TABLES[classId];
    const c = classById(classId);
    if (!table || !c) return [];
    const out = [];
    for (let i = rollCount(share); i > 0; i--) out.push(makeBeginnerItem(c, table[pickSlot(rng)]));
    return out;
}
