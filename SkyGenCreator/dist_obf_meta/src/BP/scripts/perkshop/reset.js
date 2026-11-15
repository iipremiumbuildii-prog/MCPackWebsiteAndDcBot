// perkshop/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in the Perk Shop: every
// owned perk level, every pass, the on/off switches, and items Keep Inventory is holding back from a
// death (with their crash snapshot). The effects the perks gave are taken off at once. Prices and
// the perk settings are admin data and stay.
import { addResetPart } from "../core/reset.js";
import { syncEffects } from "./effects.js";
import { forgetKeptItems } from "./keepinv.js";
import { wipePerks } from "./perks.js";

addResetPart({
    id: "perks",
    label: "Perks & passes",
    player: (p) => {
        wipePerks(p);
        forgetKeptItems(p);
        syncEffects(p); // strips the perk effects this pack put on them
    },
});
