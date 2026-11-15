// gens/tools.js - which tool suits a gen's block, and whether the held item gets a drop out of it.
// Breaking a gen is plain vanilla: it always breaks, and the game decides what drops. These rules
// only mirror vanilla so the add-on can tell a player why nothing dropped, leave such a break out of
// the "mined" count, and show the tool in the gen's menu. Stone and ores need a pickaxe to drop
// anything (iron ore a stone one or better, diamond ore an iron one, obsidian a diamond one); logs,
// dirt and hay are quickest with an axe, shovel or hoe but drop by hand too. The API has no "can
// this item harvest this block" call, so the rules are listed here by block id; for a block an admin
// turned into a gen that the list does not know, the block's own vanilla tags decide.

// The tier a tool material mines at (1 = any tool of that kind will do).
const MATERIAL_TIER = { wooden: 1, golden: 1, stone: 2, copper: 2, iron: 3, diamond: 4, netherite: 5 };
const TIER_NAME = { 2: "stone", 3: "iron", 4: "diamond" };
const KINDS = ["pickaxe", "axe", "shovel", "hoe"];

// Pickaxe blocks that need more than a wooden pickaxe to drop anything.
const TIER = new Map();
const tier = (n, ids) => ids.split(" ").forEach((id) => TIER.set(id, n));
tier(2, "iron_ore deepslate_iron_ore iron_block raw_iron_block copper_ore deepslate_copper_ore raw_copper_block lapis_ore deepslate_lapis_ore lapis_block");
tier(3, "gold_ore deepslate_gold_ore gold_block raw_gold_block redstone_ore deepslate_redstone_ore lit_redstone_ore lit_deepslate_redstone_ore");
tier(3, "diamond_ore deepslate_diamond_ore diamond_block emerald_ore deepslate_emerald_ore emerald_block");
tier(4, "obsidian crying_obsidian ancient_debris netherite_block respawn_anchor");
// STAND-INS, not vanilla: survival cannot mine these at all, so their gens are mined like obsidian.
tier(4, "bedrock barrier end_portal_frame command_block chain_command_block repeating_command_block structure_block jigsaw");
tier(4, "portal end_portal end_gateway water flowing_water lava flowing_lava");

// Pickaxe blocks that still drop themselves when broken by hand (and every ice, rail and shulker box).
const DROPS_BY_HAND = new Set(["conduit", "heavy_core", "packed_mud", "stone_button", "piston", "sticky_piston"]);
const byHand = (id) => DROPS_BY_HAND.has(id) || /(^|_)(ice|rail)$/.test(id) || id.endsWith("_shulker_box");

// Plants whose gen gives the plant itself: vanilla only drops that to shears (a fist gets nothing,
// or sticks / seeds). And a snow block or layer drops nothing without a shovel.
const SHEARS_NEEDED = new Set(["web", "vine", "deadbush", "short_grass", "tall_grass", "fern", "large_fern", "seagrass", "short_dry_grass", "tall_dry_grass"]);
const SHOVEL_NEEDED = new Set(["snow", "snow_layer"]);

// Ids the word lists below would get wrong, checked first.
// Plants and redstone bits that break by hand ("stem", "wart" and "redstone" say otherwise):
const NO_TOOL = new Set(["melon_stem", "pumpkin_stem", "nether_wart", "redstone_torch", "redstone_wire", "redstone_lamp"]);
/** @type {Map<string, { kind: string, tier: number }>} */
const EXACT = new Map();
const exact = (kind, ids) => ids.split(" ").forEach((id) => EXACT.set(id, { kind, tier: 1 }));
// wooden things whose id has no wood word
exact("axe", "trapdoor fence_gate standing_sign standing_banner wall_banner daylight_detector daylight_detector_inverted");
exact("axe", "chorus_flower cocoa brown_mushroom_block red_mushroom_block creaking_heart loom smithing_table cartography_table fletching_table");
// pickaxe blocks without a stone word (an ender chest is no wooden chest)
exact("pickaxe", "ender_chest dropper dispenser observer crafter smoker brewing_stand enchanting_table mob_spawner piston sticky_piston");
exact("pickaxe", "light_weighted_pressure_plate heavy_weighted_pressure_plate petrified_oak_slab petrified_oak_double_slab crimson_nylium warped_nylium");
exact("shears", [...SHEARS_NEEDED].join(" "));
// Wooden shapes: oak_slab, dark_oak_fence_gate, wooden_button... (not a petrified oak slab)
const WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "bamboo", "crimson", "warped", "wooden"];
const WOOD_SHAPE = /_(slab|double_slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|standing_sign|wall_sign|hanging_sign|shelf)$/;

// Words in a block id that say which tool it takes, checked in this order (so "sandstone" is a
// pickaxe block while "red_sand" is a shovel one, and "mud_bricks" a pickaxe block).
const WORDS = [
    { kind: "shears", words: "wool cobweb web leaves" },
    { kind: "hoe", words: "hay kelp moss wart sculk sponge shroomlight target" },
    { kind: "axe", words: "log wood stem hyphae planks bamboo pumpkin melon bookshelf chest barrel crafting beehive bee jukebox noteblock" },
    {
        kind: "pickaxe",
        words:
            "stone cobblestone andesite diorite granite deepslate tuff calcite basalt blackstone netherrack sandstone prismarine " +
            "purpur quartz brick bricks tiles terracotta concrete ore obsidian dripstone amethyst bone lodestone conduit core " +
            "magma copper iron gold diamond emerald lapis netherite coal redstone raw smooth polished cobbled pointed debris " +
            "anvil furnace cauldron hardened coral ice rail shulker",
    },
    { kind: "shovel", words: "dirt grass sand gravel clay soul mud snow mycelium podzol powder farmland path" },
].map((r) => ({ kind: r.kind, set: new Set(r.words.split(" ")) }));

// The same by vanilla block tag, for ids the lists above do not cover.
const TAGS = [
    { kind: "pickaxe", tags: ["stone", "metal", "rail", "minecraft:is_pickaxe_item_destructible"] },
    { kind: "axe", tags: ["wood", "log", "pumpkin", "minecraft:is_axe_item_destructible"] },
    { kind: "shovel", tags: ["dirt", "sand", "gravel", "grass", "snow", "minecraft:is_shovel_item_destructible"] },
    { kind: "hoe", tags: ["minecraft:is_hoe_item_destructible"] },
];
const TIER_TAGS = [
    { tier: 4, tag: "diamond_pick_diggable" },
    { tier: 3, tag: "iron_pick_diggable" },
    { tier: 2, tag: "stone_pick_diggable" },
];

function hasTag(thing, tag) {
    try {
        return !!thing?.hasTag?.(tag);
    } catch {
        return false;
    }
}

/**
 * The tool a block needs: { kind: "pickaxe" | "axe" | "shovel" | "hoe" | "shears", tier } (tier 1 =
 * any tool of that kind), or undefined when anything will do.
 * @param {string} blockId
 * @param {any} [block] the Block or permutation, for its tags when the id is not known here
 */
export function toolFor(blockId, block) {
    const id = String(blockId ?? "").replace(/^minecraft:/, "");
    if (TIER.has(id)) return { kind: "pickaxe", tier: TIER.get(id) };
    if (NO_TOOL.has(id)) return undefined;
    const known = EXACT.get(id);
    if (known) return { ...known };
    if (id.startsWith("infested_")) return undefined; // breaks fast by hand (and spawns a silverfish)
    if (WOOD_SHAPE.test(id) && WOODS.some((w) => id.startsWith(`${w}_`))) return { kind: "axe", tier: 1 };
    if (id === "packed_mud" || id.endsWith("_bricks")) return { kind: "pickaxe", tier: 1 };
    const words = id.split("_");
    if (words.includes("powder")) return { kind: "shovel", tier: 1 }; // concrete powder, not concrete
    for (const { kind, set } of WORDS) {
        if (words.some((w) => set.has(w))) return { kind, tier: kind === "pickaxe" && words.includes("copper") ? 2 : 1 };
    }
    for (const { kind, tags } of TAGS) {
        if (!tags.some((t) => hasTag(block, t))) continue;
        const t = kind === "pickaxe" ? TIER_TAGS.find((x) => hasTag(block, x.tag)) : undefined;
        return { kind, tier: t ? t.tier : 1 };
    }
    return undefined;
}

/** The kind and tier of a held item, or undefined when it is not a digging tool. */
export function toolOf(stack) {
    if (!stack) return undefined;
    const id = String(stack.typeId ?? "").replace(/^minecraft:/, "");
    if (id === "shears") return { kind: "shears", tier: 1 };
    const words = id.split("_");
    let kind = KINDS.includes(words[words.length - 1]) ? words[words.length - 1] : undefined;
    // an add-on's own tools say what they are through the vanilla item tags
    kind ??= KINDS.find((k) => hasTag(stack, `minecraft:is_${k}`));
    if (!kind) return undefined;
    let t = MATERIAL_TIER[words[0]];
    if (t === undefined) {
        const m = Object.keys(MATERIAL_TIER).find((mat) => hasTag(stack, `minecraft:${mat}_tier`));
        t = m ? MATERIAL_TIER[m] : 1;
    }
    return { kind, tier: t };
}

/**
 * The tool a block cannot drop anything without (vanilla: the pickaxe blocks, a shovel for snow,
 * shears for leaves and the plants listed above), or undefined when a fist gets its drop too.
 */
export function requiredTool(blockId, block) {
    const id = String(blockId ?? "").replace(/^minecraft:/, "");
    const need = toolFor(blockId, block);
    if (need?.kind === "pickaxe") return byHand(id) ? undefined : need;
    if (need?.kind === "shears") return SHEARS_NEEDED.has(id) || /(^|_)leaves2?$/.test(id) ? need : undefined;
    if (need?.kind === "shovel") return SHOVEL_NEEDED.has(id) ? need : undefined;
    return undefined;
}

/** Whether `stack` mines a block that needs `need` (see toolFor). No need = anything goes. */
export function canHarvest(stack, need) {
    if (!need) return true;
    const tool = toolOf(stack);
    return !!tool && tool.kind === need.kind && tool.tier >= need.tier;
}

// "a pickaxe", "an iron pickaxe or better", "an axe", "shears"
export function toolText(need) {
    if (!need) return "anything";
    if (need.kind === "shears") return "shears";
    const name = need.tier > 1 ? `${TIER_NAME[need.tier] ?? "better"} ${need.kind}` : need.kind;
    const article = /^[aeiou]/.test(name) ? "an" : "a";
    return `${article} ${name}${need.tier > 1 ? " or better" : ""}`;
}
