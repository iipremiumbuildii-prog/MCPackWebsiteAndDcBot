// market/ah.js - auction house rules and bookkeeping. No forms in here: every function is one
// synchronous step that re-checks everything it depends on, so a stale form (a listing that sold
// while the confirm screen was open, a price that changed, a hotbar slot that was swapped) can
// never commit anything. Money and items only move after the Store says they have moved.
import { Store } from "../core/db.js";
import { canAfford, fmtMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { clamp, duration, floorMoney, roundMoney } from "../core/util.js";
import { flushBox, notify, oweItem, oweMoney, settle, giveOrBox } from "./box.js";
import { excludedReason, listingLimit, mcfg, now } from "./config.js";
import {
    categoryOf,
    creativeBlocked,
    inventoryOf,
    itemLabel,
    itemName,
    plain,
    sameItem,
    snap,
    storeUnsafeReason,
} from "./items.js";

const STATS = { listed: 0, sold: 0, volume: 0, commission: 0, fees: 0, expired: 0, cancelled: 0, removed: 0, trades: 0 };
const store = new Store("market_ah", () => ({ seq: 0, listings: {}, stats: { ...STATS } }));

export const PER_PAGE = 8;
export const SORTS = [
    { id: "newest", name: "Newest" },
    { id: "cheapest", name: "Cheapest" },
    { id: "ending", name: "Ending soon" },
];

function stats() {
    return (store.data.stats ??= { ...STATS });
}

export function bumpStat(key, by = 1) {
    stats()[key] = (stats()[key] ?? 0) + by;
    store.save();
}

export function flushAh() {
    store.flush();
}

function flushAll() {
    store.flush();
    flushBox();
}

const fail = (error) => ({ ok: false, error });
// Every balance change is labelled for the audit log (server/audit.js).
const charge = (player, amount, why) => withMoneyReason(why, () => takeMoney(player, amount));

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

export function getListing(id) {
    return store.data.listings[id];
}

export function allListings() {
    return Object.values(store.data.listings);
}

export function listingsOf(pid) {
    return allListings().filter((l) => l.seller === pid);
}

export function isAuction(l) {
    return l.type === "auction";
}

export function secondsLeft(l) {
    return Math.max(0, Math.ceil((l.ends - now()) / 1000));
}

// What a listing costs right now: its price, or an auction's current / starting bid.
export function currentPrice(l) {
    return isAuction(l) ? l.bid || l.start : l.price;
}

// What "Buy now" costs, or 0 when there is no such button.
export function buyNowPrice(l) {
    return isAuction(l) ? l.buyNow || 0 : l.price;
}

export function minNextBid(l) {
    if (!l.bid) return l.start;
    const c = mcfg();
    // In cents: at least one cent, the flat step, or the % of the bid rounded UP to the cent.
    const pctStep = Math.ceil(l.bid * (Number(c.minBidStepPct) || 0) - 1e-6) / 100;
    const step = Math.max(0.01, roundMoney(Number(c.minBidStep) || 0) || 0, pctStep);
    return roundMoney(l.bid + step);
}

export function commissionOf(amount) {
    const pct = clamp(Number(mcfg().commissionPct) || 0, 0, 100);
    return floorMoney((amount * pct) / 100); // down to the cent: the seller keeps the fraction
}

export function priceText(l) {
    if (!isAuction(l)) return `§a${fmtMoney(l.price)}`;
    const bid = l.bid ? `§a${fmtMoney(l.bid)} bid` : `§e${fmtMoney(l.start)} start`;
    return l.buyNow ? `${bid} §8/ §a${fmtMoney(l.buyNow)} now` : bid;
}

export function timeText(l) {
    const s = secondsLeft(l);
    return s > 0 ? duration(s) : "ending";
}

// { items, page, pages, total } for the browse screen.
export function query({ sort = "newest", cat = "all", search = "", page = 0 } = {}) {
    let list = allListings();
    if (cat && cat !== "all") list = list.filter((l) => l.cat === cat);
    const q = plain(search).trim().toLowerCase();
    if (q) {
        list = list.filter((l) => `${plain(itemName(l.item))} ${l.item.typeId} ${l.sellerName}`.toLowerCase().includes(q));
    }
    if (sort === "cheapest") list.sort((a, b) => currentPrice(a) - currentPrice(b) || a.created - b.created);
    else if (sort === "ending") list.sort((a, b) => a.ends - b.ends);
    else list.sort((a, b) => b.created - a.created);
    const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    const p = clamp(Math.floor(page) || 0, 0, pages - 1);
    return { items: list.slice(p * PER_PAGE, (p + 1) * PER_PAGE), page: p, pages, total: list.length };
}

export function marketStats() {
    const list = allListings();
    return {
        ...STATS,
        ...stats(),
        active: list.length,
        auctions: list.filter(isAuction).length,
        escrow: list.reduce((s, l) => s + (l.bid || 0), 0),
        sellers: new Set(list.map((l) => l.seller)).size,
    };
}

// ---------------------------------------------------------------------------------------------
// Selling
// ---------------------------------------------------------------------------------------------

function sellProblem(player, stack) {
    if (!mcfg().ahEnabled) return "The auction house is closed.";
    if (creativeBlocked(player)) return "Switch to survival to sell items.";
    if (!stack) return "Hold the item you want to sell in your hand.";
    return excludedReason(stack) ?? storeUnsafeReason(stack);
}

/**
 * Called when the sell menu opens: remembers WHICH slot and WHAT was in it. The listing is later
 * taken from that exact slot and only if it still holds exactly this - so switching the hotbar or
 * swapping the stack while the forms are open lists nothing (the old one-tick hotbar-swap dupe).
 */
export function prepareSale(player) {
    const inv = inventoryOf(player);
    const slot = player.selectedSlotIndex;
    const stack = inv?.getItem(slot);
    const problem = sellProblem(player, stack);
    if (problem) return fail(problem);
    return { ok: true, slot, snap: snap(stack), cat: categoryOf(stack) };
}

// Checks the numbers a seller typed. draft = { snap, amount, type, price, start, buyNow, hours }
export function checkDraft(draft) {
    const c = mcfg();
    const amount = Math.floor(Number(draft.amount));
    if (!(amount >= 1 && amount <= draft.snap.amount)) return fail(`Choose an amount between 1 and ${draft.snap.amount}.`);
    const inRange = (n) => Number.isFinite(n) && n >= c.minPrice && n <= c.maxPrice;
    const range = `between ${fmtMoney(c.minPrice)} and ${fmtMoney(c.maxPrice)}`;
    if (draft.type === "auction") {
        if (!c.bidsEnabled) return fail("Auctions are turned off on this server.");
        if (!inRange(draft.start)) return fail(`The starting bid must be ${range}.`);
        if (draft.buyNow && (!inRange(draft.buyNow) || draft.buyNow <= draft.start)) {
            return fail(`The buy-now price must be above the starting bid and ${range}.`);
        }
    } else if (!inRange(draft.price)) return fail(`The price must be ${range}.`);
    const hours = Math.floor(Number(draft.hours));
    if (!(hours >= 1 && hours <= 24 * 30)) return fail("Choose how long the listing runs.");
    return { ok: true, amount, hours };
}

export function createListing(player, draft) {
    const c = mcfg();
    const checked = checkDraft(draft);
    if (!checked.ok) return checked;
    const limit = listingLimit(player);
    const mine = listingsOf(player.id).length;
    if (mine >= limit) return fail(`You already have ${mine} of your ${limit} listings. Cancel one or wait for it to sell.`);
    if (allListings().length >= c.maxTotalListings) return fail("The auction house is full right now. Try again later.");
    const fee = Math.max(0, roundMoney(Number(c.listingFee) || 0) || 0);
    if (fee > 0 && !canAfford(player, fee)) return fail(`Listing costs ${fmtMoney(fee)}.`);

    // The forms are closed now. Re-read the exact slot and insist it still holds the same stack.
    const inv = inventoryOf(player);
    const cur = inv?.getItem(draft.slot);
    if (!cur || !sameItem(snap(cur), draft.snap)) {
        return fail("The item in that slot changed while the menu was open, so nothing was listed.");
    }
    const problem = sellProblem(player, cur);
    if (problem) return fail(problem);

    // Commit. Nothing below can fail half way, and there is no await.
    if (fee > 0 && !charge(player, fee, "auction house fee")) return fail(`Listing costs ${fmtMoney(fee)}.`);
    const rest = cur.amount - checked.amount;
    if (rest > 0) {
        const keep = cur.clone();
        keep.amount = rest;
        inv.setItem(draft.slot, keep);
    } else inv.setItem(draft.slot, undefined);

    store.data.seq = (store.data.seq ?? 0) + 1;
    const id = `a${store.data.seq.toString(36)}`;
    const auction = draft.type === "auction";
    const listing = {
        id,
        seller: player.id,
        sellerName: player.name,
        item: { ...draft.snap, amount: checked.amount },
        cat: draft.cat ?? "other",
        type: auction ? "auction" : "fixed",
        price: auction ? 0 : roundMoney(draft.price),
        start: auction ? roundMoney(draft.start) : 0,
        buyNow: auction && draft.buyNow ? roundMoney(draft.buyNow) : 0,
        bid: 0,
        bids: 0,
        created: now(),
        ends: now() + checked.hours * 3600000,
    };
    store.data.listings[id] = listing;
    stats().listed++;
    stats().fees += fee;
    store.flush(); // the item has left the inventory: the listing must be on disk now
    return { ok: true, listing, fee };
}

// ---------------------------------------------------------------------------------------------
// Buying and bidding
// ---------------------------------------------------------------------------------------------

function openFor(player, id) {
    const l = getListing(id);
    if (!l) return fail("Too late - that listing was just sold or taken down.");
    if (l.seller === player.id) return fail("You cannot buy or bid on your own listing.");
    if (now() >= l.ends) return fail("That listing has just ended.");
    if (creativeBlocked(player)) return fail("Switch to survival to use the auction house.");
    return { ok: true, listing: l };
}

// `expected` is the price the buyer was shown; any difference refuses the purchase.
export function buyNow(player, id, expected) {
    const open = openFor(player, id);
    if (!open.ok) return open;
    const l = open.listing;
    const price = buyNowPrice(l);
    if (!price) return fail("That auction has no buy-now price.");
    if (expected !== undefined && price !== expected) return fail("The price changed. Have another look before buying.");
    if (!charge(player, price, "auction house purchase")) return fail(`You need ${fmtMoney(price)} to buy that.`);

    // Sold: out of the Store and everyone who is owed something written down - then flushed -
    // BEFORE the buyer is handed the item.
    delete store.data.listings[id];
    const commission = commissionOf(price);
    const label = itemLabel(l.item);
    oweMoney(l.seller, l.sellerName, roundMoney(price - commission), true);
    notify(l.seller, l.sellerName, `${player.name} bought your §f${label}§7 for §a${fmtMoney(price)}§7 (you got §a${fmtMoney(price - commission)}§7 after commission).`);
    if (l.bid > 0 && l.bidder) {
        oweMoney(l.bidder, l.bidderName, l.bid, false);
        notify(l.bidder, l.bidderName, `${label}§7 was bought outright - your ${fmtMoney(l.bid)} bid was refunded.`);
    }
    const s = stats();
    s.sold++;
    s.volume += price;
    s.commission += commission;
    flushAll();

    settle(l.seller);
    if (l.bidder) settle(l.bidder);
    const where = giveOrBox(player, l.item, `Bought from ${l.sellerName}`);
    return { ok: true, listing: l, price, where };
}

export function placeBid(player, id, amount) {
    const c = mcfg();
    if (!c.bidsEnabled) return fail("Bidding is turned off on this server.");
    const open = openFor(player, id);
    if (!open.ok) return open;
    const l = open.listing;
    if (!isAuction(l)) return fail("That listing is not an auction.");
    const bid = roundMoney(Number(amount)); // cents allowed
    if (!Number.isFinite(bid) || bid <= 0) return fail("Enter a bid.");
    const min = minNextBid(l);
    if (bid < min) return fail(`The lowest bid you can make is ${fmtMoney(min)}.`);
    if (l.buyNow && bid >= l.buyNow) return fail(`That is the buy-now price or more - use Buy now (${fmtMoney(l.buyNow)}) instead.`);
    if (bid > c.maxPrice) return fail(`Bids are capped at ${fmtMoney(c.maxPrice)}.`);

    // Raising your own bid only costs the difference; the earlier amount is already held.
    const raising = l.bidder === player.id;
    const cost = raising ? roundMoney(bid - l.bid) : bid;
    if (!charge(player, cost, "auction house bid")) return fail(`You need ${fmtMoney(cost)} to bid that.`);

    const prev = !raising && l.bid > 0 ? { pid: l.bidder, name: l.bidderName, amount: l.bid } : undefined;
    l.bid = bid;
    l.bidder = player.id;
    l.bidderName = player.name;
    l.bids = (l.bids ?? 0) + 1;
    const snipe = Math.max(0, Number(c.antiSnipeSeconds) || 0) * 1000;
    if (snipe > 0 && l.ends - now() < snipe) l.ends = now() + snipe;
    if (prev) {
        oweMoney(prev.pid, prev.name, prev.amount, false);
        notify(prev.pid, prev.name, `You were outbid on §f${itemLabel(l.item)}§7 (${fmtMoney(bid)}). Your ${fmtMoney(prev.amount)} bid was refunded.`);
    }
    flushAll();
    if (prev) settle(prev.pid);
    notify(l.seller, l.sellerName, `${player.name} bid §a${fmtMoney(bid)}§7 on your §f${itemLabel(l.item)}§7.`);
    flushBox();
    return { ok: true, listing: l, bid, cost };
}

// ---------------------------------------------------------------------------------------------
// Taking listings down
// ---------------------------------------------------------------------------------------------

// Everything a listing holds goes back: the item to the seller's box, any bid to its bidder.
function unwind(l, note) {
    delete store.data.listings[l.id];
    oweItem(l.seller, l.sellerName, l.item, note);
    if (l.bid > 0 && l.bidder) {
        oweMoney(l.bidder, l.bidderName, l.bid, false);
        notify(l.bidder, l.bidderName, `The auction for §f${itemLabel(l.item)}§7 was taken down - your ${fmtMoney(l.bid)} bid was refunded.`);
    }
}

export function cancelListing(player, id) {
    const l = getListing(id);
    if (!l) return fail("That listing is already gone.");
    if (l.seller !== player.id) return fail("That is not your listing.");
    if (l.bid > 0) return fail("Someone has already bid, so this auction can no longer be cancelled.");
    unwind(l, "Cancelled listing");
    stats().cancelled++;
    flushAll();
    return { ok: true, listing: l };
}

export function adminRemove(admin, id) {
    const l = getListing(id);
    if (!l) return fail("That listing is already gone.");
    unwind(l, "Removed by an admin");
    stats().removed++;
    flushAll();
    notify(l.seller, l.sellerName, `An admin took down your §f${itemLabel(l.item)}§7 listing. The item is in your collection box.`);
    flushBox();
    if (l.bidder) settle(l.bidder);
    return { ok: true, listing: l };
}

// /reset (market/reset.js). The player's listings come down exactly like an admin removal (unwind:
// the item to their collection box, any bid refunded to its bidder). Their bids on other listings are
// withdrawn: the money goes back to them the way an outbid refund does, and the auction is open again
// from its starting price (everyone outbid before them was refunded at the time).
export function dropPlayerFromAuctions(pid, name) {
    const out = { listings: 0, bids: 0 };
    const pay = new Set();
    for (const l of allListings()) {
        if (l.seller === pid) {
            unwind(l, "Taken down: player reset");
            stats().removed++;
            if (l.bidder) pay.add(l.bidder);
            out.listings++;
        } else if (l.bidder === pid && l.bid > 0) {
            oweMoney(pid, name ?? l.bidderName, l.bid, false);
            notify(l.seller, l.sellerName, `The top bid on your §f${itemLabel(l.item)}§7 was withdrawn (an admin reset that player).`);
            l.bid = 0;
            delete l.bidder;
            delete l.bidderName;
            pay.add(pid);
            out.bids++;
        }
    }
    if (!out.listings && !out.bids) return out;
    flushAll();
    for (const id of pay) settle(id);
    return out;
}

// Ends every listing whose time is up. Won auctions: item to the winner's box, money to the seller.
// Anything else goes back to the seller's box.
export function sweepListings() {
    const t = now();
    const ended = allListings().filter((l) => t >= l.ends);
    if (!ended.length) return 0;
    const pay = new Set();
    for (const l of ended) {
        const label = itemLabel(l.item);
        if (isAuction(l) && l.bid > 0 && l.bidder) {
            delete store.data.listings[l.id];
            const commission = commissionOf(l.bid);
            oweItem(l.bidder, l.bidderName, l.item, `Won from ${l.sellerName}`);
            oweMoney(l.seller, l.sellerName, roundMoney(l.bid - commission), true);
            notify(l.bidder, l.bidderName, `You won §f${label}§7 for §a${fmtMoney(l.bid)}§7! Claim it from your collection box (/ah collect).`);
            notify(l.seller, l.sellerName, `Your auction for §f${label}§7 sold to ${l.bidderName} for §a${fmtMoney(l.bid)}§7 (you got §a${fmtMoney(l.bid - commission)}§7).`);
            const s = stats();
            s.sold++;
            s.volume += l.bid;
            s.commission += commission;
            pay.add(l.seller);
        } else {
            delete store.data.listings[l.id];
            oweItem(l.seller, l.sellerName, l.item, "Expired listing");
            notify(l.seller, l.sellerName, `Your listing of §f${label}§7 expired. It is in your collection box (/ah collect).`);
            stats().expired++;
        }
    }
    flushAll();
    for (const pid of pay) settle(pid);
    return ended.length;
}
