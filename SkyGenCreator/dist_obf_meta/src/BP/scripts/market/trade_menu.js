// market/trade_menu.js - the trade screens: requests, the trade window both players look at, and
// the offer editor (a toggle per inventory stack plus money). Every button calls one trade.js step.
import { world } from "@minecraft/server";
import { fmtMoney, getMoney } from "../core/money.js";
import { err, flow, info, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { onlinePlayer } from "./box.js";
import { inventoryOf, itemLabel, snap, tradeUnsafeReason } from "./items.js";
import {
    acceptTrade,
    cancelTrade,
    confirmTrade,
    declineTrade,
    incomingRequests,
    offerText,
    requestTrade,
    sessionOf,
    setOffer,
    sidesOf,
} from "./trade.js";

export function openTradeMenu(player, back) {
    if (sessionOf(player.id)) return openTradeWindow(player, back);
    const again = () => openTradeMenu(player, back);
    const incoming = incomingRequests(player.id);
    return menu(player, {
        title: "§lTrade",
        body:
            "§7Swap items and money safely. Both players see both offers and both confirm; at the moment of the swap " +
            "everything is checked again, and if anything changed nothing moves.",
        buttons: [
            { text: "§aSend a trade request", run: () => sendFlow(player, again) },
            ...incoming.map((r) => ({ text: `§fAccept ${r.fromName}\n§8wants to trade with you`, run: () => acceptFlow(player, r.from, back) })),
        ],
        back,
    });
}

async function sendFlow(player, again) {
    const others = world.getAllPlayers().filter((p) => p.id !== player.id);
    if (!others.length) {
        err(player, "Nobody else is online.");
        return again();
    }
    const res = await modal(player, {
        title: "Trade with",
        fields: [{ key: "who", type: "dropdown", label: "Player", options: others.map((p) => p.name) }],
    });
    if (!res) return again();
    return sendRequest(player, others[res.who]);
}

// Shared by the menu and /trade <player>.
export function sendRequest(player, target) {
    const r = requestTrade(player, target);
    if (!r.ok) return err(player, r.error);
    if (r.accepted) return startWindows(r.session);
    ok(player, `Trade request sent to ${target.name}.`);
    info(target, `§f${player.name}§7 wants to trade with you - §f/trade ${player.name}§7 to accept.`);
    flow(target, (t) => promptRequest(t, player.id, player.name));
}

// Closing this prompt leaves the request open (it expires on its own); only Decline declines.
async function promptRequest(target, fromId, fromName) {
    const choice = await menu(target, {
        title: "Trade request",
        body: `§f${fromName}§r wants to trade with you.`,
        buttons: [
            { text: "§aAccept", run: () => acceptFlow(target, fromId) },
            { text: "§cDecline", run: () => void declineTrade(target, fromId) },
        ],
    });
    return choice;
}

function acceptFlow(player, fromId, back) {
    const r = acceptTrade(player, fromId);
    if (!r.ok) {
        err(player, r.error);
        return back?.();
    }
    return startWindows(r.session);
}

function startWindows(s) {
    for (const side of [s.a, s.b]) {
        const p = onlinePlayer(side.pid);
        if (!p) continue;
        const other = side === s.a ? s.b : s.a;
        ok(p, `Trading with ${other.name}. Add your items and money, then confirm.`);
        flow(p, (pl) => openTradeWindow(pl));
    }
}

const readyText = (side) => (side.ready ? "§aconfirmed" : "§7not confirmed");

export function openTradeWindow(player, back) {
    const s = sessionOf(player.id);
    if (!s) {
        info(player, "You are not trading with anyone.");
        return back?.();
    }
    const [me, them] = sidesOf(s, player.id);
    const version = s.version;
    const again = () => openTradeWindow(player, back);
    return menu(player, {
        title: `§lTrade with ${them.name}`,
        body:
            `§6You give:\n${offerText(me)}\n\n§6${them.name} gives:\n${offerText(them)}\n\n` +
            `§7You: ${readyText(me)}§7   ${them.name}: ${readyText(them)}\n\n` +
            "§8When both confirm, every item and the money are checked again. If anything changed, the trade is cancelled and nothing moves.",
        buttons: [
            { text: "Edit my offer", run: () => editOffer(player, again) },
            me.ready
                ? { text: "§7Waiting for them\n§8tap to refresh", run: again }
                : { text: "§aConfirm trade", run: () => confirmFlow(player, version) },
            { text: "§cCancel trade", run: () => cancelFlow(player) },
        ],
        back,
    });
}

async function editOffer(player, again) {
    const s = sessionOf(player.id);
    if (!s) return undefined;
    const [me] = sidesOf(s, player.id);
    const inv = inventoryOf(player);
    if (!inv) return again();
    const choices = [];
    for (let i = 0; i < inv.size; i++) {
        const stack = inv.getItem(i);
        if (stack && !tradeUnsafeReason(stack)) choices.push({ slot: i, label: itemLabel(snap(stack)) });
    }
    const offered = new Set(me.slots.map((x) => x.slot));
    const res = await modal(player, {
        title: "Your offer",
        fields: [
            ...choices.map((c, i) => ({ key: `s${i}`, type: "toggle", label: `§f${c.label} §8(slot ${c.slot + 1})`, value: offered.has(c.slot) })),
            { key: "money", type: "text", label: `Money to add (you have ${fmtMoney(getMoney(player))})`, value: String(me.money || 0) },
        ],
        submit: "Save offer",
    });
    if (!res) return again();
    const slots = choices.filter((c, i) => res[`s${i}`]).map((c) => c.slot);
    const money = res.money === "" ? 0 : parseAmount(res.money);
    if (!Number.isFinite(money) || money < 0) {
        err(player, `"${res.money}" is not an amount.`);
        return again();
    }
    const r = setOffer(player, slots, money);
    if (!r.ok) err(player, r.error);
    return again();
}

function confirmFlow(player, version) {
    const r = confirmTrade(player, version);
    if (!r.ok) return err(player, r.error);
    if (!r.done) info(player, "Confirmed. Waiting for the other player to confirm.");
    return undefined;
}

function cancelFlow(player) {
    const r = cancelTrade(player);
    if (!r.ok) err(player, r.error);
}
