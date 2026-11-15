// Which enchantments the REAL game lets an item take, for the mock's minecraft:enchantable component
// (server.js). In game ItemEnchantableComponent.addEnchantment throws EnchantmentTypeNotCompatibleError,
// and canAddEnchantment answers false, for an enchantment the item's enchant slot does not take or
// one that excludes an enchantment already on it. The old mock said yes to everything, so a sword took
// Protection and tests could not see what an item really accepts (the /sgenchant glint was only ever
// tested on items that take anything).
// Rules: Bedrock's /enchant + anvil table per item family (primary and secondary slots), the
// exclusive groups below. An id with no family here (an item the mock does not know) stays
// permissive, as before. Pack items (sg:...) use their BP/items JSON: "minecraft:enchantable".slot,
// and no component at all when their JSON has none - as in game (a wand cannot be enchanted).
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ARMOUR = ["head", "torso", "legs", "feet"];
const DURABLE = [...ARMOUR, "sword", "axe", "pickaxe", "shovel", "hoe", "bow", "crossbow", "trident", "fishing_rod", "shears", "flintsteel", "carrot_stick", "elytra", "shield", "mace", "spear"];
const TOOLS = ["pickaxe", "shovel", "axe", "hoe"];
const TAKES = {
    protection: ARMOUR,
    fire_protection: ARMOUR,
    blast_protection: ARMOUR,
    projectile_protection: ARMOUR,
    thorns: ARMOUR,
    respiration: ["head"],
    aqua_affinity: ["head"],
    feather_falling: ["feet"],
    depth_strider: ["feet"],
    frost_walker: ["feet"],
    soul_speed: ["feet"],
    swift_sneak: ["legs"],
    sharpness: ["sword", "axe", "spear"],
    smite: ["sword", "axe", "mace", "spear"],
    bane_of_arthropods: ["sword", "axe", "mace", "spear"],
    knockback: ["sword", "spear"],
    fire_aspect: ["sword", "mace", "spear"],
    looting: ["sword", "spear"],
    efficiency: [...TOOLS, "shears"],
    silk_touch: TOOLS,
    fortune: TOOLS,
    unbreaking: DURABLE,
    mending: DURABLE,
    power: ["bow"],
    punch: ["bow"],
    flame: ["bow"],
    infinity: ["bow"],
    multishot: ["crossbow"],
    piercing: ["crossbow"],
    quick_charge: ["crossbow"],
    impaling: ["trident"],
    riptide: ["trident"],
    loyalty: ["trident"],
    channeling: ["trident"],
    luck_of_the_sea: ["fishing_rod"],
    lure: ["fishing_rod"],
    density: ["mace"],
    breach: ["mace"],
    wind_burst: ["mace"],
    lunge: ["spear"],
    binding: [...ARMOUR, "elytra", "cosmetic_head"],
    vanishing: [...DURABLE, "cosmetic_head", "compass"],
};
const EXCLUSIVE = [
    ["protection", "fire_protection", "blast_protection", "projectile_protection"],
    ["sharpness", "smite", "bane_of_arthropods"],
    ["silk_touch", "fortune"],
    ["depth_strider", "frost_walker"],
    ["infinity", "mending"],
    ["multishot", "piercing"],
    ["riptide", "loyalty"],
    ["riptide", "channeling"],
    ["density", "breach"],
];

// Vanilla ids -> family (first match; pickaxe before axe).
const VANILLA = [
    [/_helmet$/, "head"],
    [/_chestplate$/, "torso"],
    [/_leggings$/, "legs"],
    [/_boots$/, "feet"],
    [/_sword$/, "sword"],
    [/_pickaxe$/, "pickaxe"],
    [/_axe$/, "axe"],
    [/_shovel$/, "shovel"],
    [/_hoe$/, "hoe"],
    [/^minecraft:bow$/, "bow"],
    [/^minecraft:crossbow$/, "crossbow"],
    [/^minecraft:trident$/, "trident"],
    [/^minecraft:fishing_rod$/, "fishing_rod"],
    [/^minecraft:shears$/, "shears"],
    [/^minecraft:flint_and_steel$/, "flintsteel"],
    [/^minecraft:(carrot|warped_fungus)_on_a_stick$/, "carrot_stick"],
    [/^minecraft:elytra$/, "elytra"],
    [/^minecraft:shield$/, "shield"],
    [/^minecraft:mace$/, "mace"],
    [/_spear$/, "spear"],
];
// Item JSON "minecraft:enchantable".slot -> family ("all", "g_armor"... stay permissive).
const JSON_SLOT = { armor_head: "head", armor_torso: "torso", armor_legs: "legs", armor_feet: "feet", spear: "trident", melee_spear: "spear" };

function scanPackSlots(dir) {
    const out = new Map(); // id -> slot string, or null when the item JSON has no enchantable component
    let entries;
    try {
        entries = readdirSync(dir, { withFileTypes: true, recursive: true });
    } catch {
        return out;
    }
    for (const ent of entries) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        try {
            const item = JSON.parse(readFileSync(`${ent.parentPath ?? ent.path}/${ent.name}`, "utf8"))?.["minecraft:item"];
            const id = item?.description?.identifier;
            if (id) out.set(id, item.components?.["minecraft:enchantable"]?.slot ?? null);
        } catch {
            // malformed JSON is guard.mjs's job
        }
    }
    return out;
}
const PACK_SLOTS = scanPackSlots(fileURLToPath(new URL("../../BP/items", import.meta.url)));

/** false when the game gives this item no enchantable component (a pack item whose JSON has none). */
export function packHasEnchantable(typeId) {
    return PACK_SLOTS.get(typeId) !== null;
}

const KNOWN = new Set([...DURABLE, "cosmetic_head"]);

/** The item's family, or undefined (unknown: anything goes). */
export function enchantFamily(typeId) {
    if (PACK_SLOTS.has(typeId)) {
        const slot = PACK_SLOTS.get(typeId);
        const family = slot && (JSON_SLOT[slot] ?? slot);
        return KNOWN.has(family) ? family : undefined;
    }
    return VANILLA.find(([re]) => re.test(typeId))?.[1];
}

const short = (id) => String(id ?? "").replace(/^minecraft:/, "");

/** Would the game take enchantment `id` on an item of `family` that already has `onIt` (ids)? */
export function takesEnchant(family, id, onIt = []) {
    const e = short(id);
    if (family && TAKES[e] && !TAKES[e].includes(family)) return false;
    const others = onIt.map(short).filter((o) => o !== e);
    return !EXCLUSIVE.some((g) => g.includes(e) && others.some((o) => g.includes(o)));
}
