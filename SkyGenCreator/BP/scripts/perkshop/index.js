// perkshop/ - the Perk Shop: perks players buy with money (Unbreakable Tools, Auto-Sell, Sell Boost,
// potion effects, Magnet, Double Drops, Auto-Smelt, Keep Inventory), permanent levels and timed
// passes, all prices admin-editable. Also a "perk" reward type for crates, quests, codes and dailies.
//
//   catalog.js  the perk list, default prices, admin overrides
//   perks.js    who owns what (player dynamic property) + keepsInventory() for anything that sweeps death drops
//   buy.js      the only place money is taken, re-validated at confirm
//   shop.js     /perks and the player menu entry        admin.js   Admin > Perk Shop
//   effects.js  effect perks, Sell Boost, pass expiry    tools.js   Unbreakable
//   drops.js    Double Drops, Auto-Smelt, Auto-Sell (gens drop hook)
//   magnet.js   Magnet                                   keepinv.js Keep Inventory
//   rewards.js  registerRewardType("perk")
import { command } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { flow } from "../core/ui.js";
import { openPerkAdmin } from "./admin.js";
import { startDropPerks } from "./drops.js";
import { startEffects } from "./effects.js";
import { startKeepInventory } from "./keepinv.js";
import { startMagnet } from "./magnet.js";
import "./rewards.js";
import { openPerkShop } from "./shop.js";
import { startUnbreakable } from "./tools.js";

registerModule({
    id: "perkshop",
    init() {
        startEffects();
        startUnbreakable();
        startDropPerks();
        startMagnet();
        startKeepInventory();
    },
    adminMenu: { text: "Perk Shop", icon: "textures/items/nether_star", open: openPerkAdmin },
    playerMenu: { text: "Perk Shop", icon: "textures/items/nether_star", group: "economy", open: openPerkShop },
});

command({ name: "perks", description: "Open the Perk Shop - buy perks like Unbreakable Tools, Haste and Auto-Sell" }, (ctx) => {
    flow(ctx.player, (p) => openPerkShop(p));
});
