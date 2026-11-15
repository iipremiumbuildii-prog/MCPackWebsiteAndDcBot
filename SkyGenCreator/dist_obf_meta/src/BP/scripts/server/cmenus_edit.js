// server/cmenus_edit.js - the owner's form builder for custom menus (cmenus.js runs them) and /cmenu.
import { command } from "../core/cmd.js";
import { GROUP_ALIAS, PLAYER_GROUPS } from "../core/playermenu.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { listRanks } from "../eco/ranks.js";
import { listWarps } from "../world/warps.js";
import {
    availableScreens,
    bindHeldItem,
    BUTTON_TYPES,
    getCustomMenu,
    MAX_BUTTONS,
    menusData,
    openCustomMenu,
    rankName,
    saveMenus,
    SCREENS,
    unbindHeldItem,
} from "./cmenus.js";
import { ICONS, iconIndex, makeId, oneLine } from "./common.js";

const TYPE_LABELS = ["Run commands (as the server)", "Open another custom menu", "Teleport to a warp", "Open a built-in screen", "Nothing (message only)"];
// The player-menu categories an owner menu may join (My Plot and My Class stay one tap, so not
// those). A menu saved before the re-sort keeps its old id; GROUP_ALIAS says where that lives now.
const GROUPS = PLAYER_GROUPS.filter((g) => g.id !== "plot" && g.id !== "class").map((g) => [g.id, g.text]);
const groupOf = (m) => GROUP_ALIAS[m.group] ?? m.group;
const MAX_MENUS = 50;
const COMMAND_FIELDS = 4;

function guard(player, fn) {
    return (...args) => (requireAdmin(player) ? fn(...args) : undefined);
}

function describeButton(b) {
    const lock = b.rank ? ` §8[${rankName(b.rank)}§r§8+]` : "";
    switch (b.type) {
        case "command":
            return `${(b.commands ?? []).filter(Boolean).length} command(s)${lock}`;
        case "menu":
            return `opens menu "${b.target || "?"}"${lock}`;
        case "warp":
            return `warp "${b.target || "?"}"${lock}`;
        case "screen":
            return `screen: ${SCREENS.find((s) => s.id === b.target)?.name ?? "?"}${lock}`;
        default:
            return `message only${lock}`;
    }
}

// ---------------------------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------------------------

async function editCommands(player, b) {
    const fields = [];
    for (let i = 0; i < COMMAND_FIELDS; i++) {
        fields.push({
            key: `c${i}`,
            type: "text",
            label: i === 0 ? "Commands run by the server, top to bottom ({player} = who tapped; empty = skipped)" : `Command ${i + 1}`,
            placeholder: i === 0 ? "give {player} diamond 1" : "",
            value: b.commands?.[i] ?? "",
        });
    }
    const res = await modal(player, { title: "Button Commands", fields });
    if (!res || !requireAdmin(player)) return;
    const list = [];
    for (let i = 0; i < COMMAND_FIELDS; i++) {
        const c = oneLine(res[`c${i}`], 256).replace(/^\//, "");
        if (c) list.push(c);
    }
    b.commands = list;
}

function pickTarget(player, title, options, apply) {
    if (!options.length) return err(player, `There is nothing to pick for "${title}" yet.`);
    return menu(player, {
        title,
        buttons: options.map((o) => ({ text: o.text, run: guard(player, () => apply(o.value)) })),
    });
}

async function secondStep(player, b) {
    if (b.type === "command") return editCommands(player, b);
    if (b.type === "menu") {
        const others = Object.values(menusData()).map((m) => ({ text: `${m.title}\n§8${m.id}`, value: m.id }));
        return pickTarget(player, "Open which menu?", others, (v) => (b.target = v));
    }
    if (b.type === "warp") {
        return pickTarget(player, "Teleport to which warp?", listWarps().map((w) => ({ text: w, value: w })), (v) => (b.target = v));
    }
    if (b.type === "screen") {
        return pickTarget(player, "Open which screen?", availableScreens().map((s) => ({ text: s.name, value: s.id })), (v) => (b.target = v));
    }
    return undefined;
}

async function editButton(player, id, index, back) {
    const m = getCustomMenu(id);
    if (!m) return back();
    const b = index >= 0 ? m.buttons[index] : { text: "", icon: "", type: "command", commands: [], target: "", msg: "", rank: "" };
    if (!b) return back();
    const ranks = listRanks();
    const res = await modal(player, {
        title: index >= 0 ? "Edit Button" : "Add Button",
        fields: [
            { key: "text", type: "text", label: "Button text (colour codes; {player}; \\n for a second line; about 24 letters fit a line)", placeholder: "§aFree Diamond", value: b.text },
            { key: "icon", type: "dropdown", label: "Icon", options: ICONS.map((i) => i.name), value: iconIndex(b.icon) },
            { key: "type", type: "dropdown", label: "When tapped", options: TYPE_LABELS, value: Math.max(0, BUTTON_TYPES.indexOf(b.type)) },
            { key: "rank", type: "dropdown", label: "Rank lock (that rank and higher)", options: ["No lock", ...ranks.map((r) => r.name)], value: Math.max(0, ranks.findIndex((r) => r.id === b.rank) + 1) },
            { key: "msg", type: "text", label: "Message sent to the player on tap (optional)", value: b.msg ?? "" },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const type = BUTTON_TYPES[res.type] ?? "none";
    if (type !== b.type) b.target = "";
    Object.assign(b, {
        text: oneLine(res.text, 120) || "Button",
        icon: ICONS[res.icon]?.path ?? "",
        type,
        rank: res.rank > 0 ? (ranks[res.rank - 1]?.id ?? "") : "",
        msg: oneLine(res.msg, 256),
    });
    if (index < 0) {
        if ((m.buttons ?? []).length >= MAX_BUTTONS) return err(player, `A menu holds at most ${MAX_BUTTONS} buttons.`);
        m.buttons.push(b);
    }
    await secondStep(player, b);
    saveMenus();
    ok(player, `Button saved: ${describeButton(b)}`);
    return back();
}

function moveButton(m, i, by) {
    const to = i + by;
    if (to < 0 || to >= m.buttons.length) return;
    [m.buttons[i], m.buttons[to]] = [m.buttons[to], m.buttons[i]];
    saveMenus();
}

function openButton(player, id, index, back) {
    const m = getCustomMenu(id);
    const b = m?.buttons[index];
    if (!b) return back();
    const again = () => openButton(player, id, index, back);
    return menu(player, {
        title: `Button ${index + 1}`,
        body: `§f${b.text}\n§7${describeButton(b)}${b.msg ? `\n§7Message: §f${b.msg}` : ""}${b.type === "command" ? `\n§7${(b.commands ?? []).map((c) => `/${c}`).join("\n")}` : ""}`,
        buttons: [
            { text: "Edit", run: () => editButton(player, id, index, again) },
            index > 0 && { text: "Move up", run: guard(player, () => (moveButton(m, index, -1), openButton(player, id, index - 1, back))) },
            index < m.buttons.length - 1 && { text: "Move down", run: guard(player, () => (moveButton(m, index, 1), openButton(player, id, index + 1, back))) },
            {
                text: "§cDelete",
                run: async () => {
                    if (!(await confirm(player, "Delete button", b.text, "Delete"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    m.buttons.splice(index, 1);
                    saveMenus();
                    return back();
                },
            },
        ],
        back,
    });
}

function openButtons(player, id, back) {
    const m = getCustomMenu(id);
    if (!m) return back();
    const again = () => openButtons(player, id, back);
    return menu(player, {
        title: `${m.title}: Buttons`,
        body: m.buttons.length ? "§7Tap a button to edit, move or delete it." : "§7No buttons yet.",
        buttons: [
            { text: "§a+ Add button", run: () => editButton(player, id, -1, again) },
            ...m.buttons.map((b, i) => ({ text: `${b.text}\n§8${describeButton(b)}`, icon: b.icon || undefined, run: () => openButton(player, id, i, again) })),
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------------------------

async function editOptions(player, id, back) {
    const m = getCustomMenu(id);
    if (!m) return back();
    const res = await modal(player, {
        title: `Menu: ${m.id}`,
        fields: [
            { key: "title", type: "text", label: "Title", value: m.title },
            { key: "body", type: "text", label: "Text above the buttons (optional; {player}; \\n for a new line)", value: m.body ?? "" },
            { key: "player", type: "toggle", label: "Show in the player menu", value: !!m.player },
            { key: "open", type: "toggle", label: "Anyone can use /cmenu <id> (off: only the menu, bound items, buttons, command blocks or NPCs)", value: !!m.open },
            { key: "group", type: "dropdown", label: "Player-menu category", options: GROUPS.map((g) => g[1]), value: Math.max(0, GROUPS.findIndex((g) => g[0] === groupOf(m))) },
            { key: "icon", type: "dropdown", label: "Icon in the player menu", options: ICONS.map((i) => i.name), value: iconIndex(m.icon) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    Object.assign(m, {
        title: oneLine(res.title, 80) || m.id,
        body: oneLine(res.body, 1000),
        player: !!res.player,
        open: !!res.open,
        group: GROUPS[res.group]?.[0] ?? "server",
        icon: ICONS[res.icon]?.path ?? "",
    });
    saveMenus();
    ok(player, "Menu saved.");
    return back();
}

function bindHeld(player, id) {
    if (!requireAdmin(player)) return undefined;
    const res = bindHeldItem(player, id);
    if (!res.ok) return err(player, res.error);
    return ok(player, `The item in your hand now opens "${id}" when used.`);
}

export function openMenuEdit(player, id, back) {
    const m = getCustomMenu(id);
    if (!m) return back();
    const again = () => openMenuEdit(player, id, back);
    return menu(player, {
        title: `Menu: ${m.title}`,
        body:
            `§7Id: §f${m.id}§7 · buttons: §f${m.buttons.length}\n` +
            `§7Player menu: ${m.player ? `§aon §8(${GROUPS.find((g) => g[0] === groupOf(m))?.[1] ?? "Warps & Info"})` : "§coff"}\n` +
            `§7/cmenu ${m.id} for players: ${m.open ? "§aallowed" : "§coff"}§7 · also a bound item or §f/scriptevent sg:openmenu ${m.id}`,
        buttons: [
            { text: "Title, text & options", run: () => editOptions(player, id, again) },
            { text: `Buttons (${m.buttons.length})`, run: () => openButtons(player, id, again) },
            { text: "Preview", run: () => openCustomMenu(player, id, again) },
            { text: "Bind to the held item", icon: "textures/items/name_tag", run: () => (bindHeld(player, id), again()) },
            {
                text: "§cDelete menu",
                run: async () => {
                    if (!(await confirm(player, "Delete menu", `Delete "${m.title}" and its ${m.buttons.length} buttons? Items bound to it stop working.`, "Delete"))) {
                        return again();
                    }
                    if (!requireAdmin(player)) return undefined;
                    delete menusData()[id];
                    saveMenus();
                    ok(player, "Menu deleted.");
                    return back();
                },
            },
        ],
        back,
    });
}

async function newMenu(player, back) {
    const res = await modal(player, {
        title: "New Menu",
        fields: [
            { key: "title", type: "text", label: "Title", placeholder: "§l§bServer Info" },
            { key: "id", type: "text", label: "Short id for /cmenu <id> (optional - made from the title)", placeholder: "info" },
        ],
    });
    if (!res || !res.title) return back();
    if (!requireAdmin(player)) return undefined;
    const all = menusData();
    if (Object.keys(all).length >= MAX_MENUS) return err(player, `At most ${MAX_MENUS} menus.`);
    const id = makeId(res.id || res.title, all);
    all[id] = { id, title: oneLine(res.title, 80), body: "", icon: "", player: false, open: false, group: "server", buttons: [] };
    saveMenus();
    ok(player, `Menu "${id}" created. Add some buttons.`);
    return openMenuEdit(player, id, back);
}

export function openMenusAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openMenusAdmin(player, back);
    const list = Object.values(menusData());
    return menu(player, {
        title: "Custom Menus",
        body:
            "§7Build your own menus: buttons run commands as the server, open another menu, teleport to a warp or open a built-in screen. " +
            "Show a menu in the player menu, bind it to an item, or open it with §f/cmenu <id>§7 or §f/scriptevent sg:openmenu <id>§7 (command blocks, NPCs).",
        buttons: [
            { text: "§a+ New menu", run: () => newMenu(player, again) },
            ...list.map((m) => ({
                text: `${m.title}\n§8${m.id}${m.player ? " · in player menu" : ""}`, // its buttons are counted inside
                icon: m.icon || undefined,
                run: () => openMenuEdit(player, m.id, again),
            })),
            {
                text: "Unbind the held item",
                run: guard(player, () => {
                    if (unbindHeldItem(player)) ok(player, "That item no longer opens a menu.");
                    else err(player, "The item in your hand is not bound to a menu.");
                    return again();
                }),
            },
        ],
        back,
    });
}

command(
    { name: "cmenu", description: "Open a custom menu by id (admins: no id opens the editor)", params: [{ name: "id", type: "string", optional: true }] },
    (ctx, id) => {
        if (!id) {
            if (isAdmin(ctx.player)) return flow(ctx.player, (p) => openMenusAdmin(p, undefined));
            return ctx.fail("Usage: /cmenu <id>");
        }
        const m = getCustomMenu(id);
        if (!m) return ctx.fail(`There is no menu called "${id}".`);
        // A menu made for an NPC or an item (a reward claim, say) must not be reachable by typing its id.
        if (!m.open && !m.player && !isAdmin(ctx.player)) return ctx.fail("That menu cannot be opened with /cmenu.");
        return flow(ctx.player, (p) => openCustomMenu(p, id, undefined));
    },
);
