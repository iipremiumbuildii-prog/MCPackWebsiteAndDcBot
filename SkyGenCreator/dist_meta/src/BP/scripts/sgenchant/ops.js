// sgenchant/ops.js - what /sgenchant and the SG Enchant menu do to the held item. Each returns
// { ok, msg } so the command can reply / fail and the menu can show the same words.
import { prettyId } from "../core/util.js";
import { effectText, ENCHANTS, findEnchant, cleanLevel, levelText, LORE_ONLY, MAX_LEVEL } from "./data.js";
import { forgetActive } from "./active.js";
import { applyEnchant, canHoldSg, clearEnchants, dullReason, listEnchants, removeEnchant } from "./item.js";

/** { inv, slot, stack } of the main hand (stack undefined when the hand is empty). */
export function heldSlot(player) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    const slot = player.selectedSlotIndex;
    return { inv, slot, stack: inv?.getItem(slot) };
}

const NOTHING = "Hold the item you want to change in your main hand.";

function writeBack(player, held, stack) {
    // Same synchronous step as the read: nothing can have changed the slot in between.
    held.inv.setItem(held.slot, stack);
    forgetActive(player);
}

export function enchantHeld(player, enchText, level) {
    const e = findEnchant(enchText);
    if (!e) return { ok: false, msg: `Unknown enchantment "${enchText ?? ""}". Try /sgenchant list or /sgenchant help.` };
    const n = cleanLevel(level);
    if (n === undefined) return { ok: false, msg: `The level must be a whole number from 1 to ${MAX_LEVEL}.` };
    const held = heldSlot(player);
    if (!held.stack) return { ok: false, msg: NOTHING };
    const stack = held.stack;
    if (!canHoldSg(stack)) return { ok: false, msg: `That ${prettyId(stack.typeId)} stacks and its lore is full (20 lines): there is nowhere to keep an SG enchant.` };
    const mode = applyEnchant(stack, e.id, n);
    writeBack(player, held, stack);
    const what = `${e.name} ${levelText(n)} is on your ${prettyId(stack.typeId)}`;
    if (mode === "real") return { ok: true, mode, msg: `${what} (a real enchantment).` };
    // The glint is checked on the slot as written, so the words match what the player sees.
    const dull = dullReason(held.inv.getItem(held.slot));
    return { ok: true, mode, dull, msg: `${what} (SG enchant: ${effectText(e.id)}).${dull ? ` This item can't shine (${dull}).` : ""}` };
}

export function removeHeld(player, enchText) {
    const e = findEnchant(enchText);
    if (!e) return { ok: false, msg: `Unknown enchantment "${enchText ?? ""}". Usage: /sgenchant remove <enchantment>` };
    const held = heldSlot(player);
    if (!held.stack) return { ok: false, msg: NOTHING };
    const stack = held.stack;
    if (!removeEnchant(stack, e.id)) return { ok: false, msg: `Your ${prettyId(stack.typeId)} has no ${e.name}.` };
    writeBack(player, held, stack);
    return { ok: true, msg: `${e.name} removed from your ${prettyId(stack.typeId)}.` };
}

export function clearHeld(player) {
    const held = heldSlot(player);
    if (!held.stack) return { ok: false, msg: NOTHING };
    const stack = held.stack;
    const n = clearEnchants(stack);
    writeBack(player, held, stack);
    return { ok: true, msg: n ? `Removed ${n} enchantment${n === 1 ? "" : "s"} from your ${prettyId(stack.typeId)}.` : `Your ${prettyId(stack.typeId)} had no enchantments.` };
}

/** Text lines describing the held item's enchantments. */
export function listHeld(player) {
    const held = heldSlot(player);
    if (!held.stack) return { ok: false, msg: NOTHING };
    const list = listEnchants(held.stack).filter((e) => e.kind !== "glint");
    if (!list.length) return { ok: true, list, msg: `Your ${prettyId(held.stack.typeId)} has no enchantments.` };
    const lines = list.map((e) => `§f${e.name} ${levelText(e.level)} §7${e.kind === "sg" ? "(SG)" : "(real)"}`);
    return { ok: true, list, msg: `Enchantments on your ${prettyId(held.stack.typeId)}:\n${lines.join("\n")}` };
}

/** The help text: syntax and what each enchantment does at SG levels. */
export function helpText() {
    return [
        "§f/sgenchant <enchantment> <level>§7 - level 1-32767 on the held item",
        "§f/sgenchant remove <enchantment>§7, §f/sgenchant clear§7, §f/sgenchant list§7, §f/sgenchant menu",
        "§7Up to the normal max (and when the item takes it) it is a real enchantment. Anything above is an SG enchant: it shows in the lore and the pack makes it work while the item is in your hand, off-hand or armour slots.",
        ...ENCHANTS.map((e) => `§f${e.name}§7: ${effectText(e.id)}`),
        LORE_ONLY.length ? `§7Lore only: ${LORE_ONLY.map((id) => findEnchant(id).name).join(", ")}.` : "§7Every enchantment above does something at SG levels.",
    ].join("\n");
}
