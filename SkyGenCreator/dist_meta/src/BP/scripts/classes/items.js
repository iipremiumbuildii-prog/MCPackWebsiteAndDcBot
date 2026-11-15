// classes/items.js - the class items: each class's weapon (sg:class_<id>_weapon, BP/items made by
// tools/gen_class_weapons.mjs from data.js - the vanilla look and damage of weapon.base), the Oath
// Sigil every class member carries (ABILITIES casts from it until the weapon arrives) and the admin
// Shrine Tool (shrines.js).
//
// A weapon only works for its own class. Anyone else holding one is told so in chat; their hits
// with it are cancelled (the 2.11 beta's cancellable entityHurt) and so is drawing or using it. The
// item itself is never taken or destroyed. The weapons in a class's gear ladder (gear_pieces.js) are
// locked the same way; gear.js hands the gear out and moves locked armour off. Testers (the Owner and
// Admin ranks, testers.js) are never locked.
import { ItemStack, system, world } from "@minecraft/server";
import { onItemUseBefore, PRIORITY, safe, warnThrottled } from "../core/events.js";
import { err, info, ok } from "../core/ui.js";
import { CLASSES, classById } from "./data.js";
import { gearPieces, isGearWeapon } from "./gear_pieces.js";
import { getClassId, getClassState, onClassChange, onClassEvent } from "./state.js";
import { isTester } from "./testers.js";

export const SIGIL_ID = "sg:class_sigil";
export const SHRINE_TOOL_ID = "sg:class_shrine_tool";
const LORE_CHARS = 48; // the game refuses lore lines over 50 characters

let weaponOwners;

/** weapon item id -> class id, for every class in data.js (its weapon and its gear's weapons). */
function owners() {
    if (!weaponOwners) {
        weaponOwners = new Map();
        for (const c of CLASSES) {
            if (c.weapon?.id) weaponOwners.set(c.weapon.id, c.id);
            for (const p of gearPieces(c)) if (p.kind === "weapon" && !weaponOwners.has(p.id)) weaponOwners.set(p.id, c.id);
        }
    }
    return weaponOwners;
}

/** The class a class weapon belongs to, or undefined for any other item. */
export function weaponClassOf(typeId) {
    return typeId ? owners().get(typeId) : undefined;
}

function heldItem(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    } catch {
        return undefined; // a player mid-leave has no inventory to read
    }
}

export function carries(player, typeId) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return false;
    for (let i = 0; i < container.size; i++) if (container.getItem(i)?.typeId === typeId) return true;
    return false;
}

/** Into the inventory, stacking; whatever does not fit is dropped at the player's feet. */
export function giveStack(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
    return !left;
}

// Lore paragraphs cut into lines the game accepts (at most 50 characters, 20 lines).
function wrapLore(lines, color = "§7") {
    const out = [];
    for (const text of lines ?? []) {
        let line = "";
        for (const word of String(text).split(/\s+/).filter(Boolean)) {
            const next = line ? `${line} ${word}` : word;
            if (next.length + color.length > LORE_CHARS && line) {
                out.push(color + line);
                line = word.slice(0, LORE_CHARS - color.length);
            } else line = next.slice(0, LORE_CHARS - color.length);
        }
        if (line) out.push(color + line);
    }
    return out.slice(0, 18);
}

export function makeWeapon(c) {
    const stack = new ItemStack(c.weapon.id, 1);
    stack.setLore([...wrapLore(c.weapon.lore), `${c.color}${c.name} only`]);
    return stack;
}

/**
 * Give the current class's weapon. Refused before the "weapon" unlock and while the player already
 * carries one. { ok, error? }
 */
export function giveWeapon(player) {
    const st = getClassState(player);
    if (!st) return { ok: false, error: "You are not in a class." };
    const c = classById(st.id);
    if (!st.unlocked.weapon) return { ok: false, error: "Your class weapon unlocks when Act II is done." };
    if (!c.weapon?.id) return { ok: false, error: "This class has no weapon." };
    if (carries(player, c.weapon.id)) return { ok: false, error: `You already carry ${c.weapon.name}§r§c.` };
    try {
        giveStack(player, makeWeapon(c));
    } catch (e) {
        warnThrottled("classes.weapon", e);
        return { ok: false, error: "That weapon is not in this pack (run tools/gen_class_weapons.mjs)." };
    }
    return { ok: true };
}

/** Give the Oath Sigil to a class member who does not carry one. { ok, error? } */
export function giveSigil(player) {
    const id = getClassId(player);
    if (!id) return { ok: false, error: "You are not in a class." };
    if (carries(player, SIGIL_ID)) return { ok: false, error: "You already carry an Oath Sigil." };
    const stack = new ItemStack(SIGIL_ID, 1);
    stack.setLore(["§7Hold it and use it to cast", "§7your class abilities."]);
    giveStack(player, stack);
    return { ok: true };
}

export function giveShrineTool(player) {
    const stack = new ItemStack(SHRINE_TOOL_ID, 1);
    stack.setLore(["§7Admins: tap a block to make it", "§7a class's Ancient Shrine."]);
    giveStack(player, stack);
}

// --- the class lock -------------------------------------------------------------------------------------

const noticeAt = new Map(); // player id -> { id: class of the weapon held, tick }
const NOTICE_TICKS = 200;

function lockedFor(player, typeId) {
    const owner = weaponClassOf(typeId);
    return owner && owner !== getClassId(player) && !isTester(player) ? owner : undefined;
}

function notice(player, owner, typeId) {
    const c = classById(owner);
    const prev = noticeAt.get(player.id);
    const now = system.currentTick;
    if (prev?.id === owner && now - prev.tick < NOTICE_TICKS) return;
    noticeAt.set(player.id, { id: owner, tick: now });
    const what = typeId && typeId === c.weapon?.id ? c.weapon.name : "this";
    info(player, `§cOnly the ${c.color}${c.name}§c can wield ${what}§r§c - it does nothing in your hands.`);
}

/** The periodic pass (index.js): a non-member who picked up a class weapon is told once. */
export function checkHeld(player) {
    const typeId = heldItem(player)?.typeId;
    const owner = lockedFor(player, typeId);
    if (owner) notice(player, owner, typeId);
    else if (noticeAt.get(player.id)?.id) noticeAt.set(player.id, { id: undefined, tick: 0 });
}

function guardHurt(ev) {
    const attacker = ev.damageSource?.damagingEntity;
    if (attacker?.typeId !== "minecraft:player") return;
    const typeId = heldItem(attacker)?.typeId;
    const owner = lockedFor(attacker, typeId);
    if (!owner) return;
    ev.cancel = true;
    system.run(() => attacker.isValid && notice(attacker, owner, typeId));
}

export function initItems() {
    const before = /** @type {any} */ (world.beforeEvents);
    if (before.entityHurt) before.entityHurt.subscribe(safe("classes.weapon.hurt", guardHurt));
    world.afterEvents.playerLeave.subscribe((ev) => noticeAt.delete(ev.playerId));
    // "weapon" unlocked: hand it over at once (gear.js does it when the weapon is in the class's gear).
    onClassEvent((player, type, data) => {
        if (type !== "unlock" || data?.what !== "weapon") return;
        const c = classById(data.id);
        if (isGearWeapon(c, c?.weapon?.id)) return;
        const res = giveWeapon(player);
        if (!res.ok) err(player, res.error);
    });
    // A new member gets the Oath Sigil to cast with.
    onClassChange((player, oldId, newId) => {
        if (newId && newId !== oldId && giveSigil(player).ok) ok(player, "Your §eOath Sigil§a is in your inventory: use it to cast.");
    });
}

// Drawing a bow, throwing a trident or any other use of somebody else's class weapon.
onItemUseBefore(
    PRIORITY.TOOLS,
    (ev) => {
        const owner = lockedFor(ev.source, ev.itemStack?.typeId);
        if (!owner) return false;
        ev.cancel = true;
        const player = ev.source;
        const typeId = ev.itemStack?.typeId;
        system.run(() => player.isValid && notice(player, owner, typeId));
        return true;
    },
    "classes.weapon.use",
);
