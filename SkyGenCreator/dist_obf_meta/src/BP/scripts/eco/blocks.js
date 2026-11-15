import { BlockTypes, ItemStack, ItemTypes } from "@minecraft/server";
import { Store } from "../core/db.js";
import { settings } from "../core/settings.js";
import { prettyId, roundMoney } from "../core/util.js";
import { getGenTypes } from "../gens/registry.js";
import { GEN_BLOCKS } from "../gens/genblocks.js";

// The shop's "any block" catalogue. The list comes from BlockTypes.getAll() once, after the world
// exists, and is then filtered down to blocks that are actually safe and possible to sell:
//   - not on the blacklist (technical blocks, world-breaking blocks, liquids)
//   - not a block some gen type produces (players buy the EGG, not the ore)
//   - has an item form at all - plenty of blocks (water, fire, portals) exist only as blocks, and
//     `new ItemStack(id)` on one of those throws.

// Everything that must never be purchasable, whatever an admin does. Seeded into the editable
// blacklist on first use, and also enforced on every buy so an old form cannot be replayed past it.
export const HARD_BLACKLIST = [
    "minecraft:bedrock",
    "minecraft:barrier",
    "minecraft:command_block",
    "minecraft:chain_command_block",
    "minecraft:repeating_command_block",
    "minecraft:structure_block",
    "minecraft:structure_void",
    "minecraft:jigsaw",
    "minecraft:light_block",
    "minecraft:allow",
    "minecraft:deny",
    "minecraft:border_block",
    "minecraft:mob_spawner",
    "minecraft:spawner",
    "minecraft:trial_spawner",
    "minecraft:vault",
    "minecraft:end_portal",
    "minecraft:end_portal_frame",
    "minecraft:end_gateway",
    "minecraft:portal",
    "minecraft:nether_portal",
    "minecraft:reinforced_deepslate",
    "minecraft:budding_amethyst",
    "minecraft:dragon_egg",
    "minecraft:moving_block",
    "minecraft:movingblock",
    "minecraft:invisible_bedrock",
    "minecraft:unknown",
    "minecraft:info_update",
    "minecraft:info_update2",
    "minecraft:reserved6",
    "minecraft:air",
    "minecraft:fire",
    "minecraft:soul_fire",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:lava",
    "minecraft:flowing_lava",
    "minecraft:camera",
    "minecraft:client_request_placeholder_block",
    // blocks survival cannot obtain (tools/roster_data.mjs UNOBTAINABLE_GENS): not bought, not sold
    "minecraft:farmland",
    "minecraft:grass_path",
    "minecraft:petrified_oak_slab",
    "minecraft:petrified_oak_double_slab",
    "minecraft:frosted_ice",
    "minecraft:infested_stone",
    "minecraft:infested_cobblestone",
    "minecraft:infested_stone_bricks",
    "minecraft:infested_mossy_stone_bricks",
    "minecraft:infested_cracked_stone_bricks",
    "minecraft:infested_chiseled_stone_bricks",
];

// A few families are blocked by pattern because the vanilla id list carries dozens of each.
const BLOCKED_PATTERNS = [/^minecraft:.*chemistry/, /^minecraft:element_/, /^minecraft:compound_creator/, /^minecraft:lab_table/, /^minecraft:material_reducer/, /^minecraft:underwater_tnt/, /_portal$/, /^minecraft:.*command_block$/];

// { blacklist: [id], prices: { [id]: price } }
const store = new Store("eco_blocks", () => ({ blacklist: [...HARD_BLACKLIST], prices: {} }));

function data() {
    const d = store.data;
    if (!Array.isArray(d.blacklist)) d.blacklist = [...HARD_BLACKLIST];
    if (!d.prices || typeof d.prices !== "object") d.prices = {};
    return d;
}

export function blacklist() {
    return data().blacklist;
}

export function isBlacklisted(id) {
    if (HARD_BLACKLIST.includes(id)) return true;
    if (BLOCKED_PATTERNS.some((re) => re.test(id))) return true;
    return data().blacklist.includes(id);
}

export function addToBlacklist(id) {
    const list = data().blacklist;
    if (list.includes(id)) return false;
    list.push(id);
    store.save();
    return true;
}

export function removeFromBlacklist(id) {
    if (HARD_BLACKLIST.includes(id)) return false; // the hard list is not negotiable
    const list = data().blacklist;
    const i = list.indexOf(id);
    if (i < 0) return false;
    list.splice(i, 1);
    store.save();
    return true;
}

// Every block id a gen type produces or is made of: buying ores, raw ore blocks or storage blocks
// directly would be a cheap route to diamonds, iron and lapis. Decorative gens (`buildable` in
// gens/defaults.js: stone kinds, logs, nether and end blocks, glowstone...) stay buyable for building
// - a bought block is never sellable anyway (only gen output sells, eco/sell.js). If an admin turns
// that rule off, every gen block is excluded again, or buy-for-$10-sell-for-$380 would print money.
export function genBlockIds() {
    const out = new Set(Object.values(GEN_BLOCKS)); // the recoloured gen blocks themselves: never for sale
    const buildableOk = settings().sellOnlyGenItems !== false;
    for (const t of getGenTypes()) {
        if (buildableOk && t.buildable === true) continue;
        if (t.block) out.add(t.block);
        if (t.product) out.add(t.product);
    }
    return out;
}

// Valuable utility blocks are not "just another block" at the flat default price: without these an
// enchanting table would cost $10 here and $2,500 in Shop > Enchanting. An admin's own price wins.
export const DEFAULT_BLOCK_PRICES = {
    "minecraft:enchanting_table": 2500,
    "minecraft:anvil": 1500,
    "minecraft:chipped_anvil": 1000,
    "minecraft:damaged_anvil": 500,
    "minecraft:grindstone": 500,
    "minecraft:bookshelf": 100,
    "minecraft:smithing_table": 500,
    "minecraft:ender_chest": 10000,
    "minecraft:beacon": 250000,
    "minecraft:conduit": 50000,
    "minecraft:respawn_anchor": 20000,
};

export function blockPrice(id) {
    const override = data().prices[id];
    // Prices may have cents; anything below half a cent is "no price" rather than free.
    if (typeof override === "number" && roundMoney(override) > 0) return roundMoney(override);
    if (DEFAULT_BLOCK_PRICES[id] > 0) return DEFAULT_BLOCK_PRICES[id];
    const base = roundMoney(settings().blockDefaultPrice);
    return base > 0 ? base : 10;
}

export function setBlockPrice(id, price) {
    if (!(roundMoney(price) > 0)) delete data().prices[id];
    else data().prices[id] = roundMoney(price);
    store.save();
}

export function priceOverrides() {
    return Object.entries(data().prices).map(([id, price]) => ({ id, price }));
}

// Not every block has an item you can hold: water, fire and the portal blocks exist only in the
// world. ItemTypes.get() is the honest test, and the ItemStack construction is the belt-and-braces
// one for anything the item table lists but the engine still refuses.
export function hasItemForm(id) {
    if (!ItemTypes.get(id)) return false;
    try {
        new ItemStack(id, 1);
        return true;
    } catch {
        return false;
    }
}

let cache; // built once, after the world exists - BlockTypes.getAll() is not legal at module top level

export function buyableBlocks() {
    if (cache) return cache;
    const gens = genBlockIds();
    cache = BlockTypes.getAll()
        .map((b) => b.id)
        .filter((id) => !isBlacklisted(id) && !gens.has(id) && hasItemForm(id))
        .map((id) => ({ id, name: prettyId(id) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    return cache;
}

// The gen table and the blacklist can both change in game, so the catalogue is rebuilt on demand.
export function invalidateBlockCache() {
    cache = undefined;
}

// A block may only be bought if it survives the same filter the list was built from - checked
// again at purchase time so a form left open before a blacklist edit cannot be replayed.
export function canBuyBlock(id) {
    return !isBlacklisted(id) && !genBlockIds().has(id) && hasItemForm(id);
}

// Exact id, then name starts-with, then contains. Ties keep the alphabetical order of the source.
// `list` ([{ id, name }]) searches another catalogue the same way - gens/blockgen.js passes every
// block in the game, because a block already made into a gen is exactly what it must still find.
export function searchBlocks(query, limit = 30, list = undefined) {
    const q = String(query ?? "").trim().toLowerCase();
    if (!q) return [];
    const exact = [];
    const starts = [];
    const contains = [];
    for (const b of list ?? buyableBlocks()) {
        const short = b.id.replace("minecraft:", "");
        const name = b.name.toLowerCase();
        if (short === q || b.id === q) exact.push(b);
        else if (name.startsWith(q) || short.startsWith(q)) starts.push(b);
        else if (name.includes(q) || short.includes(q)) contains.push(b);
        if (exact.length + starts.length + contains.length >= limit * 4) break;
    }
    return [...exact, ...starts, ...contains].slice(0, limit);
}

// Tap-to-browse lists for phone players, built from id patterns so they follow the vanilla table.
export const BROWSE_LISTS = [
    { id: "planks", name: "Planks", icon: "textures/blocks/planks_oak", match: (id) => /_planks$/.test(id) },
    { id: "logs", name: "Logs & Wood", icon: "textures/blocks/log_oak", match: (id) => /(_log|_wood|_stem|_hyphae)$/.test(id) },
    { id: "stone", name: "Stone & Bricks", icon: "textures/blocks/stonebrick", match: (id) => /(stone|brick|deepslate|granite|diorite|andesite|tuff|calcite|basalt)/.test(id) && !/_stairs$|_slab$|_wall$/.test(id) },
    { id: "glass", name: "Glass", icon: "textures/blocks/glass", match: (id) => /glass/.test(id) },
    { id: "wool", name: "Wool & Concrete", icon: "textures/blocks/wool_colored_white", match: (id) => /(wool$|concrete$|concrete_powder$|carpet$)/.test(id) },
    { id: "terracotta", name: "Terracotta", icon: "textures/blocks/hardened_clay", match: (id) => /(terracotta|glazed)/.test(id) },
    { id: "plants", name: "Leaves & Plants", icon: "textures/blocks/leaves_oak", match: (id) => /(leaves|sapling|flower|moss|fern|grass|vine|bush|roots)/.test(id) },
    {
        id: "light",
        name: "Lighting",
        icon: "textures/blocks/glowstone",
        limit: 60,
        match: (id) => /(lamp|lantern|torch|glowstone|shroomlight|candle|froglight|sea_lantern|campfire|end_rod|copper_bulb|lit_pumpkin|beacon|conduit|glow_lichen|sea_pickle)/.test(id) && !/candle_cake/.test(id),
    },
];

export function browseList(listId, limit) {
    const def = BROWSE_LISTS.find((l) => l.id === listId);
    if (!def) return [];
    limit ??= def.limit ?? 30;
    return buyableBlocks()
        .filter((b) => def.match(b.id))
        .slice(0, limit);
}
