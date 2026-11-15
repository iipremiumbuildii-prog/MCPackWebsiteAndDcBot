// discord/links.js - Minecraft <-> Discord account links. A player gets a 6-character code from the
// bot's /connect on Discord and types /link CODE here; this pack asks the bot (link.request) and the
// bot answers (link.result). The bot owns the links; this Store is the game's copy, for the menus.
//
// Codes are rate limited here as well as on the bot: one try every LINK_GAP_MS and LINK_TRIES per
// LINK_WINDOW_MS per player, and one request in flight at a time (LINK_TIMEOUT_MS until "no answer").
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { err, info, ok } from "../core/ui.js";
import { getKnown } from "../staff/players.js";
import { linkState, now, sendEvent } from "./bridge.js";
import { normaliseCode } from "./protocol.js";

export const LINK_GAP_MS = 5000;
export const LINK_TRIES = 5;
export const LINK_WINDOW_MS = 10 * 60 * 1000;
export const LINK_TIMEOUT_MS = 30000;
export const NOT_SET_UP = "Discord link isn't set up on this server.";

export const NOT_YOU = "§7Not your Discord account? Unlink it now: menu > Money & Ranks > Link Discord (or /link).";
const FALLBACK_ERROR = "That code is wrong or has expired. Get a new code with /connect on Discord.";

// playerId -> { n: name, tag: Discord name, at: ms, bn: the name the BOT last heard (link request or join) }
const links = new Store("discord_links", () => ({}));
const inFlight = new Map(); // playerId -> { code, at, name }
const tries = new Map(); // playerId -> [ms]

export function linkOf(playerId) {
    const r = playerId ? links.data[playerId] : undefined;
    return r ? { id: playerId, ...r } : undefined;
}

export function listLinks() {
    return Object.entries(links.data)
        .map(([id, r]) => ({ id, ...r }))
        .sort((a, b) => String(a.n).localeCompare(String(b.n)));
}

export function linkCount() {
    return Object.keys(links.data).length;
}

export function waitingFor(playerId) {
    return inFlight.get(playerId);
}

function online(playerId) {
    return world.getAllPlayers().find((p) => p.id === playerId);
}

function nameOf(playerId) {
    return online(playerId)?.name ?? getKnown(playerId)?.n ?? links.data[playerId]?.n ?? "?";
}

/** Why this player may not try a code right now, or undefined. Counts the try when allowed. */
function rateLimited(playerId) {
    const t = now();
    const list = (tries.get(playerId) ?? []).filter((x) => t - x < LINK_WINDOW_MS);
    tries.set(playerId, list);
    if (list.length && t - list[list.length - 1] < LINK_GAP_MS) return "Wait a few seconds before trying again.";
    if (list.length >= LINK_TRIES) return "Too many tries. Wait a few minutes, then get a new code with /connect on Discord.";
    list.push(t);
    return undefined;
}

/**
 * The player typed a code (/link CODE or the Link Discord screen). Tells them what happens and
 * returns true when the code went to Discord.
 */
export function requestLink(player, rawCode) {
    const no = (text) => {
        err(player, text);
        return false;
    };
    const state = linkState();
    if (!state.present) return no(NOT_SET_UP);
    if (!state.ok) return no("The Discord bot can't be reached right now. Try again in a few minutes.");
    const code = normaliseCode(rawCode);
    if (!code) return no("That isn't a link code. Codes are 6 letters and numbers - use /connect on Discord to get one.");
    const busy = inFlight.get(player.id);
    if (busy && now() - busy.at < LINK_TIMEOUT_MS) return no("Still checking your last code - one moment.");
    const why = rateLimited(player.id);
    if (why) return no(why);
    inFlight.set(player.id, { code, at: now(), name: player.name });
    sendEvent("link.request", { code, playerId: player.id, name: player.name }, { keep: true });
    info(player, `Checking code §f${code}§7 with Discord...`);
    return true;
}

/** A request with no answer after LINK_TIMEOUT_MS: tell the player once and let them try again. */
export function expireRequests() {
    const t = now();
    for (const [id, r] of inFlight) {
        if (t - r.at < LINK_TIMEOUT_MS) continue;
        inFlight.delete(id);
        const p = online(id);
        if (p) err(p, "Discord didn't answer in time. Try /link again in a minute.");
    }
}

/** The bot's reason as one sentence for the player (the bot already writes whole sentences). */
function sentence(text) {
    const t = String(text ?? "").trim();
    if (!t) return FALLBACK_ERROR;
    return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** link.result from the bot. */
export function onLinkResult(cmd) {
    const pending = inFlight.get(cmd.playerId);
    const mine = pending && pending.code === cmd.code;
    if (mine) inFlight.delete(cmd.playerId);
    const player = online(cmd.playerId);
    if (!cmd.ok) {
        // the bot's error is already the whole advice: shown as it is, nothing added after it
        const why = sentence(cmd.error);
        if (player) err(player, `Linking didn't work. ${why}`);
        return { ok: true, status: "done", detail: `not linked (${why})${player ? "" : " - player offline"}` };
    }
    const tag = cmd.discordTag || "a Discord user";
    // bn: the bot stored the name sent with the request (relay.js tells it about a later rename)
    links.data[cmd.playerId] = { n: nameOf(cmd.playerId), tag, at: now(), bn: (mine && pending.name) || nameOf(cmd.playerId) };
    links.flush(); // at once: the bot already counts them as linked
    if (player) {
        ok(player, `Linked! Your account is connected to Discord as §f${tag}§a.`);
        // a code someone else handed out links THEIR Discord account: name it, and the way back
        player.sendMessage(NOT_YOU);
    }
    return { ok: true, status: "done", detail: `linked ${nameOf(cmd.playerId)} to ${tag}` };
}

/** Drop a link. `tellBot`: the game made the change (a player or an admin), so the bot is told. */
export function removeLink(playerId, by, tellBot = true) {
    const rec = links.data[playerId];
    if (!rec) return false;
    delete links.data[playerId];
    links.flush();
    if (tellBot) sendEvent("unlink", { playerId, name: rec.n, by: String(by ?? "game") }, { keep: true });
    return true;
}

/** unlink from the bot (/unlink on Discord, or a staff member there). */
export function onUnlink(cmd) {
    const had = removeLink(cmd.playerId, cmd.by, false);
    inFlight.delete(cmd.playerId);
    const player = online(cmd.playerId);
    if (had && player) info(player, "Your Discord link was removed.");
    return { ok: true, status: "done", detail: had ? "unlinked" : "was not linked here" };
}

/** A player's name changed (seen on join): keep the stored copy current. */
export function refreshLinkName(player) {
    const rec = links.data[player.id];
    if (rec && rec.n !== player.name) {
        rec.bn ??= rec.n; // a link made before bn existed: the bot still has the old name
        rec.n = player.name;
        links.save();
    }
}

/** True when this player is linked and the bot has an older name for them (it learns names from joins). */
export function botNameStale(player) {
    const rec = links.data[player.id];
    return !!rec && (rec.bn ?? rec.n) !== player.name;
}

/** A join with this name reached the link pack: the bot has it now. */
export function botHeardName(playerId, name) {
    const rec = links.data[playerId];
    if (rec && rec.bn !== name) {
        rec.bn = name;
        links.save();
    }
}

/** Reset part: drop this player's link (and tell the bot). */
export function dropLink(playerId, by) {
    inFlight.delete(playerId);
    tries.delete(playerId);
    return removeLink(playerId, by, true);
}
