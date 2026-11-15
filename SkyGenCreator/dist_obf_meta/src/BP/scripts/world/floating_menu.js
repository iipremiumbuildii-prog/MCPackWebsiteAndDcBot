// world/floating_menu.js — Admin Panel > Floating Text & Leaderboards (also /floating).
//   front page     new text / new leaderboard / preset, Manage, placement (stand or look)
//   Manage         every display, nearest first, with kind, dimension and distance
//   display page   edit, rename, move here, nudge, teleport, duplicate, hide/show, refresh, delete
// Nothing asks for coordinates: displays go where the admin stands or on the block they look at.
import { world } from "@minecraft/server";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { liveDef } from "./floating_add.js";
import { newBoardFlow, openBoardOptions, openBoardStyle } from "./floating_board.js";
import { openTextEditor } from "./floating_lines.js";
import { dimName, distanceText, distanceTo, placeLabel, placeMode, posText, spotFor, togglePlaceMode } from "./floating_place.js";
import { PRESETS } from "./floating_presets.js";
import { floatingContext, previewBody, sourceLabel } from "./floating_render.js";
import { displayStatus, intervalTicks } from "./floating_sync.js";
import {
    createDisplay,
    deleteDisplay,
    duplicateDisplay,
    getDisplay,
    listDisplays,
    moveDisplay,
    nudgeDisplay,
    refreshDisplay,
    renameDisplay,
    setHidden,
} from "./holograms.js";

const STATUS_TEXT = {
    shown: "§ashown",
    hidden: "§8hidden",
    unloaded: "§echunk not loaded §8(updates once a player is near)",
    missing: "§eentity missing §8(respawns within a few seconds)",
};

function kindText(def) {
    return def.kind === "board" ? `Leaderboard: ${sourceLabel(def.board.key)}` : "Floating text";
}

function preview(def) {
    return previewBody(def, floatingContext(world.getAllPlayers()));
}

// ---------------------------------------------------------------------------------- front page

export function openFloating(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openFloating(player, back);
    const list = listDisplays();
    const here = list.filter((d) => d.dim === player.dimension.id).length;
    const mode = placeMode(player);
    return menu(player, {
        title: "Floating Text & Boards",
        body:
            `§7${list.length} display${list.length === 1 ? "" : "s"} (${here} in this dimension).\n` +
            `§7New displays go: §f${placeLabel(mode)}§7.\n\n` +
            "§8Every player reads the same floating text, so it shows shared values (server, online, top players). Per-player stats belong on the Scoreboard Creator.",
        buttons: [
            { text: "§2+ Floating Text", icon: "textures/ui/color_plus", run: () => newTextFlow(player, again) },
            { text: "§2+ Leaderboard", icon: "textures/ui/color_plus", run: () => newBoardFlow(player, again, (id) => openDisplay(player, id, again)) },
            { text: "§2+ From a Preset", icon: "textures/ui/copy", run: () => openPresets(player, again) },
            { text: `Manage Displays (${list.length})`, icon: "textures/ui/editIcon", run: () => openManage(player, again) },
            {
                text: `Placement: ${placeLabel(mode)}\n§8Tap to switch`,
                icon: "textures/ui/free_download_symbol",
                run: () => {
                    togglePlaceMode(player);
                    return again();
                },
            },
        ],
        back,
    });
}

async function newTextFlow(player, back) {
    const n = listDisplays().filter((d) => d.kind === "text").length + 1;
    const res = await modal(player, {
        title: "New Floating Text",
        fields: [
            { key: "name", type: "text", label: "Name (for the Manage list)", placeholder: `Text ${n}`, value: `Text ${n}` },
            { key: "header", type: "text", label: "Header - the first line\n§7{server} shows your server name. Leave empty for none.", placeholder: "{server}", value: "{server}" },
            { key: "first", type: "text", label: "First line (optional) - you can add stats, separators and more next", placeholder: "§7Welcome to the server!" },
        ],
        submit: "Create",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const spot = spotFor(player);
    if (spot.error) {
        err(player, spot.error);
        return back();
    }
    const made = createDisplay({
        kind: "text",
        name: res.name || `Text ${n}`,
        dim: spot.dim,
        pos: spot.pos,
        header: { text: res.header, color: "", bold: false },
        lines: res.first ? [res.first] : [],
    });
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(player, `Floating text "${made.def.name}" created - now add its lines.`);
    const id = made.def.id;
    return openTextEditor(player, id, () => openDisplay(player, id, back));
}

function openPresets(player, back) {
    return menu(player, {
        title: "From a Preset",
        body: `§7A ready-made display, placed: §f${placeLabel(placeMode(player))}§7. You can edit it afterwards.`,
        buttons: PRESETS.map((p) => ({
            text: `${p.name}\n§8${p.about}`,
            run: async () => {
                const spec = p.spec();
                const yes = await confirm(player, `Create "${p.name}"?`, `${preview({ ...spec, lines: spec.lines ?? [] })}\n\n§r§7It goes: ${placeLabel(placeMode(player))}.`, "Create");
                if (!yes || !requireAdmin(player)) return back();
                const spot = spotFor(player);
                if (spot.error) {
                    err(player, spot.error);
                    return back();
                }
                const made = createDisplay({ ...spec, dim: spot.dim, pos: spot.pos });
                if (!made.ok) {
                    err(player, made.error);
                    return back();
                }
                ok(player, `"${made.def.name}" created.`);
                return openDisplay(player, made.def.id, back);
            },
        })),
        back,
    });
}

// -------------------------------------------------------------------------------------- manage

function sortedFor(player) {
    return listDisplays()
        .map((def) => ({ def, d: distanceTo(player, def) }))
        .sort((a, b) => a.d - b.d || a.def.dim.localeCompare(b.def.dim) || a.def.name.localeCompare(b.def.name));
}

export function openManage(player, back) {
    const again = () => openManage(player, back);
    const rows = sortedFor(player);
    const here = rows.filter((r) => r.d !== Infinity).length;
    return menu(player, {
        title: "Manage Displays",
        body: rows.length ? "§7Nearest first. Tap one to edit, move, hide or delete it." : "§7No floating displays yet.",
        buttons: [
            ...rows.map(({ def }) => ({
                // "Text, 90m away" - or the dimension's name when it is in another one
                text: `${def.hidden ? "§8" : ""}${def.name}§r\n§8${def.hidden ? "hidden, " : ""}${def.kind === "board" ? "Board" : "Text"}, ${
                    distanceTo(player, def) === Infinity ? dimName(def.dim) : `${Math.round(distanceTo(player, def))}m away`
                }`,
                run: () => openDisplay(player, def.id, again),
            })),
            here > 0 && { text: `§cDelete All (${here})\n§8in this dimension`, icon: "textures/ui/trash_default", run: () => deleteAllHere(player, again) },
        ],
        back,
    });
}

async function deleteAllHere(player, back) {
    const dimId = player.dimension.id;
    const doomed = listDisplays().filter((d) => d.dim === dimId);
    if (!doomed.length) return back();
    const names = doomed.slice(0, 15).map((d) => `§7- ${d.name}`);
    if (doomed.length > 15) names.push(`§7... and ${doomed.length - 15} more`);
    const yes = await confirm(player, `Delete ${doomed.length} display${doomed.length === 1 ? "" : "s"}?`, `§cEvery floating display in ${dimName(dimId)} is deleted:\n${names.join("\n")}`, "Delete all");
    if (!yes || !requireAdmin(player)) return back();
    let n = 0;
    for (const d of doomed) if (deleteDisplay(d.id)) n++;
    ok(player, `Deleted ${n} display${n === 1 ? "" : "s"} in ${dimName(dimId)}.`);
    return back();
}

// -------------------------------------------------------------------------------- display page

export function openDisplay(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const again = () => openDisplay(player, id, back);
    const act = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const body = [
        `§7${kindText(def)} §8(id ${def.id})`,
        `§7${dimName(def.dim)} at §f${posText(def.pos)}§7 - ${distanceText(player, def)}`,
        `§7Status: ${STATUS_TEXT[displayStatus(def)] ?? "?"}`,
        `§7Refreshes every ${Math.round(intervalTicks(def) / 20)} s`,
        "",
        preview(def),
    ].join("\n");
    return menu(player, {
        title: def.name,
        body: `${body}\n§r`,
        buttons: [
            def.kind === "board"
                ? { text: "Leaderboard Options\n§8stat, order, rows, title", icon: "textures/ui/editIcon", run: () => openBoardOptions(player, id, again) }
                : { text: "Edit Lines", icon: "textures/ui/editIcon", run: () => openTextEditor(player, id, again) },
            def.kind === "board" && {
                text: "Leaderboard Style\n§8colours, ranks, effects",
                icon: "textures/ui/text_color_paintbrush",
                run: () => openBoardStyle(player, id, again),
            },
            { text: "Rename", icon: "textures/ui/book_edit_default", run: () => renameFlow(player, id, again) },
            { text: "Move to Where I Stand", icon: "textures/ui/free_download_symbol", run: act(() => moveHere(player, id, "stand", again)) },
            { text: "Move to Target Block", icon: "textures/ui/free_download_symbol", run: act(() => moveHere(player, id, "look", again)) },
            { text: "Nudge Up / Down", icon: "textures/ui/up_arrow", run: () => openNudge(player, id, again) },
            { text: "Teleport to It", icon: "textures/items/ender_pearl", run: () => teleportTo(player, id) },
            { text: "Duplicate Here", icon: "textures/ui/copy", run: act(() => duplicateHere(player, id, back)) },
            {
                text: def.hidden ? "Show\n§8Back into the world" : "Hide\n§8Keep it, just not shown",
                run: act(() => {
                    setHidden(id, !def.hidden);
                    ok(player, def.hidden ? "Hidden." : "Shown again.");
                    return again();
                }),
            },
            { text: "Refresh Now", icon: "textures/ui/refresh_light", run: act(() => refreshHere(player, id, again)) },
            { text: "§cDelete", icon: "textures/ui/trash_default", run: () => deleteFlow(player, id, back, again) },
        ],
        back,
    });
}

function moveHere(player, id, mode, back) {
    const spot = spotFor(player, mode);
    if (spot.error) {
        err(player, spot.error);
        return back();
    }
    const res = moveDisplay(id, spot.dim, spot.pos);
    if (!res.ok) err(player, res.error);
    else ok(player, `Moved to ${posText(res.def.pos)}.`);
    return back();
}

function duplicateHere(player, id, back) {
    const spot = spotFor(player);
    if (spot.error) {
        err(player, spot.error);
        return openDisplay(player, id, back);
    }
    const res = duplicateDisplay(id, spot.dim, spot.pos);
    if (!res.ok) {
        err(player, res.error);
        return openDisplay(player, id, back);
    }
    ok(player, `Copied as "${res.def.name}".`);
    return openDisplay(player, res.def.id, back);
}

function refreshHere(player, id, back) {
    const status = refreshDisplay(id);
    if (status === "unloaded") info(player, "That display's chunk is not loaded - it refreshes as soon as a player is near it.");
    else if (status === "hidden") info(player, "That display is hidden - show it first.");
    else if (status === "failed") err(player, "The display could not be spawned there. Check the content log.");
    else ok(player, status === "same" ? "Refreshed (nothing had changed)." : "Refreshed.");
    return back();
}

function teleportTo(player, id) {
    const def = getDisplay(id);
    if (!def) return err(player, "That display no longer exists.");
    if (!requireAdmin(player)) return undefined;
    player.teleport(def.pos, { dimension: world.getDimension(def.dim) });
    ok(player, `Teleported to "${def.name}".`);
    return undefined; // the menu stays closed: the admin wanted to go and look at it
}

async function renameFlow(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, { title: "Rename", fields: [{ key: "name", type: "text", label: "Name (only shown in these menus)", value: def.name }] });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const done = renameDisplay(id, res.name);
    if (!done.ok) err(player, done.error);
    else ok(player, `Renamed to "${done.def.name}".`);
    return back();
}

async function deleteFlow(player, id, back, stay) {
    const def = liveDef(player, id);
    if (!def) return back();
    const yes = await confirm(player, `Delete "${def.name}"?`, `§7${kindText(def)} in ${dimName(def.dim)}.\n§cThis cannot be undone. (Hide keeps it instead.)`, "Delete");
    if (!yes) return stay();
    if (!requireAdmin(player)) return undefined;
    if (deleteDisplay(id)) ok(player, `Deleted "${def.name}".`);
    return back();
}

// ------------------------------------------------------------------------------------- nudge

const NUDGES = [
    { text: "Up 1 block", dy: 1 },
    { text: "Up 0.25", dy: 0.25 },
    { text: "Down 0.25", dy: -0.25 },
    { text: "Down 1 block", dy: -1 },
];

function openNudge(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const again = () => openNudge(player, id, back);
    return menu(player, {
        title: `Nudge: ${def.name}`,
        body: `§7Height now: §fy ${Math.round(def.pos.y * 100) / 100}\n§7Each tap moves it and brings you back here.`,
        buttons: NUDGES.map((n) => ({
            text: n.text,
            icon: n.dy > 0 ? "textures/ui/up_arrow" : "textures/ui/arrow_down",
            run: () => {
                if (!requireAdmin(player)) return undefined;
                const res = nudgeDisplay(id, n.dy);
                if (!res.ok) {
                    err(player, res.error);
                    return back();
                }
                return again();
            },
        })),
        back,
    });
}

export const holoAdminMenu = { text: "Floating Text & Boards", icon: "textures/ui/free_download_symbol", open: openFloating };
