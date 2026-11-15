// world/reset_player.js - two parts of /reset (core/reset.js) that act on the player's body: what they
// carry, and where they stand. Both are player-side, so they run at once when the player is online
// and at their next join otherwise (core/reset.js keeps them waiting). The kit part is world/reset.js.
//
// Kept on purpose (server-wide or admin things, not the player's): protected zones and regions -
// including a player an admin added as a region owner, which is admin configuration - warps, the
// kits themselves, holograms, mines, and the retired graves (they have no owner and drop their items
// where they stood).
import { EquipmentSlot } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { addResetPart } from "../core/reset.js";
import { takeBackpack } from "./retired.js";
import { teleportToSpawn } from "./warps.js";

// The menu item is handed out once per player (menus.js), so it stays: a new player has one too.
const KEEP = new Set(["sg:menu"]);
const WORN = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
const ENDER_SLOTS = 27;

function attempt(label, fn) {
    try {
        fn();
    } catch (e) {
        warnThrottled(`world.reset.${label}`, e);
    }
}

/** Inventory, armour + offhand, ender chest, the item on the cursor, XP and every effect. */
export function clearCarried(player) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
        for (let i = 0; i < inv.size; i++) {
            const item = inv.getItem(i);
            if (item && !KEEP.has(item.typeId)) inv.setItem(i, undefined);
        }
    }
    const worn = player.getComponent("minecraft:equippable");
    if (worn) {
        for (const slot of WORN) {
            if (worn.getEquipment(slot)) worn.setEquipment(slot, undefined);
        }
    }
    const ender = player.getComponent("minecraft:ender_inventory")?.container;
    if (ender) ender.clearAll();
    else {
        // Only if the component is ever missing: the command empties one ender slot at a time.
        for (let i = 0; i < ENDER_SLOTS; i++) attempt("ender", () => player.runCommand(`replaceitem entity @s slot.enderchest ${i} air`));
    }
    attempt("cursor", () => player.getComponent("minecraft:cursor_inventory")?.clear());
    takeBackpack(player); // a backpack from before they were removed would hand its items back later
    player.resetLevel();
    attempt("xp", () => {
        const xp = player.xpEarnedAtCurrentLevel;
        if (typeof xp === "number" && xp > 0) player.addExperience(-xp);
    });
    for (const effect of player.getEffects()) {
        attempt("effect", () => player.removeEffect(effect.typeId));
    }
}

addResetPart({
    id: "inventory",
    label: "Inventory, armour & ender chest",
    order: 80,
    player: (p) => clearCarried(p),
});

addResetPart({
    id: "spawn",
    label: "Teleport to spawn",
    order: 95,
    on: true,
    player: (p) => teleportToSpawn(p),
});
