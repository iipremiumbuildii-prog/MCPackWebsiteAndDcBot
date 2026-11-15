// social/chatranks_menu.js - the Chat Ranks admin screen and the /chatrank command (the rules and
// the data are in chatranks.js). Admins only, three ways over:
//  - /chatrank is registered with permission "admin": operator level to the game, then core/cmd.js
//    checks isAdmin() (the admin tag, or operator while "operators are admins" is on);
//  - it is not a console command, so a command block or an NPC button is turned away by cmd.js;
//  - every button re-checks requireAdmin() when it is tapped, so a form left open after the admin
//    tag came off is no way back in (and chatranks.js checks the admin again on every change).
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { platformIconsOn } from "../core/platform.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { ago } from "../staff/config.js";
import { searchKnown } from "../staff/players.js";
import {
    cancelPending,
    COLORS,
    createChatRank,
    deleteChatRank,
    findChatRank,
    giveChatRank,
    listChatRanks,
    noSuchRank,
    pendingFor,
    playerChatRanks,
    PRIORITY_MAX,
    queueChatRank,
    rankDisplay,
    rankTagOf,
    takeChatRank,
    unknownRankTags,
    updateChatRank,
} from "./chatranks.js";
import { setPlatformIcons } from "./chat.js";

const ICON = "textures/ui/text_color_paintbrush";

function holdersOnline(def) {
    return world.getAllPlayers().filter((p) => playerChatRanks(p).some((r) => r.id === def.id));
}

// "§d[Media]§r §6[VIP]§r" or "none"
function ranksText(list) {
    return list.length ? list.map(rankDisplay).join(" ") : "§7none";
}

// ---------------------------------------------------------------------------------------------
// The section
// ---------------------------------------------------------------------------------------------

export function openChatRanksAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openChatRanksAdmin(player, back);
    const ranks = listChatRanks();
    return menu(player, {
        title: "Chat Ranks",
        body:
            "§7Display ranks shown first in chat and above the head: §d[Media]§r §a[Miner]§r §fSteve§7. Only the highest priority one a player holds is shown.\n" +
            "§7Each rank is a player tag, so §f/chatrank give Steve Media§7 and vanilla §f/tag Steve add rank:Media§7 do the same.\n" +
            "§7Ranks marked §anick§7 may use §f/nick§7 (admins always may).\n" +
            "§7Device icons: a controller, monitor or phone before the name in chat and under it above the head.",
        buttons: [
            {
                text: `Device Icons: ${platformIconsOn() ? "§aON" : "§cOFF"}\n§8chat and name tags`,
                icon: "textures/ui/settings_glyph_color_2x",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    ok(player, `Device icons are now ${setPlatformIcons(!platformIconsOn()) ? "§aon" : "§coff"}§r.`);
                    return again();
                },
            },
            { text: "Players\n§8give or take ranks", icon: "textures/items/name_tag", run: () => openPlayers(player, again) },
            { text: "§a+ New rank", icon: "textures/ui/color_plus", run: () => editFlow(player, undefined, again) },
            ...ranks.map((r) => ({
                text: `${rankDisplay(r)}\n§8priority ${r.priority}${r.nick ? " · nick" : ""}`,
                run: () => openRank(player, r.id, again),
            })),
        ],
        back,
    });
}

function openRank(player, id, back) {
    const r = listChatRanks().find((x) => x.id === id);
    if (!r) {
        err(player, "That rank no longer exists.");
        return back();
    }
    const again = () => openRank(player, id, back);
    const online = holdersOnline(r);
    return menu(player, {
        title: `Rank: ${r.name}`,
        body: [
            `§7Shows as: ${rankDisplay(r)}`,
            `§7Tag: §f${rankTagOf(r)}§7 (stays the same if you rename the rank)`,
            `§7Priority: §f${r.priority}§7 (the highest one a player holds is shown)`,
            `§7May use /nick: ${r.nick ? "§ayes" : "§cno"}`,
            `§7Online with it: §f${online.length ? online.map((p) => p.name).join(", ") : "nobody"}`,
        ].join("\n"),
        buttons: [
            { text: "Edit", icon: "textures/ui/editIcon", run: () => editFlow(player, id, again) },
            { text: "§cDelete", icon: "textures/ui/trash_default", run: () => deleteFlow(player, r, back, again) },
        ],
        back,
    });
}

// id undefined = a new rank.
async function editFlow(player, id, back) {
    const r = id ? listChatRanks().find((x) => x.id === id) : undefined;
    if (id && !r) {
        err(player, "That rank no longer exists.");
        return back();
    }
    const colorIndex = Math.max(0, COLORS.findIndex((c) => c.code === (r?.color ?? "b")));
    const res = await modal(player, {
        title: r ? `Edit ${r.name}` : "New Chat Rank",
        fields: [
            {
                key: "name",
                type: "text",
                label: `Name in the brackets (up to 16: letters, numbers, spaces, _ + ! -)${r ? `\n§7Tag stays §f${rankTagOf(r)}` : ""}`,
                placeholder: "Builder",
                value: r?.name ?? "",
            },
            { key: "color", type: "dropdown", label: "Colour", options: COLORS.map((c) => `§${c.code}${c.name}`), value: colorIndex },
            { key: "bold", type: "toggle", label: "Bold", value: r?.bold ?? false },
            { key: "priority", type: "slider", label: "Priority (the highest rank a player holds is the one shown)", min: 0, max: PRIORITY_MAX, value: r?.priority ?? 20 },
            { key: "nick", type: "toggle", label: "May use /nick (a random or chosen nickname)", value: r?.nick ?? false },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const fields = { name: res.name, color: COLORS[res.color]?.code, bold: res.bold, priority: res.priority, nick: res.nick };
    const out = r ? updateChatRank(r.id, fields, player) : createChatRank(fields, player);
    if (!out.ok) {
        err(player, out.error);
        return back();
    }
    ok(player, `${r ? "Saved" : "Created"} ${rankDisplay(out.rank)}§a${r ? "" : ` - tag ${rankTagOf(out.rank)}`}.`);
    return back();
}

async function deleteFlow(player, r, back, stay) {
    const online = holdersOnline(r).length;
    const yes = await confirm(
        player,
        "Delete Rank",
        `Delete ${rankDisplay(r)}§r? ${online ? `The ${online} online player(s) with it lose it now. ` : ""}Offline players keep the ${rankTagOf(r)} tag, but it shows nothing unless a rank with that tag is made again.`,
        "Delete",
        "Keep",
    );
    if (!yes) return stay();
    if (!requireAdmin(player)) return undefined;
    const out = deleteChatRank(r.id, player);
    if (!out.ok) err(player, out.error);
    else ok(player, `Deleted ${r.name}.`);
    return back();
}

// ---------------------------------------------------------------------------------------------
// Players: online ones directly, offline ones through the known-players register (staff/players.js)
// ---------------------------------------------------------------------------------------------

function openPlayers(player, back) {
    const again = () => openPlayers(player, back);
    const online = world.getAllPlayers().sort((a, b) => a.name.localeCompare(b.name));
    return menu(player, {
        title: "Pick a Player",
        body: "§7Online players below. Someone who is offline: §fFind by name§7 - the change is made when they next join.",
        buttons: [
            { text: "Find by name\n§8offline players too", icon: "textures/ui/magnifyingGlass", run: () => findFlow(player, again) },
            ...online.map((p) => {
                const top = playerChatRanks(p)[0];
                return { text: `${p.name}\n${top ? rankDisplay(top) : "§8no chat rank"}`, run: () => openPlayerRanks(player, p, again) };
            }),
        ],
        back,
    });
}

function openPlayerRanks(player, target, back) {
    if (!target.isValid) {
        err(player, "That player left.");
        return back();
    }
    const again = () => openPlayerRanks(player, target, back);
    const held = playerChatRanks(target);
    const stray = unknownRankTags(target);
    const toggle = (r, has) => {
        if (!requireAdmin(player)) return undefined;
        if (!target.isValid) return err(player, "That player left.");
        const out = has ? takeChatRank(target, r.id, player) : giveChatRank(target, r.id, player);
        if (!out.ok) err(player, out.error);
        else ok(player, `${target.name}: ${has ? "took" : "gave"} ${rankDisplay(out.rank)}§a.`);
        return again();
    };
    return menu(player, {
        title: target.name,
        body:
            `§7Chat ranks: ${ranksText(held)}\n§7Tap a rank to give (§a+§7) or take (§c-§7) it.` +
            (stray.length ? `\n§7Tags that match no rank: §f${stray.join(", ")}` : ""),
        buttons: listChatRanks().map((r) => {
            const has = held.some((h) => h.id === r.id);
            return { text: `${has ? "§c- " : "§a+ "}§r${rankDisplay(r)}`, run: () => toggle(r, has) };
        }),
        back,
    });
}

async function findFlow(player, back) {
    const res = await modal(player, {
        title: "Find a Player",
        fields: [{ key: "q", type: "text", label: "Name, or part of it. Works for players who are offline.", placeholder: "Steve" }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const rows = searchKnown(res.q);
    if (!rows.length) {
        err(player, res.q ? `Nobody matching "${res.q}" has ever joined.` : "Type a name to search for.");
        return back();
    }
    if (rows.length === 1) return openFound(player, rows[0], back);
    return openResults(player, rows, back);
}

function openResults(player, rows, back) {
    const again = () => openResults(player, rows, back);
    const online = new Set(world.getAllPlayers().map((p) => p.id));
    return menu(player, {
        title: "Players Found",
        buttons: rows.map((r) => ({
            text: `${r.n}\n${online.has(r.id) ? "§aonline" : `§8seen ${ago(r.last)}`}`,
            run: () => openFound(player, r, again),
        })),
        back,
    });
}

function openFound(player, row, back) {
    const online = world.getAllPlayers().find((p) => p.id === row.id);
    return online ? openPlayerRanks(player, online, back) : openOffline(player, row, back);
}

function openOffline(player, row, back) {
    const again = () => openOffline(player, row, back);
    const pend = pendingFor(row.id);
    const names = (ids) => ids.map((id) => listChatRanks().find((r) => r.id === id)?.name ?? id).join(", ");
    const lines = [
        `§7${row.n} is offline. Their tags cannot be read or changed until they join again, so changes wait until then.`,
        `§7Waiting: ${pend && (pend.add.length || pend.del.length) ? `§a+ ${names(pend.add) || "-"}§7, §c- ${names(pend.del) || "-"}` : "§fnothing"}`,
    ];
    const queue = (add) =>
        pickRank(player, add ? "Give When They Join" : "Take When They Join", (r) => {
            const out = queueChatRank(row.id, row.n, r.id, add, player);
            if (!out.ok) err(player, out.error);
            else ok(player, `${row.n} ${add ? "gets" : "loses"} ${rankDisplay(out.rank)}§a when they next join.`);
            return again();
        }, again);
    return menu(player, {
        title: row.n,
        body: lines.join("\n"),
        buttons: [
            { text: "§aGive when they join", run: () => queue(true) },
            { text: "§cTake when they join", run: () => queue(false) },
            pend && {
                text: "Cancel waiting changes",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    cancelPending(row.id, player);
                    ok(player, `Nothing waits for ${row.n} now.`);
                    return again();
                },
            },
        ],
        back,
    });
}

function pickRank(player, title, then, back) {
    return menu(player, {
        title,
        buttons: listChatRanks().map((r) => ({ text: rankDisplay(r), run: () => (requireAdmin(player) ? then(r) : undefined) })),
        back,
    });
}

export const chatRanksAdminMenu = { text: "Chat Ranks", icon: ICON, open: openChatRanksAdmin };

// ---------------------------------------------------------------------------------------------
// /chatrank [give|take|list|menu] [player] [rank]
// ---------------------------------------------------------------------------------------------

function listAll() {
    const lines = listChatRanks().map((r) => {
        const online = holdersOnline(r).map((p) => p.name);
        return `${rankDisplay(r)} §7tag §f${rankTagOf(r)}§7 · priority ${r.priority}${r.nick ? " · §a/nick§7" : ""} · online: §f${online.join(", ") || "-"}`;
    });
    return `§8--- §bChat ranks §8(highest first) ---\n${lines.join("\n") || "§7No chat ranks. /chatrank opens the menu to make one."}`;
}

function listOne(target) {
    const stray = unknownRankTags(target);
    return `§f${target.name}§7: ${ranksText(playerChatRanks(target))}${stray.length ? ` §7(tags matching no rank: §f${stray.join(", ")}§7)` : ""}`;
}

command(
    {
        name: "chatrank",
        description: "Chat ranks (admins only): give, take or list them - no action opens the menu",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: ["give", "take", "list", "menu"], optional: true },
            { name: "player", type: "player", optional: true },
            { name: "rank", type: "string", optional: true },
        ],
    },
    (ctx, action, targets, rankText) => {
        const p = ctx.player;
        // core/cmd.js has already refused anyone else; this is the second lock on the same door.
        if (!isAdmin(p)) return ctx.fail("Only admins can use /chatrank.");
        if (!action || action === "menu") return flow(p, (q) => openChatRanksAdmin(q, undefined));
        if (targets !== undefined && !targets.length) return ctx.fail("No online player matched that.");
        if (action === "list") {
            p.sendMessage(targets ? targets.map(listOne).join("\n") : listAll());
            return undefined;
        }
        if (!targets || !rankText) return ctx.fail(`Usage: /chatrank ${action} <player> <rank> - ranks: ${listChatRanks().map((r) => r.name).join(", ")}`);
        if (!findChatRank(rankText)) return ctx.fail(noSuchRank(rankText));
        for (const t of targets) {
            const out = action === "give" ? giveChatRank(t, rankText, p) : takeChatRank(t, rankText, p);
            if (!out.ok) ctx.fail(out.error);
            else ok(p, `${t.name}: ${action === "give" ? "gave" : "took"} ${rankDisplay(out.rank)}§a.`);
        }
        return undefined;
    },
);
