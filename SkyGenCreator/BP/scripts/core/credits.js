// core/credits.js - the Credits page: who made SkyGen Creator (first and in bold) and the map builder.
// Reached three ways: the player menu (Warps & Info > Credits, core/playermenu.js PLACE), the admin panel
// (Server & Setup > Credits, menus_admin.js ADMIN_LAYOUT) and /credits (anyone). BP/manifest.json and
// RP/manifest.json name the same creator in "metadata": { "authors" } and at the end of their descriptions.
// The owner asked (2026-10-03) for only these two names here.
import { command } from "./cmd.js";
import { registerModule } from "./modules.js";
import { flow, menu } from "./ui.js";

export const CREATOR = { xbox: "l0oJ0RDANo0l", discord: "j0rdan.4949" };
export const CREATOR_LINE = `Created by ${CREATOR.xbox} (Xbox) - ${CREATOR.discord} (Discord)`;
export const MAP_BUILDER = { name: "lPremiumBuildsl" };

export function creditsBody() {
    const head = `§l§6SkyGen Creator§r\n§l§f${CREATOR_LINE}§r`;
    const builder = `§l§bMap Builder§r\n§f${MAP_BUILDER.name}\n§7Message ${MAP_BUILDER.name} on Discord for commissions.`;
    return `${head}\n\n${builder}`;
}

// `back` returns to the menu it was opened from; from /credits there is none, so it gets a Close.
export function openCredits(player, back) {
    return menu(player, { title: "§lCredits", body: creditsBody(), buttons: [], back, closeText: back ? undefined : "Close" });
}

const ICON = "textures/items/book_writable";

registerModule({
    id: "credits",
    playerMenu: { text: "Credits\n§7who made SkyGen", icon: ICON, open: openCredits },
    adminMenu: { text: "Credits\n§7who made SkyGen", icon: ICON, open: openCredits },
});

command({ name: "credits", description: "Who made SkyGen Creator" }, (ctx) => flow(ctx.player, (p) => openCredits(p)));
