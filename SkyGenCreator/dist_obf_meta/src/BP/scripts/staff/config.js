// staff/config.js - who counts as staff, the staff settings, and the small helpers every staff
// file shares (time formatting, duration parsing, staff notices, the vanish flag).
import { world } from "@minecraft/server";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { PREFIX, sound } from "../core/ui.js";
import { duration } from "../core/util.js";

export const STAFF_PREFIX = "§8[§cStaff§8]§r ";

// core/settings.js is shared and finished, so the staff keys are declared here and read through
// opt(): a world that never saved them gets these defaults, and new keys reach old worlds the same
// way the core settings do. In the text templates "|" starts a new line.
export const STAFF_DEFAULTS = {
    modTag: "sgmod",
    staffReasons: [
        "Cheating / hacking",
        "Griefing",
        "Stealing",
        "Harassment",
        "Spamming",
        "Bad language",
        "Inappropriate build or name",
        "Scamming",
        "Exploiting a bug",
    ],
    staffBanScreen: "§c§lYou are banned from {server}§r|§7Reason: §f{reason}|§7Time left: §f{left}|§7Banned by §f{by}§7 on §f{date}",
    staffKickScreen: "§c§lYou were kicked from {server}§r|§7Reason: §f{reason}|§7By: §f{by}",
    staffMaintenance: false,
    staffMaintenanceMsg: "§e§l{server}§r§e is under maintenance.|§7Only staff can join right now - please try again later.",
    staffWarnLimit: 3, // every Nth warning bans automatically; 0 = never
    staffWarnBan: "1d",
    staffReportCooldown: 120, // seconds between two reports from the same player
    staffLogSize: 300, // entries kept per log
};

export function opt(key) {
    const v = settings()[key];
    return v === undefined ? STAFF_DEFAULTS[key] : v;
}

// Moderator = the mod tag, or any admin (operator or admin tag, see core/perm.js).
export function isStaff(player) {
    if (!player?.isValid) return false;
    return isAdmin(player) || player.hasTag(String(opt("modTag")));
}

// Checked again at the moment every staff button is tapped: a form drawn while the player was
// staff keeps its buttons after the tag comes off, so the front door alone is not enough.
export function requireStaff(player) {
    if (isStaff(player)) return true;
    try {
        player?.sendMessage(`${PREFIX}§cThat is a staff tool and you are not staff.`);
    } catch {
        // the player left while the form was open - nothing to tell them
    }
    return false;
}

export function staffAct(player, fn) {
    return (...args) => (requireStaff(player) ? fn(...args) : undefined);
}

export function adminAct(player, fn) {
    return (...args) => (requireAdmin(player) ? fn(...args) : undefined);
}

export function roleText(player) {
    if (isAdmin(player)) return "§cadmin";
    return isStaff(player) ? "§6moderator" : "§7player";
}

// ---------------------------------------------------------------------------------------------
// Vanish flag (read by every list in this module; control.js sets it)
// ---------------------------------------------------------------------------------------------

export const VANISH_FLAG = "sg:vanish";

export function isVanished(player) {
    return player.getDynamicProperty(VANISH_FLAG) === true;
}

// Online players minus vanished staff: what a non-staff list or count should show.
export function visiblePlayers() {
    return world.getAllPlayers().filter((p) => !isVanished(p));
}

export function onlineStaff() {
    return world.getAllPlayers().filter(isStaff);
}

export function onlineById(id) {
    if (!id) return undefined;
    return world.getAllPlayers().find((p) => p.id === id);
}

export function onlineByName(name) {
    const low = String(name ?? "").toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === low);
}

export function notifyStaff(text, soundId = "note.pling") {
    for (const p of onlineStaff()) {
        p.sendMessage(`${STAFF_PREFIX}§7${text}`);
        sound(p, soundId);
    }
}

// ---------------------------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------------------------

const UNIT = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, mo: 2592000, y: 31536000 };
const PART = /(\d+(?:\.\d+)?)\s*(months?|mo|years?|yrs?|y|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/g;

// "1h", "3d12h", "2 weeks", "90m" -> seconds. "perm"/"permanent"/"0" -> 0 (permanent).
// Anything else (a bare number, a typo) -> NaN, so a mistyped length can never become permanent.
export function parseDuration(text) {
    const t = String(text ?? "").trim().toLowerCase();
    if (/^(perm|permanent|forever|0)$/.test(t)) return 0;
    let total = 0;
    let consumed = "";
    for (const m of t.matchAll(PART)) {
        const unit = m[2].startsWith("mo") ? "mo" : m[2][0];
        total += parseFloat(m[1]) * UNIT[unit];
        consumed += m[0];
    }
    if (!(total > 0) || consumed.replace(/\s/g, "") !== t.replace(/\s/g, "")) return NaN;
    return Math.round(total);
}

export function fmtSeconds(seconds) {
    return seconds > 0 ? duration(seconds) : "permanent";
}

// Time left on something that ends at `until` (ms). 0 = never ends.
export function fmtLeft(until) {
    if (!until) return "permanent";
    return duration(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
}

export function fmtDate(ms) {
    return new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function ago(ms) {
    return `${duration(Math.max(0, (Date.now() - ms) / 1000))} ago`;
}
