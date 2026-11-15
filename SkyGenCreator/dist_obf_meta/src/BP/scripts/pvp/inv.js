// pvp/inv.js — item safekeeping for duels. Losing a player's gear to a duel is unforgivable, so
// nothing here ever destroys an ItemStack it did not create:
//   * kit duels stash the player's REAL ItemStacks (container.getItem() returns a full copy, so
//     durability/NBT survive - unlike world/kits.js's JSON snapshot) and hand the same objects back.
//   * own-gear duels never touch the inventory at all; the only thing collected is what the game
//     dropped on the floor when keepInventory is off, which is returned on respawn.
// The live stash is in memory only, so a stash made of real ItemStacks dies with the script engine.
// A JSON snapshot of the same items is written to the player at the same moment as a fallback; see
// "Crash fallback" at the bottom of this file for exactly what it does and does not bring back.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { err } from "../core/ui.js";
import { buildItem, snapshotItem } from "../world/kits.js";

const SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
const DROP_SWEEPS = [1, 2, 4, 8]; // ticks after the death; the death screen lasts far longer than this
const DROP_RADIUS = 6;
const FALLBACK_KEY = "duelstash";

const stashes = new Map(); // player.id -> { items: ItemStack[], armor: [slot, ItemStack][] }
const drops = new Map(); // player.id -> ItemStack[]

function container(player) {
    return player.getComponent("minecraft:inventory")?.container;
}

// Put a stack back, dropping the overflow at the player's feet rather than losing it.
function giveOrDrop(player, stack) {
    try {
        const left = container(player)?.addItem(stack) ?? stack;
        if (left) player.dimension.spawnItem(left, player.location);
    } catch (e) {
        warnThrottled("pvp.inv.give", e);
        try {
            player.dimension.spawnItem(stack, player.location);
        } catch {
            // last resort: the inventory refused it and so did the world. Nothing else can be done
            // with the stack, but the warning above is the failure signal.
        }
    }
}

export function hasStash(playerId) {
    return stashes.has(playerId);
}

// Take everything the player owns into memory and leave them empty-handed, ready for a kit.
export function stashInventory(player) {
    const inv = container(player);
    const equip = player.getComponent("minecraft:equippable");
    const items = [];
    if (inv) {
        for (let i = 0; i < inv.size; i++) {
            const stack = inv.getItem(i);
            if (stack) items.push(stack);
        }
        inv.clearAll();
    }
    const armor = [];
    if (equip) {
        for (const slot of SLOTS) {
            const stack = equip.getEquipment(slot);
            if (stack) armor.push([slot, stack]);
            equip.setEquipment(slot, undefined);
        }
    }
    stashes.set(player.id, { items, armor });
    writeFallback(player, items, armor);
}

// Clear whatever the duel gave them and put the stashed stacks back exactly as they were.
export function restoreStash(player) {
    const stash = stashes.get(player.id);
    if (!stash) return false;
    stashes.delete(player.id);
    const inv = container(player);
    const equip = player.getComponent("minecraft:equippable");
    inv?.clearAll();
    if (equip) for (const slot of SLOTS) equip.setEquipment(slot, undefined);
    for (const [slot, stack] of stash.armor) {
        if (!equip?.setEquipment(slot, stack)) giveOrDrop(player, stack);
    }
    for (const stack of stash.items) giveOrDrop(player, stack);
    clearFallback(player); // the real thing is back; the snapshot must never be handed out as well
    return true;
}

export function heldDropCount(playerId) {
    return drops.get(playerId)?.length ?? 0;
}

export function returnDrops(player) {
    const list = drops.get(player.id);
    drops.delete(player.id);
    if (!list?.length) return false;
    for (const stack of list) giveOrDrop(player, stack);
    return true;
}

export function forgetDrops(playerId) {
    drops.delete(playerId);
}

/** /reset (pvp/duels.js removeFromDuels): the live stash and floor drops are dropped, never handed back. */
export function dropStash(playerId) {
    stashes.delete(playerId);
    drops.delete(playerId);
}

/** /reset (pvp/reset.js): the crash snapshot of a stash ("sg:duelstash"), unless a live duel owns one. */
export function dropStashSnapshot(player) {
    if (!stashes.has(player.id)) clearFallback(player);
}

// Sweep the item entities the game just dropped around a death point. With `discard` the stacks are
// thrown away instead of kept (kit duels: those are pack-issued kit items, the player's real gear is
// already in the stash) - either way the entities are removed so the arena does not fill up.
// `done` runs after the last pass so the caller can settle a player who is already back on their feet.
export function sweepDrops(dimension, location, playerId, discard, done) {
    const point = { x: location.x, y: location.y, z: location.z };
    DROP_SWEEPS.forEach((delay, i) => {
        system.runTimeout(() => {
            try {
                for (const entity of dimension.getEntities({ type: "minecraft:item", location: point, maxDistance: DROP_RADIUS })) {
                    const stack = entity.getComponent("minecraft:item")?.itemStack;
                    if (stack && !discard) {
                        if (!drops.has(playerId)) drops.set(playerId, []);
                        drops.get(playerId).push(stack);
                    }
                    entity.remove();
                }
            } catch (e) {
                warnThrottled("pvp.inv.sweep", e);
            }
            if (i === DROP_SWEEPS.length - 1) done?.();
        }, delay);
    });
}

// ---------------------------------------------------------------------------------------------
// Crash fallback
//
// The live stash above is exact but memory-only: a server restart mid-duel used to mean the fighter
// came back holding pack-issued kit gear and nothing else, forever. Alongside it, the same items go
// into the player's own dynamic properties as a JSON snapshot (the shape world/kits.js uses), which
// survives anything. What comes back that way is the right items in the right amounts with their
// names, lore and enchantments - NOT their durability, and not any other NBT. It is deleted the
// moment the real stash is handed back, and the recovery below never CLEARS anything: a stale
// snapshot can only ever give a player too much, never destroy what they are holding.
// ---------------------------------------------------------------------------------------------

function writeFallback(player, items, armor) {
    try {
        setPlayerData(player, FALLBACK_KEY, {
            items: items.map(snapshotItem).filter(Boolean),
            armor: armor.map(([, stack]) => snapshotItem(stack)).filter(Boolean),
        });
    } catch (e) {
        warnThrottled("pvp.inv.fallback.write", e); // the live stash still holds everything
    }
}

function clearFallback(player) {
    try {
        setPlayerData(player, FALLBACK_KEY, undefined);
    } catch (e) {
        warnThrottled("pvp.inv.fallback.clear", e);
    }
}

world.afterEvents.playerSpawn.subscribe(
    safe("pvp.inv.recover", (ev) => {
        if (!ev.initialSpawn) return;
        const player = ev.player;
        if (stashes.has(player.id)) return; // a live duel still owns these items; applyReturn settles it
        const snap = getPlayerData(player, FALLBACK_KEY, undefined);
        if (!snap) return;
        clearFallback(player);
        const snapshots = [...(snap.armor ?? []), ...(snap.items ?? [])];
        for (const entry of snapshots) {
            const stack = buildItem(entry);
            if (stack) giveOrDrop(player, stack);
        }
        if (snapshots.length) {
            err(player, "The server restarted during your duel — your own items are back, minus their damage bars.");
        }
    }),
);
