// staff/reports.js - /report for every player (who + why, stored with both locations and the time,
// one report per cooldown) and the staff dashboard: claim, resolve with a note, reopen, delete.
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { clip, confirm, err, menu, modal, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { ago, fmtDate, notifyStaff, onlineById, opt, requireStaff, staffAct, STAFF_PREFIX, visiblePlayers } from "./config.js";
import { addLog } from "./logs.js";
import { locDimension, locOf, locText } from "./players.js";
import { acExempt } from "../anticheat/movement_exempt.js";

// { next, list: [{ id, by, bn, t, tn, r, x, at, loc, rloc, st: open|claimed|resolved, cl?, res?, note?, rt? }] }
const store = new Store("staff_reports", () => ({ next: 1, list: [] }));
const MAX_REPORTS = 200;

export const REPORT_REASONS = [
    "Cheating / hacking",
    "Griefing",
    "Stealing",
    "Harassment or bullying",
    "Spam",
    "Scamming",
    "Bad language",
    "Bug abuse / exploit",
    "Something else",
];

const STATUS = { open: "§eopen", claimed: "§bclaimed", resolved: "§aresolved" };

export function openReportCount() {
    return store.data.list.filter((r) => r.st !== "resolved").length;
}

export function reportsAbout(id) {
    return store.data.list.filter((r) => r.t === id);
}

function findReport(id) {
    return store.data.list.find((r) => r.id === id);
}

function cooldownLeft(player) {
    return Math.max(0, Math.ceil((getPlayerData(player, "rep_cd", 0) - Date.now()) / 1000));
}

// Keep the store bounded: resolved reports go first, oldest first.
function trim(list) {
    while (list.length > MAX_REPORTS) {
        const i = list.findIndex((r) => r.st === "resolved");
        list.splice(i < 0 ? 0 : i, 1);
    }
}

// target = { id, name, loc? }. Returns { ok, error?, rec? }.
export function fileReport(reporter, target, reason, details) {
    const wait = cooldownLeft(reporter);
    if (wait > 0) return { ok: false, error: `You can send another report in ${duration(wait)}.` };
    if (target.id === reporter.id) return { ok: false, error: "You cannot report yourself." };
    const d = store.data;
    const rec = {
        id: d.next++,
        by: reporter.id,
        bn: reporter.name,
        t: target.id,
        tn: target.name,
        r: reason,
        x: String(details ?? "").slice(0, 200),
        at: Date.now(),
        loc: target.loc,
        rloc: locOf(reporter),
        st: "open",
    };
    d.list.push(rec);
    trim(d.list);
    store.save();
    const secs = Math.max(0, Math.floor(Number(opt("staffReportCooldown")) || 0));
    if (secs > 0) setPlayerData(reporter, "rep_cd", Date.now() + secs * 1000);
    notifyStaff(`§e${reporter.name}§7 reported §e${target.name}§7: §f${reason}§7 (report #${rec.id}, /staff > Reports)`);
    return { ok: true, rec };
}

// ---------------------------------------------------------------------------------------------
// Player side
// ---------------------------------------------------------------------------------------------

export async function openReportForm(player, preselect) {
    const wait = cooldownLeft(player);
    if (wait > 0) return err(player, `You can send another report in ${duration(wait)}.`);
    const others = visiblePlayers().filter((p) => p.id !== player.id);
    if (!others.length) return err(player, "Nobody else is online to report.");
    const pre = Math.max(0, others.findIndex((p) => p.id === preselect?.id));
    const res = await modal(player, {
        title: "Report a Player",
        fields: [
            { key: "who", type: "dropdown", label: "Who are you reporting?", options: others.map((p) => p.name), value: pre },
            { key: "why", type: "dropdown", label: "What happened?", options: REPORT_REASONS },
            { key: "details", type: "text", label: "Details (optional)", placeholder: "where, when, what you saw" },
        ],
    });
    if (!res) return undefined;
    const target = others[res.who];
    if (!target) return err(player, "Pick a player to report.");
    // The target may have left while the form was open; the report still stands, minus their spot.
    const loc = target.isValid ? locOf(target) : undefined;
    const out = fileReport(player, { id: target.id, name: target.name, loc }, REPORT_REASONS[res.why] ?? "Something else", res.details);
    if (!out.ok) return err(player, out.error);
    return ok(player, `Thanks - your report about ${target.name} was sent to the staff (#${out.rec.id}).`);
}

// ---------------------------------------------------------------------------------------------
// Staff dashboard
// ---------------------------------------------------------------------------------------------

function reportButton(r) {
    const who = r.st === "claimed" ? ` by ${r.cl}` : r.st === "resolved" ? ` by ${r.res}` : "";
    // the reason is the reporter's own text: shown as far as it fits
    return `${clip(`#${r.id} §l${r.tn}§r §8- ${r.r}`)}\n${STATUS[r.st]}${who} §8${ago(r.at)}`;
}

// openCard(staff, playerId, back) is passed in by the menu so this file does not import it.
export function openReports(staff, back, openCard, resolved = false) {
    if (!requireStaff(staff)) return undefined;
    const again = () => openReports(staff, back, openCard, resolved);
    const list = store.data.list
        .filter((r) => (resolved ? r.st === "resolved" : r.st !== "resolved"))
        .sort((a, b) => b.at - a.at)
        .slice(0, 40);
    return menu(staff, {
        title: resolved ? "Resolved Reports" : "Reports",
        body: list.length ? "§7Newest first. Tap one to handle it." : resolved ? "§7No resolved reports." : "§7No open reports - all quiet.",
        buttons: [
            { text: resolved ? "Show open reports" : "Show resolved reports", run: staffAct(staff, () => openReports(staff, back, openCard, !resolved)) },
            ...list.map((r) => ({ text: reportButton(r), run: staffAct(staff, () => openReport(staff, r.id, again, openCard)) })),
        ],
        back,
    });
}

export function openReportsAbout(staff, playerId, back, openCard) {
    if (!requireStaff(staff)) return undefined;
    const again = () => openReportsAbout(staff, playerId, back, openCard);
    const list = reportsAbout(playerId).sort((a, b) => b.at - a.at);
    return menu(staff, {
        title: "Reports About Them",
        body: list.length ? "" : "§7Nobody has reported this player.",
        buttons: list.map((r) => ({ text: reportButton(r), run: staffAct(staff, () => openReport(staff, r.id, again, openCard)) })),
        back,
    });
}

function setStatus(staff, r, st, extra = {}) {
    Object.assign(r, { st }, extra);
    store.save();
    addLog("mod", staff.name, `report #${r.id} (${r.tn}) -> ${st}`);
}

function openReport(staff, id, back, openCard) {
    const r = findReport(id);
    if (!r) {
        err(staff, "That report no longer exists.");
        return back();
    }
    const again = () => openReport(staff, id, back, openCard);
    // another staff member may have deleted it while this form was open
    const act = (fn) =>
        staffAct(staff, () => {
            if (findReport(id)) return fn();
            err(staff, "That report no longer exists.");
            return back();
        });
    const body = [
        `§7Reported: §f${r.tn}`,
        `§7By: §f${r.bn}`,
        `§7When: §f${fmtDate(r.at)} §8(${ago(r.at)})`,
        `§7Reason: §f${r.r}`,
        `§7Details: §f${r.x || "-"}`,
        `§7${r.tn} was at: §f${locText(r.loc)}`,
        `§7${r.bn} was at: §f${locText(r.rloc)}`,
        `§7Status: ${STATUS[r.st]}${r.cl ? ` §7(claimed by §f${r.cl}§7)` : ""}`,
        r.st === "resolved" && `§7Resolved by §f${r.res}§7: §f${r.note || "-"}`,
    ].filter(Boolean);
    return menu(staff, {
        title: `Report #${r.id}`,
        body: body.join("\n"),
        buttons: [
            r.st === "open" && {
                text: "§aClaim\n§8tell staff you're on it",
                run: act(() => {
                    setStatus(staff, r, "claimed", { cl: staff.name });
                    ok(staff, `You claimed report #${r.id}.`);
                    return again();
                }),
            },
            r.st !== "resolved" && { text: "§bResolve", run: act(() => resolveFlow(staff, r, again)) },
            r.st === "resolved" && {
                text: "Reopen",
                run: act(() => {
                    setStatus(staff, r, "open", { cl: undefined, res: undefined, note: undefined });
                    return again();
                }),
            },
            r.loc && {
                text: "Teleport to the scene",
                run: act(() => {
                    acExempt(staff, "move", 40); // a moderator going to the scene: not a movement cheat
                    staff.teleport({ x: r.loc[1] + 0.5, y: r.loc[2], z: r.loc[3] + 0.5 }, { dimension: locDimension(r.loc) });
                    addLog("mod", staff.name, `teleported to report #${r.id}`);
                }),
            },
            r.t && { text: `Open ${r.tn}'s card`, run: act(() => openCard(staff, r.t, again)) },
            { text: "§cDelete", run: act(() => deleteFlow(staff, r, back)) },
        ],
        back,
    });
}

async function resolveFlow(staff, r, back) {
    const res = await modal(staff, {
        title: `Resolve #${r.id}`,
        fields: [{ key: "note", type: "text", label: "What was done? (kept with the report)", placeholder: "e.g. warned, rolled back, no proof" }],
    });
    if (!res) return back();
    if (!requireStaff(staff) || !findReport(r.id)) return undefined;
    setStatus(staff, r, "resolved", { res: staff.name, note: res.note.slice(0, 200), rt: Date.now() });
    onlineById(r.by)?.sendMessage(`${STAFF_PREFIX}§aYour report about ${r.tn} (#${r.id}) has been handled. Thank you!`);
    ok(staff, `Report #${r.id} resolved.`);
    return back();
}

async function deleteFlow(staff, r, back) {
    const yes = await confirm(staff, `Delete #${r.id}?`, `§7Delete the report about §f${r.tn}§7 for good?`, "Delete");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    const list = store.data.list;
    const i = list.findIndex((x) => x.id === r.id);
    if (i >= 0) list.splice(i, 1);
    store.save();
    addLog("mod", staff.name, `deleted report #${r.id} (${r.tn})`);
    ok(staff, `Report #${r.id} deleted.`);
    return back();
}
