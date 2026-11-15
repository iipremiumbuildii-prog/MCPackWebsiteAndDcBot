import { EquipmentSlot } from "@minecraft/server";
import { categories, saveCategories } from "./shop.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { fmtMoney, MAX_MONEY } from "../core/money.js";
import { setSetting, settings } from "../core/settings.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { parseAmount, parseCount, prettyId, roundMoney } from "../core/util.js";
import {
    addToBlacklist,
    blacklist,
    blockPrice,
    HARD_BLACKLIST,
    invalidateBlockCache,
    priceOverrides,
    removeFromBlacklist,
    setBlockPrice,
} from "./blocks.js";

function heldItem(player) {
    return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
}

function splitLore(text) {
    return text
        ? text
              .split("||")
              .map((s) => s.trim())
              .filter(Boolean)
        : [];
}

export function openShopAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const cats = categories();
    const again = () => openShopAdmin(player, back);
    return menu(player, {
        title: "Shop Editor",
        body: "§7Categories hold entries players can buy with /shop. §fGen Eggs§7 is built in and always follows the Gens admin panel, and §fBlocks§7 lets players buy any block that is not blocked below.",
        buttons: [
            ...cats.map((c, i) => ({ text: `${c.name} §7(${c.entries.length})`, run: () => openCategoryAdmin(player, i, again) })),
            { text: "§a+ Add Category", run: () => addCategory(player, again) },
            { text: "§lBlocks: Prices§r\n§8default and per block", icon: "textures/blocks/cobblestone", run: () => openBlockPrices(player, again) },
            { text: "§lBlocks: Blocked List§r\n§8blocks nobody can buy", icon: "textures/ui/hammer_l", run: () => openBlacklist(player, again) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Blocks browser: default price, per-block overrides, blocked list
// ---------------------------------------------------------------------------------------------

function openBlockPrices(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openBlockPrices(player, back);
    const overrides = priceOverrides().sort((a, b) => b.price - a.price);
    const body = overrides.length
        ? overrides.map((o) => `§f${o.id.replace("minecraft:", "")} §8- §a${fmtMoney(o.price)}`).join("\n")
        : "§7No per-block overrides yet - every block costs the default.";
    return menu(player, {
        title: "Block Prices",
        body: `§7Default price per block: §a${fmtMoney(settings().blockDefaultPrice)}\n\n${body}`,
        buttons: [
            { text: "Set default block price", run: () => editDefaultPrice(player, again) },
            { text: "§a+ Price the held block", run: () => editHeldBlockPrice(player, again) },
            ...overrides.map((o) => ({ text: `${prettyId(o.id)} §7${fmtMoney(o.price)}`, run: () => editBlockOverride(player, o.id, again) })),
        ],
        back,
    });
}

async function editDefaultPrice(player, back) {
    const res = await modal(player, {
        title: "Default Block Price",
        fields: [{ key: "price", type: "text", label: "What one block costs when it has no override", value: String(settings().blockDefaultPrice) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const price = parseAmount(res.price);
    if (!Number.isFinite(price) || price <= 0 || price > MAX_MONEY) return err(player, "The default price must be a positive number.");
    setSetting("blockDefaultPrice", price); // parseAmount already snapped it to the cent
    ok(player, `Blocks now cost ${fmtMoney(price)} each by default.`);
    return back();
}

async function editHeldBlockPrice(player, back) {
    const hand = heldItem(player);
    if (!hand) return err(player, "Hold the block you want to price first.");
    return editBlockOverride(player, hand.typeId, back);
}

async function editBlockOverride(player, id, back) {
    const res = await modal(player, {
        title: prettyId(id),
        fields: [{ key: "price", type: "text", label: `Price for one ${id.replace("minecraft:", "")} (0 uses the default)`, value: String(blockPrice(id)) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const price = parseAmount(res.price);
    if (!Number.isFinite(price) || price < 0 || price > MAX_MONEY) return err(player, "Price must be a number.");
    setBlockPrice(id, price);
    ok(player, price > 0 ? `${prettyId(id)} now costs ${fmtMoney(price)}.` : `${prettyId(id)} is back to the default price.`);
    return back();
}

function openBlacklist(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openBlacklist(player, back);
    const custom = blacklist().filter((id) => !HARD_BLACKLIST.includes(id));
    return menu(player, {
        title: "Blocked Blocks",
        body:
            `§7${HARD_BLACKLIST.length} blocks are blocked permanently (bedrock, command blocks, spawners, portals, liquids and the like) and cannot be unblocked.\n` +
            "§7Blocks a generator makes are blocked automatically - players buy the egg.\n\n" +
            (custom.length ? `§7Your own blocked list:\n${custom.map((id) => `§f${id.replace("minecraft:", "")}`).join("\n")}` : "§7You have not blocked anything else."),
        buttons: [
            { text: "§c+ Block the held block", run: () => blockHeld(player, again) },
            ...custom.map((id) => ({ text: `§aUnblock ${prettyId(id)}`, run: () => unblock(player, id, again) })),
        ],
        back,
    });
}

function blockHeld(player, back) {
    if (!requireAdmin(player)) return undefined;
    const hand = heldItem(player);
    if (!hand) return err(player, "Hold the block you want to block first.");
    if (!addToBlacklist(hand.typeId)) return err(player, `${prettyId(hand.typeId)} is already blocked.`);
    invalidateBlockCache();
    ok(player, `Players can no longer buy ${prettyId(hand.typeId)}.`);
    return back();
}

function unblock(player, id, back) {
    if (!requireAdmin(player)) return undefined;
    if (!removeFromBlacklist(id)) return err(player, "That block cannot be unblocked.");
    invalidateBlockCache();
    ok(player, `Players can buy ${prettyId(id)} again.`);
    return back();
}

async function addCategory(player, back) {
    const res = await modal(player, {
        title: "Add Category",
        fields: [
            { key: "name", type: "text", label: "Category name", placeholder: "Blocks" },
            { key: "icon", type: "text", label: "Icon texture path (optional)", placeholder: "textures/blocks/dirt" },
        ],
    });
    if (!res || !res.name) return back();
    if (!requireAdmin(player)) return undefined;
    const list = categories();
    list.push({ id: `cat_${Date.now()}`, name: res.name, icon: res.icon || undefined, entries: [] });
    saveCategories(list);
    ok(player, "Category added.");
    return back();
}

function openCategoryAdmin(player, index, back) {
    const cat = categories()[index];
    if (!cat) return back();
    return menu(player, {
        title: cat.name,
        buttons: [
            ...cat.entries.map((e, i) => ({
                text: `${e.name ?? prettyId(e.item)} §7- ${fmtMoney(e.price)}`,
                run: () => openEntryAdmin(player, index, i, () => openCategoryAdmin(player, index, back)),
            })),
            { text: "§a+ Add Entry From Hand", run: () => addEntry(player, index, () => openCategoryAdmin(player, index, back)) },
            { text: "§cDelete This Category", run: () => deleteCategory(player, index, back) },
        ],
        back,
    });
}

function deleteCategory(player, index, back) {
    if (!requireAdmin(player)) return undefined;
    const list = categories();
    list.splice(index, 1);
    saveCategories(list);
    ok(player, "Category deleted.");
    return back();
}

async function addEntry(player, catIndex, back) {
    const hand = heldItem(player);
    if (!hand) return err(player, "Hold the item you want to sell first.");
    const res = await modal(player, {
        title: `Add ${prettyId(hand.typeId)}`,
        fields: [
            { key: "amount", type: "text", label: "Amount per purchase", value: String(hand.amount || 1) },
            { key: "price", type: "text", label: "Price", placeholder: "500" },
            { key: "name", type: "text", label: "Display name (optional)", value: hand.nameTag ?? "" },
            { key: "lore", type: "text", label: "Lore lines, separated by ||", value: hand.getLore().join(" || ") },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const amount = parseCount(res.amount);
    const price = parseAmount(res.price); // cents allowed
    // An amount is a stack count, not money: a shop entry of "1e9 diamonds per purchase" is a
    // server-killing give loop, and quantity x price has to stay inside what money can count.
    if (!Number.isFinite(amount) || amount < 1 || amount > 2304) return err(player, "Amount must be between 1 and 2304 (one inventory).");
    if (!Number.isFinite(price) || price <= 0 || price > MAX_MONEY) return err(player, "Price must be a positive number.");
    const enchComp = hand.getComponent("minecraft:enchantable");
    const enchants = enchComp ? enchComp.getEnchantments().map((e) => ({ id: e.type.id, level: e.level })) : [];
    const list = categories();
    list[catIndex].entries.push({
        item: hand.typeId,
        amount: Math.floor(amount),
        price: roundMoney(price),
        name: res.name || undefined,
        lore: splitLore(res.lore),
        enchants,
    });
    saveCategories(list);
    ok(player, "Entry added.");
    return back();
}

function openEntryAdmin(player, catIndex, entryIndex, back) {
    const entry = categories()[catIndex]?.entries[entryIndex];
    if (!entry) return back();
    return menu(player, {
        title: entry.name ?? prettyId(entry.item),
        body: `§7Amount §f${entry.amount}  §7Price §a${fmtMoney(entry.price)}${entry.enchants?.length ? `\n§7Enchants §f${entry.enchants.length}` : ""}`,
        buttons: [
            { text: "Edit Price / Amount", run: () => editEntry(player, catIndex, entryIndex, back) },
            { text: "§cDelete", run: () => deleteEntry(player, catIndex, entryIndex, back) },
        ],
        back,
    });
}

async function editEntry(player, catIndex, entryIndex, back) {
    const entry = categories()[catIndex]?.entries[entryIndex];
    if (!entry) return back();
    const res = await modal(player, {
        title: "Edit Entry",
        fields: [
            { key: "amount", type: "text", label: "Amount per purchase", value: String(entry.amount) },
            { key: "price", type: "text", label: "Price", value: String(entry.price) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const amount = parseCount(res.amount);
    const price = parseAmount(res.price); // cents allowed
    if (!Number.isFinite(amount) || amount < 1 || amount > 2304) return err(player, "Amount must be between 1 and 2304 (one inventory).");
    if (!Number.isFinite(price) || price <= 0 || price > MAX_MONEY) return err(player, "Price must be a positive number.");
    const list = categories();
    if (!list[catIndex]?.entries[entryIndex]) return back();
    list[catIndex].entries[entryIndex] = { ...entry, amount: Math.floor(amount), price: roundMoney(price) };
    saveCategories(list);
    ok(player, "Entry saved.");
    return back();
}

function deleteEntry(player, catIndex, entryIndex, back) {
    if (!requireAdmin(player)) return undefined;
    const list = categories();
    if (!list[catIndex]) return back();
    list[catIndex].entries.splice(entryIndex, 1);
    saveCategories(list);
    ok(player, "Entry deleted.");
    return back();
}
