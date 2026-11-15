// perkshop/tools.js - Unbreakable Tools. Level 1: the held tool is repaired after every block break,
// hit and tool use. Level 2: armour and the offhand (shield) too, after every hit taken.
//
// ItemDurabilityComponent.damage is writable in @minecraft/server 2.1.0, but getItem() hands back a
// COPY, so the repaired copy has to be written back into its slot. The slot is read and written in
// the same synchronous step, so nothing can change in between - and the used item's type is compared
// first, so a player who switched slots or swapped something else in never gets THAT item replaced.
// Items without a durability bar are never touched.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { activeLevel } from "./perks.js";

const ARMOUR = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
const SWEEP_TICKS = 100;

const handJobs = new Map(); // player.id -> { player, slot, typeId }
const armourJobs = new Map(); // player.id -> player
let scheduled = false;

// Writing the held item back while someone mines can restart the crack on the next block, so the
// per-break repair waits until the tool is properly worn (a fifth used, or 12 uses from breaking).
// The five-second sweep below still clears any wear at all, so the tool never actually breaks.
const WORN_FRACTION = 0.2;
const WORN_LEFT = 12;

function wornEnough(durability) {
    const max = durability.maxDurability;
    if (!(max > 0)) return true;
    return durability.damage >= Math.max(1, Math.floor(max * WORN_FRACTION)) || max - durability.damage <= WORN_LEFT;
}

// Reset one stack's wear in place. False when it has no durability or no wear (or, with onlyWorn,
// not enough wear yet).
export function repairStack(stack, onlyWorn = false) {
    const durability = stack?.getComponent("minecraft:durability");
    if (!durability || !(durability.damage > 0)) return false;
    if (onlyWorn && !wornEnough(durability)) return false;
    durability.damage = 0;
    return true;
}

// Repair the stack in inventory slot `slot` if it is still the `typeId` that was used (any type when
// typeId is omitted - the sweep repairs whatever is in the hand).
export function repairHand(player, slot, typeId, onlyWorn = false) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container || slot < 0 || slot >= container.size) return false;
    const stack = container.getItem(slot);
    if (!stack || (typeId && stack.typeId !== typeId)) return false;
    if (!repairStack(stack, onlyWorn)) return false;
    container.setItem(slot, stack);
    return true;
}

export function repairArmour(player) {
    const equip = player.getComponent("minecraft:equippable");
    if (!equip) return 0;
    let n = 0;
    for (const slot of ARMOUR) {
        const stack = equip.getEquipment(slot);
        if (!repairStack(stack)) continue;
        if (equip.setEquipment(slot, stack)) n++;
    }
    return n;
}

function isPlayer(entity) {
    return entity?.typeId === "minecraft:player" && entity.isValid;
}

function heldTypeId(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
    } catch {
        return undefined;
    }
}

// Work is collected and done once, on the next tick: by then the game has certainly applied the wear
// of the action that fired the event, and several events in one tick cost one repair.
function schedule() {
    if (scheduled) return;
    scheduled = true;
    system.run(flush);
}

function flush() {
    scheduled = false;
    for (const job of handJobs.values()) {
        try {
            if (job.player.isValid) repairHand(job.player, job.slot, job.typeId, true);
        } catch (e) {
            warnThrottled("perkshop.unbreakable.hand", e);
        }
    }
    handJobs.clear();
    for (const player of armourJobs.values()) {
        try {
            if (player.isValid) repairArmour(player);
        } catch (e) {
            warnThrottled("perkshop.unbreakable.armour", e);
        }
    }
    armourJobs.clear();
}

export function queueHandRepair(player, typeId) {
    if (!typeId || !isPlayer(player) || activeLevel(player, "unbreakable") < 1) return;
    handJobs.set(player.id, { player, slot: player.selectedSlotIndex, typeId });
    schedule();
}

export function queueArmourRepair(player) {
    if (!isPlayer(player) || activeLevel(player, "unbreakable") < 2) return;
    armourJobs.set(player.id, player);
    schedule();
}

const lastBreak = new Map(); // player.id -> tick of their last block break
const MINING_TICKS = 40; // broke a block this recently = still mining: the sweep leaves light wear

// Every way a tool wears out that the stable API reports.
world.afterEvents.playerBreakBlock.subscribe((ev) => {
    if (ev.player) lastBreak.set(ev.player.id, system.currentTick);
    queueHandRepair(ev.player, ev.itemStackAfterBreak?.typeId);
});
world.afterEvents.playerLeave.subscribe((ev) => lastBreak.delete(ev.playerId));
world.afterEvents.entityHitEntity.subscribe((ev) => {
    const attacker = ev.damagingEntity;
    if (attacker?.typeId === "minecraft:player") queueHandRepair(attacker, heldTypeId(attacker));
});
world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity?.typeId === "minecraft:player") queueArmourRepair(ev.hurtEntity);
});
world.afterEvents.itemReleaseUse.subscribe((ev) => queueHandRepair(ev.source, ev.itemStack?.typeId)); // bows, tridents
world.afterEvents.itemUse.subscribe((ev) => queueHandRepair(ev.source, ev.itemStack?.typeId)); // rods, crossbows
world.afterEvents.itemStopUseOn.subscribe((ev) => queueHandRepair(ev.source, ev.itemStack?.typeId));
world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
    // hoes, shovels, axes, flint and steel, shears on blocks; the event repeats while the button is held
    if (ev.isFirstEvent) queueHandRepair(ev.player, ev.beforeItemStack?.typeId);
});
world.afterEvents.playerInteractWithEntity.subscribe((ev) => queueHandRepair(ev.player, ev.beforeItemStack?.typeId)); // shears on sheep

// Safety net for wear no event reports (a returning trident, a gliding elytra, thorns): owners get
// their hand and - at level 2 - their armour checked every five seconds. Someone still mining only
// gets a worn tool rewritten; the last bit of wear is cleared once they stop.
function sweep() {
    for (const player of world.getAllPlayers()) {
        const level = activeLevel(player, "unbreakable");
        if (level < 1) continue;
        try {
            const mining = system.currentTick - (lastBreak.get(player.id) ?? -Infinity) < MINING_TICKS;
            repairHand(player, player.selectedSlotIndex, undefined, mining);
            if (level >= 2) repairArmour(player);
        } catch (e) {
            warnThrottled("perkshop.unbreakable.sweep", e);
        }
    }
}

export function startUnbreakable() {
    every(SWEEP_TICKS, "perkshop.unbreakable", sweep);
}
