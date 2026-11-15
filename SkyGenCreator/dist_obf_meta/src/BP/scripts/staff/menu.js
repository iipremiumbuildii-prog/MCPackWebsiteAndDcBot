// staff/menu.js - the Staff Menu itself and its player lists: online players, the known-players
// search, and the ban list. The player card and the tool screens live in card.js / tools.js.
import { world } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { clip, err, menu, modal } from "../core/ui.js";
import { adminAct, ago, fmtLeft, fmtDate, isStaff, isVanished, requireStaff, roleText, staffAct } from "./config.js";
import { banByNameFlow, openCard, unbanFlow } from "./card.js";
import { isFrozen } from "./control.js";
import { knownCount, searchKnown } from "./players.js";
import { listBans, maintenanceOn } from "./punish.js";
import { openReportCount, openReports } from "./reports.js";
// social/ loads before staff/ in main.js, so this adds no early work.
import { openStaffReferrals } from "../social/referrals_menu.js";
import { openLogs, openMaintenance, openMyTools, openStaffSettings, openStatus, staffChatFlow } from "./tools.js";

export function openStaffMenu(player, back) {
    if (!requireStaff(player)) return undefined;
    const self = () => openStaffMenu(player, back);
    const act = (fn) => staffAct(player, fn);
    const online = world.getAllPlayers();
    const vanished = online.filter(isVanished).length;
    const reports = openReportCount();
    const bans = listBans().length;
    const maint = maintenanceOn();
    return menu(player, {
        title: "§l§cStaff Menu",
        body:
            `§7You are ${roleText(player)}§7.\n` +
            `§7Online: §f${online.length - vanished}§7${vanished ? ` (+${vanished} vanished)` : ""}   Known players: §f${knownCount()}\n` +
            `§7Open reports: §f${reports}§7   Active bans: §f${bans}§7   Maintenance: ${maint ? "§cON" : "§aoff"}\n` +
            "§7Mute, chat filters and chat logs are not built yet.",
        buttons: [
            { text: "§lOnline Players§r\n§8warn, kick, ban, freeze", icon: "textures/items/paper", run: act(() => openOnline(player, self)) },
            { text: "§lFind a Player§r\n§8anyone who ever joined", icon: "textures/ui/magnifyingGlass", run: act(() => findFlow(player, self)) },
            { text: `§lReports§r §8(${reports} open)`, icon: "textures/ui/book_edit_default", run: act(() => openReports(player, self, openCard)) },
            { text: `§lBans§r §8(${bans})`, icon: "textures/ui/hammer_l", run: act(() => openBans(player, self)) },
            { text: "§lReferrals§r\n§8new members and rewards", icon: "textures/items/paper", run: act(() => openStaffReferrals(player, self)) },
            { text: "§lMy Tools§r\n§8vanish, god, spectate", icon: "textures/ui/op", run: act(() => openMyTools(player, self)) },
            { text: "§lStaff Chat", icon: "textures/ui/chat_send", run: act(() => staffChatFlow(player, self)) },
            { text: "§lLogs§r\n§8joins, commands, actions", icon: "textures/ui/timer", run: act(() => openLogs(player, self)) },
            { text: "§lServer Status§r\n§8TPS, entities, uptime", icon: "textures/ui/icon_recipe_construction", run: act(() => openStatus(player, self)) },
            { text: `§lMaintenance§r ${maint ? "§c(ON)" : "§8(off)"}`, icon: "textures/ui/settings_glyph_color_2x", run: act(() => openMaintenance(player, self)) },
            isAdmin(player) && {
                text: "§lStaff Settings§r\n§8admins only",
                icon: "textures/ui/permissions_op_crown",
                run: adminAct(player, () => openStaffSettings(player, self)),
            },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------------------------

function markers(p) {
    return [
        isStaff(p) && roleText(p),
        isVanished(p) && "§7[vanished]",
        isFrozen(p.id) && "§b[frozen]",
    ]
        .filter(Boolean)
        .join(" ");
}

// Staff see everyone here, vanished staff included (marked), so they can manage each other.
function openOnline(player, back) {
    const again = () => openOnline(player, back);
    const list = world.getAllPlayers().sort((a, b) => a.name.localeCompare(b.name));
    return menu(player, {
        title: "Online Players",
        body: `§7${list.length} online. Tap a player for their card.`,
        buttons: list.map((p) => ({ text: `${p.name}\n${markers(p) || "§8player"}`, run: staffAct(player, () => openCard(player, p.id, again)) })),
        back,
    });
}

async function findFlow(player, back) {
    const res = await modal(player, {
        title: "Find a Player",
        fields: [{ key: "q", type: "text", label: "Name, or part of it. Works for players who are offline.", placeholder: "Steve" }],
    });
    if (!res) return back();
    if (!requireStaff(player)) return undefined;
    const rows = searchKnown(res.q);
    if (!rows.length) {
        err(player, res.q ? `Nobody matching "${res.q}" has ever joined.` : "Type a name to search for.");
        return back();
    }
    if (rows.length === 1) return openCard(player, rows[0].id, back);
    return openResults(player, res.q, rows, back);
}

function openResults(player, query, rows, back) {
    const again = () => openResults(player, query, rows, back);
    const online = new Set(world.getAllPlayers().map((p) => p.id));
    return menu(player, {
        title: `Players: "${query}"`,
        body: `§7${rows.length} match(es)${rows.length >= 30 ? " (first 30)" : ""}.`,
        buttons: rows.map((r) => ({
            text: `${r.n}\n${online.has(r.id) ? "§aonline" : `§8last seen ${ago(r.last)}`}`,
            run: staffAct(player, () => openCard(player, r.id, again)),
        })),
        back,
    });
}

function openBans(player, back) {
    const again = () => openBans(player, back);
    const bans = listBans();
    return menu(player, {
        title: "Bans",
        body: bans.length ? "§7Newest first. Expired bans lift themselves." : "§7Nobody is banned.",
        buttons: [
            { text: "§cBan someone by name\n§8online or offline", run: staffAct(player, () => banByNameFlow(player, again)) },
            ...bans.map((b) => ({
                text: `${b.n} §8(${fmtLeft(b.until)})\n${clip(`§8${b.r}`)}`, // the staff member's own reason, as far as it fits
                run: staffAct(player, () => openBan(player, b.key, again)),
            })),
        ],
        back,
    });
}

function openBan(player, key, back) {
    const b = listBans().find((x) => x.key === key);
    if (!b) {
        err(player, "That ban is gone (lifted or expired).");
        return back();
    }
    return menu(player, {
        title: `Ban: ${b.n}`,
        body: [
            `§7Player: §f${b.n}${b.id ? "" : " §8(name only - has not joined since)"}`,
            `§7Reason: §f${b.r}`,
            `§7Banned by: §f${b.by}§7 on §f${fmtDate(b.at)}`,
            `§7Time left: §f${fmtLeft(b.until)}`,
        ].join("\n"),
        buttons: [
            { text: "§aUnban", run: staffAct(player, () => unbanFlow(player, { key: b.key, id: b.id, name: b.n }, back)) },
            b.id && { text: "Open their card", run: staffAct(player, () => openCard(player, b.id, back)) },
        ],
        back,
    });
}
