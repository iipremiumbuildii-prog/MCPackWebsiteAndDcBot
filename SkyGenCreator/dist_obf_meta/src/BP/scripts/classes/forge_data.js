// classes/forge_data.js - the Class Forge's numbers and pure helpers (BOSSES_CONTRACT.md); forge.js does
// the world part. Pure: no world access, and the only import is gear_pieces.js (pure too).
//
// WHAT IT FORGES: the class gear a member carries or wears - the class weapon and the gear ladder's
// weapons and armour (gear_pieces.js) of THEIR class. A forge level is the level of one enchantment,
// added through the item's minecraft:enchantable component:
//   weapons  Sharpness I-V   (BP/items: crusader_* weapons, km_staff*, sorc_blade/scythe/staff "sword",
//                             sorc_axe "axe" - vanilla puts Sharpness on both)
//   bows     Power I-V       (sorc_bow: "bow")
//   armour   Protection I-IV (crusader_helm/chestplate/leggings/boots: "armor_head/torso/legs/feet")
// The level it stops at is the enchantment's own maximum (EnchantmentType.maxLevel, and ENCH_MAX here
// for the same vanilla numbers), so a weapon tops out at +5 and armour at +4. scenario.classes_forge
// checks every piece's JSON slot against the enchantment chosen for it.
//
// DESIGN NUMBERS (identical for every class, paid or free - the EULA rule in CLASSES_CONTRACT.md):
//   level  +1  +2  +3  +4  +5      a weapon to +5: 124 dust; an armour piece to +4: 60 dust
//   dust    4   8  16  32  64      (doubling: each level costs as much as all the ones before it, +4)
// Tuned against the boss payout: bosses drop the dust of each damager's own class, split by damage
// (DROPS, bosses/loot_data.js). Reckoned at ASSUMED_KILL_DUST - the dust ONE kill pays out in all, what
// a player alone gets and a group shares - the first kill already buys +1 and +2 (the forge is felt at
// once), but the +5 step alone is 5-6 solo kills and a weapon from nothing to +5 is 11 solo kills, or
// 40+ fights for one member of a group of four. A max-level piece is many boss fights, never one.
// If DROPS pays more or less, FORGE_COSTS is the one place to tune (scenario.classes_forge re-checks
// the "many fights" rule against ASSUMED_KILL_DUST).
import { gearPieces } from "./gear_pieces.js";

/** The Upgrade Dust item of a class: sg:dust_<classId> (BP/items/class_dust_<id>.json, tools/gen_class_dust.mjs). */
export const DUST_ID = (classId) => `sg:dust_${classId}`;

/** Dust for forge level +1, +2, ... (index 0 = +1). */
export const FORGE_COSTS = [4, 8, 16, 32, 64];
/** The dust one boss kill pays out in all (see the design numbers above); a design check, not a game rule. */
export const ASSUMED_KILL_DUST = 12;

export const SHARPNESS = "minecraft:sharpness";
export const POWER = "minecraft:power";
export const PROTECTION = "minecraft:protection";
/** Vanilla maximum levels; forge.js also takes EnchantmentType.maxLevel when the game says less. */
export const ENCH_MAX = { [SHARPNESS]: 5, [POWER]: 5, [PROTECTION]: 4 };
export const ENCH_NAME = { [SHARPNESS]: "Sharpness", [POWER]: "Power", [PROTECTION]: "Protection" };
// Gear weapons whose item JSON is a bow ("minecraft:enchantable" slot "bow"). A class weapon made by
// gen_class_weapons.mjs from a vanilla bow (weapon.base) counts as one too.
const BOWS = new Set(["sg:sorc_bow"]);

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export function roman(n) {
    return ROMAN[n] ?? String(n);
}

/** The enchantment the forge raises on a piece { id, kind } of class `c`, or undefined (a crossbow: no Power). */
export function enchantFor(c, piece) {
    if (piece?.kind === "armor") return PROTECTION;
    const base = piece?.id === c?.weapon?.id ? String(c?.weapon?.base ?? "").replace(/^minecraft:/, "") : "";
    if (base === "crossbow") return undefined;
    if (BOWS.has(piece?.id) || base === "bow") return POWER;
    return SHARPNESS;
}

/** The forge levels a piece can reach: the enchantment's maximum, never past the cost table. */
export function forgeMax(enchId, gameMax = Infinity) {
    return Math.max(0, Math.min(ENCH_MAX[enchId] ?? 0, gameMax, FORGE_COSTS.length));
}

/** Dust for forge level `level` (1-based), or undefined past the table. */
export function forgeCost(level) {
    return FORGE_COSTS[level - 1];
}

/** Dust to take a piece from level `from` to level `to`. */
export function forgeCostRange(from, to) {
    let sum = 0;
    for (let l = from + 1; l <= to; l++) sum += forgeCost(l) ?? 0;
    return sum;
}

/**
 * Every piece class `c` can forge, by item id: Map id -> { id, kind: "weapon" | "armor", enchant }.
 * The class weapon and its gear ladder's weapons and armour (a weapon that is also in the gear once).
 */
export function forgePieces(c) {
    const out = new Map();
    if (!c) return out;
    if (c.weapon?.id) out.set(c.weapon.id, { id: c.weapon.id, kind: "weapon" });
    for (const p of gearPieces(c)) if (!out.has(p.id)) out.set(p.id, { id: p.id, kind: p.kind });
    for (const p of out.values()) p.enchant = enchantFor(c, p);
    return out;
}

const plain = (s) => String(s ?? "").replace(/§./g, "");
const FORGED = /^Forged \+(\d+)/;

/** The "Forged +N" level a lore list shows, 0 when none. */
export function forgedLevelOf(lore) {
    for (const line of lore ?? []) {
        const m = FORGED.exec(plain(line));
        if (m) return Number(m[1]);
    }
    return 0;
}

/**
 * A piece's lore after forging to `level`: its own lines, then "Forged +N (Sharpness N)", then the
 * class-lock line "<Class> only" last (kept, or added when it was missing). At most 20 lines.
 */
export function forgeLore(lore, c, level, enchId) {
    const lock = `${c.color}${c.name} only`;
    const kept = (lore ?? []).filter((l) => !FORGED.test(plain(l)) && plain(l) !== `${c.name} only`);
    return [...kept.slice(0, 18), `§6Forged +${level}§7 (${ENCH_NAME[enchId] ?? "?"} ${roman(level)})`, lock];
}

/** The lore of an Upgrade Dust stack (DROPS and the shrine bonus make theirs with forge.js dustStack). */
export function dustLore(c) {
    return ["§7Class Forge upgrades", `${c.color}${c.name} only`];
}

/** One line for the class page: what the forge does and what it costs (the same for every class). */
export function forgeText(c) {
    return (
        `§6Class Forge:§7 bosses drop ${c.color}${c.name} Dust§7 - spend it in My Class to forge your class gear a level at a time: ` +
        `weapons up to Sharpness V (bows Power V), armour up to Protection IV, for ${FORGE_COSTS.join("/")} dust a level.`
    );
}
