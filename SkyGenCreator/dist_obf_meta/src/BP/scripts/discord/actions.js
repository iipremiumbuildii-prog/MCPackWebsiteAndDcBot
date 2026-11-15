// discord/actions.js - the bridge handlers that are not gives: bans, unbans and kicks (staff/punish.js,
// so they show in the Staff Actions log and a ban works on an offline name), the console (RCON: one
// command run as the server), chat from Discord, link results, unlinks and the package list.
//
// The console is reachable ONLY through the bridge, and the bridge only accepts the link pack (see
// bridge.js): no player, command block or NPC can run anything through it. Admins can switch it off
// in game (Discord Link > Settings).
import { world } from "@minecraft/server";
import { keepCommandGive } from "../anticheat/items_permit.js";
import { warnThrottled } from "../core/events.js";
import { addLog } from "../staff/logs.js";
import { fmtLeft } from "../staff/config.js";
import { banPlayer, kickFor, REFUSED, unban } from "../staff/punish.js";
import { now, onCommand } from "./bridge.js";
import { dset } from "./config.js";
import { NEVER_JOINED, resolveTarget } from "./deliver.js";
import { onLinkResult, onUnlink } from "./links.js";
import { announcePackages } from "./packages.js";
import { cap, plain } from "./protocol.js";
import { syncBans } from "./relay.js";

// A console command or a kick is about NOW: one that waited on the bot while the server was away
// (it re-sends until it hears back) is refused when it finally arrives, not run hours later.
export const STALE_MS = 10 * 60 * 1000;
// Discord chat shown in game: at most CHAT_IN_MAX lines per CHAT_IN_WINDOW_MS from all of Discord
// together (the bot limits each member; a raid of many accounts must not flood the game's chat).
export const CHAT_IN_MAX = 12;
export const CHAT_IN_WINDOW_MS = 6000;

const done = (detail) => ({ ok: true, status: "done", detail });
const failed = (detail) => ({ ok: false, status: "failed", detail });
const staffName = (cmd) => `Discord (${cmd.by})`;
let chatIn = []; // ms of the Discord lines shown lately

/** Why a time-critical command is too old to apply, or undefined (no `at` = trust the bot). */
function tooOld(cmd) {
    if (typeof cmd.at !== "number") return undefined;
    const age = now() - cmd.at;
    if (age <= STALE_MS) return undefined;
    return `not done: it was sent ${Math.round(age / 60000)} minutes ago, while the server was not connected - send it again if it is still wanted`;
}

function banTarget(t) {
    const r = resolveTarget(t);
    return r.name ? { id: r.id, name: r.name, known: r.known } : undefined;
}

export function handleBan(cmd) {
    const target = banTarget(cmd.target);
    if (!target) return failed("no such player");
    const { rec, kicked } = banPlayer(target, { seconds: cmd.seconds, reason: cmd.reason, byName: staffName(cmd) });
    syncBans(false); // made from Discord: the bot logs it itself, not echoed back as an in-game ban
    let how;
    if (kicked !== undefined) how = kicked ? " and kicked" : `, but ${REFUSED.toLowerCase()}`;
    else how = target.known ? " (offline - it applies when they join)" : ` (${target.name} ${NEVER_JOINED}; it applies if that name ever joins)`;
    return done(`banned ${target.name} (${fmtLeft(rec.until)})${how}`);
}

export function handleUnban(cmd) {
    const t = cmd.target;
    const rec = (t.playerId && unban(t.playerId, staffName(cmd))) || (t.name && unban(t.name, staffName(cmd)));
    syncBans(false);
    return rec ? done(`unbanned ${rec.n}`) : failed(`${t.name ?? t.playerId} is not banned`);
}

export function handleKick(cmd) {
    const old = tooOld(cmd);
    if (old) return failed(old);
    const r = resolveTarget(cmd.target);
    if (!r.player) return failed(`${r.name} is not online`);
    return kickFor(r.player, cmd.reason, staffName(cmd)) ? done(`kicked ${r.player.name}`) : failed(`${r.player.name}: ${REFUSED}`);
}

export function handleConsole(cmd) {
    if (!dset().console) return failed("console commands from Discord are turned off in game (Discord Link > Settings)");
    const old = tooOld(cmd);
    if (old) {
        addLog("cmd", staffName(cmd), cap(`/${cmd.command} (from Discord, NOT run: too old)`, 180));
        return failed(old);
    }
    addLog("cmd", staffName(cmd), cap(`/${cmd.command} (from Discord)`, 180));
    console.warn(`[SkyGen] Discord console (${cmd.by}): /${cmd.command}`);
    keepCommandGive(cmd.command); // a "give" from staff: the anti-cheat's Illegal Items never takes it back
    try {
        const res = world.getDimension("minecraft:overworld").runCommand(cmd.command);
        const n = res?.successCount ?? 0;
        return done(n > 0 ? `ran: ${n} succeeded` : "ran, but it changed nothing (0 succeeded)");
    } catch (e) {
        return failed(`the game refused it: ${cap(plain(e?.message ?? e), 200)}`);
    }
}

export function handleChat(cmd) {
    if (!dset().chatToGame) return done("not shown: Discord chat in game is turned off");
    const t = now();
    chatIn = chatIn.filter((x) => t - x < CHAT_IN_WINDOW_MS);
    if (chatIn.length >= CHAT_IN_MAX) return done("not shown: too much Discord chat at once");
    chatIn.push(t);
    try {
        world.sendMessage(`§9[Discord]§r §f${cmd.author}§7: §f${cmd.text}`);
    } catch (e) {
        warnThrottled("discord.chat", e);
        return failed("could not be shown");
    }
    return done("shown in game");
}

onCommand("mod.ban", handleBan);
onCommand("mod.unban", handleUnban);
onCommand("mod.kick", handleKick);
onCommand("console", handleConsole);
onCommand("chat", handleChat);
onCommand("link.result", onLinkResult);
onCommand("unlink", onUnlink);
onCommand("packages.list", () => done(`sent the list of ${announcePackages()} package(s)`));
