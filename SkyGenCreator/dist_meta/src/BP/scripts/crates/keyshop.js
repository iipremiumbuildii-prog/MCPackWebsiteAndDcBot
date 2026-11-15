// crates/keyshop.js - the Key Shop: buy any amount (1-64) of a crate's keys with in-game money, as key
// ITEMS (crates/keys.js giveKeys: full stacks, what does not fit drops at the player's feet).
// Opened from Crates > Key Shop and from a crate's form ("Buy 1-64 keys"). Only crates whose keys are
// for sale (store.js keysForSale: a key price above 0, opens with keys, not "coming soon") are listed;
// the admin sets or removes a price under Admin > Crates > <crate> > Opening & Keys. In-game money only.
//
// Like buy.js, the price the player SAW travels with the form: at the confirm step the crate is read
// again and the purchase is refused when anything changed. The money is taken ONCE, with takeMoney()
// (which re-checks the balance and takes nothing when it is short), before a single key is made. The
// change is labelled for the economy log (server/audit.js): "crate keys <id>".
import { fmtMoney, getMoney, roundMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { commas } from "../core/util.js";
import { giveKeys } from "./keys.js";
import { displayName, getCrate, keyName, keysForSale, listCrates, plainName } from "./store.js";

export const SHOP_MAX = 64;
export const KEYSHOP_BUTTONS = {
    open: "§aKey Shop",
    fromCrate: "§aBuy 1-64 keys",
};

/** The crates whose keys can be bought right now. */
export function crateKeysForSale() {
    return listCrates().filter(keysForSale);
}

/** Why this purchase cannot happen, or undefined. */
function problemOf(player, crate, n, seenPrice) {
    if (!player.isValid) return "You left.";
    if (!crate) return "That crate no longer exists.";
    if (!Number.isInteger(n) || n < 1 || n > SHOP_MAX) return `Pick 1 to ${SHOP_MAX} keys.`;
    if (!keysForSale(crate)) return `Keys for the ${plainName(crate)} crate are not for sale right now.`;
    if (crate.keyPrice !== seenPrice) return `The key price changed to ${fmtMoney(crate.keyPrice)}. Look again before you buy.`;
    return undefined;
}

/** Take the money once, then hand over `n` key items. Every check runs again here. True when bought. */
export function buyKeyItems(player, crateId, n, seenPrice) {
    const crate = getCrate(crateId);
    const problem = problemOf(player, crate, n, seenPrice);
    if (problem) {
        err(player, problem);
        return false;
    }
    const total = roundMoney(crate.keyPrice * n);
    if (!withMoneyReason(`crate keys ${crate.id}`, () => takeMoney(player, total))) {
        err(player, `That costs ${fmtMoney(total)} - you have ${fmtMoney(getMoney(player))}.`);
        return false;
    }
    giveKeys(player, crate, n);
    ok(player, `Bought §6${commas(n)}x ${keyName(crate)}§a for ${fmtMoney(total)}.`);
    return true;
}

/** Quantity picker, confirm, buy. Resolves to true when bought. */
export async function buyKeysFlow(player, crateId) {
    const crate = getCrate(crateId);
    const seenPrice = crate?.keyPrice;
    const early = problemOf(player, crate, 1, seenPrice);
    if (early) {
        err(player, early);
        return false;
    }
    const res = await modal(player, {
        title: `Buy ${keyName(crate)}s`,
        fields: [
            {
                key: "n",
                type: "slider",
                label: `How many? §a${fmtMoney(seenPrice)}§r each - you have §a${fmtMoney(getMoney(player))}`,
                min: 1,
                max: SHOP_MAX,
                value: 1,
            },
        ],
    });
    if (!res) return false;
    const n = Math.floor(Number(res.n));
    const total = roundMoney(seenPrice * n);
    const have = getMoney(player);
    if (have < total) {
        err(player, `${commas(n)} keys cost ${fmtMoney(total)} - you have ${fmtMoney(have)}.`);
        return false;
    }
    const sure = await confirm(
        player,
        "Buy crate keys",
        `Buy §6${commas(n)}x ${keyName(crate)}§r for §a${fmtMoney(total)}§r?\n\n` +
            `§7You have §a${fmtMoney(have)}§7. The keys go in your inventory (what does not fit drops at your feet). ` +
            "Use one on its crate to open it.",
        "Buy",
    );
    if (!sure) return false;
    return buyKeyItems(player, crateId, n, seenPrice);
}

/** Crates > Key Shop: every crate whose keys are for sale, with its price. */
export function openKeyShop(player, back) {
    const list = crateKeysForSale();
    const self = () => openKeyShop(player, back);
    return menu(player, {
        title: "Key Shop",
        body: list.length
            ? "§7Buy crate keys with your money, 1 to 64 at a time. Tap a crate's preview to see what it can give."
            : "§7No crate keys are for sale right now.",
        buttons: list.map((c) => ({
            text: `${displayName(c)}\n§a${fmtMoney(c.keyPrice)} §7a key`,
            run: async () => {
                await buyKeysFlow(player, c.id);
                return self();
            },
        })),
        back,
    });
}
