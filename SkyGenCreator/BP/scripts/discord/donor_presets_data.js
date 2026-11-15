// discord/donor_presets_data.js - the donation presets: three Donator tiers and one package per paid
// class, for the Discord store (staff deliver them with the bot's /give package or a /generate code).
// Installed once per world and from Admin > Server & Setup > Discord Link > Packages > Add Donation
// Presets (donor_presets.js). PURE DATA: the only import is the paid-class data, so tests and tools may
// import it. THIS FILE IS THE CONTRACT (v3): discord-bot/ copies the tiers, ids and the class price.
//
// THE CONTRACT WITH THE BOT (discord-bot/ sells these by id - never rename them):
//   packages  donator_1 "Donator I", donator_2 "Donator II", donator_3 "Donator III",
//             class_<paid class id> "<Class Name> Class"; a /generate code names them the same way
//             ({ kind: "package", package: "class_galeborn" }, discord/codes.js)
//   chat ranks donator1 / donator2 / donator3, shown [Donator I] green, [Donator II] aqua, [Donator III]
//             bold gold; donator2 and donator3 may /nick
//   class price CLASS_PRICE ("$4.99", a placeholder) on the donation page and, seeded once per world
//             (classes/prices.js seedPrices, never over an admin's price), on each paid class's page
//
// WHAT A TIER GIVES (CONTRACT v3; the owner: "add a bunch of things to each purchase tier ... a little
// bit of p2w is always ok"). Each tier holds everything the one below does, longer and never at a lower
// level, plus more (scenario.donor_presets checks). Every perk below is a Perk Shop perk at a level it
// really has (perkshop/catalog.js PERKS), as a timed pass:
//   Donator I    7 days:  Auto-Sell, Haste I, Speed I, Night Vision, Magnet I, Auto-Smelt
//                +3 ender chest slots, the weekly Supporter kit, the green [Donator I] tag
//   Donator II   14 days: everything in I with Haste II, plus Jump Boost I, Fire Resistance, Water
//                Breathing, Sell Boost I (+10%), Unbreakable I (the tool in hand)
//                +6 ender chest slots, the Supporter II + Supporter kits, the aqua tag, /nick
//   Donator III  30 days: everything in II with Haste III, Speed II, Magnet II, Sell Boost II (+25%),
//                plus Double Drops I (10%) and Keep Inventory - all 13 perks
//                +9 ender chest slots, all 3 Supporter kits, the bold gold tag, /nick
//                PLUS one supporter class of the buyer's choice: NOT in the package (it stays the same
//                for everyone) - staff send that class's class_<id> package (/give package or a code)
// THE LIMITS (the lead's rules for real-money perks):
//   - nothing random (no crate keys, no loot boxes) and no in-game money: it would feed the casino and
//     the key shop. Only passes, ender chest slots (the shop's own, capped at 27) and kit access.
//   - every pass is at most 30 days (perkshop MAX_PASS_HOURS), never the top level of Sell Boost or
//     Double Drops. Passes carry topUp: a re-bought tier adds its time on top of what runs, keeps the
//     better level, and fills up to the 30-day cap instead of failing.
//   - kits hold only shop items with the shop's own enchantment sets (vanilla maximum at most), valued
//     like the preset kits (world/kits_presets_ev.js); a kit is free to claim once a week for a holder of
//     its chat rank or a higher one, so access lasts as long as the rank. Values (shop prices):
//       Supporter      $29,860   full iron armour, Efficiency II iron pickaxe, iron sword, 4 golden apples
//       Supporter II   $101,820  diamond chestplate, Efficiency III diamond pickaxe, diamond sword, 8 apples
//       Supporter III  $314,820  diamond chestplate, Efficiency V pickaxe, Sharpness V sword, 16 apples
//     A week of the free Starter kit is $1,400; the Champion kit sells for $192,000 a day.
//   - a class package is the paid class's unlock and nothing else (classes/data_paid.js powers unchanged).
//
// VERSIONS: v2 (the first build that shipped them) had smaller tiers; DONOR_PACKAGES_V2 keeps them so
// a world that installed v2 is moved to v3 only where a preset is still exactly v2 (donor_presets.js).
// The ranks, kits and class packages are the same in v2 and v3.

import { PAID_CLASSES } from "../classes/data_paid.js";

/** World dynamic property: the donation presets were auto-installed (or skipped) on this world once. */
export const DONOR_PRESET_FLAG = "sg:donor_presets_auto";
/** World dynamic property: the preset version this world was brought up to (missing = 2 on a flagged world). */
export const DONOR_PRESET_VERSION_KEY = "sg:donor_presets_ver";
export const DONOR_PRESET_VERSION = 3;

/** What each paid class costs (the store page and the class page). A placeholder the owner may change. */
export const CLASS_PRICE = "$4.99";

const DAY = 24 * 3600; // seconds (kit cooldowns)
const WEEK = 7 * DAY;

/** social/chatranks.js definitions, with the contract's fixed ids. */
export const DONOR_RANKS = [
    { id: "donator1", name: "Donator I", color: "a", bold: false, priority: 20, nick: false },
    { id: "donator2", name: "Donator II", color: "b", bold: false, priority: 30, nick: true },
    { id: "donator3", name: "Donator III", color: "6", bold: true, priority: 40, nick: true },
];

const E = (id, level) => ({ id: `minecraft:${id}`, level });
const item = (id, amount = 1) => ({ typeId: `minecraft:${id}`, amount });
const gear = (id, enchants) => ({ typeId: `minecraft:${id}`, amount: 1, enchants });
const IRON_SET = { Head: item("iron_helmet"), Chest: item("iron_chestplate"), Legs: item("iron_leggings"), Feet: item("iron_boots") };
const DIAMOND_CHEST_SET = { ...IRON_SET, Chest: item("diamond_chestplate") };

/** Weekly kits in world/kits_presets_data.js's shape, plus the chat ranks that may claim them. */
export const DONOR_KITS = [
    {
        id: "supporter",
        name: "Supporter",
        cost: 0,
        cooldown: WEEK,
        chatRanks: ["donator1", "donator2", "donator3"],
        about: "iron armour, Efficiency II iron pickaxe, golden apples",
        items: [gear("iron_pickaxe", [E("efficiency", 2), E("unbreaking", 2)]), item("iron_sword"), item("golden_apple", 4), item("experience_bottle", 16), item("cooked_beef", 32)],
        armor: IRON_SET,
    },
    {
        id: "supporter_2",
        name: "Supporter II",
        cost: 0,
        cooldown: WEEK,
        chatRanks: ["donator2", "donator3"],
        about: "diamond chestplate, Efficiency III diamond pickaxe and sword",
        items: [gear("diamond_pickaxe", [E("efficiency", 3), E("unbreaking", 2)]), item("diamond_sword"), item("golden_apple", 8), item("experience_bottle", 32), item("cooked_beef", 64)],
        armor: DIAMOND_CHEST_SET,
    },
    {
        id: "supporter_3",
        name: "Supporter III",
        cost: 0,
        cooldown: WEEK,
        chatRanks: ["donator3"],
        about: "diamond chestplate, Efficiency V pickaxe, Sharpness V sword",
        items: [
            gear("diamond_pickaxe", [E("efficiency", 5), E("unbreaking", 3)]),
            gear("diamond_sword", [E("sharpness", 5), E("unbreaking", 3)]),
            item("golden_apple", 16),
            item("experience_bottle", 64),
            item("cooked_beef", 64),
        ],
        armor: DIAMOND_CHEST_SET,
    },
];

/** A timed Perk Shop pass (perkshop/rewards.js), topped up to the 30-day cap when re-bought. */
const pass = (perk, level, days) => ({ type: "perk", perk, level, hours: days * 24, topUp: true });
/** { perk id: level } -> one pass each, all `days` long, in the order written. */
const passes = (days, levels) => Object.entries(levels).map(([perk, level]) => pass(perk, level, days));
const slots = (n) => ({ type: "echestslots", slots: n });

// The v3 perk levels, each tier written as the one below plus its own (a spread keeps the order).
const PERKS_1 = { autosell: 1, haste: 1, speed: 1, nightvision: 1, magnet: 1, autosmelt: 1 };
const PERKS_2 = { ...PERKS_1, haste: 2, jump: 1, fireres: 1, waterbreath: 1, sellboost: 1, unbreakable: 1 };
const PERKS_3 = { ...PERKS_2, haste: 3, speed: 2, magnet: 2, sellboost: 2, doubledrops: 1, keepinv: 1 };

export const DONOR_TIERS = [
    {
        id: "donator_1",
        name: "Donator I",
        about: "Donator I rank; 6 perks for 7 days incl. Auto-Sell, Haste, Magnet; +3 echest slots; weekly kit",
        rewards: [...passes(7, PERKS_1), slots(3)],
        ranks: ["donator1"],
    },
    {
        id: "donator_2",
        name: "Donator II",
        about: "Donator II + /nick; 11 perks for 14 days incl. Haste II, Sell Boost; +6 echest slots; 2 weekly kits",
        rewards: [...passes(14, PERKS_2), slots(6)],
        ranks: ["donator2"],
    },
    {
        id: "donator_3",
        name: "Donator III",
        about: "Donator III + /nick; all 13 perks for 30 days; +9 echest slots; 3 weekly kits; +1 class of choice",
        rewards: [...passes(30, PERKS_3), slots(9)],
        ranks: ["donator3"],
    },
];

// The tiers exactly as v2 installed them (DONOR_PACKAGES_V2 below). Never edit.
const TIERS_V2 = [
    {
        id: "donator_1",
        name: "Donator I",
        about: "Donator I rank, 7-day Auto-Sell & Haste I passes, +2 ender chest slots, weekly Supporter kit",
        rewards: [pass("autosell", 1, 7), pass("haste", 1, 7), slots(2)],
        ranks: ["donator1"],
    },
    {
        id: "donator_2",
        name: "Donator II",
        about: "Donator II + /nick; 14-day Auto-Sell, Haste II, Magnet, Sell Boost; +4 echest slots; 2 weekly kits",
        rewards: [pass("autosell", 1, 14), pass("haste", 2, 14), pass("magnet", 1, 14), pass("sellboost", 1, 14), slots(4)],
        ranks: ["donator2"],
    },
    {
        id: "donator_3",
        name: "Donator III",
        about: "Donator III + /nick; 6 perks for 30 days incl. Keep Inventory; +6 echest slots; 3 weekly kits",
        rewards: [
            pass("autosell", 1, 30),
            pass("haste", 3, 30),
            pass("magnet", 2, 30),
            pass("sellboost", 2, 30),
            pass("doubledrops", 1, 30),
            pass("keepinv", 1, 30),
            slots(6),
        ],
        ranks: ["donator3"],
    },
];

// One line of each paid class's own lore (classes/data_paid.js) for the store's description.
const CLASS_ABOUT = {
    hollowborn: "They fell into the Hollow and came back with a little of every Oath. Step off the edge, Driftborn.",
    galeborn: "The wind caught Wynne Halloway when she jumped. Jump, Driftborn. The wind has been waiting for you.",
    starwright: "Mother Idrenne's apprentices hang the fallen stars back up, one a night. Pick up the tinderbox.",
};

/** One package per paid class: its unlock only (the buyer swears the oath at its shrine). */
export const CLASS_PACKAGES = PAID_CLASSES.map((c) => ({
    id: `class_${c.id}`,
    name: `${c.name} Class`,
    about: CLASS_ABOUT[c.id] ?? `${c.name}, ${c.title}: a paid class. Swear its oath at its Ancient Shrine.`,
    rewards: [{ type: "classunlock", class: c.id }],
    ranks: [],
}));

export const DONOR_PACKAGES = [...DONOR_TIERS, ...CLASS_PACKAGES];

/** Every package exactly as v2 installed it: the fingerprint donor_presets.js upgrades from. */
export const DONOR_PACKAGES_V2 = [...TIERS_V2, ...CLASS_PACKAGES];

/** A deep copy (installing must never let a package or kit share arrays with these tables). */
export function donorCopy(v) {
    return JSON.parse(JSON.stringify(v));
}
