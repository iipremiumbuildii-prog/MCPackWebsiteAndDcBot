// market/ah_menu.js - the auction house screens: main menu, browse (sort / category / search /
// pages), a listing's detail screen with buy / bid / cancel, and the collection box. Every button
// that changes something calls one ah.js / box.js function, which re-checks everything itself.
import { fmtMoney, getMoney } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { commas, parseAmount, roundMoney } from "../core/util.js";
import {
    adminRemove,
    buyNow,
    buyNowPrice,
    cancelListing,
    commissionOf,
    getListing,
    isAuction,
    listingsOf,
    minNextBid,
    placeBid,
    priceText,
    query,
    SORTS,
    timeText,
} from "./ah.js";
import { boxSummary, claimAll, claimItem, creditBoxMoney, peekBox } from "./box.js";
import { listingLimit, mcfg } from "./config.js";
import { CATEGORIES, categoryName, detailLines, itemLabel } from "./items.js";

// Set by index.js so the main menu can offer the admin screen without an import cycle.
let adminOpener;
export function setAdminOpener(fn) {
    adminOpener = fn;
}

// Set by ah_sell.js for the same reason.
let sellOpener;
let mineOpener;
export function setSellOpeners(sell, mine) {
    sellOpener = sell;
    mineOpener = mine;
}

export const DEFAULT_VIEW = Object.freeze({ sort: "newest", cat: "all", search: "", page: 0 });

export function openAuctionHouse(player, back) {
    const again = () => openAuctionHouse(player, back);
    const c = mcfg();
    const box = boxSummary(player.id);
    const mine = listingsOf(player.id).length;
    const boxText = box.items || box.money ? `§f${commas(box.items)}§7 item(s), §a${fmtMoney(box.money)}` : "§8empty";
    return menu(player, {
        title: "§lAuction House",
        body:
            `${c.ahEnabled ? "" : "§cThe auction house is closed for new listings.\n"}` +
            `§7Balance: §a${fmtMoney(getMoney(player))}\n§7Your listings: §f${mine}/${listingLimit(player)}\n§7Collection box: ${boxText}`,
        buttons: [
            { text: "Browse listings", icon: "textures/ui/magnifyingGlass", run: () => openBrowse(player, DEFAULT_VIEW, again) },
            { text: "Sell item in hand", icon: "textures/items/gold_ingot", run: () => sellOpener?.(player, again) },
            { text: `My listings (${mine})`, icon: "textures/ui/book_edit_default", run: () => mineOpener?.(player, again) },
            { text: `Collection box${box.items || box.money ? " §a(!)" : ""}`, icon: "textures/blocks/chest_front", run: () => openBox(player, again) },
            isAdmin(player) && adminOpener && { text: "§cMarket admin", icon: "textures/ui/op", run: () => adminOpener(player, again) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Browse
// ---------------------------------------------------------------------------------------------

function listingButton(l, player) {
    const own = l.seller === player.id ? "§e(yours) " : "";
    return { text: `§f${itemLabel(l.item)}\n§r${own}${priceText(l)} §8${l.sellerName} ${timeText(l)}` };
}

export function openBrowse(player, view, back, admin = false) {
    const res = query(view);
    const again = (patch) => openBrowse(player, { ...view, ...patch }, back, admin);
    const sortIdx = SORTS.findIndex((s) => s.id === view.sort);
    const nextSort = SORTS[(sortIdx + 1) % SORTS.length];
    const search = view.search ? ` §7Search: §f"${view.search}"` : "";
    return menu(player, {
        title: admin ? "§lListings (admin)" : "§lAuction House",
        body:
            `§7Page §f${res.page + 1}/${res.pages}§7 - §f${commas(res.total)}§7 listing(s)\n` +
            `§7Sort: §f${SORTS[Math.max(0, sortIdx)].name}§7  Category: §f${categoryName(view.cat)}${search}` +
            (res.total ? "" : "\n\n§8Nothing here yet."),
        buttons: [
            ...res.items.map((l) => ({ ...listingButton(l, player), run: () => openListing(player, l.id, () => again({ page: res.page })) })),
            res.page + 1 < res.pages && { text: "Next page »", run: () => again({ page: res.page + 1 }) },
            res.page > 0 && { text: "« Previous page", run: () => again({ page: res.page - 1 }) },
            { text: `§8Sort: §f${nextSort.name}`, run: () => again({ sort: nextSort.id, page: 0 }) },
            { text: "§8Filter by category", run: () => pickCategory(player, view, again) },
            { text: "§8Search by name", run: () => searchFlow(player, view, again) },
            view.search && { text: "§8Clear search", run: () => again({ search: "", page: 0 }) },
        ],
        back,
    });
}

async function pickCategory(player, view, again) {
    const res = await modal(player, {
        title: "Category",
        fields: [{ key: "cat", type: "dropdown", label: "Show", options: CATEGORIES.map((c) => c.name), value: Math.max(0, CATEGORIES.findIndex((c) => c.id === view.cat)) }],
    });
    if (!res) return again({});
    return again({ cat: CATEGORIES[res.cat]?.id ?? "all", page: 0 });
}

async function searchFlow(player, view, again) {
    const res = await modal(player, {
        title: "Search",
        fields: [{ key: "q", type: "text", label: "Item name, item id or seller", placeholder: "diamond", value: view.search }],
    });
    if (!res) return again({});
    return again({ search: res.q.slice(0, 40), page: 0 });
}

export function openSearch(player, back) {
    return searchFlow(player, DEFAULT_VIEW, (patch) => openBrowse(player, { ...DEFAULT_VIEW, ...patch }, back));
}

// ---------------------------------------------------------------------------------------------
// A listing
// ---------------------------------------------------------------------------------------------

function detailBody(l, player) {
    const lines = [...detailLines(l.item), ""];
    lines.push(`§7Category: §f${categoryName(l.cat)}`);
    lines.push(`§7Seller: §f${l.sellerName}${l.seller === player.id ? " §e(you)" : ""}`);
    lines.push(`§7Time left: §f${timeText(l)}`);
    if (isAuction(l)) {
        lines.push(l.bid ? `§7Current bid: §a${fmtMoney(l.bid)} §7by §f${l.bidderName} §8(${l.bids} bid(s))` : `§7Starting bid: §e${fmtMoney(l.start)}`);
        lines.push(`§7Next bid: at least §f${fmtMoney(minNextBid(l))}`);
        if (l.buyNow) lines.push(`§7Buy now: §a${fmtMoney(l.buyNow)}`);
    } else lines.push(`§7Price: §a${fmtMoney(l.price)}`);
    if (l.seller === player.id) lines.push(`\n§8If it sells, ${mcfg().commissionPct}% commission is taken from the price.`);
    return lines.join("\n");
}

export function openListing(player, id, back) {
    const l = getListing(id);
    if (!l) {
        err(player, "That listing is no longer available.");
        return back?.();
    }
    const own = l.seller === player.id;
    const price = buyNowPrice(l);
    const c = mcfg();
    return menu(player, {
        title: isAuction(l) ? "§lAuction" : "§lListing",
        body: detailBody(l, player),
        buttons: [
            !own && price > 0 && { text: `§aBuy now\n§8${fmtMoney(price)}`, run: () => buyFlow(player, id, price, back) },
            !own && isAuction(l) && c.bidsEnabled && { text: `§eBid\n§8at least ${fmtMoney(minNextBid(l))}`, run: () => bidFlow(player, id, back) },
            own && !(l.bid > 0) && { text: "§cCancel listing", run: () => cancelFlow(player, id, back) },
            !own && isAdmin(player) && { text: "§cRemove (admin)", run: () => removeFlow(player, id, back) },
        ],
        back,
    });
}

async function buyFlow(player, id, price, back) {
    const l = getListing(id);
    if (!l) {
        err(player, "That listing is no longer available.");
        return back?.();
    }
    const bal = getMoney(player);
    const yes = await confirm(
        player,
        "Confirm purchase",
        `Buy §f${itemLabel(l.item)}§r from §f${l.sellerName}§r for §a${fmtMoney(price)}§r?\n\n` +
            `§7Your balance: §f${fmtMoney(bal)} §7-> §f${fmtMoney(Math.max(0, bal - price))}`,
        "Buy",
    );
    if (yes) {
        const r = buyNow(player, id, price);
        if (!r.ok) err(player, r.error);
        else if (r.where === "box") ok(player, `Bought ${itemLabel(r.listing.item)}§a! Your inventory is full, so it is in your collection box.`);
        else ok(player, `Bought ${itemLabel(r.listing.item)}§a for ${fmtMoney(r.price)}.`);
    }
    return back?.();
}

async function bidFlow(player, id, back) {
    const l = getListing(id);
    if (!l) {
        err(player, "That listing is no longer available.");
        return back?.();
    }
    const min = minNextBid(l);
    const res = await modal(player, {
        title: "Place a bid",
        fields: [{ key: "bid", type: "text", label: `Your bid (at least ${fmtMoney(min)}; 1.5k and 2m work too)`, placeholder: String(min), value: String(min) }],
    });
    if (!res) return back?.();
    const amount = parseAmount(res.bid);
    if (!Number.isFinite(amount) || amount <= 0) {
        err(player, `"${res.bid}" is not an amount.`);
        return back?.();
    }
    const yes = await confirm(
        player,
        "Confirm bid",
        `Bid §a${fmtMoney(amount)}§r on §f${itemLabel(l.item)}§r?\n\n§7The money is held now. If someone outbids you it is refunded; if you win, the item goes to your collection box.`,
        "Bid",
    );
    if (yes) {
        const r = placeBid(player, id, amount);
        if (!r.ok) err(player, r.error);
        else ok(player, `You are the highest bidder at ${fmtMoney(r.bid)}.`);
    }
    return back?.();
}

async function cancelFlow(player, id, back) {
    const l = getListing(id);
    if (!l) return back?.();
    const yes = await confirm(player, "Cancel listing", `Take down §f${itemLabel(l.item)}§r?\n\n§7The item goes to your collection box. The listing fee is not refunded.`, "Take down", "Keep it");
    if (yes) {
        const r = cancelListing(player, id);
        if (!r.ok) err(player, r.error);
        else ok(player, "Listing cancelled. The item is in your collection box.");
    }
    return back?.();
}

async function removeFlow(player, id, back) {
    const l = getListing(id);
    if (!l) return back?.();
    const yes = await confirm(player, "Remove listing", `Remove §f${l.sellerName}§r's §f${itemLabel(l.item)}§r? The item goes to their collection box and any bid is refunded.`, "Remove");
    if (yes && requireAdmin(player)) {
        const r = adminRemove(player, id);
        if (!r.ok) err(player, r.error);
        else ok(player, "Listing removed.");
    }
    return back?.();
}

// ---------------------------------------------------------------------------------------------
// Collection box
// ---------------------------------------------------------------------------------------------

export function openBox(player, back) {
    const again = () => openBox(player, back);
    const b = peekBox(player.id);
    const items = b?.items ?? [];
    const money = b?.money ?? 0;
    return menu(player, {
        title: "§lCollection box",
        body: items.length || money ? `§7Money: §a${fmtMoney(money)}\n§7Items: §f${items.length}\n\n§8Items stay here until you claim them.` : "§7Nothing waiting for you.",
        buttons: [
            money > 0 && { text: `§aClaim ${fmtMoney(money)}`, run: () => claimMoneyNow(player, again) },
            items.length > 0 && { text: "§aClaim everything", run: () => claimEverything(player, again) },
            ...items.slice(0, 30).map((e) => ({ text: `§f${itemLabel(e.item)}\n§8${e.note}`, run: () => claimOne(player, e.id, again) })),
        ],
        back,
    });
}

function claimMoneyNow(player, again) {
    const paid = creditBoxMoney(player);
    if (paid > 0) ok(player, `${fmtMoney(paid)} added to your balance.`);
    return again();
}

function claimEverything(player, again) {
    const r = claimAll(player);
    if (r.money) ok(player, `${fmtMoney(r.money)} added to your balance.`);
    if (r.items) ok(player, `Claimed ${r.items} item stack(s).`);
    if (r.left) info(player, `${r.left} item(s) are still waiting - make room in your inventory.`);
    return again();
}

function claimOne(player, entryId, again) {
    const r = claimItem(player, entryId);
    if (!r.ok) err(player, r.error);
    else if (r.left) info(player, `Took ${r.given}; ${r.left} did not fit and are still in the box.`);
    else ok(player, "Claimed.");
    return again();
}

// Used by the sell screen's confirm text.
export function termsText(price) {
    const c = mcfg();
    const fee = Math.max(0, roundMoney(Number(c.listingFee) || 0) || 0);
    const cut = price ? ` (${fmtMoney(commissionOf(price))} at this price)` : "";
    return `§7Listing fee: §f${fee ? fmtMoney(fee) : "free"}§7 (not refunded)\n§7Commission when it sells: §f${c.commissionPct}%${cut}`;
}
