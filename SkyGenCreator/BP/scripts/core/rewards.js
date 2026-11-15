import { world } from "@minecraft/server";
import { getGenType } from "../gens/registry.js";
import { giveEggs } from "../gens/place.js";
import { buildItem, snapshotItem } from "../world/kits.js";
import { warnThrottled } from "./events.js";
import { addMoney, fmtMoney } from "./money.js";
import { commas, prettyId, roundMoney } from "./util.js";

// Rewards shared by crates, quests, redeem codes, daily/weekly rewards and anything else that hands
// a player something. A reward is plain JSON so it can live in a Store:
//   { type: "money", amount }
//   { type: "item", item: <kits.snapshotItem() shape: typeId, amount, nameTag?, lore?, enchants?> }
//   { type: "egg", gen: "<gen type id>", amount }
//   { type: "command", command: "give {player} diamond 3", label? }   run by the server
//   { type: <registered>, ... }        added by a module through registerRewardType (crates: "key")
// Any reward may carry `weight` (crates roll by weight; everything else ignores it).

const types = new Map(); // type -> { label, give(player, r), describe(r) }

// A module that owns a kind of reward (crate keys, for example) registers it at import time, so
// this file never has to import that module. `pick(player)` is optional: when present the reward
// editor offers an "Add <label>" button that calls it and adds whatever it resolves to.
export function registerRewardType(type, handler) {
    types.set(type, handler);
}

export function rewardTypes() {
    return [...types.entries()].map(([type, h]) => ({ type, ...h }));
}

// Put a stack in the player's inventory; whatever does not fit is dropped at their feet.
function giveStackTo(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function quoteName(player) {
    return `"${String(player.name).replace(/"/g, "")}"`;
}

// Run an admin-written command for this player. Only admins can store command rewards; players
// never supply the text. "{player}" becomes the quoted player name.
export function runRewardCommand(player, command) {
    const text = String(command ?? "").trim().replace(/^\//, "").replaceAll("{player}", quoteName(player));
    if (!text) return false;
    try {
        world.getDimension("overworld").runCommand(text);
        return true;
    } catch (e) {
        warnThrottled(`rewards.command ${text.slice(0, 40)}`, e);
        return false;
    }
}

// Give one reward. Never throws: a broken reward is logged and reported as not given.
export function giveReward(player, reward) {
    try {
        switch (reward?.type) {
            case "money":
                // Not "earned": rewards must not inflate the Earned board or unlock earning achievements.
                addMoney(player, Math.max(0, roundMoney(reward.amount ?? 0) || 0), false); // cents allowed
                return true;
            case "item": {
                const stack = buildItem(reward.item);
                if (!stack) return false;
                giveStackTo(player, stack);
                return true;
            }
            case "egg":
                if (!getGenType(reward.gen)) return false;
                giveEggs(player, reward.gen, Math.max(1, Math.floor(reward.amount ?? 1)));
                return true;
            case "command":
                return runRewardCommand(player, reward.command);
            default: {
                const h = types.get(reward?.type);
                if (!h) return false;
                return h.give(player, reward) !== false;
            }
        }
    } catch (e) {
        warnThrottled(`rewards.give ${reward?.type}`, e);
        return false;
    }
}

// Give a list; returns how many were actually given.
export function giveRewards(player, list) {
    let given = 0;
    for (const r of list ?? []) if (giveReward(player, r)) given++;
    return given;
}

export function describeReward(reward) {
    switch (reward?.type) {
        case "money":
            return `§a${fmtMoney(roundMoney(reward.amount ?? 0) || 0)}`;
        case "item": {
            const it = reward.item ?? {};
            const name = it.nameTag || prettyId(it.typeId ?? "?");
            return `§f${commas(it.amount ?? 1)}x ${name}§r`;
        }
        case "egg": {
            const t = getGenType(reward.gen);
            return `§e${commas(reward.amount ?? 1)}x ${t ? t.name : reward.gen} Generator`;
        }
        case "command":
            return `§d${reward.label || `/${String(reward.command ?? "").slice(0, 32)}`}`;
        default: {
            const h = types.get(reward?.type);
            return h ? h.describe(reward) : `§8(unknown reward "${reward?.type}")`;
        }
    }
}

export function describeRewards(list) {
    return (list ?? []).map(describeReward).join("§7, ") || "§8nothing";
}

// Weighted random pick from a list whose entries carry `weight` (missing = 1).
export function rollReward(list, random = Math.random) {
    const pool = (list ?? []).filter((r) => (r.weight ?? 1) > 0);
    const total = pool.reduce((s, r) => s + (r.weight ?? 1), 0);
    if (!pool.length || total <= 0) return undefined;
    let n = random() * total;
    for (const r of pool) {
        n -= r.weight ?? 1;
        if (n < 0) return r;
    }
    return pool[pool.length - 1];
}

// The chance of one entry, as a percentage string ("12.5%").
export function chanceOf(list, reward) {
    const total = (list ?? []).reduce((s, r) => s + Math.max(0, r.weight ?? 1), 0);
    if (total <= 0) return "0%";
    const pct = (Math.max(0, reward.weight ?? 1) / total) * 100;
    return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
}

// Capture the stack in the player's hand as an item reward (name, lore, enchantments kept).
export function itemRewardFromHand(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const stack = container?.getItem(player.selectedSlotIndex);
    if (!stack) return undefined;
    return { type: "item", item: snapshotItem(stack) };
}
