// market/box.js - the collection box: everything the market owes a player. Balances live in each
// player's own dynamic property, so nobody can be paid while offline; instead money and items are
// written here, in one world Store, and handed over when they are online (money automatically on
// join, items when they claim them).
//
// The rule everything below follows: the Store is changed and FLUSHED before anything is handed
// out, and an entry is removed before it is given. A crash in between can at worst lose one thing;
// it can never pay the same thing twice.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney, MAX_MONEY, withMoneyReason } from "../core/money.js";
import { info } from "../core/ui.js";
import { commas, roundMoney } from "../core/util.js";
import { now } from "./config.js";
import { build, inventoryOf } from "./items.js";

const store = new Store("market_box", () => ({ seq: 0, boxes: {} }));
const LOG_MAX = 8;

function boxFor(pid, name) {
    const all = store.data.boxes;
    const b = (all[pid] ??= { n: name ?? "?", money: 0, earned: 0, items: [], log: [] });
    if (name) b.n = name;
    return b;
}

function prune(pid) {
    const b = store.data.boxes[pid];
    if (b && !b.money && !b.items.length && !b.log.length) delete store.data.boxes[pid];
}

export function flushBox() {
    store.flush();
}

/** Read-only view of a player's box, or undefined when it is empty. */
export function peekBox(pid) {
    return store.data.boxes[pid];
}

export function allBoxes() {
    return Object.entries(store.data.boxes).map(([pid, b]) => ({ pid, ...b }));
}

export function onlinePlayer(pid) {
    return world.getAllPlayers().find((p) => p.id === pid);
}

// ---------------------------------------------------------------------------------------------
// Owing (in memory - the caller flushes once its whole change is made)
// ---------------------------------------------------------------------------------------------

// `earned` = counts towards the "earned" stat when paid (a sale does, a refund does not).
export function oweMoney(pid, name, amount, earned = true) {
    const n = roundMoney(Number(amount)); // cents allowed
    if (!Number.isFinite(n) || n <= 0) return;
    const b = boxFor(pid, name);
    b.money = Math.min(MAX_MONEY, roundMoney(b.money + n));
    if (earned) b.earned = Math.min(b.money, roundMoney((b.earned ?? 0) + n));
    store.save();
}

export function oweItem(pid, name, snapshot, note) {
    const b = boxFor(pid, name);
    store.data.seq = (store.data.seq ?? 0) + 1;
    const id = `c${store.data.seq.toString(36)}`;
    b.items.push({ id, item: snapshot, note: String(note ?? "").slice(0, 60), at: now() });
    store.save();
    return id;
}

// Tell a player something now, or keep it for their next join.
export function notify(pid, name, text) {
    const p = onlinePlayer(pid);
    if (p) {
        info(p, text);
        return;
    }
    const b = boxFor(pid, name);
    b.log.push(text);
    if (b.log.length > LOG_MAX) b.log.splice(0, b.log.length - LOG_MAX);
    store.save();
}

// ---------------------------------------------------------------------------------------------
// Paying out
// ---------------------------------------------------------------------------------------------

/** Move the box's money onto an online player's balance. Returns the amount paid. */
export function creditBoxMoney(player) {
    const b = store.data.boxes[player.id];
    if (!b || !(b.money > 0)) return 0;
    const total = b.money;
    const earned = Math.min(b.earned ?? 0, total);
    b.money = 0;
    b.earned = 0;
    prune(player.id);
    store.flush(); // zeroed on disk before the balance goes up
    withMoneyReason("market payout", () => {
        if (earned > 0) addMoney(player, earned, true);
        if (total - earned > 0) addMoney(player, total - earned, false);
    });
    return total;
}

// If they are online, whatever money they are owed goes straight onto their balance.
export function settle(pid) {
    const p = onlinePlayer(pid);
    return p ? creditBoxMoney(p) : 0;
}

function addToInventory(player, stack) {
    const inv = inventoryOf(player);
    if (!inv) return stack;
    try {
        return inv.addItem(stack);
    } catch (e) {
        warnThrottled("market.addItem", e);
        return stack;
    }
}

/**
 * Hand a snapshot to an online player. Whatever does not fit goes to their collection box - never
 * onto the ground, where anyone could pick it up. Returns "inventory" or "box".
 */
export function giveOrBox(player, snapshot, note) {
    const stack = build(snapshot);
    const left = stack ? addToInventory(player, stack) : undefined;
    if (stack && !left) return "inventory";
    oweItem(player.id, player.name, stack ? { ...snapshot, amount: left.amount } : snapshot, note);
    store.flush();
    return "box";
}

// ---------------------------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------------------------

export function claimItem(player, entryId) {
    const b = store.data.boxes[player.id];
    const i = b ? b.items.findIndex((e) => e.id === entryId) : -1;
    if (i < 0) return { ok: false, error: "That item is no longer in your collection box." };
    const entry = b.items[i];
    const stack = build(entry.item);
    if (!stack) return { ok: false, error: "That item cannot be made any more (its add-on may be gone). Ask an admin." };
    const inv = inventoryOf(player);
    if (!inv || inv.emptySlotsCount === 0) {
        if (inv?.find(stack) === undefined) return { ok: false, error: "Your inventory is full." };
    }
    const wanted = entry.item.amount;
    b.items.splice(i, 1); // out of the box BEFORE it is given
    const left = addToInventory(player, stack);
    if (left) b.items.splice(i, 0, { ...entry, item: { ...entry.item, amount: left.amount } });
    prune(player.id);
    store.flush();
    const given = wanted - (left?.amount ?? 0);
    return given > 0 ? { ok: true, given, left: left?.amount ?? 0 } : { ok: false, error: "Your inventory is full." };
}

/** Money plus as many items as fit. { money, items, left } */
export function claimAll(player) {
    const money = creditBoxMoney(player);
    let items = 0;
    const ids = (store.data.boxes[player.id]?.items ?? []).map((e) => e.id);
    for (const id of ids) {
        const r = claimItem(player, id);
        if (r.ok) items++;
        if (!r.ok || r.left) break;
    }
    return { money, items, left: store.data.boxes[player.id]?.items.length ?? 0 };
}

// First spawn after joining: pay what they were owed, then tell them what happened while away.
export function onJoin(player) {
    const b = store.data.boxes[player.id];
    if (!b) return;
    const log = b.log.splice(0);
    const paid = creditBoxMoney(player);
    if (log.length) {
        info(player, "§6While you were away:");
        for (const line of log) player.sendMessage(` §8- §7${line}`);
    }
    if (paid > 0) info(player, `§a${fmtMoney(paid)}§7 from the market was added to your balance.`);
    const left = store.data.boxes[player.id];
    if (left?.items.length) {
        info(player, `§f${commas(left.items.length)}§7 item(s) are waiting in your collection box: §f/ah collect`);
    }
    prune(player.id);
    store.flush();
}

export function boxSummary(pid) {
    const b = store.data.boxes[pid];
    return { money: b?.money ?? 0, items: b?.items.length ?? 0 };
}

/** /reset (market/reset.js): the whole collection box - unclaimed items, money and notes. */
export function clearBox(pid) {
    if (!store.data.boxes[pid]) return false;
    delete store.data.boxes[pid];
    store.flush();
    return true;
}
