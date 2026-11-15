// discord/menu_player.js - the player's "Link Discord" screen (player menu > Money & Ranks, or /link
// with no code): how linking works, the code box, the linked status and Unlink.
import { confirm, info, menu, modal } from "../core/ui.js";
import { keyName } from "../crates/store.js";
import { linkState } from "./bridge.js";
import { dailyActive, dailyCrate, dailyKeyCount } from "./daily.js";
import { linkOf, NOT_SET_UP, removeLink, requestLink } from "./links.js";

export const PLAYER_BUTTONS = {
    enter: "Enter My Code\n§8from /connect on Discord",
    unlink: "§cUnlink\n§8disconnect from Discord",
};

function since(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}

/** @param {import("@minecraft/server").Player} player */
export function openLinkScreen(player, back) {
    const link = linkOf(player.id);
    const state = linkState();
    const again = () => openLinkScreen(player, back);
    const daily = dailyActive() ? dailyCrate() : undefined;
    let body;
    if (link) {
        body =
            `§7Your account is linked to Discord as §f${link.tag}§7 (since ${since(link.at)}).\n\n` +
            (daily ? `§aYou get a free daily crate key§7 (§f${dailyKeyCount()}x ${keyName(daily)}§7) every day you play.\n\n` : "") +
            "§7Anything the staff send you from Discord arrives here - even while you are offline, it waits for your next join.\n\n" +
            "§7Not your Discord account? Tap §cUnlink§7.";
    } else {
        body =
            (daily ? `§aLink to get a free daily crate key!§7 (§f${dailyKeyCount()}x ${keyName(daily)}§7 every day you play)\n\n` : "") +
            "§7Link your Minecraft account to your Discord account:\n\n" +
            "§f1.§7 On our Discord server, type §f/connect§7.\n" +
            "§f2.§7 The bot gives you a 6-character code. It works for 10 minutes.\n" +
            "§f3.§7 Type §f/link CODE§7 in chat here, or tap §fEnter My Code§7.\n\n" +
            "§eOnly use a code you got yourself.§7 A code from someone else links your account to THEIR Discord.";
        if (!state.present) body += `\n\n§c${NOT_SET_UP}`;
        else if (!state.ok) body += "\n\n§eThe Discord bot can't be reached right now - try again later.";
    }
    return menu(player, {
        title: "Link Discord",
        body,
        buttons: [
            !link && state.present && { text: PLAYER_BUTTONS.enter, run: () => enterCode(player, again) },
            link && { text: PLAYER_BUTTONS.unlink, run: () => unlinkFlow(player, again) },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
}

async function enterCode(player, back) {
    const res = await modal(player, {
        title: "Link Discord",
        submit: "Link",
        fields: [{ key: "code", type: "text", label: "Your code from /connect on Discord", placeholder: "ABC123" }],
    });
    if (!res) return back();
    requestLink(player, res.code);
    return undefined; // the answer arrives in chat
}

async function unlinkFlow(player, back) {
    const link = linkOf(player.id);
    if (!link) return back();
    const yes = await confirm(player, "Unlink Discord", `§7Disconnect your account from §f${link.tag}§7?\n\nYou can link again any time with a new code.`, "Unlink");
    if (!yes) return back();
    if (removeLink(player.id, player.name)) info(player, "Your account is no longer linked to Discord.");
    return back();
}
