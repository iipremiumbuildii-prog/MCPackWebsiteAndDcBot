// fogdome/index.js - Fog Domes: giant spheres whose SHELL is the Demon King's black smoke (the fog
// of his phase-two blackout), in any of the palette's colours. Only the surface is fog - inside and
// outside stay clear. Admins make and change them with the Fog Dome Wand (sg:fog_dome_wand).
//
//   /fogdome            the Fog Domes menu (the one the wand opens)
//   /fogdome wand       get the Fog Dome Wand (also in Admin > Server & Setup > Get Tools)
//   Admin > Plots & World > Fog Domes    the same menu, with a "Get the wand" button
//
// The domes live in a world Store and come back by themselves if their entity goes missing
// (store.js); the model, texture and material are made by tools/fog_dome/make.mjs.
import { command } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import { flow } from "../core/ui.js";
import { initDomes } from "./store.js";
import { WAND_ICON, giveWand, initWand, openDomeMenu } from "./wand.js";

registerModule({
    id: "fogdome",
    init() {
        initDomes();
        initWand();
    },
    adminMenu: {
        id: "fogdome",
        text: "Fog Domes\n§8giant fog spheres",
        icon: WAND_ICON,
        category: "world",
        open: (player, back) => openDomeMenu(player, { back, giveWand: true }),
    },
});

command(
    {
        name: "fogdome",
        description: "Fog domes: open the menu, or get the Fog Dome Wand",
        permission: "admin",
        params: [{ name: "action", type: "enum", optional: true, values: ["menu", "wand"] }],
    },
    (ctx, action = "menu") => {
        if (action === "wand") {
            giveWand(ctx.player);
            return ctx.reply("Gave you the §5Fog Dome Wand§7 - use it to make and change fog domes.");
        }
        return flow(ctx.player, (p) => openDomeMenu(p, { giveWand: true }));
    },
);
