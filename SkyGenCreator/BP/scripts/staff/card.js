// staff/card.js - the player card (everything staff know about one player, online or not) and the
// actions on it: warn, kick, ban/unban, freeze, inventory, spectate, teleport, notes. Every action
// re-checks staff status when it is tapped and again after any text box it opened, so a form a
// demoted moderator still has open does nothing.
import { clip, confirm, err, menu, modal, ok } from "../core/ui.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { getStat } from "../core/stats.js";
import { duration } from "../core/util.js";
import { adminAct, ago, fmtDate, fmtLeft, isVanished, onlineById, opt, parseDuration, requireStaff, roleText, staffAct, STAFF_PREFIX } from "./config.js";
import { freezePlayer, isFrozen, isGod, startSpectate, unfreezePlayer } from "./control.js";
import { openInventory } from "./inv.js";
import { openInvseeChest } from "./invsee_chest.js";
import { addLog } from "./logs.js";
import { getKnown, locDimension, locOf, locText, protectionError, rankName, resolveName } from "./players.js";
import { addNote, banOf, banPlayer, kickFor, notesOf, REFUSED, removeNote, removeWarning, unban, warningsOf, warnPlayer, clearWarnings } from "./punish.js";
import { openReportsAbout, reportsAbout } from "./reports.js";
import { openRoleMember } from "./roles.js";
import { openLogView, openPlayerTools } from "./tools.js";
import { acExempt } from "../anticheat/movement_exempt.js";

export const DURATIONS = [
    { label: "1 hour", s: 3600 },
    { label: "1 day", s: 86400 },
    { label: "7 days", s: 604800 },
    { label: "30 days", s: 2592000 },
    { label: "Permanent", s: 0 },
];

// ---------------------------------------------------------------------------------------------
// Shared form pieces
// ---------------------------------------------------------------------------------------------

function reasonFields() {
    return [
        { key: "reason", type: "dropdown", label: "Reason", options: [...opt("staffReasons"), "Custom - type it below"] },
        { key: "custom", type: "text", label: "Custom reason, or extra detail for a preset", placeholder: "optional with a preset" },
    ];
}

function lengthFields() {
    return [
        { key: "len", type: "dropdown", label: "Length", options: [...DURATIONS.map((d) => d.label), "Custom - type it below"], value: 1 },
        { key: "customLen", type: "text", label: "Custom length, e.g. 3d, 12h, 2w, 90m, perm", placeholder: "3d" },
    ];
}

function readReason(res) {
    const reasons = opt("staffReasons");
    const custom = String(res.custom ?? "").slice(0, 120);
    if (res.reason >= reasons.length) return custom || undefined;
    return custom ? `${reasons[res.reason]} - ${custom}` : reasons[res.reason];
}

function readLength(res) {
    return res.len < DURATIONS.length ? DURATIONS[res.len].s : parseDuration(res.customLen);
}

// Moderators may not act on staff, nobody on themselves (see players.js protectionError).
function blocked(staff, t) {
    const why = protectionError(staff, t);
    if (why) err(staff, why);
    return !!why;
}

// ---------------------------------------------------------------------------------------------
// Ban / warn / kick
// ---------------------------------------------------------------------------------------------

function applyBan(staff, t, res, back) {
    if (!requireStaff(staff)) return undefined;
    if (blocked(staff, t)) return back();
    const reason = readReason(res);
    if (!reason) {
        err(staff, "Pick a reason, or choose Custom and type one.");
        return back();
    }
    const seconds = readLength(res);
    if (!Number.isFinite(seconds)) {
        err(staff, `"${res.customLen}" is not a length. Try 3d, 12h, 2w, 90m or perm.`);
        return back();
    }
    const { rec, kicked } = banPlayer(t, { seconds, reason, byName: staff.name });
    const extra = kicked === undefined ? "They are offline and will be turned away when they join." : kicked ? "They have been kicked." : REFUSED;
    ok(staff, `${t.name} is banned (${fmtLeft(rec.until)}). ${extra}`);
    return back();
}

export async function banFlow(staff, t, back) {
    const res = await modal(staff, { title: `Ban ${t.name}`, fields: [...reasonFields(), ...lengthFields()], submit: "Ban" });
    if (!res) return back();
    return applyBan(staff, t, res, back);
}

// Ban anyone by name, online or not. A name nobody has used yet can still be banned (after a
// confirm): the ban moves onto that account the first time the name joins.
export async function banByNameFlow(staff, back) {
    const res = await modal(staff, {
        title: "Ban by Name",
        fields: [{ key: "name", type: "text", label: "Player name (exact, any case)" }, ...reasonFields(), ...lengthFields()],
        submit: "Ban",
    });
    if (!res) return back();
    if (!requireStaff(staff)) return undefined;
    if (!res.name) {
        err(staff, "Type the player's name.");
        return back();
    }
    const t = resolveName(res.name);
    if (!t.known) {
        const yes = await confirm(staff, "Unknown name", `§7Nobody called §f${t.name}§7 has joined this world. Ban the name anyway? They will be turned away if they ever join.`, "Ban the name");
        if (!yes) return back();
    }
    return applyBan(staff, t, res, back);
}

export async function warnFlow(staff, t, back) {
    const res = await modal(staff, { title: `Warn ${t.name}`, fields: reasonFields(), submit: "Warn" });
    if (!res) return back();
    if (!requireStaff(staff)) return undefined;
    if (blocked(staff, t)) return back();
    const reason = readReason(res);
    if (!reason) {
        err(staff, "Pick a reason, or choose Custom and type one.");
        return back();
    }
    const out = warnPlayer(t, reason, staff.name);
    const auto = out.ban ? ` That reached the warning limit: banned automatically (${fmtLeft(out.ban.rec.until)}).` : "";
    ok(staff, `${t.name} warned - ${out.count} warning(s).${auto}`);
    return back();
}

async function kickFlow(staff, t, back) {
    const res = await modal(staff, { title: `Kick ${t.name}`, fields: reasonFields(), submit: "Kick" });
    if (!res) return back();
    if (!requireStaff(staff)) return undefined;
    if (blocked(staff, t)) return back();
    const target = onlineById(t.id);
    if (!target) {
        err(staff, `${t.name} already left.`);
        return back();
    }
    const reason = readReason(res);
    if (!reason) {
        err(staff, "Pick a reason, or choose Custom and type one.");
        return back();
    }
    if (kickFor(target, reason, staff.name)) ok(staff, `${t.name} was kicked.`);
    else err(staff, REFUSED);
    return back();
}

export async function unbanFlow(staff, t, back) {
    const yes = await confirm(staff, `Unban ${t.name}?`, `§7Lift the ban on §f${t.name}§7 now?`, "Unban");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    if (unban(t.key ?? t.id ?? t.name, staff.name)) ok(staff, `${t.name} is no longer banned.`);
    else err(staff, `${t.name} was not banned (it may have just expired).`);
    return back();
}

// ---------------------------------------------------------------------------------------------
// Warnings and notes
// ---------------------------------------------------------------------------------------------

function openWarnings(staff, t, back) {
    const list = warningsOf(t.id);
    const again = () => openWarnings(staff, t, back);
    return menu(staff, {
        title: `${t.name}: Warnings`,
        body: list.length ? `§7${list.length} warning(s), oldest first. Tap one to remove it.` : "§7No warnings.",
        buttons: [
            ...list.map((w, i) => ({
                text: `${clip(w.r)}\n§8${w.by}, ${ago(w.t)}`, // the staff member's own reason, as far as it fits
                run: staffAct(staff, async () => {
                    if (!(await confirm(staff, "Remove warning?", `§7Remove "${w.r}" from ${t.name}?`, "Remove"))) return again();
                    if (!requireStaff(staff)) return undefined;
                    // the list may have changed while the confirm was open - only remove this one
                    const now = warningsOf(t.id);
                    const at = now.findIndex((x) => x.t === w.t && x.r === w.r);
                    if (at >= 0 && removeWarning(t.id, at)) {
                        addLog("mod", staff.name, `removed a warning from ${t.name}: ${w.r}`);
                        ok(staff, "Warning removed.");
                    }
                    return again();
                }),
            })),
            list.length > 1 && {
                text: "§cClear all warnings",
                run: staffAct(staff, async () => {
                    if (!(await confirm(staff, "Clear warnings?", `§7Remove all ${list.length} warnings from ${t.name}?`, "Clear all"))) return again();
                    if (!requireStaff(staff)) return undefined;
                    clearWarnings(t.id);
                    addLog("mod", staff.name, `cleared the warnings of ${t.name}`);
                    ok(staff, "Warnings cleared.");
                    return again();
                }),
            },
        ],
        back,
    });
}

function openNotes(staff, t, back) {
    const list = notesOf(t.id);
    const again = () => openNotes(staff, t, back);
    return menu(staff, {
        title: `${t.name}: Notes`,
        body: list.length ? "§7Private staff notes. Tap one to delete it." : "§7No notes yet. Notes are only visible to staff.",
        buttons: [
            {
                text: "§aAdd a note",
                run: staffAct(staff, async () => {
                    const res = await modal(staff, { title: "New Note", fields: [{ key: "x", type: "text", label: `Note about ${t.name}` }] });
                    if (!res?.x) return again();
                    if (!requireStaff(staff)) return undefined;
                    addNote(t.id, res.x, staff.name);
                    ok(staff, "Note saved.");
                    return again();
                }),
            },
            ...list.map((n, i) => ({
                text: `${clip(n.x)}\n§8${n.by}, ${ago(n.t)}`, // the note, as far as it fits
                run: staffAct(staff, async () => {
                    if (!(await confirm(staff, "Delete note?", `§7${n.x}`, "Delete"))) return again();
                    if (!requireStaff(staff)) return undefined;
                    const at = notesOf(t.id).findIndex((x) => x.t === n.t && x.x === n.x);
                    if (at >= 0) removeNote(t.id, at);
                    return again();
                }),
            })),
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------------------------

function cardBody(t, target, row) {
    const ban = banOf(t.id);
    const lines = [
        target ? `§a§lOnline§r§7 - ${locText(locOf(target))}` : `§7Offline - last seen §f${row ? ago(row.last) : "never"}`,
        `§7Role: ${target ? roleText(target) : row?.staff ? "§6staff §8(when last seen)" : "§7player"}`,
        `§7Rank: §f${(target ? rankName(target) : row?.rank) ?? "?"}`,
        `§7Balance: §f${fmtMoney(target ? getMoney(target) : row?.bal ?? 0)}${target ? "" : " §8(last known)"}`,
        `§7Playtime: §f${duration(target ? getStat(target, "playtime") : row?.pt ?? 0)}`,
        row && `§7First joined: §f${fmtDate(row.first)}§7, joins: §f${row.joins ?? 0}`,
        !target && row?.loc && `§7Last location: §f${locText(row.loc)}`,
        `§7Warnings: §f${warningsOf(t.id).length}§7, bans ever: §f${row?.bans ?? 0}§7, notes: §f${notesOf(t.id).length}§7, reports: §f${reportsAbout(t.id).length}`,
        ban ? `§c§lBANNED§r§7 (${fmtLeft(ban.until)}) by §f${ban.by}§7: §f${ban.r}` : "§7Not banned",
        target && isFrozen(t.id) && "§b§lFROZEN",
        target && isVanished(target) && "§7[vanished]",
        target && isGod(target) && "§e[god mode]",
    ];
    return lines.filter(Boolean).join("\n");
}

function teleportTo(staff, t) {
    acExempt(staff, "move", 40); // a moderator teleporting to a player: not a movement cheat
    const target = onlineById(t.id);
    if (target) {
        staff.teleport(target.location, { dimension: target.dimension });
        addLog("mod", staff.name, `teleported to ${target.name}`);
        return;
    }
    const loc = getKnown(t.id)?.loc;
    if (!loc) return err(staff, "No location is known for them.");
    staff.teleport({ x: loc[1] + 0.5, y: loc[2], z: loc[3] + 0.5 }, { dimension: locDimension(loc) });
    addLog("mod", staff.name, `teleported to the last location of ${t.name}`);
}

// The target, or undefined (with a message) when they left while the card was open.
function stillOnline(staff, t) {
    const target = onlineById(t.id);
    if (!target) err(staff, `${t.name} left.`);
    return target;
}

function bring(staff, t, back) {
    if (!requireStaff(staff)) return undefined;
    if (blocked(staff, t)) return back();
    const target = stillOnline(staff, t);
    if (!target) return back();
    acExempt(target, "move", 40); // brought to the moderator: not a movement cheat
    target.teleport(staff.location, { dimension: staff.dimension });
    addLog("mod", staff.name, `brought ${target.name} to them`);
    ok(staff, `Brought ${target.name} to you.`);
    return back();
}

function toggleFreeze(staff, t, back) {
    if (isFrozen(t.id)) {
        unfreezePlayer(t.id, staff.name);
        ok(staff, `${t.name} is unfrozen.`);
        return back();
    }
    if (!requireStaff(staff)) return undefined;
    if (blocked(staff, t)) return back();
    const target = stillOnline(staff, t);
    if (!target) return back();
    freezePlayer(target, staff);
    ok(staff, `${t.name} is frozen. They are released automatically if you leave.`);
    return back();
}

// Tags can only be changed on a player who is online. Operators are admins either way.
function toggleModerator(staff, t, back) {
    const target = stillOnline(staff, t);
    if (!target) return back();
    const tag = String(opt("modTag"));
    const had = target.hasTag(tag);
    if (had) target.removeTag(tag);
    else target.addTag(tag);
    addLog("mod", staff.name, had ? `removed the moderator tag from ${target.name}` : `made ${target.name} a moderator`);
    target.sendMessage(`${STAFF_PREFIX}${had ? "§7You are no longer a moderator." : "§aYou are now a moderator. /staff opens the Staff Menu."}`);
    ok(staff, `${target.name} ${had ? "is no longer" : "is now"} a moderator.`);
    return back();
}

// Admins: the real chest screen in front of them (staff/invsee_chest.js); the form closes on the tap.
function invseeChest(staff, t) {
    const why = openInvseeChest(staff, t);
    if (why) err(staff, why);
}

function spectate(staff, t) {
    const target = stillOnline(staff, t);
    if (!target) return undefined;
    if (target.id === staff.id) return err(staff, "You cannot spectate yourself.");
    startSpectate(staff, target);
    ok(staff, `Spectating ${target.name}. Staff Menu > My Tools > Stop spectating puts you back.`);
}

// `id` is a player id; the card works for anyone in the known-players register.
export function openCard(staff, id, back) {
    if (!requireStaff(staff)) return undefined;
    const row = getKnown(id);
    const target = onlineById(id);
    const t = { id, name: target?.name ?? row?.n ?? "?" };
    const again = () => openCard(staff, id, back);
    const act = (fn) => staffAct(staff, fn);
    const on = !!target;
    const ban = banOf(id);
    return menu(staff, {
        title: `§l${t.name}`,
        body: cardBody(t, target, row),
        buttons: [
            { text: "§eWarn", run: act(() => warnFlow(staff, t, again)) },
            { text: `Warnings §8(${warningsOf(id).length})`, run: act(() => openWarnings(staff, t, again)) },
            on && { text: "§6Kick", run: act(() => kickFlow(staff, t, again)) },
            ban ? { text: "§aUnban", run: act(() => unbanFlow(staff, t, again)) } : { text: "§cBan", run: act(() => banFlow(staff, t, again)) },
            (on || isFrozen(id)) && { text: isFrozen(id) ? "§bUnfreeze" : "§bFreeze", run: act(() => toggleFreeze(staff, t, again)) },
            // admins: a real chest + the list; moderators: the list (they may not take from staff)
            on && isAdmin(staff) && target.id !== staff.id && { text: "Inventory\n§8open as a chest", run: adminAct(staff, () => invseeChest(staff, t)) },
            on && { text: isAdmin(staff) ? "Inventory list\n§8take, copy, clear" : "Inventory", run: act(() => openInventory(staff, t, again)) },
            on && target.id !== staff.id && { text: "Spectate", run: act(() => spectate(staff, t)) },
            { text: on ? "Teleport to them" : "Teleport to last spot", run: act(() => teleportTo(staff, t)) },
            on && target.id !== staff.id && { text: "Bring them to me", run: act(() => bring(staff, t, again)) },
            on && { text: "Health & Game Mode", run: act(() => openPlayerTools(staff, t, again)) },
            on && isAdmin(staff) && target.id !== staff.id && {
                text: "Staff Roles\n§8admins only",
                run: adminAct(staff, () => openRoleMember(staff, target, again)),
            },
            { text: `Notes §8(${notesOf(id).length})`, run: act(() => openNotes(staff, t, again)) },
            { text: `Reports about them §8(${reportsAbout(id).length})`, run: act(() => openReportsAbout(staff, id, again, openCard)) },
            { text: "Their log entries", run: act(() => openLogView(staff, "all", t.name, again)) },
        ],
        back,
    });
}
