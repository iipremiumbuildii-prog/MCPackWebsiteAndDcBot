// server/index.js - server automation: auto-broadcasts, join/leave messages, world border, timed
// server events, prestige, nicknames, custom menus and the economy audit log. Each feature lives
// in its own file; this one registers the module, the admin hub and the player-menu entries.
//
// Hooks this module plugs into (all additive, each commented where it lives):
//   core/money.js   onMoneyChange / withMoneyReason   -> audit.js
//   eco/sell.js     addSellMultiplierSource            -> boosts.js (sell boost), prestige.js
//   eco/ranks.js    addNameTagPart, listRanks, setPlayerRank -> prestige.js, nick.js
//   gens/levels.js  setGenEventSource                  -> boosts.js (double drops)
import { command } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { isAdmin } from "../core/perm.js";
import { err, flow, menu } from "../core/ui.js";
import { auditCfg, initAudit, openAuditAdmin } from "./audit.js";
import { bcData, initBroadcasts, openBroadcastAdmin } from "./broadcasts.js";
import { activeEvents, boostHud, describeEvent, initBoosts } from "./boosts.js";
import { openEventsAdmin } from "./boosts_menu.js";
import { getBorder, initBorder, openBorderAdmin } from "./border.js";
import { customPlayerEntries, initMenus, menusData } from "./cmenus.js";
import { openMenusAdmin } from "./cmenus_edit.js";
import { initJoinLeave, joinCfg, openJoinAdmin } from "./joinleave.js";
import { listNicks, nickCfg, nickPlayerMenu, openNickAdmin } from "./nick.js";
import { initPrestige, openPrestigeAdmin, prestigeCfg, prestigeLevel, prestigePlayerMenu } from "./prestige.js";

function onOff(on) {
    return on ? "§aon" : "§8off";
}

// The eight automation screens as admin-panel entries. menus_admin.js files each one under its own
// category (M1: they used to share one mixed hub); /automation still opens them all together.
function serverAdminEntries() {
    const running = activeEvents();
    const borders = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"].filter((d) => getBorder(d)).length;
    return [
        { id: "server.broadcasts", text: `Auto Broadcasts\n${onOff(bcData().enabled)} §8· ${bcData().messages.length} messages`, icon: "textures/ui/chat_send", open: openBroadcastAdmin },
        { id: "server.join", text: `Join & Leave\n${onOff(joinCfg().enabled)} §8· MOTD, commands`, icon: "textures/items/bed_red", open: openJoinAdmin },
        { id: "server.border", text: `World Border\n§8${borders ? `${borders} dimension(s)` : "not set"}`, icon: "textures/items/ender_pearl", open: openBorderAdmin },
        { id: "server.events", text: `Server Events\n§8${running.length ? `${running.length} running` : "boosts and schedule"}`, icon: "textures/items/nether_star", open: openEventsAdmin },
        { id: "server.prestige", text: `Prestige\n${onOff(prestigeCfg().enabled)}`, icon: "textures/items/apple_golden", open: openPrestigeAdmin },
        { id: "server.nicks", text: `Nicknames\n${onOff(nickCfg().enabled)} §8· ${listNicks().length} in use`, icon: "textures/items/name_tag", open: openNickAdmin },
        { id: "server.menus", text: `Custom Menus\n§8${Object.keys(menusData()).length} menus`, icon: "textures/items/book_enchanted", open: openMenusAdmin },
        { id: "server.audit", text: `Economy Log\n${onOff(auditCfg().enabled)}`, icon: "textures/items/paper", open: openAuditAdmin },
    ];
}

export function openServerHub(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openServerHub(player, back);
    const running = activeEvents();
    return menu(player, {
        title: "Server Automation",
        body: `§7Events running: §f${running.length ? running.map((e) => describeEvent(e.type, e.value)).join(", ") : "none"}`,
        buttons: serverAdminEntries().map((e) => ({ text: e.text, icon: e.icon, run: () => e.open(player, again) })),
        back,
    });
}

registerModule({
    id: "server",
    init() {
        initAudit();
        initBroadcasts();
        initJoinLeave();
        initBorder();
        initBoosts();
        initPrestige();
        initMenus();
    },
    // A getter, so the live on/off and counts are fresh each time the admin panel opens.
    get adminMenu() {
        return serverAdminEntries();
    },
    // A getter, so menus the owner adds to the player menu appear without a restart.
    get playerMenu() {
        return [prestigePlayerMenu, nickPlayerMenu, ...customPlayerEntries()];
    },
    // {event} {eventtime} {prestige} for the scoreboard (a line starting with {?} hides while "none"/0).
    hud(player) {
        return { ...boostHud(), prestige: prestigeLevel(player) };
    },
});

command({ name: "automation", description: "Server automation: broadcasts, join messages, border, events, menus", permission: "admin" }, (ctx) =>
    flow(ctx.player, (p) => openServerHub(p, undefined)),
);
