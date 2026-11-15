import { EquipmentSlot, system } from "@minecraft/server";
import { getPrice, setPrice } from "./prices.js";
import { getBoosterMultiplier } from "./boosters.js";
import { getRank } from "./ranks.js";
import { addMoney, fmtMoney, MAX_MONEY, withMoneyReason } from "../core/money.js";
import { genTierOf, isGenItem, taggedProductOf, tierFactor } from "../core/genitem.js";
import { settings } from "../core/settings.js";
import { addStat } from "../core/stats.js";
import { onInteractBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { command } from "../core/cmd.js";
import { err, info, ok } from "../core/ui.js";
import { commas, floorMoney, parseAmount, prettyId, roundMoney } from "../core/util.js";
import { canBuild } from "../world/regions.js";
// gens/eggs.js is pure item logic (no world, no registry), so this adds no import cycle.
import { isGenEgg } from "../gens/eggs.js";

// A rank or booster edited to something nonsensical would otherwise turn a sale into NaN and
// write that straight into a balance.
function safeMultiplier(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.min(1000, n) : 1;
}

// --- extra multiplier sources (added for server/: sell-boost events and the prestige bonus) -------
// Another module adds a factor here instead of this file importing it. fn(player) -> number; a
// source that returns nonsense counts as 1, one that throws is logged and counts as 1.
const extraSources = [];

export function addSellMultiplierSource(fn) {
    if (typeof fn === "function") extraSources.push(fn);
}

function extraMultiplier(player) {
    let m = 1;
    for (const fn of extraSources) {
        try {
            m *= safeMultiplier(fn(player));
        } catch (e) {
            warnThrottled("eco.sellMultiplierSource", e);
        }
    }
    return m;
}

// Combined rank * booster * extra-source multiplier applied to every sale.
export function sellMultiplier(player) {
    return safeMultiplier(safeMultiplier(getRank(player).sellMultiplier) * getBoosterMultiplier(player) * extraMultiplier(player));
}

// Only what a generator produced may be sold (see core/genitem.js). Without this the shop and the
// sell list are two sides of the same item and any pair where buy < sell is an infinite money
// press. Admins can turn the rule off if their economy does not use gens.
// A gen egg is never sellable, whatever that setting says: an admin-made gen's egg is its block's
// own item (a pale moss gen's egg IS pale moss), so it has that block's sell price, and old eggs were
// vanilla blocks too - selling one would turn every egg from the shop or a pick-up into cash.
export function isSellable(item) {
    if (!item) return false;
    if (isGenEgg(item)) return false;
    if (!settings().sellOnlyGenItems) return true;
    return isGenItem(item) || sellExempt(item);
}

// --- sell exemptions (additive): items a module hands out itself and wants sellable even though no
// gen made them - e.g. koth/'s Pulse Dust, which players cannot craft or buy. fn(itemStack) ->
// true to allow. A throwing check allows nothing. The item still needs a price (eco/prices.js).
const exemptions = [];

export function addSellExemption(fn) {
    if (typeof fn === "function") exemptions.push(fn);
}

function sellExempt(item) {
    for (const fn of exemptions) {
        try {
            if (fn(item) === true) return true;
        } catch (e) {
            warnThrottled("eco.sellExemption", e);
        }
    }
    return false;
}

// --- tag price aliases (additive): an item a gen's product may legitimately become and still sell as
// itself - perkshop/'s Auto-Smelt ingot from raw iron (a furnace strips the tag, so only the perk can).
// fn(productId, itemId) -> true to allow. A throwing check allows nothing.
const tagAliases = [];

export function addTagPriceAlias(fn) {
    if (typeof fn === "function") tagAliases.push(fn);
}

function aliasOk(product, itemId) {
    return tagAliases.some((fn) => {
        try {
            return fn(product, itemId) === true;
        } catch (e) {
            warnThrottled("eco.tagPriceAlias", e);
            return false;
        }
    });
}

// The item id a stack is priced as. A gen-tagged item sells at the price of what the gen named in its
// tag produces, NOT of what the item is now - the owner: a shulker box from a white shulker box gen,
// dyed purple, must still sell as a white one. The exception is a registered alias (Auto-Smelt). No
// tag, or a tag naming a gen that no longer exists: the item's own id.
export function priceIdOf(item) {
    const product = taggedProductOf(item);
    if (!product || product === item.typeId || aliasOk(product, item.typeId)) return item.typeId;
    return product;
}

// An item from an evolved gen says its tier at the end of the tag ("From: Coal Ore Generator V2",
// core/genitem.js genTierOf) and sells for +20% a tier: 1.2 at V2 ... 1.8 at V5. V1 and untagged: 1.
export function tierMultiplierOf(item) {
    return tierFactor(genTierOf(item));
}

// What one stack is worth before the player's own multiplier (rank, booster...): price x amount x tier.
function valueOf(item) {
    if (!item) return 0;
    const price = getPrice(priceIdOf(item));
    return price > 0 ? price * item.amount * tierMultiplierOf(item) : 0;
}

// { total, count, skipped, eggs } - `skipped` counts stacks that have a price but were not from a
// gen, `eggs` counts gen egg stacks that were left alone.
function finishSale(player, raw, count, skipped = 0, eggs = 0) {
    if (raw <= 0) return { total: 0, count: 0, skipped, eggs };
    const total = payExact(player, raw * sellMultiplier(player));
    addStat(player, "sold", count);
    return { total, count, skipped, eggs };
}

// The tail of every "you sold X" message: says out loud why stacks were left behind, because a
// player whose chest half-emptied with no explanation assumes the pack is broken.
export function skippedNote(skipped, eggs = 0) {
    let note = "";
    if (skipped) note += ` §7(${commas(skipped)} ${skipped === 1 ? "stack" : "stacks"} skipped - not from a generator)`;
    if (eggs) note += ` §7(${commas(eggs)} gen egg ${eggs === 1 ? "stack" : "stacks"} kept - eggs are never sold)`;
    return note;
}

// Sells every sellable stack in `container` (a player's inventory, or any block's), removing them
// and paying the player once for the whole batch. Used by /sell all, /sellall and the sell wand.
export function sellContainer(player, container) {
    let raw = 0;
    let count = 0;
    let skipped = 0;
    let eggs = 0;
    for (let i = 0; i < container.size; i++) {
        const item = container.getItem(i);
        if (item && isGenEgg(item)) {
            eggs++;
            continue;
        }
        const value = valueOf(item);
        if (value <= 0) continue;
        if (!isSellable(item)) {
            skipped++;
            continue;
        }
        raw += value;
        count += item.amount;
        container.setItem(i, undefined);
    }
    return finishSale(player, raw, count, skipped, eggs);
}

// --- loose stacks (added for perkshop/ Auto-Sell; additive) ----------------------------------------
// Values and pays for stacks that are in no container (a gen's drops on their way to the inventory)
// under exactly the rules above: price x amount x sellMultiplier(), gen items only unless an admin
// turned that off, never a gen egg, one payment per call under the "sell" reason. Nothing is taken
// from anywhere: `kept` is every stack that was NOT sold, and the caller still owes those to the
// player. Auto-Sell calls this once per mined block, so the fraction of a CENT is carried per
// player instead of rounded each time: selling 64 cobblestone one block at a time pays exactly what
// selling the stack at once would (rounding every sale could be milked, or lose a player 20%).
// -> { total, count, kept, skipped, eggs }
const sellCarry = new Map(); // player.id -> the part of a cent earned but not paid yet

// Pays `exact` dollars (price x amount x multiplier, any fraction) plus what this player's earlier
// sales left over, in whole cents; the fraction of a cent left is carried to their next sale. Every
// sale path goes through here, so /sell hand one item at a time pays exactly what one big sale would.
// Rounded to a millionth of a dollar first so float noise (0.30000000000000004) never costs a cent.
function payExact(player, exact) {
    const sum = Math.round((exact + (sellCarry.get(player.id) ?? 0)) * 1e6) / 1e6;
    const total = Math.min(MAX_MONEY, Math.max(0, floorMoney(sum)));
    sellCarry.set(player.id, Math.max(0, Math.min(0.009999, sum - total)));
    if (total > 0) withMoneyReason("sell", () => addMoney(player, total)); // the label only reaches the audit log
    return total;
}

export function sellStacks(player, stacks) {
    let raw = 0;
    let count = 0;
    let skipped = 0;
    let eggs = 0;
    const kept = [];
    for (const item of stacks ?? []) {
        if (!item) continue;
        if (isGenEgg(item)) {
            eggs++;
            kept.push(item);
            continue;
        }
        const value = valueOf(item);
        if (value <= 0) {
            kept.push(item);
            continue;
        }
        if (!isSellable(item)) {
            skipped++;
            kept.push(item);
            continue;
        }
        raw += value;
        count += item.amount;
    }
    if (raw <= 0) return { total: 0, count: 0, kept, skipped, eggs };
    const total = payExact(player, raw * sellMultiplier(player));
    addStat(player, "sold", count);
    return { total, count, kept, skipped, eggs };
}

function sellSlot(player, container, slot) {
    const item = container.getItem(slot);
    if (item && isGenEgg(item)) return { total: 0, count: 0, skipped: 0, eggs: 1 };
    const value = valueOf(item);
    if (value <= 0) return { total: 0, count: 0, skipped: 0 };
    if (!isSellable(item)) return { total: 0, count: 0, skipped: 1 };
    container.setItem(slot, undefined);
    return finishSale(player, value, item.amount);
}

function inventoryOf(player) {
    return player.getComponent("minecraft:inventory")?.container;
}

// The one place that turns a sale result into words, so every path says the same thing.
export function reportSale(player, result, fail) {
    if (result.count === 0) {
        if (result.skipped) {
            return fail(
                `Only items from generators can be sold - ${result.skipped === 1 ? "that one was" : "those were"} bought or found.`,
            );
        }
        if (result.eggs) return fail("Gen eggs cannot be sold - place one to start a generator.");
        return fail("Nothing there is sellable.");
    }
    ok(player, `Sold ${commas(result.count)} items for ${fmtMoney(result.total)}.${skippedNote(result.skipped, result.eggs)}`);
    return undefined;
}

command(
    { name: "sell", description: "Sell the item in your hand, or your whole inventory", params: [{ name: "target", type: "enum", values: ["hand", "all"] }] },
    (ctx, target) => {
        const container = inventoryOf(ctx.player);
        if (!container) return ctx.fail("No inventory found.");
        const result = target === "hand" ? sellSlot(ctx.player, container, ctx.player.selectedSlotIndex) : sellContainer(ctx.player, container);
        return reportSale(ctx.player, result, ctx.fail);
    },
);

command({ name: "sellall", description: "Sell every sellable item in your inventory" }, (ctx) => {
    const container = inventoryOf(ctx.player);
    if (!container) return ctx.fail("No inventory found.");
    return reportSale(ctx.player, sellContainer(ctx.player, container), ctx.fail);
});

command({ name: "worth", description: "Show the sell value of your whole inventory" }, (ctx) => {
    const container = inventoryOf(ctx.player);
    let raw = 0;
    let blocked = 0;
    let eggs = 0;
    for (let i = 0; container && i < container.size; i++) {
        const item = container.getItem(i);
        if (item && isGenEgg(item)) {
            eggs++; // not worth anything here, and not "bought or found" either - said separately
            continue;
        }
        const value = valueOf(item);
        if (value <= 0) continue;
        if (isSellable(item)) raw += value;
        else blocked += value;
    }
    const held = container?.getItem(ctx.player.selectedSlotIndex);
    if (held && isGenEgg(held)) {
        info(ctx.player, `§f${held.nameTag ?? prettyId(held.typeId)}§7 in your hand is a generator egg - place it to start a gen. Eggs cannot be sold.`);
    } else if (eggs) {
        info(ctx.player, `§8${commas(eggs)} gen egg ${eggs === 1 ? "stack is" : "stacks are"} not counted - eggs cannot be sold.`);
    }
    const mult = sellMultiplier(ctx.player);
    if (raw <= 0 && blocked > 0) {
        return info(
            ctx.player,
            "Only items from generators can be sold - this one was bought or found. Mine a gen and the drops come out sellable.",
        );
    }
    const note = blocked > 0 ? ` §8(${fmtMoney(roundMoney(blocked * mult))} of it is not from a generator and cannot be sold)` : "";
    info(ctx.player, `Your inventory is worth ${fmtMoney(roundMoney(raw * mult))} §7(at your ${mult.toFixed(2)}x multiplier).${note}`);
});

command(
    { name: "setprice", description: "Set (or remove with 0) the sell price of the item in your hand", permission: "admin", params: [{ name: "price", type: "string" }] },
    (ctx, priceText) => {
        const stack = ctx.player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
        if (!stack) return ctx.fail("Hold the item you want to price first.");
        const price = parseAmount(priceText);
        if (!Number.isFinite(price) || price < 0) return ctx.fail(`"${priceText}" is not a valid price.`);
        if (price > MAX_MONEY) return ctx.fail("That price is larger than the economy can count.");
        setPrice(stack.typeId, price);
        if (price === 0) return ok(ctx.player, `${prettyId(stack.typeId)} is no longer sellable.`);
        ok(ctx.player, `${prettyId(stack.typeId)} now sells for ${fmtMoney(price)}.`);
    },
);

// sg:sell_wand - right-click any block with an inventory (chest, barrel, shulker, furnace...) to
// sell every sellable stack inside it in one go.
onInteractBefore(
    PRIORITY.TOOLS,
    (ev) => {
        if (ev.itemStack?.typeId !== "sg:sell_wand") return false;
        const inv = ev.block.getComponent("minecraft:inventory");
        if (!inv?.container) return false; // not a container - let the normal interaction happen
        ev.cancel = true;
        if (!ev.isFirstEvent) return true; // ignore repeats while the button is held
        const player = ev.player;
        const block = ev.block;
        const container = inv.container;
        system.run(() => {
            if (!player.isValid || !block.isValid) return;
            if (!canBuild(player, block.dimension, block.location)) return err(player, "You can't use the sell wand here.");
            const result = sellContainer(player, container);
            return reportSale(player, result, (text) => info(player, text));
        });
        return true;
    },
    "eco.sellWand",
);
