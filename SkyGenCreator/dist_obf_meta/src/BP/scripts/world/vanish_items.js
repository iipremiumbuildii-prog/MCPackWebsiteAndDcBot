// world/vanish_items.js - Starter Kit items and the menu item (sg:menu) VANISH when they leave a
// player as an item on the ground. The owner: "everything has curse of vanishing so if they drop
// it, its gone".
//
// Curse of Vanishing alone does not do that in Bedrock: it only destroys an item when its holder
// DIES, and food or blocks cannot hold it at all. So every minecraft:item entity whose stack is
// Starter Kit gear (kit_rules.js isKitItem: the "§8Starter Kit" lore line) or the menu item is
// removed the moment it appears - dropped or thrown by hand, spilled from a broken chest or box,
// spat out by a hopper or dropper, left behind on death, or found lying on the ground when its
// chunk loads. The nearest player sees one action-bar line saying why (at most every HINT_EVERY).
//
// The menu item also carries Curse of Vanishing itself (the owner: "make it so when you craft the
// menu it has curse of vanishing too"). Its item JSON is enchantable (tools/make_assets.mjs, slot
// "flintsteel": the vanilla slot that takes only Unbreaking, Mending and the curse - none of which
// does anything on the menu), and every sg:menu without the curse gets it once it is in a player's
// inventory - crafted, picked up, given: on playerInventoryItemChange, on join, and in a slow
// sweep of online players as a safety net. Only the enchantment is added, to the stack in its own
// slot, read and written back in the same tick: never a second copy, never a removal.
//
// A script drop that must stay (a give that did not fit and is "dropped at your feet") passes the
// entity Dimension.spawnItem returned to keepItemEntity(), or uses spawnKeptItem(). The mark is an
// entity tag, so it survives the chunk being unloaded and loaded again.
//
// NOT covered: kit items inside a shulker box or bundle travel with that container item (the game
// does not expose a shulker box item's contents to scripts).
import { EnchantmentTypes, system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { isKitItem } from "./kit_rules.js";

export const MENU_ITEM = "sg:menu";
export const KEEP_TAG = "sg:kept_drop"; // on an item entity a script dropped on purpose
const VANISHING = "minecraft:vanishing";
const LOADED = "Loaded"; // EntityInitializationCause.Loaded (the enum's string value)
const HINT_RADIUS = 4; // blocks: who is told why an item vanished
const HINT_EVERY = 600; // ticks between two hints to the same player (30 s)
const SWEEP_TICKS = 200; // the safety-net sweep of online players' menu items (10 s)

const hintedAt = new Map(); // player id -> tick of their last hint
const pending = new Set(); // player ids with a menu-item check already queued for the next tick
let menuRefused = false; // the game refused the curse on sg:menu once: stop trying, warn once

/** Does this stack vanish when it lands on the ground? Never throws. */
export function vanishes(stack) {
    try {
        return !!stack && (stack.typeId === MENU_ITEM || isKitItem(stack));
    } catch {
        return false;
    }
}

/** Mark an item entity a script dropped on purpose so it stays. Returns the entity. */
export function keepItemEntity(entity) {
    try {
        entity?.addTag(KEEP_TAG);
    } catch (e) {
        warnThrottled("vanish.keep", e);
    }
    return entity;
}

/** Dimension.spawnItem for a drop that must stay even if it is Starter Kit gear or the menu item. */
export function spawnKeptItem(dimension, stack, location) {
    return keepItemEntity(dimension.spawnItem(stack, location));
}

// ---------------------------------------------------------------------------------------------
// Items on the ground
// ---------------------------------------------------------------------------------------------

// Tells the player nearest to where the item was why it is gone. Never throws.
function hint(dimension, location, typeId) {
    try {
        const player = dimension.getPlayers({ location, maxDistance: HINT_RADIUS, closest: 1 })[0];
        if (!player?.isValid) return;
        const now = system.currentTick;
        if (now - (hintedAt.get(player.id) ?? -HINT_EVERY) < HINT_EVERY) return;
        hintedAt.set(player.id, now);
        player.onScreenDisplay.setActionBar(
            typeId === MENU_ITEM
                ? "§7The menu item vanishes when dropped. Craft another from 1 dirt."
                : "§7Starter Kit items vanish when dropped.",
        );
    } catch (e) {
        warnThrottled("vanish.hint", e);
    }
}

// Removes the item entity when it holds a vanishing stack. `retry`: the stack could not be read
// yet, look once more next tick.
function checkItemEntity(entity, cause, retry) {
    if (!entity.isValid || entity.hasTag(KEEP_TAG)) return;
    let stack;
    try {
        stack = entity.getComponent("minecraft:item")?.itemStack;
    } catch {
        stack = undefined;
    }
    if (!stack) {
        if (retry) system.run(safe("vanish.retry", () => checkItemEntity(entity, cause, false)));
        return;
    }
    if (!vanishes(stack)) return;
    const { dimension, location } = entity;
    entity.remove();
    if (cause !== LOADED) hint(dimension, location, stack.typeId);
}

world.afterEvents.entitySpawn.subscribe(
    safe("vanish.spawn", (ev) => {
        const entity = ev.entity;
        if (entity?.typeId === "minecraft:item") checkItemEntity(entity, ev.cause, true);
    }),
);

// ---------------------------------------------------------------------------------------------
// Curse of Vanishing on the menu item
// ---------------------------------------------------------------------------------------------

function hasVanishing(stack) {
    try {
        return !!stack.getComponent("minecraft:enchantable")?.hasEnchantment(VANISHING);
    } catch {
        return false;
    }
}

// Adds the curse to `stack` in place. Returns whether it changed.
function curse(stack) {
    const ench = stack.getComponent("minecraft:enchantable");
    const type = EnchantmentTypes.get(VANISHING);
    if (!ench || !type || ench.hasEnchantment(type)) return false;
    const e = { type, level: 1 };
    if (!ench.canAddEnchantment(e)) return false;
    ench.addEnchantment(e);
    return true;
}

/** Give every sg:menu in this player's inventory Curse of Vanishing. Returns how many changed. */
export function curseMenuItems(player) {
    if (menuRefused || !player?.isValid) return 0;
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return 0;
    let changed = 0;
    for (let i = 0; i < inv.size; i++) {
        const item = inv.getItem(i);
        if (item?.typeId !== MENU_ITEM || hasVanishing(item)) continue;
        if (!curse(item)) {
            // The item JSON's enchantable slot does not take the curse in this game version.
            menuRefused = true;
            console.warn(`[SkyGen] vanish.menu: the game refuses Curse of Vanishing on ${MENU_ITEM}; check BP/items/menu.json "minecraft:enchantable"`);
            return changed;
        }
        inv.setItem(i, item); // the same slot, the same tick: the stack is replaced, never copied
        changed++;
    }
    return changed;
}

// Queued for the next tick, once per player however many changes arrive: the inventory is read
// again then, so a stack the player moved in between is found where it is now.
function queueCurse(player) {
    if (menuRefused || pending.has(player.id)) return;
    pending.add(player.id);
    system.run(
        safe("vanish.menu", () => {
            pending.delete(player.id);
            curseMenuItems(player);
        }),
    );
}

world.afterEvents.playerInventoryItemChange?.subscribe(
    safe("vanish.menu.change", (ev) => {
        if (ev.itemStack?.typeId === MENU_ITEM && !hasVanishing(ev.itemStack)) queueCurse(ev.player);
    }),
    { includeItems: [MENU_ITEM] },
);

world.afterEvents.playerSpawn.subscribe(
    safe("vanish.menu.join", (ev) => {
        if (ev.initialSpawn) queueCurse(ev.player);
    }),
);

every(SWEEP_TICKS, "vanish.menu.sweep", () => {
    if (menuRefused) return;
    for (const player of world.getAllPlayers()) curseMenuItems(player);
});

world.afterEvents.playerLeave.subscribe(
    safe("vanish.leave", (ev) => {
        hintedAt.delete(ev.playerId);
        pending.delete(ev.playerId);
    }),
);
