// sgenchant/active.js - who may use /sgenchant, and which SG levels a player has active right now.
//
// An SG enchant works while its item is in the main hand, the off-hand or an armour slot ("any
// enchantment, any item": Sharpness on a helmet counts while the helmet is worn). Levels of the same
// enchantment on several active items add up. The answer is cached for a few ticks and dropped when
// the player changes slot or their inventory changes, so a hit / hurt event costs one Map lookup.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { isAdmin } from "../core/perm.js";
import { MAX_LEVEL } from "./data.js";
import { sgLevels } from "./item.js";

const cfg = new Store("sgenchant", () => ({ everyone: false }));

/** Admins always; everyone else only when the admin setting says so. */
export function mayEnchant(player) {
    try {
        return isAdmin(player) || cfg.data.everyone === true;
    } catch {
        return false;
    }
}

export function everyoneAllowed() {
    return cfg.data.everyone === true;
}

export function setEveryoneAllowed(on) {
    cfg.data.everyone = !!on;
    cfg.save();
}

// --- active levels ------------------------------------------------------------------------------------

const WORN = [EquipmentSlot.Offhand, EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
const ARMOUR = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
const TTL = 5; // ticks a cached answer is trusted
const SUM_CAP = MAX_LEVEL * 6;
const cache = new Map(); // player id -> { tick, levels }

export { ARMOUR, WORN };

/** The main-hand stack (the selected hotbar slot). */
export function heldItem(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    } catch {
        return undefined;
    }
}

/** [{ where: "hand" | EquipmentSlot, stack }] for every active slot holding something. */
export function activeStacks(player) {
    const out = [];
    const hand = heldItem(player);
    if (hand) out.push({ where: "hand", stack: hand });
    let eq;
    try {
        eq = player.getComponent("minecraft:equippable");
    } catch {
        eq = undefined;
    }
    if (eq) {
        for (const slot of WORN) {
            try {
                const s = eq.getEquipment(slot);
                if (s) out.push({ where: slot, stack: s });
            } catch {
                // an unreadable slot counts as empty
            }
        }
    }
    return out;
}

/** { shortId: summed level } over the active items (read-only safe: reads only). */
export function activeLevels(player) {
    if (!player?.isValid) return {};
    const now = system.currentTick;
    const hit = cache.get(player.id);
    if (hit && now - hit.tick < TTL) return hit.levels;
    const levels = {};
    for (const { stack } of activeStacks(player)) {
        for (const [id, l] of Object.entries(sgLevels(stack))) levels[id] = Math.min(SUM_CAP, (levels[id] ?? 0) + l);
    }
    cache.set(player.id, { tick: now, levels });
    return levels;
}

/** One enchantment's active level (0 = none). */
export function levelOf(player, id) {
    return activeLevels(player)[id] ?? 0;
}

export function forgetActive(playerOrId) {
    cache.delete(typeof playerOrId === "string" ? playerOrId : playerOrId?.id);
}

let wired = false;

export function wireActive() {
    if (wired) return;
    wired = true;
    world.afterEvents.playerHotbarSelectedSlotChange.subscribe((ev) => forgetActive(ev.player));
    world.afterEvents.playerInventoryItemChange.subscribe((ev) => forgetActive(ev.player));
    world.afterEvents.playerLeave.subscribe((ev) => forgetActive(ev.playerId));
}
