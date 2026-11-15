// crates/keys.js - physical key items, the held-key re-check, and the "key" reward type.
//
// A key is the crate's key item (a tripwire hook unless the admin picked another) named
// "§6<Crate> Key", with two readable lore lines and one hidden LAST line "§8#key:<crate id>" - the
// same pattern as gen eggs (gens/eggs.js): lore survives stacking, chests and anvils, and a player
// cannot write lore in survival. A plain tripwire hook, or one renamed "Vote Key" on an anvil (a
// nameTag only), has no such line and is not a key.
import { ItemStack } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { registerRewardType } from "../core/rewards.js";
import { err, modal } from "../core/ui.js";
import { clamp, commas, parseCount } from "../core/util.js";
import { addVirtualKeys, DEFAULT_KEY_ITEM, getCrate, ID_RE, keyName, listCrates, plainName } from "./store.js";

export const KEY_TAG = "§8#key:";
export const MAX_GIVE = 1000;
// ItemStack.setLore (2.1.0): at most 20 lines of at most 50 characters. The id line is at most
// 7 + 24 = 31 characters (store.js ID_RE), the two readable lines are fixed and short.
const DESCRIPTION = ["§7Use it on its crate to open it.", "§7Sneak + use: open up to 10."];

/** The crate id a stack is a key of, or undefined when it is not a key. */
export function keyCrateOf(stack) {
    if (!stack) return undefined;
    let lore;
    try {
        lore = stack.getLore();
    } catch {
        return undefined; // a stack from a slot that just went away
    }
    const last = lore[lore.length - 1];
    if (typeof last !== "string" || !last.startsWith(KEY_TAG)) return undefined;
    const id = last.slice(KEY_TAG.length);
    return ID_RE.test(id) ? id : undefined;
}

function baseStack(crate) {
    try {
        return new ItemStack(crate.key?.item || DEFAULT_KEY_ITEM, 1);
    } catch (e) {
        // an item from an add-on that was removed: the key still works as a tripwire hook
        warnThrottled(`crates.keyitem.${crate.key?.item}`, e);
        return new ItemStack(DEFAULT_KEY_ITEM, 1);
    }
}

/** One key stack for `crate`, amount capped at the item's real stack size. */
export function makeKey(crate, amount = 1) {
    const stack = baseStack(crate);
    stack.amount = clamp(Math.floor(Number(amount)) || 1, 1, Math.max(1, stack.maxAmount));
    stack.nameTag = `§6${keyName(crate)}`;
    stack.setLore([...DESCRIPTION, KEY_TAG + crate.id]);
    return stack;
}

/** Put `count` keys in the player's inventory as full stacks; what does not fit drops at their feet. */
export function giveKeys(player, crate, count) {
    const container = player.getComponent("minecraft:inventory")?.container;
    let left = Math.max(0, Math.floor(Number(count) || 0));
    while (left > 0) {
        const stack = makeKey(crate, left);
        left -= stack.amount;
        const rest = container ? container.addItem(stack) : stack;
        if (rest) player.dimension.spawnItem(rest, player.location);
    }
}

/**
 * Take up to `max` keys of `crateId` from the slot the player was holding when they clicked.
 * The click arrives in a read-only before event and this runs a tick later, so everything is read
 * again here: a different selected slot, a different item or a different amount than the click saw
 * means the hand changed in between (a one-tick hotbar swap once duplicated gen eggs in this pack),
 * and nothing is taken. Returns how many keys were taken - 0 = refused.
 */
export function takeHeldKeys(player, crateId, slot, snap, max = 1) {
    if (player.selectedSlotIndex !== slot) return 0;
    const container = player.getComponent("minecraft:inventory")?.container;
    const stack = container?.getItem(slot);
    if (!stack || keyCrateOf(stack) !== crateId) return 0;
    if (snap && (stack.typeId !== snap.typeId || stack.amount !== snap.amount)) return 0;
    const n = Math.min(Math.max(1, Math.floor(max)), stack.amount);
    if (stack.amount > n) {
        const next = stack.clone();
        next.amount = stack.amount - n;
        container.setItem(slot, next);
    } else {
        container.setItem(slot, undefined);
    }
    return n;
}

/** Hand keys to a player: physical items, or a virtual count. */
export function grantKeys(player, crate, amount, virtual) {
    const n = clamp(Math.floor(Number(amount)) || 1, 1, MAX_GIVE);
    if (virtual) addVirtualKeys(player, crate.id, n);
    else giveKeys(player, crate, n);
    return n;
}

export function describeKeys(crate, amount, virtual) {
    return `§6${commas(amount)}x ${keyName(crate)}${virtual ? " §7(virtual)" : ""}`;
}

// --- the "key" reward: { type: "key", crate: "<id>", amount, virtual? } ------------------------------
// Quests, redeem codes, daily rewards (and crates themselves) hand keys out through giveReward().

async function pickKeyReward(player) {
    const crates = listCrates();
    if (!crates.length) {
        err(player, "Create a crate first (Admin > Rewards & Events > Crates).");
        return undefined;
    }
    const res = await modal(player, {
        title: "Add crate keys",
        fields: [
            { key: "crate", type: "dropdown", label: "Crate", options: crates.map((c) => plainName(c)) },
            { key: "amount", type: "text", label: `How many keys (1 - ${MAX_GIVE})`, value: "1" },
            { key: "virtual", type: "toggle", label: "Virtual keys (a count, no item)", value: false },
        ],
    });
    if (!res) return undefined;
    const crate = crates[res.crate];
    const amount = parseCount(res.amount);
    if (!crate || !Number.isFinite(amount) || amount < 1 || amount > MAX_GIVE) {
        err(player, `The amount must be a whole number from 1 to ${MAX_GIVE}.`);
        return undefined;
    }
    return { type: "key", crate: crate.id, amount, ...(res.virtual ? { virtual: true } : {}) };
}

registerRewardType("key", {
    label: "Crate key",
    give(player, r) {
        const crate = getCrate(r.crate);
        if (!crate) return false;
        grantKeys(player, crate, r.amount ?? 1, r.virtual === true);
        return true;
    },
    describe(r) {
        const crate = getCrate(r.crate);
        const n = Math.max(1, Math.floor(Number(r.amount) || 1));
        return crate ? describeKeys(crate, n, r.virtual === true) : `§8${n}x key of a deleted crate`;
    },
    pick: pickKeyReward,
});
