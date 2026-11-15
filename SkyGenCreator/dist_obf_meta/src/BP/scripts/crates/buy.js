// crates/buy.js - buying crate keys with money, from the crate's form ("Buy 1 key - $500").
//
// The price the player SAW travels with the button. At the confirm step the crate is read again
// and the purchase is refused if anything changed (price, "not for sale", coming soon, opens with
// codes only, crate deleted). Money is taken with takeMoney() - which re-checks the balance and
// takes nothing when it is short - BEFORE a single key is granted; bought keys are virtual keys.
import { fmtMoney, getMoney, roundMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { confirm, err, ok } from "../core/ui.js";
import { describeKeys } from "./keys.js";
import { addVirtualKeys, getCrate, keyName, keysForSale, MAX_VIRTUAL, plainName, virtualKeys } from "./store.js";

export const BUY_AMOUNTS = [1, 10];

export function buyButtonText(n, price) {
    return `§aBuy ${n} key${n === 1 ? "" : "s"} - ${fmtMoney(roundMoney(price * n))}`;
}

/** Why this purchase cannot happen, or undefined. `seenPrice` = the price on the form the player tapped. */
function buyProblem(player, crate, n, seenPrice) {
    if (!player.isValid) return "You left.";
    if (!crate) return "That crate no longer exists.";
    if (!BUY_AMOUNTS.includes(n)) return "Keys are sold 1 or 10 at a time.";
    if (!keysForSale(crate)) return `Keys for the ${plainName(crate)} crate are not for sale right now.`;
    if (crate.keyPrice !== seenPrice) return `The key price changed to ${fmtMoney(crate.keyPrice)}. Look again before you buy.`;
    if (virtualKeys(player, crate.id) + n > MAX_VIRTUAL) return "You already have as many virtual keys for this crate as you can hold.";
    return undefined;
}

/** Take the money, then grant the keys. Every check runs again here. True when bought. */
export function buyKeys(player, crateId, n, seenPrice) {
    const crate = getCrate(crateId);
    const problem = buyProblem(player, crate, n, seenPrice);
    if (problem) {
        err(player, problem);
        return false;
    }
    const total = roundMoney(crate.keyPrice * n); // key prices may have cents
    if (!withMoneyReason("crate keys", () => takeMoney(player, total))) {
        err(player, `That costs ${fmtMoney(total)} - you have ${fmtMoney(getMoney(player))}.`);
        return false;
    }
    addVirtualKeys(player, crate.id, n);
    ok(player, `Bought ${describeKeys(crate, n, true)}§a for ${fmtMoney(total)}.`);
    return true;
}

/** The "Buy" button: a confirm screen, then buyKeys(). Resolves to true when bought. */
export async function buyFlow(player, crateId, n, seenPrice) {
    const crate = getCrate(crateId);
    const problem = buyProblem(player, crate, n, seenPrice);
    if (problem) {
        err(player, problem);
        return false;
    }
    const total = roundMoney(seenPrice * n);
    const have = getMoney(player);
    if (have < total) {
        err(player, `That costs ${fmtMoney(total)} - you have ${fmtMoney(have)}.`);
        return false;
    }
    const sure = await confirm(
        player,
        "Buy crate keys",
        `Buy ${n} ${keyName(crate)}${n === 1 ? "" : "s"} for §a${fmtMoney(total)}§r?\n\n` +
            `§7You have §a${fmtMoney(have)}§7.\n§7They arrive as §fvirtual keys§7: open them from this crate's form.`,
        "Buy",
    );
    if (!sure) return false;
    return buyKeys(player, crateId, n, seenPrice);
}
