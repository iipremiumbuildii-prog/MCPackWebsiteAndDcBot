// discord/index.js - SkyGen Creator's half of the Discord bot (DISCORD_CONTRACT.md). The bot runs on a
// VPS; the SkyGen Discord Link pack (BDS only) carries its commands here as "sg:discord" script events
// and this module's events back as "sglink:out". This module never imports @minecraft/server-net, so
// the pack keeps working on Realms and normal worlds - there it just says the link isn't set up.
//
//   bridge.js     receiving (source check, validation, dedupe), answering, sending, connection state
//   protocol.js   message rules (pure)            frames.js    messages over 2000 characters (pure)
//   links.js      /link codes and the linked accounts
//   deliver.js    give.* + offline deliveries      actions.js   bans, kicks, console, chat, unlink
//   packages.js   admin-made bundles               give.js      handing things to an online player
//   relay.js      chat / joins / status / in-game bans to Discord
//   menu_*.js     the screens                      config.js    the module's settings
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { addResetPart } from "../core/reset.js";
import { flow } from "../core/ui.js";
import "./actions.js"; // registers the bridge handlers for bans, kicks, console, chat, links, packages
import { initBridge, onConnect } from "./bridge.js";
import { cancelPendingFor, deliverSoon, sweepPending } from "./deliver.js";
import { dropLink, expireRequests, refreshLinkName, requestLink } from "./links.js";
import { openDiscordAdmin, showStatus, statusLines } from "./menu_admin.js";
import { openLinkScreen } from "./menu_player.js";
import { announcePackages } from "./packages.js";
import { plain } from "./protocol.js";
import { announceJoin, sendStatus, syncBans, watchChat, watchLeaves, watchMutes } from "./relay.js";

function onSpawn(ev) {
    if (!ev.initialSpawn) return;
    const player = ev.player;
    refreshLinkName(player);
    announceJoin(player);
    deliverSoon(player);
}

function init() {
    initBridge();
    world.afterEvents.playerSpawn.subscribe(safe("discord.spawn", onSpawn));
    watchLeaves();
    watchChat();
    watchMutes();
    onConnect(() => announcePackages());
    syncBans(false); // what is banned now is not news
    every(20, "discord.links", expireRequests);
    every(100, "discord.bans", () => syncBans(true));
    every(100, "discord.deliver", sweepPending);
    every(600, "discord.status", sendStatus);
}

registerModule({
    id: "discord",
    init,
    playerMenu: {
        text: "Link Discord\n§8connect your account",
        icon: "textures/ui/chat_send",
        group: "economy", // with the other account things (Money & Ranks)
        open: (player, back) => openLinkScreen(player, back),
    },
    adminMenu: {
        id: "discord",
        text: "Discord Link\n§8bot, packages, links",
        icon: "textures/ui/chat_send",
        category: "server",
        open: (player, back) => openDiscordAdmin(player, back),
    },
});

command(
    {
        name: "link",
        description: "Link your account to Discord: /link CODE (get the code with /connect on Discord)",
        params: [{ name: "code", type: "string", optional: true }],
    },
    (ctx, code) => {
        if (code) requestLink(ctx.player, code);
        else flow(ctx.player, (p) => openLinkScreen(p, undefined));
    },
);

command(
    { name: "discord", description: "Discord bot status (admins)", permission: "admin", console: true },
    (ctx) => {
        if (ctx.player) return showStatus(ctx.player);
        // the server console: the same lines, without colour codes
        for (const line of statusLines()) console.warn(`[SkyGen] ${plain(line)}`);
        return undefined;
    },
);

// Reset: the player's Discord link (the bot is told) and deliveries still waiting for them (the bot
// hears they were cancelled). Unticked by default - a reset of progress keeps who they are on Discord.
addResetPart({
    id: "discord",
    label: "Discord link and waiting deliveries",
    on: false,
    order: 95,
    world: (t) => {
        dropLink(t.id, "reset");
        cancelPendingFor(t.id, t.name, "the player was reset");
    },
});
