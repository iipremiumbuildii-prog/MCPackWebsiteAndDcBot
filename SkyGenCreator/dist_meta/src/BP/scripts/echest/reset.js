// echest/reset.js - what /reset (core/reset.js, staff/reset.js) does to ender chest slots: back to the
// starting slots, ticked by default. Slots are bought progress like money and perks, and Money goes
// back to the starting balance in the same reset, so keeping 27 slots bought with wiped money would
// make a reset worth less. Order 85 runs after "Inventory, armour & ender chest" (80): the emptied
// chest gets its lock items straight away. With that part unticked, items above the start are moved
// to free space (or stay until taken out) - never deleted. The settings are admin data and stay.
import { addResetPart } from "../core/reset.js";
import { setUnlockedCount } from "./config.js";
import { syncPlayer } from "./slots.js";

addResetPart({
    id: "echest",
    label: "Ender chest slots (back to the start)",
    order: 85,
    player: (p) => {
        setUnlockedCount(p, undefined);
        syncPlayer(p);
    },
});
