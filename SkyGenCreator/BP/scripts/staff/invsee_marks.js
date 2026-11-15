// staff/invsee_marks.js - the mark on the /invsee chest's copies of non-stackable items
// (staff/invsee_sync.js places them, staff/invsee_chest.js cleans up after them).
//
// WHY. Two non-stackable items can differ only in data scripts cannot read - a shulker box's
// contents, an armour trim, a shield's banner. Compared by what can be read they are the same item.
// When the admin swapped their own white shulker box for the copy of the player's white shulker box,
// the cell still "looked" unchanged: the admin walked off with a copy of the player's box (full of
// whatever it held) while the player kept the real one, and the admin's own box vanished with the
// viewer. So every non-stackable copy the viewer shows carries a dynamic property holding a token no
// other item has; an item in a cell without that cell's token is never the copy, however alike.
//
// The mark never stays on a real item: the player's slots are only ever written with clean stacks,
// and a marked copy the admin takes is cleaned in their inventory (every tick while one can be about,
// when the session ends and when they spawn) and on the ground as it lands.
import { EquipmentSlot } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { isInvseeItem, MARK } from "./invsee_ids.js";

// Unique per script start, so a token left over from before a /reload never matches a new copy.
const BASE = `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
let issued = 0;

function stackable(s) {
    try {
        return s.maxAmount > 1;
    } catch {
        return true;
    }
}

function rawMark(s) {
    if (!s || stackable(s)) return undefined;
    try {
        return s.getDynamicProperty(MARK);
    } catch {
        return undefined;
    }
}

/** The copy token a stack carries, or undefined. */
export function markOf(s) {
    const v = rawMark(s);
    return typeof v === "string" ? v : undefined;
}

const unmarkable = new Set(); // item ids the game would not take a dynamic property on

/** Does a copy of `stack` carry a mark in the viewer (a non-stackable real item)? */
export function markable(stack) {
    return !!stack && !isInvseeItem(stack) && !stackable(stack) && !unmarkable.has(stack.typeId);
}

/** What to put in a cell for `stack`: a marked copy and its token (anything not markable: as it is). */
export function markedCopy(stack) {
    if (!markable(stack)) return { stack, tok: undefined };
    try {
        const c = stack.clone();
        const tok = `${BASE}.${++issued}`;
        c.setDynamicProperty(MARK, tok);
        return { stack: c, tok };
    } catch (e) {
        unmarkable.add(stack.typeId);
        warnThrottled("invsee.mark", e);
        return { stack, tok: undefined }; // told apart by what can be read, as before
    }
}

/** `s` without the mark: a clean copy when it had one, `s` itself otherwise. */
export function clean(s) {
    if (rawMark(s) === undefined) return s;
    const c = s.clone();
    c.setDynamicProperty(MARK, undefined);
    return c;
}

const WORN = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];

/**
 * Every marked item in the player's inventory, armour and offhand swapped for a clean one (same slot,
 * same item). The cursor has no setter, so a marked item there waits until it lands somewhere. Returns
 * true while one is still on the cursor.
 */
export function stripCopies(player) {
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) {
            const s = inv.getItem(i);
            if (rawMark(s) !== undefined) inv.setItem(i, clean(s));
        }
        const eq = player.getComponent("minecraft:equippable");
        for (const slot of WORN) {
            const s = eq?.getEquipment(slot);
            if (rawMark(s) !== undefined) eq.setEquipment(slot, clean(s));
        }
        return rawMark(player.getComponent("minecraft:cursor_inventory")?.item) !== undefined;
    } catch (e) {
        warnThrottled("invsee.unmark", e);
        return false;
    }
}

/** A dropped marked copy (an item entity) is swapped for a clean drop on the same spot. True when it was one. */
export function cleanDrop(entity) {
    try {
        if (entity?.typeId !== "minecraft:item") return false;
        const s = entity.getComponent("minecraft:item")?.itemStack;
        if (rawMark(s) === undefined) return false;
        const { dimension, location } = entity;
        const tags = entity.getTags();
        entity.remove();
        const fresh = dimension.spawnItem(clean(s), location);
        for (const t of tags) fresh.addTag(t);
        return true;
    } catch (e) {
        warnThrottled("invsee.unmark.drop", e);
        return false;
    }
}
