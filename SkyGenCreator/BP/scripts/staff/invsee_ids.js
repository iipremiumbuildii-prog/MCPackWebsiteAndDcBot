// staff/invsee_ids.js - the ids of the chest-style inventory viewer (staff/invsee_chest.js): its
// invisible entity and the pack items it draws the filler, labels and buttons with. A leaf on
// purpose (imports nothing): the anti-cheat's item scan and world/protect.js read it without
// pulling the viewer (and its staff/ imports) in.
//
// None of these is echest's sg:locked_slot: echest/click.js polls every player's cursor for that
// one and treats it as a click to buy an ender chest slot.
export const VIEW_TYPE = "sg:invsee_view";
export const VIEW_TAG = "sginv"; // on every viewer entity, so a sweep can find leftovers by tag too
// A dynamic property on the viewer's copy of a non-stackable item (staff/invsee_marks.js): tells the
// copy apart from a look-alike the admin swaps in. Never left on a real item.
export const MARK = "sg:invsee_copy";

export const UI_ITEMS = Object.freeze({
    filler: "sg:invsee_filler", // an unused cell
    info: "sg:invsee_info", // whose inventory, which page
    helmet: "sg:invsee_helmet", // an empty armour / offhand slot: the game's own outline
    chestplate: "sg:invsee_chestplate",
    leggings: "sg:invsee_leggings",
    boots: "sg:invsee_boots",
    offhand: "sg:invsee_offhand",
    locked: "sg:invsee_locked", // an ender chest slot the player has not bought (read-only)
    prev: "sg:invsee_prev",
    next: "sg:invsee_next",
    ender: "sg:invsee_ender",
    inventory: "sg:invsee_inv", // from the ender chest back to the inventory
    close: "sg:invsee_close",
});
export const UI_ITEM_IDS = Object.freeze(Object.values(UI_ITEMS));
const UI_SET = new Set(UI_ITEM_IDS);

/** Is this (an id or a stack) one of the viewer's own items, which never belong anywhere but the viewer? */
export function isInvseeItem(idOrStack) {
    const id = typeof idOrStack === "string" ? idOrStack : idOrStack?.typeId;
    return UI_SET.has(id);
}
