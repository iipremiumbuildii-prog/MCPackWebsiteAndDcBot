// koth/afk_cmd.js - /afk: go to the AFK area and back.
//
//   /afk          -> teleported (world/warps.js requestTeleport: the usual warm-up, the anti-cheat
//                    "move" exemption through anticheat/movement_exempt.js -> anticheat/core.js exempt(),
//                    the void rescue) to the AFK area the admin picked (AFK Zones > /afk goes to), else the
//                    first AFK zone. Refused with a reason when no AFK zone exists, in combat
//                    (world/combat.js), in a duel (pvp/duels.js) or in a boss arena fight
//                    (bosses/gates_session.js).
//   /afk again    -> back to where they typed it. Walking out of the area ends it too.
// Rewards are afk.js's: anyone standing in an AFK zone is paid, /afk is just the way there. While a
// player stands in an AFK zone, world/antiidle.js keeps nudging them even when the admin switched the
// nudge off for everyone else, so the server's idle kick does not throw an AFK player out.
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { err, info } from "../core/ui.js";
import { setIdleKeepAlive } from "../world/antiidle.js";
import { combatSecondsLeft, inCombat } from "../world/combat.js";
import { requestTeleport } from "../world/warps.js";
import { inDuel } from "../pvp/duels.js";
import { BOSSES } from "../bosses/data.js";
import { inArena, sessionOf } from "../bosses/gates_session.js";
import { AFK_PREFIX, afkIntervalSeconds, afkZoneAt } from "./afk.js";
import { canEarn } from "./activity.js";
import { destOf } from "./area.js";
import { afkCfg, clock, getAfkZone, listAfkZones, setAfkCfg } from "./store.js";

const ARRIVE_TICKS = 20 * 20; // a /afk that has not arrived after the warm-up + this long is dropped

const sessions = new Map(); // player.id -> { back: { dim, pos, rot }, zoneId, until (tick), active }

/** The AFK zone /afk sends players to: the admin's pick, else the first one. */
export function afkDestination() {
    const id = afkCfg().destination;
    return (id && getAfkZone(id)) || listAfkZones()[0];
}

export function setAfkDestination(id) {
    setAfkCfg({ destination: id || undefined });
}

export function inBossArena(player) {
    for (const b of BOSSES) {
        const s = sessionOf(b.id);
        if (s && s.players?.has(player.id) && inArena(s, player)) return true;
    }
    return false;
}

/** Why this player may not /afk right now, or undefined. */
export function afkRefusal(player) {
    if (!afkDestination()) return "There is no AFK area yet. An admin makes one under Admin > Rewards & Events > AFK Zones.";
    if (inCombat(player)) return `You are in combat - you can go AFK in §f${combatSecondsLeft(player)}s§c.`;
    if (inDuel(player)) return "You cannot go AFK during a duel.";
    if (inBossArena(player)) return "You cannot go AFK in a boss arena. Finish or leave the fight first.";
    return undefined;
}

export function afkSession(player) {
    return sessions.get(player.id);
}

/** /afk: start (teleport to the AFK area) or stop (teleport back). Returns { ok, text }. */
export function toggleAfk(player) {
    const s = sessions.get(player.id);
    if (s?.active) {
        sessions.delete(player.id);
        info(player, "AFK stopped - taking you back.");
        requestTeleport(player, s.back, "where you were");
        return { ok: true, text: "stopped" };
    }
    if (s) {
        sessions.delete(player.id);
        info(player, "AFK cancelled.");
        return { ok: true, text: "cancelled" };
    }
    if (afkZoneAt(player)) {
        info(player, "You are already in the AFK area - rewards are running. Walk out to stop.");
        return { ok: true, text: "already" };
    }
    const why = afkRefusal(player);
    if (why) {
        err(player, why);
        return { ok: false, text: why };
    }
    const zone = afkDestination();
    sessions.set(player.id, {
        back: { dim: player.dimension.id, pos: { ...player.location }, rot: { ...player.getRotation() } },
        zoneId: zone.id,
        until: system.currentTick + ARRIVE_TICKS + 10 * 20,
        active: false,
    });
    if (!canEarn(player)) info(player, "Note: creative, spectator and vanished players get no AFK rewards.");
    requestTeleport(player, destOf(zone), `${zone.name} (AFK)`);
    return { ok: true, text: "going" };
}

/** One second of /afk sessions (koth/index.js kothStep, after tickAfk). */
export function tickAfkSessions(players) {
    if (!sessions.size) return;
    const tick = system.currentTick;
    const online = new Map(players.map((p) => [p.id, p]));
    for (const [id, s] of sessions) {
        const p = online.get(id);
        if (!p) {
            sessions.delete(id);
            continue;
        }
        const here = afkZoneAt(p);
        if (!s.active) {
            if (here) {
                s.active = true;
                p.sendMessage(`${AFK_PREFIX}§7You are AFK. A reward every §f${clock(afkIntervalSeconds())}§7 while you stay here. §f/afk§7 again takes you back.`);
            } else if (tick > s.until) {
                sessions.delete(id); // the teleport was refused or cancelled
            }
        } else if (!here) {
            sessions.delete(id);
            p.sendMessage(`${AFK_PREFIX}§7You left the AFK area - AFK stopped.`);
        }
    }
}

// Anti-idle keeps nudging anyone standing in an AFK zone (see the top of this file).
setIdleKeepAlive((player) => !!afkZoneAt(player));

world.afterEvents.playerLeave.subscribe((ev) => sessions.delete(ev.playerId));

command({ name: "afk", description: "Go to the AFK area for AFK rewards (again: go back)" }, (ctx) => {
    toggleAfk(ctx.player);
});
