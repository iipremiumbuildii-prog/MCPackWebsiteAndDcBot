// discord/give.js - handing things to an ONLINE player: items (what does not fit is dropped at their
// feet as a kept drop - world/vanish_items.js - so it never vanishes), money (core/money.js) and chat
// ranks (social/chatranks.js). deliver.js decides when; packages.js uses these for bundles.
import { ItemStack, ItemTypes, PlayerPermissionLevel } from "@minecraft/server";
import { keepItems } from "../anticheat/items_permit.js";
import { addMoney, fmtMoney, withMoneyReason } from "../core/money.js";
import { commas, prettyId } from "../core/util.js";
import { makeKey } from "../crates/keys.js";
import { giveChatRank, rankDisplay } from "../social/chatranks.js";
import { spawnKeptItem } from "../world/vanish_items.js";
import { plain } from "./protocol.js";

/** Can this item id be made into a stack at all? */
export function itemExists(id) {
    try {
        return !!ItemTypes.get(id);
    } catch {
        return false;
    }
}

/** Into the inventory; the rest dropped at the player's feet (kept). Returns how many were dropped. */
export function giveStackKept(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const rest = container ? container.addItem(stack) : stack;
    if (!rest) return 0;
    spawnKeptItem(player.dimension, rest, player.location);
    return rest.amount;
}

/**
 * `amount` real keys of a crate (crates/keys.js makeKey: its key item, name and lore), as full stacks;
 * what does not fit is dropped at the player's feet, kept. Returns how many keys were dropped.
 */
export function giveKeysKept(player, crate, amount) {
    let left = Math.max(0, Math.floor(Number(amount) || 0));
    let dropped = 0;
    while (left > 0) {
        const stack = makeKey(crate, left);
        left -= stack.amount;
        dropped += giveStackKept(player, stack);
    }
    return dropped;
}

/** give.item to an online player -> { ok, what, dropped } or { ok: false, detail }. */
export function giveItemTo(player, { item, amount, name, lore }) {
    if (!itemExists(item)) return { ok: false, detail: `"${item}" is not an item in this game` };
    let max;
    try {
        max = Math.max(1, new ItemStack(item, 1).maxAmount);
    } catch (e) {
        return { ok: false, detail: `"${item}" cannot be given: ${e?.message ?? e}` };
    }
    keepItems(player, [item]); // given by staff: the anti-cheat's Illegal Items never takes it back
    let left = amount;
    let dropped = 0;
    while (left > 0) {
        const stack = new ItemStack(item, Math.min(max, left));
        left -= stack.amount;
        if (name) stack.nameTag = name;
        if (lore?.length) {
            try {
                stack.setLore(lore);
            } catch {
                // the protocol already holds lore to 20 lines of 50 characters
            }
        }
        dropped += giveStackKept(player, stack);
    }
    return { ok: true, what: `${commas(amount)}x ${name ? plain(name) : prettyId(item)}`, dropped };
}

/** give.money to an online player. Not counted as "earned" (it was not earned in game). */
export function giveMoneyTo(player, amount) {
    withMoneyReason("discord", () => addMoney(player, amount, false));
    return { ok: true, what: fmtMoney(amount) };
}

// social/chatranks.js lets an ADMIN give ranks, and logs who did it. A command from Discord has passed
// the bridge's checks (only the link pack can send one, and the bot only lets its staff send this),
// so it acts as this admin, named after the Discord staff member who sent it.
function discordActor(by) {
    return {
        id: "discord",
        name: `Discord (${plain(by) || "staff"})`,
        playerPermissionLevel: PlayerPermissionLevel.Operator,
        hasTag: () => true,
    };
}

/** give.rank to an online player. Already holding it counts as done. */
export function giveRankTo(player, rankText, by) {
    const res = giveChatRank(player, rankText, /** @type {any} */ (discordActor(by)));
    if (res.ok) return { ok: true, what: `the ${plain(rankDisplay(res.rank))} rank` };
    if (/already has/.test(res.error ?? "")) return { ok: true, what: `the ${plain(rankText)} rank (already had it)` };
    return { ok: false, detail: plain(res.error ?? "the rank could not be given") };
}
