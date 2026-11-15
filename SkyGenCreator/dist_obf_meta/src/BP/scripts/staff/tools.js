// staff/tools.js - the Staff Menu's tool screens: my tools (vanish, god, heal, feed, game mode,
// spectate), health & game mode for a target, logs, server status, maintenance, staff chat, the
// staff settings, and the honest "no chat tools" page.
import { world } from "@minecraft/server";
import { permitGameMode } from "../anticheat/items_permit.js";
import { requireAdmin } from "../core/perm.js";
import { setSetting } from "../core/settings.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { isStaff, isVanished, onlineById, onlineStaff, opt, parseDuration, requireStaff, staffAct } from "./config.js";
import { endSpectate, feedPlayer, healPlayer, isGod, isSpectating, MODES, setGod, setVanish, startSpectate } from "./control.js";
import { addLog, LOG_KINDS, LOG_NAMES, readLog, serverStatus, statusLines } from "./logs.js";
import { maintenanceOn, maintenanceScreen, setMaintenance } from "./punish.js";

export const VANISH_NOTE =
    "§7Vanish makes you invisible (no particles), removes your name tag and leaves you out of this pack's own player lists and counts. " +
    "§8Like any invisibility, armour and held items still show. The vanilla player list (pause menu) still shows you, and the game still announces your joins and leaves.";

function modeLabel(mode) {
    return MODES.find((m) => m.mode === mode)?.label ?? String(mode);
}

// ---------------------------------------------------------------------------------------------
// My tools / a target's health and game mode
// ---------------------------------------------------------------------------------------------

export function openMyTools(player, back) {
    if (!requireStaff(player)) return undefined;
    const again = () => openMyTools(player, back);
    const act = (fn) => staffAct(player, fn);
    const vanished = isVanished(player);
    const god = isGod(player);
    return menu(player, {
        title: "My Tools",
        body: VANISH_NOTE,
        buttons: [
            {
                text: vanished ? "§aVanish: ON\n§8tap to be seen again" : "Vanish: off\n§8tap to vanish",
                run: act(() => {
                    setVanish(player, !vanished);
                    ok(player, vanished ? "You are visible again." : "You are vanished.");
                    return again();
                }),
            },
            {
                text: god ? "§aGod mode: ON\n§8Resistance V, hidden" : "God mode: off\n§8Resistance V, hidden",
                run: act(() => {
                    setGod(player, !god, player.name);
                    ok(player, god ? "God mode off." : "God mode on. The void and /kill still kill.");
                    return again();
                }),
            },
            {
                text: "Heal me",
                run: act(() => {
                    healPlayer(player);
                    ok(player, "Healed.");
                    return again();
                }),
            },
            {
                text: "Feed me",
                run: act(() => {
                    feedPlayer(player);
                    ok(player, "Fed.");
                    return again();
                }),
            },
            { text: `Game mode §8(now ${modeLabel(player.getGameMode())})`, run: act(() => openGameMode(player, { id: player.id, name: player.name }, again)) },
            isSpectating(player)
                ? {
                      text: "§eStop spectating\n§8back where you started",
                      run: act(() => {
                          endSpectate(player);
                          ok(player, "You are back where you started.");
                      }),
                  }
                : { text: "Spectate a player", run: act(() => openSpectatePicker(player, again)) },
        ],
        back,
    });
}

export function openSpectatePicker(staff, back) {
    const others = world.getAllPlayers().filter((p) => p.id !== staff.id);
    if (!others.length) {
        err(staff, "Nobody else is online.");
        return back?.();
    }
    return menu(staff, {
        title: "Spectate",
        body: "§7You switch to spectator and jump to them. My Tools > Stop spectating (or /spectate) puts you back where you were.",
        buttons: others.map((p) => ({
            text: p.name,
            run: staffAct(staff, () => {
                const target = onlineById(p.id);
                if (!target) return err(staff, `${p.name} left.`);
                startSpectate(staff, target);
                return ok(staff, `Spectating ${target.name}.`);
            }),
        })),
        back,
    });
}

export function openGameMode(staff, t, back) {
    const target = onlineById(t.id);
    if (!target) {
        err(staff, `${t.name} is offline.`);
        return back();
    }
    return menu(staff, {
        title: `Game Mode: ${target.name}`,
        body: `§7Now: §f${modeLabel(target.getGameMode())}`,
        buttons: MODES.map((m) => ({
            text: m.label,
            run: staffAct(staff, () => {
                const p = onlineById(t.id);
                if (!p) return err(staff, `${t.name} left.`);
                permitGameMode(p, m.mode); // Anti-Cheat Creative Lock: a staff-given creative is allowed
                p.setGameMode(m.mode);
                if (p.id !== staff.id) addLog("mod", staff.name, `set ${p.name} to ${m.label}`);
                ok(staff, `${p.id === staff.id ? "You are" : `${p.name} is`} now in ${m.label}.`);
                return back();
            }),
        })),
        back,
    });
}

export function openPlayerTools(staff, t, back) {
    if (!requireStaff(staff)) return undefined;
    const target = onlineById(t.id);
    if (!target) {
        err(staff, `${t.name} is offline.`);
        return back();
    }
    const again = () => openPlayerTools(staff, t, back);
    // run fn(player) on the target as it is NOW, or say they left
    const act = (fn) =>
        staffAct(staff, () => {
            const p = onlineById(t.id);
            if (p) return fn(p);
            err(staff, `${t.name} left.`);
            return back();
        });
    const god = isGod(target);
    return menu(staff, {
        title: `${target.name}: Health & Mode`,
        buttons: [
            {
                text: "Heal\n§8full health, cured",
                run: act((p) => {
                    healPlayer(p);
                    addLog("mod", staff.name, `healed ${p.name}`);
                    ok(staff, `Healed ${p.name}.`);
                    return again();
                }),
            },
            {
                text: "Feed\n§8full hunger, saturated",
                run: act((p) => {
                    feedPlayer(p);
                    addLog("mod", staff.name, `fed ${p.name}`);
                    ok(staff, `Fed ${p.name}.`);
                    return again();
                }),
            },
            {
                text: god ? "§aGod mode: ON" : "God mode: off",
                run: act((p) => {
                    setGod(p, !god, staff.name);
                    ok(staff, `God mode ${god ? "off" : "on"} for ${p.name}.`);
                    return again();
                }),
            },
            { text: `Game mode §8(now ${modeLabel(target.getGameMode())})`, run: act(() => openGameMode(staff, t, again)) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Logs and status
// ---------------------------------------------------------------------------------------------

const PAGE = 25;

function stamp(t) {
    return new Date(t).toISOString().slice(5, 16).replace("T", " ");
}

export function openLogs(player, back) {
    if (!requireStaff(player)) return undefined;
    const again = () => openLogs(player, back);
    return menu(player, {
        title: "Logs",
        body:
            `§7Newest first. The last §f${opt("staffLogSize")}§7 entries of each log are kept (Staff Settings).\n` +
            "§8Chat is not logged yet.",
        buttons: [
            ...LOG_KINDS.map((k) => ({ text: LOG_NAMES[k], run: staffAct(player, () => openLogView(player, k, "", again)) })),
            { text: "Search logs by name", run: staffAct(player, () => searchLogs(player, "all", again)) },
        ],
        back,
    });
}

// kind: "join" | "cmd" | "mod" | "all"
export function openLogView(player, kind, query, back, page = 0) {
    if (!requireStaff(player)) return undefined;
    const all = readLog(kind, query);
    const pages = Math.max(1, Math.ceil(all.length / PAGE));
    const p = Math.min(page, pages - 1);
    const rows = all.slice(p * PAGE, (p + 1) * PAGE).map((e) => `§8${stamp(e.t)} ${kind === "all" ? `§3${e.k} ` : ""}§f${e.n} §7${e.x}`);
    const view = (n) => staffAct(player, () => openLogView(player, kind, query, back, n));
    return menu(player, {
        title: `${kind === "all" ? "All Logs" : LOG_NAMES[kind]}${query ? `: "${query}"` : ""}`,
        body: rows.length ? `§7Page ${p + 1}/${pages}, newest first.\n${rows.join("\n")}` : `§7Nothing logged${query ? " for that name" : " yet"}.`,
        buttons: [
            p > 0 && { text: "« Newer", run: view(p - 1) },
            p < pages - 1 && { text: "Older »", run: view(p + 1) },
            { text: "Search by player name", run: staffAct(player, () => searchLogs(player, kind, back)) },
        ],
        back,
    });
}

async function searchLogs(player, kind, back) {
    const res = await modal(player, { title: "Search Logs", fields: [{ key: "q", type: "text", label: "Player name (or part of it)" }] });
    if (!res) return back();
    if (!requireStaff(player)) return undefined;
    return openLogView(player, kind, res.q, back);
}

export function openStatus(player, back) {
    if (!requireStaff(player)) return undefined;
    return menu(player, {
        title: "Server Status",
        body:
            statusLines(serverStatus()).join("\n") +
            "\n\n§8TPS = game ticks run per real second over the last ~15 seconds. Entity counts only cover loaded chunks.",
        buttons: [{ text: "Refresh", run: staffAct(player, () => openStatus(player, back)) }],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------------------------

export function openMaintenance(player, back) {
    if (!requireStaff(player)) return undefined;
    const on = maintenanceOn();
    const again = () => openMaintenance(player, back);
    return menu(player, {
        title: "Maintenance",
        body: `§7Status: ${on ? "§c§lON§r§7 - only staff can join" : "§aoff§7 - everyone can join"}\n\n§7Players turned away see:\n§r${maintenanceScreen()}`,
        buttons: [
            { text: on ? "§aTurn maintenance OFF" : "§cTurn maintenance ON", run: staffAct(player, () => toggleMaintenance(player, again)) },
            { text: "Edit the message", run: staffAct(player, () => editMaintenanceMessage(player, again)) },
        ],
        back,
    });
}

async function toggleMaintenance(player, back) {
    const on = maintenanceOn();
    const n = world.getAllPlayers().filter((p) => !isStaff(p)).length;
    const body = on
        ? "§7Let everyone join again? Everyone online is told."
        : `§7Only staff will be able to join. §f${n}§7 non-staff player(s) online now will be kicked, and everyone online is told.`;
    const yes = await confirm(player, on ? "Maintenance off?" : "Maintenance on?", body, on ? "Turn off" : "Turn on");
    if (!yes) return back();
    if (!requireStaff(player)) return undefined;
    const kicked = setMaintenance(!on, player.name);
    ok(player, on ? "Maintenance is off." : `Maintenance is on${kicked ? ` - ${kicked} player(s) kicked` : ""}.`);
    return back();
}

async function editMaintenanceMessage(player, back) {
    const res = await modal(player, {
        title: "Maintenance Message",
        fields: [{ key: "msg", type: "text", label: "Shown to players who are kicked or turned away.\n§7| starts a new line, {server} is the server name.", value: opt("staffMaintenanceMsg") }],
    });
    if (!res) return back();
    if (!requireStaff(player)) return undefined;
    if (!res.msg) {
        err(player, "The message cannot be empty.");
        return back();
    }
    setSetting("staffMaintenanceMsg", res.msg);
    addLog("mod", player.name, "edited the maintenance message");
    ok(player, "Maintenance message saved.");
    return back();
}

// ---------------------------------------------------------------------------------------------
// Staff chat, chat tools page, settings
// ---------------------------------------------------------------------------------------------

export function sendStaffChat(player, text) {
    const msg = String(text ?? "").trim().slice(0, 300);
    if (!msg) return err(player, "Type a message.");
    const line = `§8[§cStaff Chat§8] §f${player.name}§7: §f${msg}`;
    for (const p of onlineStaff()) p.sendMessage(line);
    return undefined;
}

export async function staffChatFlow(player, back) {
    const res = await modal(player, {
        title: "Staff Chat",
        fields: [{ key: "msg", type: "text", label: "Message to every online staff member\n§7Quicker: /sc \"your message\"" }],
    });
    if (!res) return back?.();
    if (!requireStaff(player)) return undefined;
    if (res.msg) sendStaffChat(player, res.msg);
    return back?.();
}

export function openChatInfo(player, back) {
    return menu(player, {
        title: "Mute & Chat Tools",
        body:
            "§c§lMute, chat filters and chat logs are not built yet.§r\n\n" +
            "§7What you can do now: warn, freeze, kick or ban (Staff Menu > Online Players), talk to staff with §f/sc§7, and " +
            "read every command players ran (Staff Menu > Logs).",
        buttons: [],
        back,
    });
}

export async function openStaffSettings(player, back) {
    if (!requireAdmin(player)) return undefined;
    const res = await modal(player, {
        title: "Staff Settings",
        // (the moderator tag lives in Players & Staff > Staff Roles > Role Settings)
        fields: [
            { key: "reasons", type: "text", label: "Reason presets for warn, kick and ban (comma separated)", value: opt("staffReasons").join(", ") },
            { key: "ban", type: "text", label: "Ban screen. | = new line.\n§7{reason} {left} {by} {date} {server}", value: opt("staffBanScreen") },
            { key: "kick", type: "text", label: "Kick screen. | = new line.\n§7{reason} {by} {server}", value: opt("staffKickScreen") },
            { key: "warnLimit", type: "slider", label: "Every Nth warning bans automatically (0 = never)", min: 0, max: 10, value: opt("staffWarnLimit") },
            { key: "warnBan", type: "text", label: "Length of that automatic ban (1d, 12h, 7d, perm...)", value: opt("staffWarnBan") },
            { key: "cooldown", type: "slider", label: "Seconds between two reports from one player", min: 0, max: 600, step: 10, value: opt("staffReportCooldown") },
            { key: "logSize", type: "slider", label: "Entries kept per log", min: 50, max: 1000, step: 50, value: opt("staffLogSize") },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const reasons = res.reasons.split(",").map((s) => s.trim()).filter(Boolean);
    if (!reasons.length || !res.ban || !res.kick) {
        err(player, "The reasons and both screens need some text. Nothing was saved.");
        return back();
    }
    if (!Number.isFinite(parseDuration(res.warnBan))) {
        err(player, `"${res.warnBan}" is not a length. Try 1d, 12h, 7d or perm. Nothing was saved.`);
        return back();
    }
    const values = {
        staffReasons: reasons,
        staffBanScreen: res.ban,
        staffKickScreen: res.kick,
        staffWarnLimit: res.warnLimit,
        staffWarnBan: res.warnBan,
        staffReportCooldown: res.cooldown,
        staffLogSize: res.logSize,
    };
    for (const [key, value] of Object.entries(values)) {
        if (JSON.stringify(value) !== JSON.stringify(opt(key))) setSetting(key, value);
    }
    addLog("mod", player.name, "changed the staff settings");
    ok(player, "Staff settings saved.");
    return back();
}
