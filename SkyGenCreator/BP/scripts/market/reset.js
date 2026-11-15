// market/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in the market. Two parts, so an
// admin can take the player off the market but let them keep what is waiting for them:
//
//   Market (order 40): everything they have going on is ended through the module's own paths, so no
//     item or coin is duplicated or lost on the way:
//       - their listings come down like an admin removal: the item back to their collection box, any
//         bid on it refunded to that bidder;
//       - their bids on other listings are withdrawn and refunded to them (ah.js dropPlayerFromAuctions);
//       - their open coinflips are cancelled and refunded (cancelFlip); a flip already decided is paid
//         out now (settleFlip) instead of when its animation ends;
//       - trade requests and a trade in progress are cancelled (nothing is escrowed in a trade).
//     Refunds follow the module's rule: onto the balance when they are online, else into their box.
//   Market box (order 45, after the part above): the collection box is emptied - unclaimed items,
//     money and notes. On by default, because a reset player must not collect their old listings
//     and refunds; untick it to let them keep what is waiting.
import { addResetPart } from "../core/reset.js";
import { dropPlayerFromAuctions } from "./ah.js";
import { clearBox } from "./box.js";
import { cancelFlip, flippingNow, openFlips, settleFlip } from "./coinflip.js";
import { onTradeLeave } from "./trade.js";

addResetPart({
    id: "market",
    label: "Market (listings, bids, flips)",
    order: 40,
    world: (t) => {
        dropPlayerFromAuctions(t.id, t.name);
        for (const f of openFlips()) if (f.pid === t.id) cancelFlip(undefined, f.id, true);
        for (const f of flippingNow()) if (f.pid === t.id || f.joiner === t.id) settleFlip(f.id);
        onTradeLeave(t.id, t.name, "was reset");
    },
});

addResetPart({ id: "marketbox", label: "Market box (unclaimed)", order: 45, world: (t) => clearBox(t.id) });
