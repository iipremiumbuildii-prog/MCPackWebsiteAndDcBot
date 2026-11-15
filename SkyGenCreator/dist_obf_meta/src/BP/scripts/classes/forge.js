// classes/forge.js - the Class Forge (BOSSES_CONTRACT.md): a member spends their class's Upgrade Dust
// (sg:dust_<classId>, dropped by bosses) to raise the class gear they carry or wear one forge level at a
// time. The numbers, the enchantment each piece gets and the lore live in forge_data.js.
//   - The pieces: the class weapon and the gear ladder's weapons and armour of the player's OWN class,
//     in the inventory, the armour slots or the off hand. Anything else is never listed or touched.
//   - A level is one enchantment level, added through the item's minecraft:enchantable component
//     (Sharpness, Power on a bow, Protection on armour), up to the enchantment's maximum. The level a
//     piece is at is the level of that enchantment on it, so an anvil-enchanted piece forges on from
//     there. The stack stays the same item (name, durability, lore kept); its lore gains
//     "Forged +N (Sharpness N)" just above the class-lock line, which stays last.
//   - A piece that cannot take the enchantment (no enchantable component, or the game refuses it - a
//     clashing enchantment such as Smite) is skipped: named in the forge's text, never a button, and
//     forgePiece says why. Dust is taken only once the enchantment is on, and exactly the level's cost.
// Exports (contract): openForge(player, back), DUST_ID(classId), forgeText(c); also forgeList,
// forgePiece, countDust and dustStack (the dust stack DROPS and the shrine bonus hand out).
import { EnchantmentTypes, EquipmentSlot, ItemStack } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { clip, confirm, err, info, menu, ok, sound } from "../core/ui.js";
import { classById } from "./data.js";
import { DUST_ID, dustLore, ENCH_NAME, forgeCost, forgeLore, forgeMax, forgePieces, FORGE_COSTS, roman } from "./forge_data.js";
import { pieceName } from "./gear_pieces.js";
import { getClassId } from "./state.js";

export { DUST_ID, forgeText } from "./forge_data.js";

const WORN = ["Head", "Chest", "Legs", "Feet", "Offhand"];
const ICONS = { armor: "textures/items/iron_chestplate", bow: "textures/items/bow_standby", weapon: "textures/items/iron_sword" };

/** A stack of `amount` Upgrade Dust of class `classId`, with its lore (DROPS, the shrine bonus). */
export function dustStack(classId, amount = 1) {
    const stack = new ItemStack(DUST_ID(classId), amount);
    const c = classById(classId);
    if (c) stack.setLore(dustLore(c));
    return stack;
}

function container(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container;
    } catch {
        return undefined; // a player mid-leave
    }
}

function equippable(player) {
    try {
        return player.getComponent("minecraft:equippable");
    } catch {
        return undefined;
    }
}

/** The stack at a forge location: "inv:<slot>" or "equip:<Head|Chest|Legs|Feet|Offhand>". */
function readAt(player, at) {
    const [where, key] = String(at).split(":");
    if (where === "inv") {
        const inv = container(player);
        const slot = Number(key);
        return inv && Number.isInteger(slot) && slot >= 0 && slot < inv.size ? inv.getItem(slot) : undefined;
    }
    if (where === "equip" && WORN.includes(key)) return equippable(player)?.getEquipment(EquipmentSlot[key]);
    return undefined;
}

function writeAt(player, at, stack) {
    const [where, key] = String(at).split(":");
    if (where === "inv") container(player)?.setItem(Number(key), stack);
    else equippable(player)?.setEquipment(EquipmentSlot[key], stack);
}

/** How much of class `classId`'s dust the player carries (the inventory). */
export function countDust(player, classId) {
    const inv = container(player);
    const id = DUST_ID(classId);
    let n = 0;
    for (let i = 0; inv && i < inv.size; i++) {
        const s = inv.getItem(i);
        if (s?.typeId === id) n += s.amount;
    }
    return n;
}

/** Takes exactly `amount` of the class's dust (the caller has counted it). Returns what was taken. */
function takeDust(player, classId, amount) {
    const inv = container(player);
    const id = DUST_ID(classId);
    let left = amount;
    for (let i = inv ? inv.size - 1 : -1; i >= 0 && left > 0; i--) {
        const s = inv.getItem(i);
        if (s?.typeId !== id) continue;
        const take = Math.min(s.amount, left);
        left -= take;
        if (take === s.amount) inv.setItem(i, undefined);
        else {
            s.amount -= take;
            inv.setItem(i, s);
        }
    }
    return amount - left;
}

function enchantable(stack) {
    try {
        return stack.getComponent("minecraft:enchantable");
    } catch {
        return undefined;
    }
}

/**
 * Where a piece stands: { level, max, next?, cost?, full?, blocked? } - `blocked` says why the forge
 * skips it ("cannot hold enchantments", "cannot take Sharpness I").
 */
function status(stack, piece) {
    const comp = enchantable(stack);
    const type = piece.enchant ? EnchantmentTypes.get(piece.enchant) : undefined;
    if (!comp || !type) return { level: 0, max: 0, blocked: "cannot hold enchantments" };
    let level = 0;
    try {
        level = comp.getEnchantment(type)?.level ?? 0;
    } catch {
        // an unreadable enchantment list: treated as none
    }
    const max = forgeMax(piece.enchant, type.maxLevel);
    if (level >= max) return { level, max, full: true };
    const next = level + 1;
    const name = `${ENCH_NAME[piece.enchant]} ${roman(next)}`;
    // Ask the game on a copy (without the level it has now): a clashing enchantment says no.
    let can = false;
    try {
        const probe = enchantable(stack.clone());
        if (probe?.hasEnchantment(type)) probe.removeEnchantment(type);
        can = !!probe?.canAddEnchantment({ type, level: next });
    } catch {
        can = false;
    }
    if (!can) return { level, max, blocked: `cannot take ${name}` };
    return { level, max, next, cost: forgeCost(next) };
}

/** Puts the enchantment at `level` on the stack (replacing the lower one). Throws when the game refuses. */
function enchant(stack, piece, level) {
    const comp = enchantable(stack);
    const type = EnchantmentTypes.get(piece.enchant);
    if (!comp || !type) throw new Error(`${piece.id} cannot hold enchantments`);
    const old = comp.getEnchantment(type);
    if (old) comp.removeEnchantment(type);
    try {
        comp.addEnchantment({ type, level });
    } catch (e) {
        if (old) comp.addEnchantment(old);
        throw e;
    }
}

function iconOf(piece) {
    if (piece.kind === "armor") return ICONS.armor;
    return piece.enchant === "minecraft:power" ? ICONS.bow : ICONS.weapon;
}

function entryFor(at, stack, piece) {
    const st = status(stack, piece);
    const name = pieceName(piece.id);
    const worn = at.startsWith("equip:");
    const where = !worn ? "" : at === "equip:Offhand" ? " (offhand)" : " (worn)";
    const line2 = st.blocked ? "§ccannot be forged" : st.full ? "§7fully forged" : `§7to +${st.next}: ${st.cost} dust${where}`;
    return { at, typeId: piece.id, name, kind: piece.kind, enchant: piece.enchant, worn, ...st, button: `${clip(`${name} +${st.level}`)}\n${line2}` };
}

/**
 * The player's forgeable pieces: worn first, then the inventory. Each entry:
 * { at, typeId, name, kind, enchant, worn, level, max, next?, cost?, full?, blocked?, button }.
 */
export function forgeList(player) {
    const c = classById(getClassId(player));
    if (!c) return [];
    const pieces = forgePieces(c);
    const out = [];
    const equip = equippable(player);
    for (const key of WORN) {
        const stack = equip?.getEquipment(EquipmentSlot[key]);
        const piece = stack && pieces.get(stack.typeId);
        if (piece) out.push(entryFor(`equip:${key}`, stack, piece));
    }
    const inv = container(player);
    for (let i = 0; inv && i < inv.size; i++) {
        const stack = inv.getItem(i);
        const piece = stack && pieces.get(stack.typeId);
        if (piece) out.push(entryFor(`inv:${i}`, stack, piece));
    }
    return out;
}

/**
 * Forge the piece at `at` one level up. `expect`: the level the player was shown (a stale form is
 * refused). { ok, level?, cost?, name?, enchant?, error? }
 */
export function forgePiece(player, at, expect = undefined) {
    const c = classById(getClassId(player));
    if (!c) return { ok: false, error: "Join a class first - the forge works on class gear." };
    const stack = readAt(player, at);
    const piece = stack && forgePieces(c).get(stack.typeId);
    if (!piece) return { ok: false, error: `That is not ${c.name} gear, or it has moved - open the forge again.` };
    const name = pieceName(piece.id);
    const st = status(stack, piece);
    if (expect !== undefined && st.level !== expect) return { ok: false, error: `${name} changed since the forge opened - open it again.` };
    if (st.blocked) return { ok: false, error: `${name} ${st.blocked} - the forge skips it.` };
    if (st.full) return { ok: false, error: `${name} is fully forged (+${st.level}).` };
    const have = countDust(player, c.id);
    if (have < st.cost) return { ok: false, error: `Forging ${name} to +${st.next} takes ${st.cost} ${c.name} Dust - you have ${have}.` };
    try {
        enchant(stack, piece, st.next);
        stack.setLore(forgeLore(stack.getLore(), c, st.next, piece.enchant));
    } catch (e) {
        warnThrottled("classes.forge", e);
        return { ok: false, error: `${name} refused ${ENCH_NAME[piece.enchant]} ${roman(st.next)} - the forge skips it.` };
    }
    takeDust(player, c.id, st.cost);
    writeAt(player, at, stack);
    return { ok: true, level: st.next, cost: st.cost, name, enchant: piece.enchant };
}

function forgeBody(c, dust, list) {
    const skipped = list.filter((e) => e.blocked).map((e) => `§c${e.name}§7 ${e.blocked} - skipped.`);
    const costs = FORGE_COSTS.map((n, i) => `+${i + 1} §f${n}§7`).join(", ");
    return [
        `${c.color}${c.name} Dust: §f${dust}`,
        `§7Bosses drop the dust. Each forge level adds one enchantment level to a piece of your class gear: weapons gain Sharpness (bows Power), armour Protection, up to its maximum.\n§7Dust per level: ${costs}.`,
        list.length ? "" : `§7You carry and wear no ${c.name} gear. The Class Armory in My Class gives lost pieces back.`,
        skipped.join("\n"),
    ]
        .filter(Boolean)
        .join("\n\n");
}

/** The Class Forge screen: every piece the player carries or wears, a button each. `back` returns. */
export async function openForge(player, back) {
    const c = classById(getClassId(player));
    if (!c) {
        err(player, "Join a class first - the Class Forge works on class gear.");
        return back?.();
    }
    const again = () => openForge(player, back);
    const list = forgeList(player);
    return menu(player, {
        title: `${c.color}Class Forge`,
        body: forgeBody(c, countDust(player, c.id), list),
        buttons: list.filter((e) => !e.blocked).map((e) => ({ text: e.button, icon: iconOf(e), run: () => forgeFlow(player, c, e, again) })),
        back,
        closeText: back ? undefined : "Close",
    });
}

async function forgeFlow(player, c, e, again) {
    if (e.full) {
        info(player, `${e.name} is fully forged (+${e.level}).`);
        return again();
    }
    const have = countDust(player, c.id);
    if (have < e.cost) {
        err(player, `Forging ${e.name} to +${e.next} takes ${e.cost} ${c.name} Dust - you have ${have}.`);
        return again();
    }
    const what = `${ENCH_NAME[e.enchant]} ${roman(e.next)}`;
    const body = `Forge §f${e.name}§r to §6+${e.next}§r (${what})?\n\nCost: §f${e.cost}§r ${c.color}${c.name} Dust§r (you have ${have}).`;
    if (!(await confirm(player, `${c.color}Class Forge`, body, "Forge", "Cancel"))) return again();
    const res = forgePiece(player, e.at, e.level);
    if (res.ok) {
        ok(player, `${res.name} forged to +${res.level}: ${what}. §7(-${res.cost} ${c.name} Dust)`);
        sound(player, "random.anvil_use");
    } else err(player, res.error);
    return again();
}
