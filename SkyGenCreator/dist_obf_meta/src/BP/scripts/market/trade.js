// market/trade.js - safe two-player trade. Nothing is escrowed: each offer is a list of slot
// numbers plus an exact snapshot of what those slots held when it was made (and an amount of money).
// The swap happens in ONE synchronous step once both have confirmed the same version of the deal:
// every slot is re-read and must still hold exactly its snapshot, the money must still be there and
// both sides must have room - otherwise the trade is cancelled with nothing moved. Real ItemStacks
// move (not rebuilt snapshots), so durability and every other detail travel with the item.
//
// Sessions live in memory on purpose: nothing has moved until the swap, so a restart or a player
// leaving can only ever cancel a trade, never lose or double anything.
import { warnThrottled } from "../core/events.js";
import { addMoney, canAfford, fmtMoney, getMoney, roundMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { info, ok } from "../core/ui.js";
import { bumpStat, flushAh } from "./ah.js";
import { flushBox, onlinePlayer, oweItem } from "./box.js";
import { mcfg, now } from "./config.js";
import { creativeBlocked, enchantText, inventoryOf, itemLabel, sameItem, snap, tradeUnsafeReason } from "./items.js";

const requests = new Map(); // "fromId>toId" -> { from, fromName, to, toName, expires }
const sessions = new Map(); // player id -> session (both players map to the same object)
const lastRequest = new Map(); // player id -> when they last sent a request
let nextSession = 1;

const fail = (error) => ({ ok: false, error });
const key = (from, to) => `${from}>${to}`;
// Balance changes are labelled for the audit log (server/audit.js).
const labelled = (fn) => withMoneyReason("trade", fn);

function tell(pid, text, good = false) {
    const p = onlinePlayer(pid);
    if (!p) return;
    if (good) ok(p, text);
    else info(p, text);
}

function newSide(pid, name) {
    return { pid, name, slots: [], money: 0, ready: false };
}

export function sessionOf(pid) {
    return sessions.get(pid);
}

// [my side, their side]
export function sidesOf(s, pid) {
    return s.a.pid === pid ? [s.a, s.b] : [s.b, s.a];
}

export function incomingRequests(pid) {
    const t = now();
    return [...requests.values()].filter((r) => r.to === pid && r.expires > t);
}

export function offerText(side) {
    const lines = side.slots.map(({ snap: s }) => {
        const ench = enchantText(s);
        return `§f${itemLabel(s)}${ench ? ` §d(${ench})` : ""}${s.damage ? " §c(used)" : ""}`;
    });
    if (side.money > 0) lines.push(`§a${fmtMoney(side.money)}`);
    return lines.length ? lines.join("\n") : "§8nothing yet";
}

// ---------------------------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------------------------

export function requestTrade(from, to) {
    const c = mcfg();
    if (!c.tradeEnabled) return fail("Trading is turned off on this server.");
    if (!to || !to.isValid) return fail("That player is not online.");
    if (from.id === to.id) return fail("You cannot trade with yourself.");
    if (creativeBlocked(from)) return fail("Switch to survival to trade.");
    if (sessions.has(from.id)) return fail("You are already trading. Finish or cancel that trade first (/trade).");
    if (sessions.has(to.id)) return fail(`${to.name} is already trading with someone.`);
    // They asked us first: sending one back is the same as accepting theirs.
    const theirs = requests.get(key(to.id, from.id));
    if (theirs && theirs.expires > now()) return acceptTrade(from, to.id);
    const last = lastRequest.get(from.id);
    const cd = Math.max(0, Number(c.tradeCooldown) || 0) * 1000;
    if (last !== undefined && now() - last < cd) {
        return fail(`Wait ${Math.ceil((cd - (now() - last)) / 1000)}s before sending another trade request.`);
    }
    lastRequest.set(from.id, now());
    const req = { from: from.id, fromName: from.name, to: to.id, toName: to.name, expires: now() + Math.max(10, Number(c.tradeRequestSeconds) || 60) * 1000 };
    requests.set(key(from.id, to.id), req);
    return { ok: true, request: req };
}

export function acceptTrade(player, fromId) {
    const k = key(fromId, player.id);
    const r = requests.get(k);
    requests.delete(k);
    if (!r || r.expires <= now()) return fail("That trade request has expired.");
    if (!mcfg().tradeEnabled) return fail("Trading is turned off on this server.");
    if (creativeBlocked(player)) return fail("Switch to survival to trade.");
    if (!onlinePlayer(fromId)) return fail(`${r.fromName} is no longer online.`);
    if (sessions.has(player.id) || sessions.has(fromId)) return fail("One of you is already trading.");
    for (const [rk, req] of requests) {
        if ([req.from, req.to].some((id) => id === fromId || id === player.id)) requests.delete(rk);
    }
    const s = { id: nextSession++, a: newSide(fromId, r.fromName), b: newSide(player.id, player.name), version: 1, touched: now() };
    sessions.set(fromId, s);
    sessions.set(player.id, s);
    return { ok: true, session: s, accepted: true };
}

export function declineTrade(player, fromId) {
    const r = requests.get(key(fromId, player.id));
    if (!r) return fail("That trade request is gone.");
    requests.delete(key(fromId, player.id));
    tell(fromId, `${player.name} declined your trade request.`);
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// The deal
// ---------------------------------------------------------------------------------------------

export function setOffer(player, slotList, money) {
    const s = sessions.get(player.id);
    if (!s) return fail("You are not trading with anyone.");
    const [me, them] = sidesOf(s, player.id);
    const inv = inventoryOf(player);
    if (!inv) return fail("Your inventory could not be read.");
    const slots = [];
    for (const slot of [...new Set(slotList)].sort((a, b) => a - b)) {
        if (!Number.isInteger(slot) || slot < 0 || slot >= inv.size) return fail("That is not an inventory slot.");
        const stack = inv.getItem(slot);
        if (!stack) return fail(`Slot ${slot + 1} is empty now.`);
        const bad = tradeUnsafeReason(stack);
        if (bad) return fail(bad);
        slots.push({ slot, snap: snap(stack) });
    }
    const m = roundMoney(Number(money) || 0); // cents allowed
    if (!Number.isFinite(m) || m < 0) return fail("Enter an amount of money of 0 or more.");
    if (m > 0 && !canAfford(player, m)) return fail(`You only have ${fmtMoney(getMoney(player))}.`);
    me.slots = slots;
    me.money = m;
    // Any change un-confirms BOTH sides and bumps the version, so a confirm tapped on an older
    // screen can never agree to a deal its player did not see.
    s.a.ready = false;
    s.b.ready = false;
    s.version++;
    s.touched = now();
    tell(them.pid, `§f${me.name}§7 changed their offer - look again before confirming (§f/trade§7).`);
    return { ok: true };
}

export function confirmTrade(player, version) {
    const s = sessions.get(player.id);
    if (!s) return fail("You are not trading with anyone.");
    if (version !== s.version) return fail("The trade changed since you looked at it. Check it again, then confirm.");
    const [me, them] = sidesOf(s, player.id);
    if (!me.slots.length && !me.money && !them.slots.length && !them.money) return fail("Nobody has offered anything yet.");
    me.ready = true;
    s.touched = now();
    if (!them.ready) {
        tell(them.pid, `§f${me.name}§7 confirmed the trade. Open §f/trade§7 to check it and confirm.`);
        return { ok: true, done: false };
    }
    return executeTrade(s);
}

function checkSide(player, side) {
    const inv = inventoryOf(player);
    if (!inv) return `${side.name}'s inventory could not be read.`;
    if (creativeBlocked(player)) return `${side.name} is in creative mode.`;
    for (const { slot, snap: want } of side.slots) {
        const cur = inv.getItem(slot);
        if (!cur || !sameItem(snap(cur), want) || tradeUnsafeReason(cur)) {
            return `${side.name}'s offer changed (slot ${slot + 1} no longer holds ${itemLabel(want)}§r).`;
        }
    }
    if (side.money > 0 && !canAfford(player, side.money)) return `${side.name} no longer has ${fmtMoney(side.money)}.`;
    return undefined;
}

// Room is counted in whole empty slots (after this side's own offered slots are emptied), so every
// incoming stack is guaranteed a place and nothing can spill.
function roomProblem(player, own, incoming) {
    const inv = inventoryOf(player);
    const free = (inv?.emptySlotsCount ?? 0) + own.slots.length;
    if (free >= incoming.slots.length) return undefined;
    return `${own.name} needs ${incoming.slots.length - free} more free inventory slot(s).`;
}

function takeSlot(inv, slot) {
    const stack = inv.getItem(slot);
    inv.setItem(slot, undefined);
    return stack;
}

function put(player, stack, fromName) {
    const inv = inventoryOf(player);
    let left = stack;
    try {
        left = inv ? inv.addItem(stack) : stack;
    } catch (e) {
        warnThrottled("market.trade.addItem", e);
        left = stack;
    }
    // Cannot happen after roomProblem(); if it ever does, the box keeps it rather than the ground.
    if (left) {
        oweItem(player.id, player.name, snap(left), `Trade with ${fromName}`);
        flushBox();
    }
}

export function executeTrade(s) {
    const pa = onlinePlayer(s.a.pid);
    const pb = onlinePlayer(s.b.pid);
    if (!pa || !pb) {
        endSession(s, "The other player left - the trade was cancelled. Nothing moved.");
        return fail("The other player left.");
    }
    const problem = checkSide(pa, s.a) ?? checkSide(pb, s.b) ?? roomProblem(pa, s.a, s.b) ?? roomProblem(pb, s.b, s.a);
    if (problem) {
        endSession(s, `§c${problem} The trade was cancelled and nothing moved.`);
        return fail(problem);
    }

    // Everything checked in this same tick - swap. No awaits, no early returns past this point
    // except the (impossible after canAfford) money refusals, which happen before any item moves.
    if (s.a.money > 0 && !labelled(() => takeMoney(pa, s.a.money))) {
        endSession(s, "§cThe trade was cancelled and nothing moved.");
        return fail("Money check failed.");
    }
    if (s.b.money > 0 && !labelled(() => takeMoney(pb, s.b.money))) {
        if (s.a.money > 0) labelled(() => addMoney(pa, s.a.money, false));
        endSession(s, "§cThe trade was cancelled and nothing moved.");
        return fail("Money check failed.");
    }
    const invA = inventoryOf(pa);
    const invB = inventoryOf(pb);
    const fromA = s.a.slots.map(({ slot }) => takeSlot(invA, slot)).filter(Boolean);
    const fromB = s.b.slots.map(({ slot }) => takeSlot(invB, slot)).filter(Boolean);
    for (const stack of fromB) put(pa, stack, s.b.name);
    for (const stack of fromA) put(pb, stack, s.a.name);
    if (s.b.money > 0) labelled(() => addMoney(pa, s.b.money, false));
    if (s.a.money > 0) labelled(() => addMoney(pb, s.a.money, false));

    endSession(s);
    bumpStat("trades");
    flushAh();
    tell(pa.id, `Trade with ${pb.name} complete.`, true);
    tell(pb.id, `Trade with ${pa.name} complete.`, true);
    return { ok: true, done: true };
}

function endSession(s, message) {
    if (sessions.get(s.a.pid) === s) sessions.delete(s.a.pid);
    if (sessions.get(s.b.pid) === s) sessions.delete(s.b.pid);
    if (message) {
        tell(s.a.pid, message);
        tell(s.b.pid, message);
    }
}

export function cancelTrade(player) {
    const s = sessions.get(player.id);
    if (!s) return fail("You are not trading with anyone.");
    endSession(s, `§c${player.name} cancelled the trade. Nothing moved.`);
    return { ok: true };
}

// A player leaving drops their requests and cancels their trade. /reset (market/reset.js) does the
// same with why = "was reset".
export function onTradeLeave(pid, name, why = "left") {
    for (const [k, r] of requests) if (r.from === pid || r.to === pid) requests.delete(k);
    lastRequest.delete(pid);
    const s = sessions.get(pid);
    if (s) endSession(s, `§c${name ?? "The other player"} ${why} - the trade was cancelled. Nothing moved.`);
}

export function sweepTrades() {
    const t = now();
    for (const [k, r] of requests) {
        if (r.expires > t) continue;
        requests.delete(k);
        tell(r.from, `Your trade request to ${r.toName} expired.`);
    }
    const idle = Math.max(1, Number(mcfg().tradeIdleMinutes) || 5) * 60000;
    for (const s of new Set(sessions.values())) {
        if (t - s.touched >= idle) endSession(s, "The trade timed out. Nothing moved.");
    }
}
