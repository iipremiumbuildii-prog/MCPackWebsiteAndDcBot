// market/ah_sell.js - putting the item in your hand up for sale, and the "my listings" screen.
//
// The order matters: prepareSale() records the slot and an exact snapshot BEFORE the first form
// opens (synchronously), the forms only collect numbers, and createListing() re-reads that same
// slot after the last form closed. Whatever the player does in between - switch hotbar slot, move
// the stack, drop half of it - either lists exactly what they saw or lists nothing.
import { fmtMoney } from "../core/money.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { checkDraft, createListing, listingsOf, prepareSale, priceText, timeText } from "./ah.js";
import { openListing, setSellOpeners, termsText } from "./ah_menu.js";
import { defaultDurationIndex, durationChoices, mcfg } from "./config.js";
import { detailLines, itemLabel } from "./items.js";

const hoursLabel = (h) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`);

export async function openSell(player, back) {
    const prep = prepareSale(player); // synchronous: slot + snapshot are fixed right here
    if (!prep.ok) {
        err(player, prep.error);
        return back?.();
    }
    const c = mcfg();
    const s = prep.snap;
    const choice = await menu(player, {
        title: "§lSell",
        body:
            `§7From hotbar slot §f${prep.slot + 1}§7:\n${detailLines(s).join("\n")}\n\n${termsText(0)}\n\n` +
            "§8Name, lore, enchantments and durability are kept exactly. The stack must stay in that slot until you confirm.",
        buttons: [
            { text: "§aFixed price\n§8the first buyer takes it", mode: "fixed" },
            c.bidsEnabled && { text: "§eAuction\n§8highest bid wins", mode: "auction" },
        ],
        back,
    });
    if (!choice?.mode) return undefined; // closed, or Back (which already ran)
    return sellForm(player, prep, choice.mode, back);
}

async function sellForm(player, prep, mode, back) {
    const s = prep.snap;
    const hours = durationChoices();
    const auction = mode === "auction";
    const res = await modal(player, {
        title: auction ? "Start an auction" : "Sell for a fixed price",
        fields: [
            s.amount > 1 && { key: "amount", type: "slider", label: `How many (you hold ${s.amount})`, min: 1, max: s.amount, value: s.amount },
            !auction && { key: "price", type: "text", label: "Price for all of them (500, 1.5k, 2m...)", placeholder: "500" },
            auction && { key: "start", type: "text", label: "Starting bid", placeholder: "100" },
            auction && { key: "buyNow", type: "text", label: "Buy-now price (optional)", placeholder: "leave empty for none" },
            { key: "hours", type: "dropdown", label: "Listing runs for", options: hours.map(hoursLabel), value: defaultDurationIndex() },
        ],
        submit: "Next",
    });
    if (!res) return back?.();
    const draft = {
        slot: prep.slot,
        snap: s,
        cat: prep.cat,
        type: mode,
        amount: s.amount > 1 ? res.amount : 1,
        price: auction ? 0 : parseAmount(res.price),
        start: auction ? parseAmount(res.start) : 0,
        buyNow: auction && res.buyNow ? parseAmount(res.buyNow) : 0,
        hours: hours[res.hours] ?? hours[hours.length - 1],
    };
    if (auction && res.buyNow && !Number.isFinite(draft.buyNow)) {
        err(player, `"${res.buyNow}" is not an amount.`);
        return back?.();
    }
    const checked = checkDraft(draft);
    if (!checked.ok) {
        err(player, checked.error);
        return back?.();
    }
    const shown = { ...s, amount: checked.amount };
    const price = auction ? draft.start : draft.price;
    const what = auction
        ? `§7Starting bid: §e${fmtMoney(draft.start)}${draft.buyNow ? `\n§7Buy now: §a${fmtMoney(draft.buyNow)}` : ""}`
        : `§7Price: §a${fmtMoney(draft.price)}`;
    const yes = await confirm(
        player,
        "Confirm listing",
        `List §f${itemLabel(shown)}§r for ${hoursLabel(draft.hours)}?\n\n${what}\n${termsText(price)}\n\n§8The items leave your inventory now. Unsold items come back through your collection box.`,
        "List it",
    );
    if (!yes) return back?.();
    const r = createListing(player, draft);
    if (!r.ok) err(player, r.error);
    else ok(player, `Listed ${itemLabel(r.listing.item)}§a${r.fee ? ` (fee ${fmtMoney(r.fee)})` : ""}.`);
    return back?.();
}

export function openMine(player, back) {
    const again = () => openMine(player, back);
    const mine = listingsOf(player.id).sort((a, b) => b.created - a.created);
    return menu(player, {
        title: "§lMy listings",
        body: mine.length ? "§7Tap a listing to see it or take it down." : "§7You have nothing for sale. Hold an item and use Sell.",
        buttons: mine.map((l) => ({ text: `§f${itemLabel(l.item)}\n§r${priceText(l)} §8${timeText(l)}`, run: () => openListing(player, l.id, again) })),
        back,
    });
}

setSellOpeners(openSell, openMine);
