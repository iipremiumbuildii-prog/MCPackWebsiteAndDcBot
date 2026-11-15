// classes/gear.js - a class's gear ladder (data.js `gear`, read by gear_pieces.js; Ironroot's is the
// Crusader Set): the pieces handed out as the class reaches each rung, the "Class Armory" in My Class
// that gives lost pieces back, and the armour lock.
//   - Reaching a rung (an act's unlock, a class level) hands over its pieces once: into the inventory,
//     stacking, or at the player's feet when it is full. What was handed over is kept in the class state
//     (state.js classGear), so the armory re-gives any of those the player no longer carries or wears,
//     one each. The class weapon, when it is in the gear, comes with its lore (items.js makeWeapon).
//   - The gear's weapons are class-locked and cast like the class weapon (items.js, abilities.js).
//   - Armour of a class's gear worn by anyone outside that class is moved to their inventory (or
//     dropped at their feet) by the periodic pass (index.js), with a throttled notice. Never deleted.
//     Testers (the Owner and Admin ranks, testers.js) may wear any of it.
import { EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { info, ok } from "../core/ui.js";
import { CLASSES, classById } from "./data.js";
import { gearPieces, pieceName, rungReached } from "./gear_pieces.js";
import { carries, giveStack, makeWeapon } from "./items.js";
import { addClassGear, classGear, getClassId, getClassState, onClassChange, onClassEvent } from "./state.js";
import { isTester } from "./testers.js";

const WORN = ["Head", "Chest", "Legs", "Feet"];
const NOTICE_TICKS = 200;
const noticeAt = new Map(); // player id -> tick of the last armour notice

let armorOwners;
function ownerOfArmor(typeId) {
    if (!armorOwners) {
        armorOwners = new Map();
        for (const c of CLASSES) for (const p of gearPieces(c)) if (p.kind === "armor" && !armorOwners.has(p.id)) armorOwners.set(p.id, c.id);
    }
    return typeId ? armorOwners.get(typeId) : undefined;
}

function equippable(player) {
    try {
        return player.getComponent("minecraft:equippable");
    } catch {
        return undefined; // a player mid-leave
    }
}

/** Carried in the inventory or worn (armour slots and off hand). */
function owns(player, id) {
    if (carries(player, id)) return true;
    const equip = equippable(player);
    if (!equip) return false;
    for (const slot of [...WORN, "Offhand"]) if (equip.getEquipment(EquipmentSlot[slot])?.typeId === id) return true;
    return false;
}

function stackFor(c, id) {
    if (id === c.weapon?.id) return makeWeapon(c);
    const stack = new ItemStack(id, 1);
    stack.setLore([`${c.color}${c.name} only`]);
    return stack;
}

function hand(player, c, id) {
    try {
        giveStack(player, stackFor(c, id));
        return true;
    } catch (e) {
        warnThrottled("classes.gear.give", e); // e.g. the item is not in this pack
        return false;
    }
}

/** The gear item ids the player's current class has reached so far, in ladder order. */
export function earnedGear(player) {
    const st = getClassState(player);
    const c = classById(st?.id);
    return c ? gearPieces(c).filter((p) => rungReached(p.at, st)).map((p) => p.id) : [];
}

/**
 * Hand over every reached piece not handed over yet (a piece the player already has counts as given).
 * Returns the ids that are now recorded as given.
 */
export function grantGear(player) {
    const c = classById(getClassId(player));
    if (!c?.gear) return [];
    const given = new Set(classGear(player));
    const fresh = [...new Set(earnedGear(player))].filter((id) => !given.has(id));
    const done = fresh.filter((id) => owns(player, id) || hand(player, c, id));
    if (!done.length) return [];
    addClassGear(player, done);
    ok(player, `${c.color}${c.name}§a gear earned: §f${done.map(pieceName).join("§7, §f")}§a (the Class Armory in My Class gives lost pieces back).`);
    return done;
}

/** The armory: give back every handed-over piece the player neither carries nor wears. { ok, given?, error? } */
export function regiveGear(player) {
    const c = classById(getClassId(player));
    if (!c?.gear) return { ok: false, error: "Your class has no armory." };
    const list = classGear(player);
    if (!list.length) return { ok: false, error: "You have not earned any gear yet." };
    const missing = list.filter((id) => !owns(player, id));
    if (!missing.length) return { ok: false, error: "You already have every piece you have earned." };
    const given = missing.filter((id) => hand(player, c, id));
    return given.length ? { ok: true, given } : { ok: false, error: "That gear is not in this pack." };
}

/** The periodic pass: armour of another class's gear comes off. Returns how many pieces were moved. */
export function checkArmor(player) {
    const equip = equippable(player);
    if (!equip) return 0;
    const mine = getClassId(player);
    let moved = 0;
    let owner;
    for (const name of WORN) {
        const slot = EquipmentSlot[name];
        const stack = equip.getEquipment(slot);
        const o = ownerOfArmor(stack?.typeId);
        if (!o || o === mine || isTester(player)) continue;
        equip.setEquipment(slot, undefined);
        try {
            giveStack(player, stack);
        } catch (e) {
            warnThrottled("classes.gear.armor", e);
            equip.setEquipment(slot, stack); // never lose it: back on until the next pass
            continue;
        }
        moved++;
        owner = o;
    }
    if (moved) {
        const now = system.currentTick;
        if (now - (noticeAt.get(player.id) ?? -NOTICE_TICKS) >= NOTICE_TICKS) {
            noticeAt.set(player.id, now);
            const c = classById(owner);
            info(player, `§cOnly the ${c.color}${c.name}§c can wear that armour - it is in your inventory (or at your feet).`);
        }
    }
    return moved;
}

export function initGear() {
    onClassEvent((player, type) => {
        if (type === "unlock" || type === "level") grantGear(player);
    });
    onClassChange((player, oldId, newId) => {
        if (newId) grantGear(player); // back in a class: anything reached but never handed over
    });
    world.afterEvents.playerSpawn.subscribe(safe("classes.gear.spawn", (ev) => ev.initialSpawn && grantGear(ev.player)));
    world.afterEvents.playerLeave.subscribe((ev) => noticeAt.delete(ev.playerId));
}
