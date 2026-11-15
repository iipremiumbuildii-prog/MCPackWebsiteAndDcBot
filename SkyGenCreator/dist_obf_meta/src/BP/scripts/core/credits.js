// core/credits.js - the Credits page: who made SkyGen Creator (the headline, first and in bold) and,
// below it, the third-party add-ons whose assets the pack ships. Reached three ways: the player menu
// (Warps & Info > Credits, core/playermenu.js PLACE), the admin panel (Server & Setup > Credits,
// menus_admin.js ADMIN_LAYOUT) and /credits (anyone). BP/manifest.json and RP/manifest.json name the
// same creator in "metadata": { "authors" } and at the end of their descriptions.
import { command } from "./cmd.js";
import { registerModule } from "./modules.js";
import { flow, menu } from "./ui.js";

export const CREATOR = { xbox: "l0oJORDANo0l", discord: "j0rdan.4949" };
export const CREATOR_LINE = `Created by ${CREATOR.xbox} (Xbox) - ${CREATOR.discord} (Discord)`;

// Read from each add-on's own manifest (the owner-supplied sources in the scratchpad). The "all
// bosses" add-on names no author anywhere in its files, so none is made up for it here.
export const THIRD_PARTY = [
    { name: "Crusader Set", by: "StyxxReaver", used: "Ironroot armour and weapons" },
    { name: "Ken Maho", by: "GUZEN (YouTube)", used: "Cinderscribe staffs and spell effects" },
    { name: "all bosses", by: undefined, used: "Demon King, Ender Warlord, Shadow Golem" },
    { name: "Ultimate SkyGen Generator Pack V2", by: "SkyGen Hub Team", used: "gen names and prices" },
];

export function creditsBody() {
    const head = `§l§6SkyGen Creator§r\n§l§f${CREATOR_LINE}§r`;
    const list = THIRD_PARTY.map((a) => `§f- ${a.name} §7${a.by ? `by ${a.by}` : "(its files name no author)"}\n  §7${a.used}`);
    return `${head}\n\n§7Includes assets from:\n${list.join("\n")}`;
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
