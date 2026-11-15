// anticheat/core_log.js - what happens to a flag after core.js counted it: the Recent Flags list
// (Store "anticheat_log", saves batched by core/db.js), the staff log (kind "ac") and the alert line
// staff see in chat. A player failing the same check again within the alert cooldown is merged
// into the entry already there (count + latest detail / VL) instead of flooding list, log and chat.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { isStaff } from "../staff/config.js";
import { addLog } from "../staff/logs.js";
import { acCfg, alertsOn, getCheck } from "./core.js";

export const LOG_CAP = 200;
const log = new Store("anticheat_log", () => []);
const last = new Map(); // "playerId|checkId" -> { tick, entry }

export function startRecorder() {
    void log.data; // load now, never first inside a before-event
}

function list() {
    const d = log.data;
    return Array.isArray(d) ? d : (log.data = []);
}

function prune(now, window) {
    if (last.size < 400) return;
    for (const [k, v] of last) if (now - v.tick >= window) last.delete(k);
}

/**
 * Record one flag. Returns true when it is a fresh one (outside the alert cooldown for this player
 * and check) - the caller then alerts staff; a repeat inside the cooldown only bumps the count.
 */
export function recordFlag(player, def, detail, vl) {
    const g = acCfg();
    const key = `${player.id}|${def.id}`;
    const now = system.currentTick;
    const window = Math.max(0, g.alertCooldownSec) * 20;
    const prev = last.get(key);
    if (prev && window > 0 && now - prev.tick < window) {
        prev.entry.k = (prev.entry.k ?? 1) + 1;
        prev.entry.v = vl;
        prev.entry.d = detail;
        prev.entry.t = Date.now();
        if (g.logFlags) log.save();
        return false;
    }
    const entry = { t: Date.now(), n: String(player.name), p: player.id, c: def.id, d: detail, v: vl, k: 1 };
    prune(now, window);
    last.set(key, { tick: now, entry });
    if (g.logFlags) {
        const all = list();
        all.push(entry);
        if (all.length > LOG_CAP) all.splice(0, all.length - LOG_CAP);
        log.save();
        const text = `failed ${def.name}${detail ? ` (${detail})` : ""} VL ${vl}`;
        system.run(() => {
            try {
                addLog("ac", entry.n, text);
            } catch (e) {
                warnThrottled("ac.log", e);
            }
        });
    }
    return true;
}

/** The chat line staff get for a flag. */
export function alertLine(name, def, detail, vl) {
    // a name with colour codes (Invalid Names flags those) must not recolour the rest of the line
    const who = String(name).replace(/§[\s\S]?/g, "");
    return `§c[AC]§r ${who} §7failed §f${def.name}§7${detail ? ` (${detail})` : ""} §8VL ${vl}`;
}

/** Send a line to every online admin / moderator whose alerts are on (deferred). */
export function tellStaff(line) {
    if (!acCfg().alerts) return;
    system.run(() => {
        try {
            for (const p of world.getAllPlayers()) {
                if (isStaff(p) && alertsOn(p)) p.sendMessage(line);
            }
        } catch (e) {
            warnThrottled("ac.alert", e);
        }
    });
}

export function notifyFlag(player, def, detail, vl) {
    tellStaff(alertLine(player.name, def, detail, vl));
}

/** The newest `n` flags, newest first: { t, n: player, p: player id, c: check id, name, d, v, k }. */
export function recentFlags(n = 20) {
    const all = list();
    return all
        .slice(-Math.max(0, n))
        .reverse()
        .map((e) => ({ ...e, name: getCheck(e.c)?.name ?? e.c }));
}

/** Flags of one player (by id), newest first. */
export function flagsOf(playerId, n = 20) {
    return list()
        .filter((e) => e.p === playerId)
        .slice(-Math.max(0, n))
        .reverse()
        .map((e) => ({ ...e, name: getCheck(e.c)?.name ?? e.c }));
}

/** Clear the list (every flag, or one player's). */
export function clearFlags(playerId) {
    if (playerId === undefined) {
        log.data = [];
        last.clear();
        return;
    }
    log.data = list().filter((e) => e.p !== playerId);
    for (const k of last.keys()) if (k.startsWith(`${playerId}|`)) last.delete(k);
}
