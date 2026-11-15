// koth/activity.js - who may earn from a hill or an AFK zone, and the "idle" flag KOTH uses.
//
// Idle = has not TURNED their view for a while. Position is deliberately ignored: a water stream, a
// piston or a minecart can keep an AFK body moving on a hill all night, but nothing in the game turns
// a player's head for them. The one thing that does is world/antiidle.js: it turns an idle player's
// view by 0.5 degrees and back to dodge the server's idle kick. LOOK_DEGREES is ten times that, so
// the nudge can never make an idle player look active here - and AFK zones do not use this flag at
// all, so the nudge can never cost anyone an AFK reward either.
import { GameMode, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { suspendHud } from "../hud/hud.js";

export const VANISH_FLAG = "sg:vanish"; // staff/config.js sets it on vanished staff
export const LOOK_DEGREES = 5;

const looks = new Map(); // player.id -> { rx, ry, at: tick of the last real look around }

function turned(a, b) {
    const d = Math.abs(a - b) % 360;
    return Math.min(d, 360 - d);
}

// Called once a second for every online player (hills.js).
export function sampleLook(player, tick) {
    let rot;
    try {
        rot = player.getRotation();
    } catch (e) {
        warnThrottled("koth.activity.rotation", e);
        return;
    }
    const s = looks.get(player.id);
    if (!s || turned(rot.x, s.rx) > LOOK_DEGREES || turned(rot.y, s.ry) > LOOK_DEGREES) {
        looks.set(player.id, { rx: rot.x, ry: rot.y, at: tick });
    }
}

export function idleSecondsOf(player, tick) {
    const s = looks.get(player.id);
    return s ? Math.floor((tick - s.at) / 20) : 0;
}

export function isIdle(player, tick, limitSeconds) {
    return limitSeconds > 0 && idleSecondsOf(player, tick) >= limitSeconds;
}

export function isVanished(player) {
    return player.getDynamicProperty(VANISH_FLAG) === true;
}

// Creative can fly and cannot be hurt; spectator is invisible and passes through walls.
export function inPlayMode(player) {
    const mode = player.getGameMode();
    return mode !== GameMode.Creative && mode !== GameMode.Spectator;
}

// May this player earn from an AFK zone? (Vanished staff and creative/spectator never do.)
export function canEarn(player) {
    return player.isValid && !isVanished(player) && inPlayMode(player);
}

// May this player capture, contest or be paid on a hill? Everything above, and not idle. A player
// who fails this is ignored completely - they do not contest a hill either, so a vanished admin or an
// AFK alt parked on a hill cannot freeze it for everyone else.
export function canPlayHill(player, tick, idleLimit) {
    return canEarn(player) && !isIdle(player, tick, idleLimit);
}

export function forgetLooks(playerId) {
    looks.delete(playerId);
}

world.afterEvents.playerLeave.subscribe((ev) => forgetLooks(ev.playerId));

// The action bar is shared with the scoreboard in its action-bar mode: suspendHud() makes the board
// stand aside for 1.5 seconds, and this is re-sent every second while it matters.
export function actionBar(player, text) {
    try {
        suspendHud(player, 30);
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("koth.actionbar", e);
    }
}
