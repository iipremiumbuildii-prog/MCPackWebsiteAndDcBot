// social/chat.js - chat tags: "[Miner] [Vikings] Steve: hello". Every chat message is rebuilt with the
// pieces the name tag shows (prestige tag, rank prefix, nickname, team) - see eco/ranks.js
// chatNameParts and the pure formatting in chat_format.js.
//
// world.beforeEvents.chatSend is a BETA API: it exists only when the manifest asks for the beta
// @minecraft/server and the world has the "Beta APIs" experiment on. On the stable API the signal is
// simply missing, initChat() does nothing, and chat stays vanilla.
//
// The before-event runs in restricted (read-only) mode, so the handler only cancels the vanilla line
// and hands the rest to system.run. Commands (/team chat, /sc) never reach this event. A message
// that already has `targets` (directed at some players, not broadcast) is left entirely to the game:
// rebuilding it could turn a private line into something that reads like public chat.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { platformIconsOn, shownPlatformIcon } from "../core/platform.js";
import { setSetting } from "../core/settings.js";
import { addNameTagPart, applyPrefix, chatNameParts } from "../eco/ranks.js";
import { isVanished } from "../staff/config.js";
import { cleanChatText, formatChatLine, plainChatLine, VANISH_HOLD_NOTE, vanishCheck } from "./chat_format.js";

const vanishPending = new Map(); // player id -> { text, tick } (see vanishCheck)
let active = false;

// The device icon (core/platform.js): alone on a second line of the name tag, and in front of the
// name in chat (deliver below). eco/ranks.js applyPrefix writes the tag on every spawn and every
// rank / nick / team / class change, so the line is rebuilt with the rest and nothing polls it.
addNameTagPart((player) => {
    const icon = shownPlatformIcon(player);
    return icon ? { below: `§f${icon}` } : undefined;
});

// The admin switch for both (Chat Ranks screen). Vanished staff keep their empty tag; reappearing
// rebuilds it (staff/control.js setVanish), so it picks up the switch then.
export function setPlatformIcons(on) {
    setSetting("platformIcons", !!on);
    for (const p of world.getAllPlayers()) if (!isVanished(p)) applyPrefix(p);
    return platformIconsOn();
}

// True once chat tags are running (the beta chat event exists).
export function chatTagsActive() {
    return active;
}

export function initChat() {
    const signal = /** @type {any} */ (world.beforeEvents).chatSend;
    if (!signal || active) return active;
    signal.subscribe(onChatSend);
    world.afterEvents.playerLeave.subscribe((ev) => vanishPending.delete(ev.playerId));
    active = true;
    return true;
}

// The anti-cheat chat checks (anticheat/chat.js) see every line first, once, before it is rebuilt:
// guard(ev) -> true drops it, a string is sent instead of the typed text, anything else lets it by.
let guard;

export function setChatGuard(fn) {
    guard = fn;
}

function onChatSend(ev) {
    const verdict = guard?.(ev);
    if (verdict === true) {
        ev.cancel = true;
        return;
    }
    if (ev.targets) return;
    const sender = ev.sender;
    const name = sender.name;
    const raw = typeof verdict === "string" ? verdict : ev.message;
    ev.cancel = true;
    system.run(() => deliver(sender, name, raw));
}

function deliver(sender, name, raw) {
    const text = cleanChatText(raw);
    if (!text) return; // nothing but formatting codes
    let line;
    try {
        if (sender.isValid && isVanished(sender) && vanishCheck(vanishPending, sender.id, text, system.currentTick) === "hold") {
            sender.sendMessage(VANISH_HOLD_NOTE);
            return;
        }
        line = sender.isValid ? formatChatLine({ ...chatNameParts(sender), icon: shownPlatformIcon(sender) }, text) : plainChatLine(name, text);
    } catch (e) {
        warnThrottled("social.chat", e);
        line = plainChatLine(name, text);
    }
    world.sendMessage(line);
}
