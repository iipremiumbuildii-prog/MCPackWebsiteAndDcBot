// pvp/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in PvP.
//   Duels (order 60, before the inventory part at 80): duel requests go, and a duel they are in ends
//     the way leaving the game ends it - the other fighter wins the pot and gets their own stash
//     back; the reset player gets nothing back (no stash, no drops, no wager), online or not
//     (duels.js removeFromDuels). The stash's crash snapshot on the player goes at the player step.
//   Bounties: bounties ON the player are refunded to whoever paid them (online at once, offline at
//     their next join); every share they put on someone else's head is taken down with the rest of
//     their progress - no refund (bounties.js refundBountiesOf).
// Duel wins/losses are core stats (the Stats part).
import { addResetPart } from "../core/reset.js";
import { refundBountiesOf } from "./bounties.js";
import { removeFromDuels } from "./duels.js";
import { dropStashSnapshot } from "./inv.js";

addResetPart({
    id: "duels",
    label: "Duel (forfeits one running)",
    order: 60,
    world: (t) => removeFromDuels(t.id),
    player: (p) => dropStashSnapshot(p),
});

addResetPart({ id: "bounties", label: "Bounties (refunded)", world: (t) => refundBountiesOf(t.id) });
