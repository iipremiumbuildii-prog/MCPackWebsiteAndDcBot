// discord/relay.js - what the game tells Discord on its own: chat lines, joins and leaves, a status
// line every 30 s, and bans / unbans made in game (for the bot's log channel).
//
// Chat to Discord respects the game's chat rules: a muted player (anticheat/chat.js), a line the chat
// guard dropped (its chatVerdict; a lowered line goes out lowered), a vanished staff member and a
// private (targeted) line are never sent; colour codes are stripped, the length capped,
// @everyone / @here defused, and each player is held to CHAT_BURST lines per CHAT_WINDOW_MS.
// Vanished staff never show up in joins, leaves or the online list either.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { isVanished } from "../staff/config.js";
import { measureTps } from "../staff/logs.js";
import { listBans } from "../staff/punish.js";
import { linkState, now, sendEvent } from "./bridge.js";
import { dset } from "./config.js";
import { asciiJson } from "./frames.js";
import { botHeardName, botNameStale } from "./links.js";
import { BOT_BAN_MAX_SECONDS, forDiscord } from "./protocol.js";

export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 10000;
export const STATUS_NAMES_MAX = 400; // the bot takes up to 1000
const STATUS_NAMES_CHARS = 14000; // the whole status event stays under the link pack's 16000

/** @type {(player: import("@minecraft/server").Player) => number} */
let muteLeft = () => 0; // anticheat/chat.js muteLeft, once it has loaded (see watchMutes)
/** @type {(player: import("@minecraft/server").Player, message: string) => true | string | undefined} */
let chatVerdict = () => undefined; // anticheat/chat.js chatVerdict: what the chat guard did with a line
const burst = new Map(); // player id -> [ms]
const lastLine = new Map(); // player id -> { text, at }

// Loaded lazily: the chat checks belong to another module, and this one must keep working when that
// module is missing or renamed (a broken static import would stop the whole pack from loading).
export function watchMutes() {
    import("../anticheat/chat.js")
        .then((m) => {
            if (typeof m.muteLeft === "function") muteLeft = m.muteLeft;
            if (typeof m.chatVerdict === "function") chatVerdict = m.chatVerdict;
        })
        .catch(() => undefined);
}

function allowedChat(player, text) {
    const t = now();
    const list = (burst.get(player.id) ?? []).filter((x) => t - x < CHAT_WINDOW_MS);
    burst.set(player.id, list);
    if (list.length >= CHAT_BURST) return false;
    const last = lastLine.get(player.id);
    if (last && last.text === text && t - last.at < CHAT_WINDOW_MS) return false; // a repeat
    list.push(t);
    lastLine.set(player.id, { text, at: t });
    return true;
}

/**
 * One chat line, a tick after it was typed (the chat rules have had their say by then). The chat
 * guard's verdict wins: a line it dropped (spam, repeats, links, mention floods) is never sent, and
 * one it lowered (caps) goes out lowered - Discord sees what the game showed.
 */
export function relayChat(player, message) {
    if (!dset().chatToDiscord || !linkState().present) return false;
    if (!player?.isValid || isVanished(player)) return false;
    let shown = message;
    try {
        const verdict = chatVerdict(player, message); // read even when muted: each verdict is handed out once
        if (verdict === true || muteLeft(player) > 0) return false;
        if (typeof verdict === "string") shown = verdict;
    } catch (e) {
        warnThrottled("discord.mute", e);
    }
    const text = forDiscord(shown);
    if (!text || !allowedChat(player, text)) return false;
    return sendEvent("chat", { name: player.name, text });
}

function onChatSend(ev) {
    if (ev.targets) return; // a private line stays private
    const { sender, message } = ev;
    system.run(() => relayChat(sender, message));
}

export function watchChat() {
    const signal = /** @type {any} */ (world.beforeEvents).chatSend;
    if (signal) signal.subscribe(onChatSend);
    world.afterEvents.playerLeave.subscribe((ev) => {
        burst.delete(ev.playerId);
        lastLine.delete(ev.playerId);
    });
}

// --- joins and leaves -----------------------------------------------------------------------------

/**
 * A join for the bot: shown in Discord when join/leave logging is on. With it off, a LINKED player
 * whose name the bot has not heard yet still gets a `quiet` join, only so /whois and the logs learn
 * the new name (the bot must not post a quiet join). Vanished staff send nothing at all: a bot that
 * did not know `quiet` would show them.
 */
export function announceJoin(player) {
    if (isVanished(player)) return false;
    const loud = dset().joinLeave === true;
    if (!loud && !botNameStale(player)) return false;
    const sent = sendEvent("join", { name: player.name, playerId: player.id, ...(loud ? {} : { quiet: true }) });
    if (sent) botHeardName(player.id, player.name);
    return sent;
}

export function watchLeaves() {
    // the before-event still has the player, so the vanish flag can be read (read-only is fine)
    world.beforeEvents.playerLeave.subscribe((ev) => {
        const p = ev.player;
        const info = { name: p.name, playerId: p.id, hidden: isVanished(p) };
        system.run(() => {
            if (dset().joinLeave && !info.hidden) sendEvent("leave", { name: info.name, playerId: info.playerId });
        });
    });
}

// --- status ---------------------------------------------------------------------------------------

export function sendStatus() {
    if (!linkState().present) return false;
    const names = world
        .getAllPlayers()
        .filter((p) => !isVanished(p))
        .map((p) => p.name);
    // every name (a long list goes as frames) up to the event's size; count always has the full number
    const online = [];
    let size = 0;
    for (const n of names.slice(0, STATUS_NAMES_MAX)) {
        size += asciiJson(n).length + 1;
        if (size > STATUS_NAMES_CHARS) break;
        online.push(n);
    }
    const tps = Math.round(measureTps() * 10) / 10;
    return sendEvent("status", { online, count: names.length, tps });
}

// --- bans made in game ----------------------------------------------------------------------------
// staff/punish.js has no ban hook, so its ban list is compared with the last look. A ban is matched by
// name + time, so a name ban moving onto the player's id when they join is not a new ban. Bans made
// from Discord call syncBans(false) right away and are never echoed back.

let knownBans; // signature -> { n, id, by, r, at, until }

const sig = (b) => `${String(b.n).toLowerCase()}|${b.at}`;

export function syncBans(emit = true) {
    let list;
    try {
        list = listBans();
    } catch (e) {
        warnThrottled("discord.bans", e);
        return;
    }
    const next = new Map(list.map((b) => [sig(b), { n: b.n, id: b.id, by: b.by, r: b.r, at: b.at, until: b.until }]));
    if (knownBans && emit && dset().banLog) {
        for (const [k, b] of next) {
            if (knownBans.has(k) || String(b.by).startsWith("Discord")) continue;
            // 0 = permanent; the bot takes up to 10 years
            const seconds = b.until ? Math.min(BOT_BAN_MAX_SECONDS, Math.max(1, Math.round((b.until - b.at) / 1000))) : 0;
            sendEvent("ban", { name: b.n, playerId: b.id, by: b.by, reason: forDiscord(b.r, 200), seconds }, { keep: true });
        }
        for (const [k, b] of knownBans) {
            if (next.has(k)) continue;
            const expired = !!b.until && b.until <= Date.now();
            sendEvent("unban", { name: b.n, playerId: b.id, expired }, { keep: true });
        }
    }
    knownBans = next;
}
