import { EnchantmentTypes, ItemStack } from "@minecraft/server";
import { Store } from "../core/db.js";
import { command } from "../core/cmd.js";
import { affordCount, fmtMoney, getMoney, MAX_MONEY, takeMoney } from "../core/money.js";
import { err, flow, menu, modal, ok } from "../core/ui.js";
import { settings, setSetting } from "../core/settings.js";
import { commas, prettyId, roundMoney } from "../core/util.js";
import { makeGenEgg } from "../gens/registry.js";
import { openGenShop } from "./genshop.js";
import { openBlockShop } from "./shop_blocks.js";

// --- tools -----------------------------------------------------------------------------------------
// Every tool in every material, priced by material (a pickaxe/axe/sword costs the full price, a
// shovel/hoe half). Priced for the gen ladder in gens/defaults.js: a stone pick is a minute of
// cobblestone, a diamond pick is a Rare-tier purchase, netherite is Legendary.
const MATERIAL_PRICES = [
    ["wooden", 40],
    ["stone", 120],
    ["golden", 800],
    ["iron", 1200],
    ["diamond", 9000],
    ["netherite", 120000],
];
const HALF_PRICE = new Set(["shovel", "hoe"]);

function toolEntries(kinds, extras = []) {
    const out = [];
    for (const kind of kinds) {
        for (const [material, price] of MATERIAL_PRICES) {
            out.push({ item: `minecraft:${material}_${kind}`, amount: 1, price: HALF_PRICE.has(kind) ? price / 2 : price });
        }
    }
    return [...out, ...extras];
}

const E = (id, level) => ({ id: `minecraft:${id}`, level });
const ENCHANTED_TOOLS = [
    { item: "minecraft:iron_pickaxe", amount: 1, price: 6000, enchants: [E("efficiency", 2), E("unbreaking", 2)] },
    { item: "minecraft:diamond_pickaxe", amount: 1, price: 30000, enchants: [E("efficiency", 3), E("unbreaking", 2)] },
    { item: "minecraft:diamond_pickaxe", amount: 1, price: 120000, enchants: [E("efficiency", 5), E("unbreaking", 3)] },
    { item: "minecraft:diamond_pickaxe", amount: 1, price: 400000, enchants: [E("efficiency", 5), E("unbreaking", 3), E("fortune", 3)] },
    { item: "minecraft:netherite_pickaxe", amount: 1, price: 900000, enchants: [E("efficiency", 5), E("unbreaking", 3), E("mending", 1)] },
    { item: "minecraft:diamond_axe", amount: 1, price: 90000, enchants: [E("efficiency", 5), E("unbreaking", 3)] },
    { item: "minecraft:diamond_shovel", amount: 1, price: 60000, enchants: [E("efficiency", 5), E("unbreaking", 3)] },
    { item: "minecraft:diamond_hoe", amount: 1, price: 60000, enchants: [E("efficiency", 5), E("unbreaking", 3)] },
    { item: "minecraft:diamond_sword", amount: 1, price: 120000, enchants: [E("sharpness", 5), E("unbreaking", 3)] },
];

// "Efficiency V, Unbreaking III" for an entry's enchantments (the shop labels every enchanted item).
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const SHORT = { efficiency: "Eff", unbreaking: "Unb", sharpness: "Sharp", fortune: "Fortune", silk_touch: "Silk", looting: "Loot", fire_aspect: "Fire" };
export function enchantText(entry, short = false) {
    return (entry?.enchants ?? [])
        .map((e) => {
            const bare = String(e.id).replace(/^minecraft:/, "");
            const shown = (short && SHORT[bare]) || prettyId(bare);
            return bare === "mending" ? shown : `${shown} ${ROMAN[e.level] ?? e.level}`;
        })
        .join(short ? " · " : ", ");
}

// { categories: [{ id, name, icon, entries: [{ item, amount, price, name?, lore?, enchants? }] }] }
// A starter shop so a fresh world is not empty; every field here is editable in-game afterwards.
export const DEFAULT_SHOP = {
    categories: [
        {
            id: "blocks",
            name: "Blocks",
            icon: "textures/blocks/dirt",
            entries: [
                { item: "minecraft:dirt", amount: 64, price: 30 },
                { item: "minecraft:sand", amount: 64, price: 40 },
                { item: "minecraft:oak_planks", amount: 64, price: 60 },
                { item: "minecraft:glass", amount: 64, price: 120 },
                { item: "minecraft:scaffolding", amount: 64, price: 80 },
            ],
        },
        { id: "tools", name: "Tools", icon: "textures/items/diamond_pickaxe", entries: toolEntries(["pickaxe", "axe", "shovel", "hoe"], [{ item: "minecraft:shears", amount: 1, price: 300 }, { item: "minecraft:fishing_rod", amount: 1, price: 500 }]) },
        { id: "weapons", name: "Weapons", icon: "textures/items/diamond_sword", entries: toolEntries(["sword"], [{ item: "minecraft:bow", amount: 1, price: 1500 }, { item: "minecraft:arrow", amount: 64, price: 640 }]) },
        { id: "enchanted", name: "Enchanted Tools", icon: "textures/items/book_enchanted", entries: ENCHANTED_TOOLS },
        {
            id: "enchanting",
            name: "Enchanting",
            icon: "textures/blocks/enchanting_table_top",
            entries: [
                { item: "minecraft:enchanting_table", amount: 1, price: 2500 },
                { item: "minecraft:bookshelf", amount: 15, price: 1500 },
                { item: "minecraft:anvil", amount: 1, price: 1500 },
                { item: "minecraft:grindstone", amount: 1, price: 500 },
                { item: "minecraft:lapis_lazuli", amount: 64, price: 500 },
                { item: "minecraft:experience_bottle", amount: 16, price: 1000 },
                { item: "minecraft:book", amount: 16, price: 160 },
            ],
        },
        {
            id: "food",
            name: "Food",
            icon: "textures/items/apple_golden",
            entries: [
                { item: "minecraft:bread", amount: 16, price: 40 },
                { item: "minecraft:cooked_beef", amount: 16, price: 80 },
                { item: "minecraft:cake", amount: 1, price: 300 },
                { item: "minecraft:golden_apple", amount: 4, price: 5000 },
            ],
        },
        {
            id: "armour",
            name: "Armour",
            icon: "textures/items/iron_chestplate",
            entries: [
                { item: "minecraft:iron_helmet", amount: 1, price: 3000 },
                { item: "minecraft:iron_chestplate", amount: 1, price: 6000 },
                { item: "minecraft:iron_leggings", amount: 1, price: 5000 },
                { item: "minecraft:iron_boots", amount: 1, price: 2500 },
                { item: "minecraft:diamond_chestplate", amount: 1, price: 40000 },
            ],
        },
    ],
};

const store = new Store("eco_shop", () => JSON.parse(JSON.stringify(DEFAULT_SHOP)));

export function categories() {
    return store.data.categories;
}

export function saveCategories(list) {
    store.data.categories = list;
    store.save();
}

// The Tools section every world was created with before the shop sold every tool. A world whose
// Tools section still matches it was never edited, so it gets the full list; the new sections
// (Weapons, Enchanted Tools, Enchanting) are added wherever they are missing. Once per world.
const V1_TOOLS = [
    ["minecraft:iron_pickaxe", 1, 2000],
    ["minecraft:iron_axe", 1, 2000],
    ["minecraft:diamond_pickaxe", 1, 15000],
    ["minecraft:fishing_rod", 1, 500],
    ["minecraft:shears", 1, 300],
];

export function migrateShopV2() {
    if (settings().shopV2Migrated === true) return 0;
    const cats = categories();
    const fresh = JSON.parse(JSON.stringify(DEFAULT_SHOP.categories));
    let n = 0;
    const tools = cats.find((c) => c.id === "tools");
    const untouched = tools && tools.entries.length === V1_TOOLS.length && tools.entries.every((e, i) => e.item === V1_TOOLS[i][0] && e.amount === V1_TOOLS[i][1] && e.price === V1_TOOLS[i][2] && !e.enchants?.length);
    if (untouched) {
        tools.entries = fresh.find((c) => c.id === "tools").entries;
        n++;
    }
    for (const def of fresh) {
        if (cats.some((c) => c.id === def.id)) continue;
        cats.push(def);
        n++;
    }
    if (n) saveCategories(cats);
    setSetting("shopV2Migrated", true);
    return n;
}

// Gen eggs are sold in the Gen Shop (eco/genshop.js), sorted by rarity; it mirrors the live gen type
// table, so nothing about gens is stored here.
function allCategories() {
    return categories();
}

function entryLabel(entry) {
    return entry.name ?? prettyId(entry.item);
}

// "Diamond Pickaxe §d✦ Eff V · Unb III" / "$120,000 x1" - an enchanted item always says so.
export function entryButtonText(e) {
    return `${entryLabel(e)}${e.enchants?.length ? ` §d✦ ${enchantText(e, true)}` : ""}\n§a${fmtMoney(e.price)}§r §7x${e.amount}`;
}

function buildStack(entry) {
    const stack = new ItemStack(entry.item, 1);
    if (entry.name) stack.nameTag = entry.name;
    if (entry.lore?.length) stack.setLore(entry.lore);
    if (entry.enchants?.length) {
        const comp = stack.getComponent("minecraft:enchantable");
        for (const e of entry.enchants) {
            const type = EnchantmentTypes.get(e.id);
            if (!comp || !type) continue;
            try {
                comp.addEnchantment({ type, level: e.level });
            } catch {
                // level out of range for this enchant/item combo - skip it rather than fail the buy
            }
        }
    }
    return stack;
}

// Gives `totalAmount` copies of `template`, splitting across stacks as needed and dropping any
// overflow at the player's feet, so a full inventory never costs the player their purchase.
export function giveStack(player, template, totalAmount) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return;
    const max = Math.max(1, template.maxAmount);
    let remaining = totalAmount;
    while (remaining > 0) {
        const take = Math.min(max, remaining);
        const piece = template.clone();
        piece.amount = take;
        const leftover = container.addItem(piece);
        if (leftover) player.dimension.spawnItem(leftover, player.location);
        remaining -= take;
    }
}

// ---------------------------------------------------------------------------------------------
// Buy flow
// ---------------------------------------------------------------------------------------------

// One short line under each category button, so the first screen explains itself.
function categoryAbout(cat) {
    const n = cat.entries.length;
    return `${n} item${n === 1 ? "" : "s"}`;
}

// Where the player was last time, so buying three stacks of dirt does not mean three trips back
// down through the menu. Per player, in memory only - it is a convenience, not saved state.
const lastCategory = new Map(); // player.id -> category id

export function openShop(player, back) {
    const cats = allCategories();
    const remembered = cats.find((c) => c.id === lastCategory.get(player.id));
    return menu(player, {
        title: "Shop",
        body: `§7Balance §a${fmtMoney(getMoney(player))}\n§7Tap a section to browse.`,
        buttons: [
            { text: "§l§6Gen Shop§r\n§8every gen, by rarity", icon: "textures/items/egg", run: () => openGenShop(player, () => openShop(player, back)) },
            { text: "§lAll Blocks§r\n§8search any block", icon: "textures/blocks/cobblestone", run: () => openBlockShop(player, () => openShop(player, back)) },
            ...cats.map((c) => ({
                text: `${c.name}\n§8${categoryAbout(c)}`,
                icon: c.icon,
                run: () => openCategory(player, c, back),
            })),
            remembered && { text: `§7Back to §f${remembered.name}`, run: () => openCategory(player, remembered, back) },
        ],
        back,
    });
}

function openCategory(player, cat, back) {
    if (!cat.entries.length) return err(player, "This category is empty.");
    lastCategory.set(player.id, cat.id);
    const again = () => openCategory(player, cat, back);
    return menu(player, {
        title: cat.name,
        body: `§7Balance §a${fmtMoney(getMoney(player))}`,
        buttons: cat.entries.map((e) => ({ text: entryButtonText(e), run: () => openEntry(player, e, again) })),
        back,
    });
}

function openEntry(player, entry, back) {
    const balance = getMoney(player);
    const afford = affordCount(balance, entry.price); // counted in cents
    const short = entry.price - balance;
    const enchants = entry.enchants?.length ? `§dEnchanted: ${enchantText(entry)}\n` : TOOL_RE.test(entry.item ?? "") ? "§7Not enchanted\n" : "";
    return menu(player, {
        title: entryLabel(entry),
        body:
            enchants +
            `§7Price §a${fmtMoney(entry.price)}§7 per §f${entry.amount}x\n§7Balance §a${fmtMoney(balance)}\n` +
            (afford > 0 ? `§7You can afford §f${commas(afford)}` : `§cYou need ${fmtMoney(short)} more.`),
        buttons: [afford > 0 && { text: "Buy...", run: () => buyFlow(player, entry, afford, back) }],
        back,
    });
}

// A purchase never fills more than one inventory's worth of stacks (36), so buying "a lot" of a tool
// that does not stack cannot bury the player in items on the ground.
const MAX_STACKS_PER_BUY = 36;
const TOOL_RE = /(_pickaxe|_axe|_shovel|_hoe|_sword|^minecraft:bow|^minecraft:crossbow|^minecraft:shears|^minecraft:fishing_rod|^minecraft:trident)$/;

function bundleCap(entry) {
    let perStack = 64;
    try {
        perStack = Math.max(1, buildStack(entry).maxAmount);
    } catch {
        // an entry that cannot be built is refused later, before any money moves
    }
    return Math.max(1, Math.floor((MAX_STACKS_PER_BUY * perStack) / Math.max(1, entry.amount)));
}

async function buyFlow(player, entry, maxQty, back) {
    maxQty = Math.min(maxQty, entry.genTypeId ? maxQty : bundleCap(entry));
    const res = await modal(player, {
        title: `Buy ${entryLabel(entry)}`,
        fields: [{ key: "qty", type: "slider", label: entry.amount === 1 ? "How many" : `Bundles of ${entry.amount}`, min: 1, max: Math.max(1, maxQty), step: 1, value: 1 }],
    });
    if (!res) return back?.();
    // The slider is bounded, but the price and the balance can both have moved while the form was
    // open, so the cost is recomputed and re-checked rather than trusted.
    const qty = Math.max(1, Math.min(Math.floor(Number(res.qty) || 1), maxQty));
    const cost = roundMoney(qty * entry.price); // prices may have cents
    if (!Number.isFinite(cost) || cost <= 0 || cost > MAX_MONEY) {
        err(player, "That quantity is out of range.");
        return back?.();
    }
    // Build the goods BEFORE charging. An entry can outlive the thing it sells - an item id from
    // an add-on that was removed, or a gen type an admin deleted - and `new ItemStack(id)` throws
    // on one of those. Doing this after takeMoney() is how a player ends up paying for nothing.
    let template;
    try {
        template = entry.genTypeId ? makeGenEgg(entry.genTypeId, 1) : buildStack(entry);
    } catch (e) {
        console.warn(`[SkyGen] shop entry "${entry.item ?? entry.genTypeId}" cannot be made: ${e}`);
        err(player, `${entryLabel(entry)} is not available any more - tell an admin. You were not charged.`);
        return back?.();
    }
    if (!player.getComponent("minecraft:inventory")?.container) {
        err(player, "No inventory found - you were not charged.");
        return back?.();
    }
    if (!takeMoney(player, cost)) {
        err(player, `You can no longer afford that - you need ${fmtMoney(cost - getMoney(player))} more.`);
        return back?.();
    }
    giveStack(player, template, qty * entry.amount);
    ok(player, `Bought ${commas(qty * entry.amount)}x ${entryLabel(entry)} for ${fmtMoney(cost)}.`);
    return back?.();
}

command({ name: "shop", description: "Open the SkyGen shop" }, (ctx) => flow(ctx.player, (p) => openShop(p)));

// The purchase flow itself, for tests that drive it without walking the menus.
export { buyFlow as buyFlowForTest };
