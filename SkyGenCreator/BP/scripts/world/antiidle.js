// world/antiidle.js — a best-effort guard against the server's idle kick ("You have been idle for
// too long."). That kick is a SERVER setting (player-idle-timeout in server.properties on a
// dedicated server), and the reliable fix is to set it to 0 there. A script cannot press keys for a
// player; what it can do is move their view, which makes the client report a changed rotation. A
// player who has not moved or looked around for a while gets their view turned by half a degree,
// back and forth, so it never drifts. Whether the server counts that as activity is NOT verified
// in a real game - it is harmless if it does not.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { settings } from "../core/settings.js";

const MOVED_BLOCKS = 0.05;
const MOVED_DEGREES = 2; // the nudge is 0.5 degrees, so it never counts as the player moving

const still = new Map(); // player.id -> { x, y, z, rx, ry, since, nudgedAt, flip }

// Players who are MEANT to stand still (koth/afk_cmd.js: anyone in an AFK zone) are nudged even when
// the admin switched the nudge off for everyone else - an AFK reward must not end in an idle kick.
// Late-bound so this file never imports koth/.
let keepAlive;

/** fn(player) -> true: always nudge this player, whatever the antiIdleNudge setting says. */
export function setIdleKeepAlive(fn) {
    keepAlive = typeof fn === "function" ? fn : undefined;
}

function mustKeepAlive(player) {
    try {
        return keepAlive?.(player) === true;
    } catch (e) {
        warnThrottled("antiidle.keepalive", e);
        return false;
    }
}

function turned(a, b) {
    const d = Math.abs(a - b) % 360;
    return Math.min(d, 360 - d);
}

function hasMoved(prev, loc, rot) {
    return (
        Math.abs(loc.x - prev.x) > MOVED_BLOCKS ||
        Math.abs(loc.y - prev.y) > MOVED_BLOCKS ||
        Math.abs(loc.z - prev.z) > MOVED_BLOCKS ||
        turned(rot.x, prev.rx) > MOVED_DEGREES ||
        turned(rot.y, prev.ry) > MOVED_DEGREES
    );
}

/** Seconds this player has been standing still without looking around (0 when active). */
export function idleSeconds(player) {
    const prev = still.get(player.id);
    return prev ? Math.floor((system.currentTick - prev.since) / 20) : 0;
}

function check(player, now, afterTicks, everyTicks) {
    const loc = player.location;
    const rot = player.getRotation();
    const prev = still.get(player.id);
    if (!prev || hasMoved(prev, loc, rot)) {
        still.set(player.id, { x: loc.x, y: loc.y, z: loc.z, rx: rot.x, ry: rot.y, since: now, nudgedAt: 0, flip: false });
        return;
    }
    if (now - prev.since < afterTicks || now - prev.nudgedAt < everyTicks) return;
    if (player.isSleeping) return; // a teleport would throw them out of bed
    prev.flip = !prev.flip;
    prev.nudgedAt = now;
    player.teleport(loc, {
        dimension: player.dimension,
        rotation: { x: prev.rx, y: prev.ry + (prev.flip ? 0.5 : 0) },
        checkForBlocks: false,
    });
}

export function initAntiIdle() {
    every(100, "antiidle.sweep", () => {
        const s = settings();
        const all = world.getAllPlayers();
        const players = s.antiIdleNudge ? all : all.filter(mustKeepAlive);
        if (!players.length) {
            if (still.size) still.clear();
            return;
        }
        const now = system.currentTick;
        const afterTicks = Math.max(30, s.antiIdleAfterSeconds) * 20;
        const everyTicks = Math.max(30, s.antiIdleEverySeconds) * 20;
        for (const player of players) {
            try {
                check(player, now, afterTicks, everyTicks);
            } catch (e) {
                warnThrottled("antiidle.player", e);
            }
        }
    });
    world.afterEvents.playerLeave.subscribe((ev) => still.delete(ev.playerId));
}
