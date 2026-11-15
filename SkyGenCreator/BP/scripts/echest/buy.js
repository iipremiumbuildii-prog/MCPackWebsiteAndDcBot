// echest/buy.js - the only code that takes money for an ender chest slot. The screen shows a slot and
// a price, the player confirms, and ONLY THEN is everything checked again: an admin may have changed
// the price, or the player bought that slot from a second window. Anything that no longer matches is
// refused - a player is only ever charged the exact price they agreed to, for the slot shown.
import { addMoney, fmtMoney, getMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { echestCfg, setUnlockedCount, slotPrice, unlockedCount } from "./config.js";
import { SLOTS } from "./ids.js";
import { clearLockAt, syncPlayer } from "./slots.js";

export const REASON = "ender chest slot"; // money-change label, shown in the audit log

const fail = (reason) => ({ ok: false, reason });

/** Buy slot number `slot` (1-27) for `price`, both exactly as the player saw them. */
export function buySlot(player, slot, price) {
    const cfg = echestCfg();
    if (!cfg.enabled) return fail("Ender chest slots are not for sale right now.");
    const have = unlockedCount(player, cfg);
    if (have >= SLOTS) return fail(`You already have all ${SLOTS} ender chest slots.`);
    if (slot !== have + 1) return fail("Your ender chest changed while you were looking - open it again.");
    const live = slotPrice(slot, cfg);
    if (live !== price) return fail(`The price changed to ${fmtMoney(live)} while you were looking - open it again.`);
    if (!withMoneyReason(REASON, () => takeMoney(player, price))) {
        return fail(`Slot ${slot} costs ${fmtMoney(price)} - you have ${fmtMoney(getMoney(player))}.`);
    }
    try {
        setUnlockedCount(player, slot);
    } catch (e) {
        withMoneyReason(`${REASON} refund`, () => addMoney(player, price, false));
        throw e;
    }
    clearLockAt(player, slot - 1); // exactly the new slot, and only if the lock item is what is there
    syncPlayer(player, cfg);
    return { ok: true, slot };
}
