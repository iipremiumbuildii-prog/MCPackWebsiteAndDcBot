// anticheat/items_families.js - the default families of the Illegal Items list (one toggle each on
// the check's screen) and "could this id be on the default list at all". A data-only module: the
// scan (items_scan.js), the pack-item memory (items_pack.js) and the creative pass (items.js) all read
// it without importing each other.
//
// Only items survival cannot get AND no pack feature hands out by default (grep of kits, crates,
// shop/prices, gens, classes, boss loot, perk shop, casino, quests, daily rewards, plot presets: none
// of these ids). eco/blocks.js already keeps every one of them out of Shop > Blocks (HARD_BLACKLIST).

const LIGHTS = Array.from({ length: 16 }, (_, i) => `light_block_${i}`);

export const CATEGORIES = [
    { key: "catCommand", label: "Command blocks (+ minecart)", on: true, ids: ["command_block", "chain_command_block", "repeating_command_block", "command_block_minecart"] },
    { key: "catStructure", label: "Structure blocks, void, jigsaw", on: true, ids: ["structure_block", "structure_void", "jigsaw"] },
    { key: "catBarrier", label: "Barrier and light blocks", on: true, ids: ["barrier", "light_block", ...LIGHTS] },
    { key: "catBedrock", label: "Bedrock", on: true, ids: ["bedrock", "invisible_bedrock"] },
    { key: "catBorder", label: "Border, allow, deny blocks", on: true, ids: ["border_block", "allow", "deny"] },
    { key: "catSpawner", label: "Spawners and vaults", on: true, ids: ["mob_spawner", "trial_spawner", "vault"] },
    { key: "catEggs", label: "Spawn eggs", on: true, suffix: "_spawn_egg" },
    {
        key: "catOther",
        label: "Other creative-only blocks\n§7reinforced deepslate, budding amethyst, portal frames, infested blocks...",
        on: false,
        ids: [
            "reinforced_deepslate", "budding_amethyst", "end_portal_frame", "petrified_oak_slab", "frosted_ice", "farmland", "grass_path",
            "infested_stone", "infested_cobblestone", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks",
            "infested_chiseled_stone_bricks", "infested_deepslate",
        ],
    },
];

const ALL_IDS = new Set(CATEGORIES.flatMap((c) => (c.ids ?? []).map((id) => `minecraft:${id}`)));
const ALL_SUFFIXES = CATEGORIES.filter((c) => c.suffix).map((c) => c.suffix);

/** Is this (namespaced) id in ANY family of the default list, switched on or not? */
export function inAnyFamily(typeId) {
    const id = String(typeId ?? "");
    return ALL_IDS.has(id) || (id.startsWith("minecraft:") && ALL_SUFFIXES.some((s) => id.endsWith(s)));
}
