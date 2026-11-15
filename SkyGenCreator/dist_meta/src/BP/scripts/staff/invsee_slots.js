// staff/invsee_slots.js - the pieces staff/invsee_chest.js builds the chest view from: the slot map of
// each page, the filler / label / button stacks, reading and writing the player's real slots, telling
// two stacks apart, and the admin's side (giving back, taking back, removing escaped viewer items).
//
// THE MAP. The viewer is a 27-slot container, so it shows the game's small chest screen (3 rows of 9),
// on pages, laid out like staff/inv.js's form grid:
//   inv1    row 1 = hotbar 0-8           row 2 = inventory 9-17
//   inv2    row 1 = inventory 18-26      row 2 = inventory 27-35
//           row 3 (both) = helmet, chestplate, leggings, boots, offhand | info | other page | ender | close
//   ender1  rows 1-2 = ender chest 0-17                       row 3 = info, filler x5, next, inventory, close
//   ender2  row 1 = ender chest 18-26   row 2 = filler        row 3 = info, filler x5, prev, inventory, close
// An empty armour / offhand slot shows the game's own outline (a label item); an ender chest slot the
// player has not bought shows a read-only "Locked" item - never echest's sg:locked_slot itself.
import { EquipmentSlot, ItemLockMode, ItemStack } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { LOCK_ITEM } from "../echest/ids.js";
import { spawnKeptItem } from "../world/vanish_items.js";
import { isInvseeItem, MARK, UI_ITEMS } from "./invsee_ids.js";
import { clean, markOf } from "./invsee_marks.js";

export const VIEW_SIZE = 27;

// --- the map ----------------------------------------------------------------------------------------

const inv = (index) => ({ kind: "inv", index });
const ender = (index) => ({ kind: "ender", index });
const range = (from, to, fn) => Array.from({ length: to - from }, (_, i) => fn(from + i));
// `fit`: what may be worn there (WEARS below); the offhand has none - setEquipment decides.
const EQUIP = [
    { kind: "equip", slot: EquipmentSlot.Head, label: UI_ITEMS.helmet, where: "Helmet slot", fit: "head", what: "a helmet or head" },
    { kind: "equip", slot: EquipmentSlot.Chest, label: UI_ITEMS.chestplate, where: "Chestplate slot", fit: "chest", what: "a chestplate or elytra" },
    { kind: "equip", slot: EquipmentSlot.Legs, label: UI_ITEMS.leggings, where: "Leggings slot", fit: "legs", what: "leggings" },
    { kind: "equip", slot: EquipmentSlot.Feet, label: UI_ITEMS.boots, where: "Boots slot", fit: "feet", what: "boots" },
    { kind: "equip", slot: EquipmentSlot.Offhand, label: UI_ITEMS.offhand, where: "Offhand" },
];
export const FILLER = Object.freeze({ kind: "filler" });
const INFO = { kind: "info" };
const button = (item, action, to) => ({ kind: "button", item, action, to });
const CLOSE = button(UI_ITEMS.close, "close");
const ENDER = button(UI_ITEMS.ender, "page", "ender1");
const BACK = button(UI_ITEMS.inventory, "page", "inv1");
const fill = (n) => range(0, n, () => FILLER);

export const PAGES = Object.freeze({
    inv1: [...range(0, 18, inv), ...EQUIP, INFO, button(UI_ITEMS.next, "page", "inv2"), ENDER, CLOSE],
    inv2: [...range(18, 36, inv), ...EQUIP, INFO, button(UI_ITEMS.prev, "page", "inv1"), ENDER, CLOSE],
    ender1: [...range(0, 18, ender), INFO, ...fill(5), button(UI_ITEMS.next, "page", "ender2"), BACK, CLOSE],
    ender2: [...range(18, 27, ender), ...fill(9), INFO, ...fill(5), button(UI_ITEMS.prev, "page", "ender1"), BACK, CLOSE],
});
export const PAGE_INFO = Object.freeze({
    inv1: { title: "inventory", n: "1/2", shows: "hotbar (top row) + row 1" },
    inv2: { title: "inventory", n: "2/2", shows: "inventory rows 2 and 3" },
    ender1: { title: "ender chest", n: "1/2", shows: "ender chest slots 1-18" },
    ender2: { title: "ender chest", n: "2/2", shows: "ender chest slots 19-27" },
});

export const isMapped = (spec) => spec.kind === "inv" || spec.kind === "ender" || spec.kind === "equip";
export const isLock = (stack) => stack?.typeId === LOCK_ITEM;

/** A slot's name for the staff log and messages. */
export function slotName(spec) {
    if (spec.kind === "inv") return spec.index < 9 ? `Hotbar ${spec.index + 1}` : `Inventory slot ${spec.index + 1}`;
    if (spec.kind === "ender") return `Ender chest slot ${spec.index + 1}`;
    return spec.where;
}

// --- the viewer's own stacks --------------------------------------------------------------------------

function uiStack(id, name, lore, locked) {
    const s = new ItemStack(id, 1);
    s.nameTag = name;
    if (lore) s.setLore(lore);
    // Filler, info and locked cells never move (if the screen honours it; invsee_chest.js puts anything
    // that does move back). Labels and buttons must stay movable: armour is put in by swapping it for
    // the label, and a button is "clicked" by picking it up.
    if (locked) s.lockMode = ItemLockMode.slot;
    return s;
}

const BUTTON_NAMES = {
    [UI_ITEMS.prev]: "§r§e< Previous page",
    [UI_ITEMS.next]: "§r§eNext page >",
    [UI_ITEMS.ender]: "§r§dEnder chest",
    [UI_ITEMS.inventory]: "§r§aBack to the inventory",
    [UI_ITEMS.close]: "§r§cClose",
};

/** The item id a control cell (filler, info, button) holds. */
export function controlId(spec) {
    if (spec.kind === "button") return spec.item;
    return spec.kind === "info" ? UI_ITEMS.info : UI_ITEMS.filler;
}

/** The stack a control cell holds on `page` of `name`'s view. */
export function controlStack(spec, name, page) {
    if (spec.kind === "button") return uiStack(spec.item, BUTTON_NAMES[spec.item], ["§7Click to use."], false);
    if (spec.kind !== "info") return uiStack(UI_ITEMS.filler, "§r§8-", undefined, true);
    const p = PAGE_INFO[page];
    const lore = [`§7Page ${p.n}: ${p.shows}`, "§7Take and put items like in a chest.", "§7Changes reach the player at once."];
    if (p.title === "inventory") lore.push("§7Bottom row: helmet, chestplate,", "§7leggings, boots, offhand.");
    return uiStack(UI_ITEMS.info, `§r§f${name}'s ${p.title}`, lore, true);
}

/** An empty armour / offhand slot: the game's outline. Movable, so armour can be swapped in for it. */
export function labelStack(spec) {
    return uiStack(spec.label, `§r§7${spec.where} §8(empty)`, [spec.what ? `§7Put ${spec.what} here.` : "§7Put an item here."], false);
}

export function lockedStack() {
    return uiStack(UI_ITEMS.locked, "§r§cLocked ender chest slot", ["§7Not bought yet - read-only."], true);
}

// --- the player's real slots ----------------------------------------------------------------------------

export function enderOf(player) {
    try {
        const c = player.getComponent("minecraft:ender_inventory")?.container;
        return c?.isValid === false ? undefined : c;
    } catch {
        return undefined;
    }
}

function containerOf(player, spec) {
    return spec.kind === "inv" ? player.getComponent("minecraft:inventory")?.container : enderOf(player);
}

export function readReal(player, spec) {
    if (spec.kind === "equip") return player.getComponent("minecraft:equippable")?.getEquipment(spec.slot);
    return containerOf(player, spec)?.getItem(spec.index);
}

/** Write one real slot (a copy of `stack`; undefined empties it). False when the game refused. */
export function writeReal(player, spec, stack) {
    const copy = stack?.clone();
    try {
        if (spec.kind === "equip") return player.getComponent("minecraft:equippable")?.setEquipment(spec.slot, copy) === true;
        const c = containerOf(player, spec);
        if (!c) return false;
        c.setItem(spec.index, copy);
        return true;
    } catch (e) {
        warnThrottled("invsee.write", e);
        return false;
    }
}

// --- telling stacks apart --------------------------------------------------------------------------------

const part = (fn) => {
    try {
        return fn();
    } catch {
        return "?";
    }
};

// Shulker boxes and bundles: what is inside, so two that look alike are not mistaken for each other.
function contentsOf(s) {
    const c = s.getComponent("minecraft:inventory")?.container;
    if (!c) return "";
    const out = [];
    for (let i = 0; i < c.size; i++) {
        const it = c.getItem(i);
        if (it) out.push(`${i}:${it.typeId}x${it.amount}:${it.nameTag ?? ""}`);
    }
    return out.join(",");
}

// Everything scripts can read about a non-stackable item (stackable ones: isStackableWith, which the
// game answers from all of the item's data).
function details(s) {
    return JSON.stringify([
        s.typeId,
        s.nameTag ?? "",
        part(() => s.getLore()),
        part(() => s.lockMode),
        part(() => s.keepOnDeath),
        part(() => (s.getComponent("minecraft:enchantable")?.getEnchantments() ?? []).map((e) => `${e.type.id}${e.level}`).sort()),
        part(() => s.getComponent("minecraft:durability")?.damage ?? 0),
        part(() => s.getDynamicPropertyIds().filter((id) => id !== MARK).sort().map((id) => [id, s.getDynamicProperty(id)])), // the copy mark is not the item
        part(() => s.getComponent("minecraft:potion")?.potionEffectType?.id ?? ""),
        part(() => {
            const c = s.getComponent("minecraft:dyeable")?.color;
            return c ? [c.red, c.green, c.blue] : "";
        }),
        part(() => contentsOf(s)),
        part(() => {
            const b = s.getComponent("minecraft:book");
            return b ? [b.pageCount, b.author ?? "", b.isSigned, b.contents.join("\u0001")] : "";
        }),
        part(() => [s.getCanPlaceOn(), s.getCanDestroy()]),
    ]);
}

// A cell's agreed content (invsee_sync.js `last`) is compared with the viewer and with the player's slot
// every tick and never changes, so its details are read once. Only copies made by agreed() are cached: a
// stack read from a container is a new copy each time anyway.
const agreedKeys = new WeakMap(); // agreed copy -> details() (null until first asked)

/** A copy of `stack` kept as a cell's agreed content (undefined stays undefined). */
export function agreed(stack) {
    if (!stack) return undefined;
    const copy = stack.clone();
    agreedKeys.set(copy, null);
    return copy;
}

function keyOf(s) {
    if (!agreedKeys.has(s)) return details(s);
    let key = agreedKeys.get(s);
    if (key === null) agreedKeys.set(s, (key = details(s)));
    return key;
}

/** Same item, any amount. */
export function sameKind(a, b) {
    if (!a || !b || a.typeId !== b.typeId) return false;
    try {
        if (a.maxAmount > 1 && b.maxAmount > 1) return a.isStackableWith(b);
    } catch {
        // judged by what can be read, below
    }
    return keyOf(a) === keyOf(b);
}

/** Same item and amount (or both empty). */
export function sameStack(a, b) {
    if (!a || !b) return !a && !b;
    return a.amount === b.amount && sameKind(a, b);
}

export const withAmount = (s, n) => {
    const c = s.clone();
    c.amount = n;
    return c;
};

/**
 * What changed in one cell from `before` to `after`: { taken, put, same }. More or fewer of the same
 * item = a top-up or a part taken (same: true); anything else = all of `before` taken, all of `after` put.
 */
export function delta(before, after) {
    if (before && after && sameKind(before, after)) {
        const d = after.amount - before.amount;
        if (d < 0) return { taken: withAmount(before, -d), same: true };
        if (d > 0) return { put: withAmount(after, d), same: true };
        return { same: true };
    }
    return { taken: before?.clone(), put: after?.clone(), same: false };
}

// --- what fits an armour slot ------------------------------------------------------------------------------

const CUSTOM_WEAR = { "tnt:cabesa_end": "head", "tnt:peito_end": "chest", "tnt:calsa_end": "legs", "tnt:botas_end": "feet" };
const WEARS = {
    head: (id) => /_(helmet|helm)$/.test(id) || /^minecraft:(carved_pumpkin|[a-z_]+_(head|skull))$/.test(id),
    chest: (id) => /_chestplate$/.test(id) || id === "minecraft:elytra",
    legs: (id) => /_leggings$/.test(id),
    feet: (id) => /_boots$/.test(id),
};

/** Why `stack` may not go into this cell, or "" when it may. */
export function fitError(spec, stack) {
    if (!stack) return "";
    if (isLock(stack)) return "An ender chest lock item cannot be put anywhere.";
    if (spec.kind !== "equip" || !spec.fit) return "";
    if (stack.amount > 1) return `One item at a time in the ${spec.where.toLowerCase()}.`;
    const ok = CUSTOM_WEAR[stack.typeId] ? CUSTOM_WEAR[stack.typeId] === spec.fit : WEARS[spec.fit](stack.typeId);
    return ok ? "" : `Only ${spec.what} fits the ${spec.where.toLowerCase()}.`;
}

// --- the admin's side -----------------------------------------------------------------------------------------

/** Drop a stack that must stay on the ground (Starter Kit gear would otherwise vanish there). */
export function dropAt(dimension, location, stack) {
    try {
        spawnKeptItem(dimension, stack, location);
    } catch (e) {
        warnThrottled("invsee.drop", e);
    }
}

/** Into the player's inventory; what does not fit lands at their feet. */
export function giveTo(player, stack) {
    let left = stack;
    try {
        const c = player.getComponent("minecraft:inventory")?.container;
        if (c) left = c.addItem(stack.clone());
    } catch (e) {
        warnThrottled("invsee.give", e);
    }
    if (left) dropAt(player.dimension, player.location, left);
}

const GRAB = 4; // blocks around the admin a take thrown out of the screen (or spilled on death) is picked back up from

/**
 * Take `need` of `stack` back from the player: cursor first, then inventory, then the ground around them
 * (thrown out of the screen, or spilled when they died, that same tick). `tok`: the copy mark it carries -
 * then only that very copy is taken, never a look-alike of the player's own. Returns how many were not found.
 */
export function reclaim(player, stack, tok, need = stack.amount) {
    const fits = (s) => !!s && (tok !== undefined ? markOf(s) === tok : sameKind(s, stack));
    try {
        const cursor = player.getComponent("minecraft:cursor_inventory");
        const held = cursor?.item;
        if (fits(held)) {
            const take = Math.min(held.amount, need);
            cursor.clear(); // no setter for the cursor: the rest of what it held goes into the inventory
            need -= take;
            if (held.amount > take) giveTo(player, clean(withAmount(held, held.amount - take)));
        }
    } catch (e) {
        warnThrottled("invsee.reclaim", e);
    }
    const inv = player.getComponent("minecraft:inventory")?.container;
    for (let i = 0; inv && i < inv.size && need > 0; i++) {
        const s = inv.getItem(i);
        if (!fits(s)) continue;
        const take = Math.min(s.amount, need);
        inv.setItem(i, s.amount > take ? withAmount(s, s.amount - take) : undefined);
        need -= take;
    }
    if (need <= 0) return 0;
    try {
        for (const e of player.dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: GRAB })) {
            const s = e.getComponent("minecraft:item")?.itemStack;
            if (!fits(s)) continue;
            const take = Math.min(s.amount, need);
            const { dimension, location } = e;
            e.remove();
            if (s.amount > take) dropAt(dimension, location, withAmount(s, s.amount - take));
            need -= take;
            if (need <= 0) break;
        }
    } catch (e) {
        warnThrottled("invsee.reclaim.ground", e);
    }
    return need;
}

/** Is one of the viewer's items on this player's cursor (cheap: one component read)? */
export function cursorHasUi(player) {
    try {
        return isInvseeItem(player.getComponent("minecraft:cursor_inventory")?.item);
    } catch {
        return false;
    }
}

const WORN = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];

/** Every viewer item on the player (cursor, inventory, armour, offhand) is removed. Returns how many. */
export function stripUi(player) {
    let n = 0;
    try {
        const cursor = player.getComponent("minecraft:cursor_inventory");
        if (isInvseeItem(cursor?.item)) {
            cursor.clear();
            n++;
        }
    } catch (e) {
        warnThrottled("invsee.strip.cursor", e);
    }
    try {
        const inv = player.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && i < inv.size; i++) {
            if (!isInvseeItem(inv.getItem(i))) continue;
            inv.setItem(i, undefined);
            n++;
        }
        const eq = player.getComponent("minecraft:equippable");
        for (const slot of WORN) {
            if (!eq || !isInvseeItem(eq.getEquipment(slot))) continue;
            eq.setEquipment(slot, undefined);
            n++;
        }
    } catch (e) {
        warnThrottled("invsee.strip", e);
    }
    return n;
}

/** A dropped viewer item (an item entity) is removed. True when `entity` was one. */
export function removeIfUiDrop(entity) {
    try {
        if (entity?.typeId !== "minecraft:item" || !isInvseeItem(entity.getComponent("minecraft:item")?.itemStack)) return false;
        entity.remove();
        return true;
    } catch {
        return false;
    }
}

/** Every dropped viewer item within `radius` of a spot. Returns how many were removed. */
export function removeDroppedUi(dimension, location, radius = 8) {
    let n = 0;
    try {
        for (const e of dimension.getEntities({ type: "minecraft:item", location, maxDistance: radius })) if (removeIfUiDrop(e)) n++;
    } catch (e) {
        warnThrottled("invsee.drops", e);
    }
    return n;
}
