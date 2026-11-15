// perkshop/drops.js - the three perks that act on a hand-mined gen's drops, through the gens drop
// hook (gens/mine.js addGenDropHandler). The hook hands over the drops AFTER they were tagged with
// their "From: X Generator" lore and after a server double-drops event added its copies, and gives
// the player whatever comes back. Order matters and is fixed here:
//   1. Double Drops - a chance to copy every drop (copies carry the same lore: they came from the gen)
//   2. Auto-Smelt   - raw -> smelted, lore kept, so the ingot is still sellable
//   3. Auto-Sell    - sells what can be sold (eco/sell.js sellStacks: price x sellMultiplier, gen
//                     items only, eggs never) and hands back the rest to go to the inventory
import { ItemStack, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { commas } from "../core/util.js";
import { getPrice } from "../eco/prices.js";
import { addTagPriceAlias, sellStacks } from "../eco/sell.js";
import { addGenDropHandler } from "../gens/mine.js";
import { DOUBLE_CHANCE } from "./catalog.js";
import { activeLevel } from "./perks.js";

const SUMMARY_TICKS = 100; // one "Auto-sold ..." line per five seconds, never one per block

const LOGS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak"];

// raw item id -> smelted item id. Deliberately short: what gens produce, as a furnace would smelt it.
// Nether gold ore is left out on purpose: silk-touched, it would turn a $24 block into a $105 ingot.
export const SMELTS = {
    "minecraft:raw_iron": "minecraft:iron_ingot",
    "minecraft:raw_gold": "minecraft:gold_ingot",
    "minecraft:raw_copper": "minecraft:copper_ingot",
    "minecraft:iron_ore": "minecraft:iron_ingot",
    "minecraft:gold_ore": "minecraft:gold_ingot",
    "minecraft:copper_ore": "minecraft:copper_ingot",
    "minecraft:deepslate_iron_ore": "minecraft:iron_ingot",
    "minecraft:deepslate_gold_ore": "minecraft:gold_ingot",
    "minecraft:deepslate_copper_ore": "minecraft:copper_ingot",
    "minecraft:ancient_debris": "minecraft:netherite_scrap",
    "minecraft:cobblestone": "minecraft:stone",
    "minecraft:cobbled_deepslate": "minecraft:deepslate",
    "minecraft:sand": "minecraft:glass",
    "minecraft:red_sand": "minecraft:glass",
    "minecraft:clay_ball": "minecraft:brick",
    ...Object.fromEntries(LOGS.map((w) => [`minecraft:${w}_log`, "minecraft:charcoal"])),
};

// A tagged item sells at its gen's product price (eco/sell.js priceIdOf) - except what this perk made
// of that product, which is what a player bought the perk for.
addTagPriceAlias((product, itemId) => SMELTS[product] === itemId);

// Tests seed this so a "10% chance" can be asserted.
let random = Math.random;

export function setDropRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

// One roll per mined block: on a hit, every drop is there twice.
export function doubleDrops(stacks, level) {
    const chance = DOUBLE_CHANCE[level] ?? 0;
    if (chance <= 0 || !(random() < chance)) return stacks;
    return [...stacks, ...stacks.map((s) => s.clone())];
}

// A smelt that would LOWER the sell value is skipped (a $2 oak log would become an unpriced charcoal
// and could no longer be sold), so owning this perk can never cost a player money.
function worthSmelting(from, to) {
    const before = getPrice(from);
    return before <= 0 || getPrice(to) >= before;
}

function smeltOne(stack) {
    const to = SMELTS[stack.typeId];
    if (!to || !worthSmelting(stack.typeId, to)) return [stack];
    const out = [];
    let left = stack.amount;
    while (left > 0) {
        const made = new ItemStack(to, 1);
        made.amount = Math.min(left, made.maxAmount);
        left -= made.amount;
        if (stack.nameTag) made.nameTag = stack.nameTag;
        made.setLore(stack.getLore()); // the gen tag - what keeps it sellable
        out.push(made);
    }
    return out;
}

export function smeltStacks(stacks) {
    const out = [];
    for (const stack of stacks) {
        try {
            out.push(...smeltOne(stack));
        } catch (e) {
            warnThrottled("perkshop.autosmelt", e);
            out.push(stack); // an item the game refuses to make: keep the raw one
        }
    }
    return out;
}

// --- auto-sell ------------------------------------------------------------------------------------

const pending = new Map(); // player.id -> { player, count, total } since the last summary

function autoSell(player, stacks) {
    const res = sellStacks(player, stacks);
    if (res.count > 0) {
        const row = pending.get(player.id) ?? { player, count: 0, total: 0 };
        row.player = player;
        row.count += res.count;
        row.total += res.total;
        pending.set(player.id, row);
    }
    return res.kept;
}

function flushSummaries() {
    for (const [id, row] of pending) {
        pending.delete(id);
        if (!row.player.isValid) continue;
        try {
            row.player.onScreenDisplay.setActionBar(`§aAuto-sold §f${commas(row.count)}§a items for §f${fmtMoney(row.total)}`);
        } catch (e) {
            warnThrottled("perkshop.autosell.summary", e);
        }
    }
}

export function startDropPerks() {
    every(SUMMARY_TICKS, "perkshop.autosell.summary", flushSummaries);
}

world.afterEvents.playerLeave.subscribe((ev) => pending.delete(ev.playerId));

// --- the hook ---------------------------------------------------------------------------------------

function wants(player) {
    return activeLevel(player, "doubledrops") > 0 || activeLevel(player, "autosmelt") > 0 || activeLevel(player, "autosell") > 0;
}

export function handleGenDrops(player, stacks) {
    let out = stacks;
    const double = activeLevel(player, "doubledrops");
    if (double > 0) out = doubleDrops(out, double);
    if (activeLevel(player, "autosmelt") > 0) out = smeltStacks(out);
    if (activeLevel(player, "autosell") > 0) out = autoSell(player, out);
    return out;
}

addGenDropHandler(handleGenDrops, wants);
