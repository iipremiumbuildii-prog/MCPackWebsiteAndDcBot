// sgenchant/data.js - every enchantment /sgenchant knows: its name, vanilla max level, and what an
// SG level of it does in this pack (the effect code lives in combat.js, drops.js, fishing.js,
// ticker.js, durability.js and shots.js; the numbers here are the ones they use, so help text and code
// agree). Every enchantment has an effect at SG levels; the ones the script API cannot reach directly
// are done the pack's own way (Lure: the pack's own bite, Quick Charge: the pack fires the bolt,
// Depth Strider / Soul Speed / Swift Sneak: Speed, Aqua Affinity: Haste in water).
// Owner: "add into the pack being able to enchant tools with whatever you want and whatever level
// you want up to 32767" + "I want the enchants to work not just be visual".

export const MAX_LEVEL = 32767;
/** Extra damage one hit can get from SG enchants, whatever the level (sharpness 32767 = 40958). */
export const DAMAGE_CAP = 100000;
/** Fortune / looting / luck of the sea multiply drops by min(level + 1, this). */
export const DROP_MULT_CAP = 64;
/** Items one drop may turn into (a stack of 64 x 64 would be 4096 entities' worth). */
export const DROP_ITEMS_CAP = 1024;
/**
 * Effect amplifiers. Haste stops at 127, not the 0-255 the effect command takes: the engine keeps an
 * amplifier in one byte, and in Java 128+ reads back negative (haste turns into a slowdown). That is
 * not verifiable offline for Bedrock, and 127 already mines every block up to hardness 7 instantly with
 * a diamond pickaxe (stone, ores, deepslate; obsidian in 0.4 s). Speed stays playable.
 */
export const HASTE_CAP = 127;
export const SPEED_CAP = 9;
/** Burning from fire aspect / flame, in seconds. */
export const FIRE_CAP = 1200;

// [short id, name, vanilla max, what the SG level does]. `none: why` = no script API for it.
const TABLE = [
    ["aqua_affinity", "Aqua Affinity", 1, "in water: Conduit Power + Haste (level - 1, max 9)"],
    ["bane_of_arthropods", "Bane of Arthropods", 5, "+2.5 damage per level to spiders, bees..., slows them"],
    ["binding", "Curse of Binding", 1, "worn armour cannot be taken off (not in creative)"],
    ["blast_protection", "Blast Protection", 4, "-8% explosion damage per level (max 100%)"],
    ["breach", "Breach", 4, "+15% hit damage per level (max +1000%)"],
    ["channeling", "Channeling", 1, "projectile hits call lightning: level x 10% chance"],
    ["density", "Density", 5, "mace smash hits: +1.5 damage per level"],
    ["depth_strider", "Depth Strider", 3, "in water: Speed (level / 3, max X)"],
    ["efficiency", "Efficiency", 5, "Haste (level / 2, max 127): instant mining"],
    ["feather_falling", "Feather Falling", 4, "-12% fall damage per level (9+ = none)"],
    ["fire_aspect", "Fire Aspect", 2, "melee hits burn 4 s per level"],
    ["fire_protection", "Fire Protection", 4, "-8% fire / lava damage per level (max 100%)"],
    ["flame", "Flame", 1, "projectile hits burn 5 s per level"],
    ["fortune", "Fortune", 3, "block drops x (level + 1), max x64 (gens too)"],
    ["frost_walker", "Frost Walker", 2, "freezes water around you (radius 2 + level, max 8), no magma damage"],
    ["impaling", "Impaling", 5, "+2.5 damage per level to sea mobs and anything wet"],
    ["infinity", "Infinity", 1, "bows shoot without using arrows"],
    ["knockback", "Knockback", 2, "melee hits knock back 0.5 per level (max 6)"],
    ["looting", "Looting", 3, "mob drops x (level + 1), max x64"],
    ["loyalty", "Loyalty", 3, "thrown tridents come back (2 s - 0.2 s per level)"],
    ["luck_of_the_sea", "Luck of the Sea", 3, "fishing catches x (level + 1), max x64"],
    ["lunge", "Lunge", 3, "melee hits dash you at the target (0.4 + 0.2 per level, max 3)"],
    ["lure", "Lure", 3, "a hook in water bites by itself: 5 s - 0.5 s per level (min 0.5 s)"],
    ["mending", "Mending", 1, "repairs `level` durability every 2 s (held / worn)"],
    ["multishot", "Multishot", 1, "bows / crossbows fire 2 extra arrows per level (max 24)"],
    ["piercing", "Piercing", 4, "arrow hits also hit `level` mobs behind the target (max 10)"],
    ["power", "Power", 5, "projectile damage +25% x (level + 1)"],
    ["projectile_protection", "Projectile Protection", 4, "-8% projectile damage per level (max 100%)"],
    ["protection", "Protection", 4, "-4% of all damage per level (25+ = none)"],
    ["punch", "Punch", 2, "projectile hits knock back 0.5 per level (max 6)"],
    ["quick_charge", "Quick Charge", 3, "crossbows fire when let go after 1.25 s - 0.25 s per level"],
    ["respiration", "Respiration", 3, "in water: Water Breathing, + Night Vision from level 10"],
    ["riptide", "Riptide", 3, "throwing launches you forward anywhere (0.6 + 0.4 per level, max 5)"],
    ["sharpness", "Sharpness", 5, "+1.25 melee damage per level"],
    ["silk_touch", "Silk Touch", 1, "blocks drop themselves"],
    ["smite", "Smite", 5, "+2.5 damage per level to undead"],
    ["soul_speed", "Soul Speed", 3, "on soul sand / soil: Speed (level / 2, max X)"],
    ["swift_sneak", "Swift Sneak", 3, "while sneaking: Speed (level / 2, max X)"],
    ["thorns", "Thorns", 3, "melee attackers take `level` damage back (max 100000)"],
    ["unbreaking", "Unbreaking", 3, "wear undone level/(level+1) of the time (100+ = never wears)"],
    ["vanishing", "Curse of Vanishing", 1, "the item is gone when you die (kept with keepInventory)"],
    ["wind_burst", "Wind Burst", 3, "mace smash hits launch you up (0.6 + 0.3 per level, max 3)"],
];

export const ENCHANTS = TABLE.map((row) => ({ id: String(row[0]), name: String(row[1]), max: Number(row[2]), effect: String(row[3]), none: row[4] === undefined ? undefined : String(row[4]) }));
const BY_ID = new Map(ENCHANTS.map((e) => [e.id, e]));
const BY_NAME = new Map(ENCHANTS.map((e) => [e.name.toLowerCase(), e]));

/** The enchantments with a real gameplay effect at SG levels, and the ones that are lore only. */
export const WORKING = ENCHANTS.filter((e) => !e.none).map((e) => e.id);
export const LORE_ONLY = ENCHANTS.filter((e) => e.none).map((e) => e.id);

/** "sharpness" / "minecraft:sharpness" / "Sharpness" / "bane of arthropods" -> table entry. */
export function findEnchant(text) {
    const raw = String(text ?? "").trim().toLowerCase();
    if (!raw) return undefined;
    const id = raw.replace(/^minecraft:/, "").replace(/\s+/g, "_");
    return BY_ID.get(id) ?? BY_NAME.get(raw.replace(/_/g, " "));
}

export function enchantName(id) {
    return BY_ID.get(String(id).replace(/^minecraft:/, ""))?.name ?? String(id).replace(/^minecraft:/, "").replace(/_/g, " ");
}

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const ROMAN_BACK = new Map();
ROMAN.forEach((r, i) => r && ROMAN_BACK.set(r, i));

/** Vanilla style up to 10 (Sharpness V), plain numbers above (Sharpness 32767). */
export function levelText(level) {
    return level >= 1 && level <= 10 ? ROMAN[level] : String(level);
}

export function parseLevelText(text) {
    const t = String(text ?? "").trim();
    if (ROMAN_BACK.has(t)) return ROMAN_BACK.get(t);
    return /^\d+$/.test(t) ? Number(t) : NaN;
}

/** A level as typed: a whole number 1..32767, else undefined. */
export function cleanLevel(value) {
    const t = String(value ?? "").trim();
    if (!/^\d{1,6}$/.test(t)) return undefined;
    const n = Number(t);
    return n >= 1 && n <= MAX_LEVEL ? n : undefined;
}

// --- level -> effect numbers (one place, shared by the effect files and the tests) -------------------

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export const F = {
    sharpness: (l) => 1.25 * l,
    vsType: (l) => 2.5 * l, // smite, bane, impaling
    breach: (dmg, l) => dmg * Math.min(0.15 * l, 10),
    density: (l) => 1.5 * l,
    power: (dmg, l) => dmg * 0.25 * (l + 1),
    fireSeconds: (perLevel, l) => clamp(Math.round(perLevel * l), 1, FIRE_CAP),
    knock: (l) => ({ h: clamp(0.5 * l, 0, 6), v: clamp(0.2 + 0.05 * l, 0, 1) }),
    lunge: (l) => clamp(0.4 + 0.2 * l, 0, 3),
    windBurst: (l) => clamp(0.6 + 0.3 * l, 0, 3),
    riptide: (l) => clamp(0.6 + 0.4 * l, 0, 5),
    channelChance: (l) => clamp(l / 10, 0, 1),
    pierceCount: (l) => clamp(Math.floor(l), 0, 10),
    multishot: (l) => clamp(2 * l, 0, 24),
    loyaltyTicks: (l) => clamp(40 - 4 * l, 0, 40),
    lureTicks: (l) => clamp(100 - 10 * l, 10, 100),
    chargeTicks: (l) => clamp(25 - 5 * l, 0, 25),
    thorns: (l) => clamp(l, 0, DAMAGE_CAP),
    dropMult: (l) => clamp(Math.floor(l) + 1, 1, DROP_MULT_CAP),
    haste: (l) => clamp(Math.floor(l / 2), 0, HASTE_CAP),
    speed: (l, per) => clamp(Math.floor(l / per), 0, SPEED_CAP),
    aquaHaste: (l) => clamp(l - 1, 0, SPEED_CAP),
    frostRadius: (l) => clamp(2 + Math.floor(l), 1, 8),
    mending: (l) => Math.max(0, Math.floor(l)),
    // damage reduction, 0..1 (1 = the hit is cancelled)
    protection: (l) => 0.04 * l,
    specific: (l) => 0.08 * l,
    featherFalling: (l) => 0.12 * l,
};

/** The effect line for help / list screens. */
export function effectText(id) {
    const e = BY_ID.get(id);
    if (!e) return "";
    return e.none ? `lore only (${e.none})` : e.effect;
}
