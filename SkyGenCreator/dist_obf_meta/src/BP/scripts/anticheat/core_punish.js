// anticheat/core_punish.js - the punishment a check's admin opted into (punish "kick" or "ban" = a
// temp ban of banMinutes) when a player's VL reaches punishAt. Always deferred with system.run (a
// flag may come from inside a before-event), re-checked at that moment (the admin may have turned
// it off or exempted the player meanwhile), once per player and check, through staff/punish.js so
// the ban list, kick screens and staff logs are the same ones a moderator's action uses.
//
// A kick names its target: staff/punish.js runs `kick "<name>"` with any quote dropped (a ban kicks
// the same way when the player is online). A name with a quote, a backslash or a control character,
// or one that matches another online player's name ignoring case, could kick the wrong player (or
// nobody), so such a player is never punished automatically - staff are told to look instead.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { addLog } from "../staff/logs.js";
import { banPlayer, kickFor } from "../staff/punish.js";
import { checkCfg, isChecked, resetVl } from "./core.js";
import { tellStaff } from "./core_log.js";

export const BY = "Anti-Cheat";
const pending = new Set();
const UNSAFE_NAME = /["\\]|[\u0000-\u001f\u007f]/;

/** Can a kick by this player's name only ever reach this player? */
export function kickByNameIsSafe(player) {
    const n = String(player.name);
    if (UNSAFE_NAME.test(n)) return false;
    const bare = n.toLowerCase();
    return !world.getAllPlayers().some((p) => p.id !== player.id && String(p.name).replace(/"/g, "").toLowerCase() === bare);
}

export function punishLater(player, def) {
    const key = `${player.id}|${def.id}`;
    if (pending.has(key)) return;
    pending.add(key);
    system.run(() => {
        pending.delete(key);
        try {
            punishNow(player, def);
        } catch (e) {
            warnThrottled(`ac.punish ${def.id}`, e);
        }
    });
}

function punishNow(player, def) {
    if (!player.isValid || !isChecked(player, def.id)) return;
    const cfg = checkCfg(def.id);
    if (cfg.punish !== "kick" && cfg.punish !== "ban") return;
    const reason = `${BY}: ${def.name}`;
    const name = player.name;
    const verb = cfg.punish === "ban" ? "temp banned" : "kicked";
    resetVl(player, def.id); // one punishment per VL climb
    if (!kickByNameIsSafe(player)) {
        tellStaff(`§c[AC]§r ${name} §7reached VL ${cfg.punishAt} on §f${def.name}§7 but was not ${verb}: a kick by that name could hit another player. Check them by hand.`);
        addLog("ac", name, `not ${verb} for ${def.name}: the name could match another player`);
        return;
    }
    if (cfg.punish === "kick") {
        const done = kickFor(player, reason, BY);
        tellStaff(`§c[AC]§r ${name} §7was kicked for §f${def.name}${done ? "" : " §7(the game refused)"}`);
    } else {
        const minutes = Math.max(1, Math.floor(cfg.banMinutes));
        banPlayer({ id: player.id, name }, { seconds: minutes * 60, reason, byName: BY });
        tellStaff(`§c[AC]§r ${name} §7was banned for ${minutes} min §7(§f${def.name}§7)`);
    }
    addLog("ac", name, `${verb} for ${def.name}`);
}
