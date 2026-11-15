// staff/punish.js - bans, kicks, warnings (with automatic escalation), notes and maintenance mode,
// plus the join gate and the sweep that enforce them.
//
// A script has exactly ONE way to disconnect somebody: running the vanilla /kick command. That
// works on operators too, but the game refuses to kick the host of a locally hosted world (the
// host IS the server there). A refused kick is reported to staff instead of being retried forever.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { setSetting, settings } from "../core/settings.js";
import { template } from "../core/util.js";
import { fmtDate, fmtLeft, fmtSeconds, isStaff, notifyStaff, onlineById, onlineByName, opt, parseDuration, STAFF_PREFIX } from "./config.js";
import { addLog } from "./logs.js";
import { bumpBans } from "./players.js";

// key (player id, or "name:<lower>" for a name that has never joined) ->
//   { id?, n, r: reason, by, at, until: ms (0 = permanent) }
const bans = new Store("staff_bans", () => ({}));
const warns = new Store("staff_warns", () => ({})); // player id -> [{ r, by, t, seen }]
const notes = new Store("staff_notes", () => ({})); // player id -> [{ x, by, t }]
const kickTries = new Map(); // player id -> kick attempts this session
const MAX_KICK_TRIES = 3;

function fill(tpl, values) {
    const text = String(tpl ?? "").split("|").join("\n");
    return template(text, { server: settings().serverName, ...values });
}

// Returns true when the game accepted the kick.
export function kickPlayer(player, message) {
    const name = String(player.name).replace(/"/g, "");
    const text = String(message).replace(/"/g, "'").replace(/\r/g, "");
    try {
        return world.getDimension("minecraft:overworld").runCommand(`kick "${name}" ${text}`).successCount > 0;
    } catch (e) {
        warnThrottled(`staff.kick ${name}`, e);
        return false;
    }
}

const REFUSED = "The game refused the kick. The host of a locally hosted world cannot be kicked.";

export function kickFor(target, reason, byName) {
    const done = kickPlayer(target, fill(opt("staffKickScreen"), { reason, by: byName }));
    addLog("mod", byName, `kicked ${target.name}: ${reason}${done ? "" : " (refused by the game)"}`);
    return done;
}

// ---------------------------------------------------------------------------------------------
// Bans
// ---------------------------------------------------------------------------------------------

function nameKey(name) {
    return `name:${String(name).trim().toLowerCase()}`;
}

export function banScreen(rec) {
    return fill(opt("staffBanScreen"), { reason: rec.r, left: fmtLeft(rec.until), by: rec.by, date: fmtDate(rec.at) });
}

// target = { id?, name }. Returns { rec, kicked } - kicked is undefined when the target is offline.
export function banPlayer(target, { seconds, reason, byName }) {
    const now = Date.now();
    const rec = { id: target.id, n: target.name, r: reason, by: byName, at: now, until: seconds > 0 ? now + seconds * 1000 : 0 };
    delete bans.data[nameKey(target.name)];
    bans.data[target.id ?? nameKey(target.name)] = rec;
    bans.save();
    if (target.id) bumpBans(target.id);
    addLog("mod", byName, `banned ${target.name} (${fmtSeconds(seconds)}): ${reason}`);
    notifyStaff(`§f${byName}§7 banned §f${target.name}§7 (${fmtSeconds(seconds)}): §f${reason}`);
    const online = target.id ? onlineById(target.id) : onlineByName(target.name);
    return { rec, kicked: online ? tryKick(online, banScreen(rec)) : undefined };
}

function expire(key) {
    const rec = bans.data[key];
    delete bans.data[key];
    bans.save();
    addLog("mod", "system", `ban on ${rec.n} expired`);
}

// The ban that applies to this player right now, or undefined. A ban placed on a name that had
// never joined is moved onto that account's id the first time the name shows up.
export function activeBan(player) {
    const data = bans.data;
    let key = data[player.id] ? player.id : undefined;
    const byName = nameKey(player.name);
    if (!key && data[byName]) {
        data[player.id] = { ...data[byName], id: player.id };
        delete data[byName];
        bans.save();
        key = player.id;
    }
    if (!key) return undefined;
    const rec = data[key];
    if (rec.until && rec.until <= Date.now()) {
        expire(key);
        return undefined;
    }
    return rec;
}

export function banOf(id) {
    const rec = id ? bans.data[id] : undefined;
    return rec && (!rec.until || rec.until > Date.now()) ? rec : undefined;
}

export function listBans() {
    expireBans();
    return Object.entries(bans.data)
        .map(([key, rec]) => ({ key, ...rec }))
        .sort((a, b) => b.at - a.at);
}

export function expireBans() {
    const now = Date.now();
    for (const [key, rec] of Object.entries(bans.data)) if (rec.until && rec.until <= now) expire(key);
}

// By ban key, player id or name (any case). Returns the removed ban or undefined.
export function unban(keyOrName, byName) {
    const data = bans.data;
    const low = String(keyOrName).trim().toLowerCase();
    const key = data[keyOrName] ? keyOrName : Object.keys(data).find((k) => data[k].n.toLowerCase() === low);
    if (!key) return undefined;
    const rec = data[key];
    delete data[key];
    bans.save();
    addLog("mod", byName, `unbanned ${rec.n}`);
    notifyStaff(`§f${byName}§7 unbanned §f${rec.n}`);
    return rec;
}

// ---------------------------------------------------------------------------------------------
// Warnings and notes
// ---------------------------------------------------------------------------------------------

export function warningsOf(id) {
    return warns.data[id] ?? [];
}

// target = { id, name }. Every Nth warning (settings) bans automatically for the set length.
export function warnPlayer(target, reason, byName) {
    const list = (warns.data[target.id] ??= []);
    const online = onlineById(target.id);
    list.push({ r: reason, by: byName, t: Date.now(), seen: !!online });
    warns.save();
    online?.sendMessage(`${STAFF_PREFIX}§c§lWARNING§r§7 from §f${byName}§7: §f${reason}\n§7You now have §f${list.length}§7 warning(s).`);
    addLog("mod", byName, `warned ${target.name}: ${reason}`);
    const limit = Math.floor(Number(opt("staffWarnLimit")) || 0);
    if (limit > 0 && list.length % limit === 0) {
        const secs = parseDuration(opt("staffWarnBan"));
        const res = banPlayer(target, {
            seconds: Number.isFinite(secs) ? secs : 86400,
            reason: `${list.length} warnings (latest: ${reason})`,
            byName: "auto (warnings)",
        });
        return { count: list.length, ban: res };
    }
    return { count: list.length, ban: undefined };
}

export function removeWarning(id, index) {
    const list = warns.data[id];
    if (!list?.[index]) return false;
    list.splice(index, 1);
    if (!list.length) delete warns.data[id];
    warns.save();
    return true;
}

export function clearWarnings(id) {
    delete warns.data[id];
    warns.save();
}

// Warnings given while the player was offline are shown the next time they join.
function deliverWarnings(player) {
    const list = warns.data[player.id];
    const unseen = list?.filter((w) => !w.seen) ?? [];
    if (!unseen.length) return;
    for (const w of unseen) {
        player.sendMessage(`${STAFF_PREFIX}§c§lWARNING§r§7 (while you were away) from §f${w.by}§7: §f${w.r}`);
        w.seen = true;
    }
    player.sendMessage(`${STAFF_PREFIX}§7You have §f${list.length}§7 warning(s).`);
    warns.save();
}

export function notesOf(id) {
    return notes.data[id] ?? [];
}

export function addNote(id, text, byName) {
    (notes.data[id] ??= []).push({ x: String(text).slice(0, 200), by: byName, t: Date.now() });
    notes.save();
}

export function removeNote(id, index) {
    const list = notes.data[id];
    if (!list?.[index]) return false;
    list.splice(index, 1);
    if (!list.length) delete notes.data[id];
    notes.save();
    return true;
}

// ---------------------------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------------------------

export function maintenanceOn() {
    return opt("staffMaintenance") === true;
}

export function maintenanceScreen() {
    return fill(opt("staffMaintenanceMsg"), {});
}

// Turning it on kicks every non-staff player who is online. Returns how many were kicked.
export function setMaintenance(on, byName) {
    setSetting("staffMaintenance", !!on);
    world.sendMessage(
        on
            ? `${STAFF_PREFIX}§e§lMaintenance mode is ON§r§e - only staff can join until it is turned off.`
            : `${STAFF_PREFIX}§aMaintenance mode is off - everyone can join again.`,
    );
    addLog("mod", byName, `turned maintenance ${on ? "on" : "off"}`);
    let kicked = 0;
    if (on) for (const p of world.getAllPlayers()) if (!isStaff(p) && tryKick(p, maintenanceScreen())) kicked++;
    return kicked;
}

// ---------------------------------------------------------------------------------------------
// Join gate + sweep
// ---------------------------------------------------------------------------------------------

function tryKick(player, message) {
    const n = (kickTries.get(player.id) ?? 0) + 1;
    kickTries.set(player.id, n);
    if (n > MAX_KICK_TRIES) return false;
    const done = kickPlayer(player, message);
    if (!done && n === MAX_KICK_TRIES) notifyStaff(`§c${player.name} could not be kicked after ${n} tries. ${REFUSED}`, "note.bass");
    return done;
}

// Kicks a banned player, or a non-staff player during maintenance. Returns true when a kick was
// attempted (the player is on their way out, or is the host and cannot be removed).
export function enforce(player) {
    const ban = activeBan(player);
    if (ban) {
        if (!kickTries.has(player.id)) addLog("mod", "system", `kicked banned player ${player.name} on join`);
        tryKick(player, banScreen(ban));
        return true;
    }
    if (maintenanceOn() && !isStaff(player)) {
        if (!kickTries.has(player.id)) addLog("mod", "system", `kicked ${player.name} (maintenance)`);
        tryKick(player, maintenanceScreen());
        return true;
    }
    return false;
}

export function gateOnJoin(player) {
    if (enforce(player)) return true;
    deliverWarnings(player);
    return false;
}

// Catches whoever the join gate missed (a kick issued too early in the join, a ban on a name that
// was online under a different case) - and keeps an online ban effective at once.
export function gateSweep() {
    for (const p of world.getAllPlayers()) enforce(p);
}

export function forgetKickTries(id) {
    kickTries.delete(id);
}

export { REFUSED };
