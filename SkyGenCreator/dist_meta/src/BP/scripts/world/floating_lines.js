// world/floating_lines.js — Floating Text editor, part 1: the editor's front page with its live
// preview, the line list, one line's page (edit, move, copy, hide-when-empty, delete), editing every
// line in one form, and Header & Colours. Adding lines is floating_add.js.
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { confirm, menu, modal, ok } from "../core/ui.js";
import { COLORS, colorIndex } from "../hud/presets.js";
import { COND, parseLine, setConditional, visibleLength } from "../hud/render.js";
import {
    addBlank,
    addSeparator,
    addStat,
    addText,
    colorOptions,
    liveDef,
    openPlaceholderList,
    perPlayerNote,
    shownLine,
    WARN,
} from "./floating_add.js";
import { ANIMATIONS, floatingContext, MAX_LINE, previewBody } from "./floating_render.js";
import { MAX_DISPLAY_LINES, saveDisplay } from "./holograms.js";

const TIP_COND = `§7Start a line with §f${COND}§7 to hide it while it has no value.`;
const TIP_KEYS = "§7Shared placeholders like §f{online}§7 work; per-player ones like §f{kills}§7 do not (see Placeholder List).";

function preview(def) {
    return previewBody(def, floatingContext(world.getAllPlayers()));
}

// ------------------------------------------------------------------------------ editor front

export function openTextEditor(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const again = () => openTextEditor(player, id, back);
    const n = def.lines.length;
    return menu(player, {
        title: `Edit: ${def.name}`,
        body: `§7What everyone sees (live):\n\n${preview(def)}\n§r`,
        buttons: [
            { text: `Edit a Line\n§8${n} line${n === 1 ? "" : "s"} to edit`, icon: "textures/ui/editIcon", run: () => openLineList(player, id, again) },
            { text: "§2+ Add Text", icon: "textures/ui/color_plus", run: () => addText(player, id, again) },
            { text: "§2+ Add Stat", icon: "textures/ui/color_plus", run: () => addStat(player, id, again) },
            { text: "§2+ Add Separator", icon: "textures/ui/color_plus", run: () => addSeparator(player, id, again) },
            { text: "§2+ Add Blank Line", icon: "textures/ui/color_plus", run: () => addBlank(player, id, again) },
            { text: "Edit All Lines at Once", icon: "textures/ui/book_edit_default", run: () => editAll(player, id, again) },
            { text: "Header & Colours", icon: "textures/ui/text_color_paintbrush", run: () => openStyle(player, id, again) },
            { text: "Placeholder List", icon: "textures/ui/icon_book_writable", run: () => openPlaceholderList(player, again) },
            n > 0 && { text: "§cClear All Lines", icon: "textures/ui/trash_default", run: () => clearLines(player, id, again) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------- line list

function lineTags(raw) {
    const p = parseLine(raw);
    const long = visibleLength(shownLine(raw)) > MAX_LINE;
    return `${p.cond ? "§8[if] " : ""}${long || perPlayerNote(raw) ? `${WARN} ` : ""}`;
}

function openLineList(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const again = () => openLineList(player, id, back);
    return menu(player, {
        title: "Lines",
        body: def.lines.length
            ? `§7Tap a line to edit, move, copy or delete it.\n§8[if]§7 = only shown when it has a value.\n${WARN}§7 = too long, or holds a per-player value.`
            : "§7No lines yet. Add some from the editor.",
        buttons: def.lines.map((raw, i) => {
            const text = parseLine(raw).text;
            return { text: `${i + 1}. ${lineTags(raw)}§r${text.trim() ? text : "§8(blank)"}§r`, run: () => openLine(player, id, i, again) };
        }),
        back,
    });
}

function moveTo(lines, from, to) {
    const copy = [...lines];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
}

function setLines(def, lines) {
    def.lines = lines;
    saveDisplay(def);
}

function openLine(player, id, index, back) {
    const def = liveDef(player, id);
    if (!def || index >= def.lines.length) return back();
    const raw = def.lines[index];
    const p = parseLine(raw);
    const shown = shownLine(raw);
    const last = def.lines.length - 1;
    const length = visibleLength(shown);
    const move = (to) => () => {
        const live = liveDef(player, id);
        if (!live || !requireAdmin(player)) return undefined;
        setLines(live, moveTo(live.lines, index, to));
        return openLine(player, id, to, back);
    };
    const note = perPlayerNote(raw);
    const body = [
        `§7Raw: §r${p.text}§r`,
        `§7Shows: §r${shown}§r`,
        `§7Only show when it has a value: ${p.cond ? "§aON" : "§8OFF"}`,
        length > MAX_LINE ? `${WARN} §7${length} characters - hard to read from a distance. Split it.` : `§8${length} characters`,
        note,
    ]
        .filter(Boolean)
        .join("\n");
    return menu(player, {
        title: `Line ${index + 1} of ${def.lines.length}`,
        body,
        buttons: [
            { text: "Edit Text", icon: "textures/ui/editIcon", run: () => editLine(player, id, index, back) },
            index > 0 && { text: "Move Up", icon: "textures/ui/up_arrow", run: move(index - 1) },
            index < last && { text: "Move Down", icon: "textures/ui/arrow_down", run: move(index + 1) },
            index > 1 && { text: "Move to Top", run: move(0) },
            index < last - 1 && { text: "Move to Bottom", run: move(last) },
            def.lines.length < MAX_DISPLAY_LINES && {
                text: "Duplicate",
                icon: "textures/ui/copy",
                run: () => {
                    const live = liveDef(player, id);
                    if (!live || !requireAdmin(player)) return undefined;
                    const copy = [...live.lines];
                    copy.splice(index + 1, 0, live.lines[index]);
                    setLines(live, copy);
                    return back();
                },
            },
            {
                text: p.cond ? "Hide when empty: §aON\n§8Tap to always show" : "Hide when empty: §8OFF\n§8Tap to hide when empty",
                run: () => {
                    const live = liveDef(player, id);
                    if (!live || !requireAdmin(player)) return undefined;
                    const copy = [...live.lines];
                    copy[index] = setConditional(live.lines[index], !p.cond);
                    setLines(live, copy);
                    return openLine(player, id, index, back);
                },
            },
            {
                text: "§cDelete",
                icon: "textures/ui/trash_default",
                run: () => {
                    const live = liveDef(player, id);
                    if (!live || !requireAdmin(player)) return undefined;
                    setLines(
                        live,
                        live.lines.filter((_, i) => i !== index),
                    );
                    ok(player, "Line removed.");
                    return back();
                },
            },
        ],
        back,
    });
}

async function editLine(player, id, index, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, {
        title: `Edit Line ${index + 1}`,
        fields: [{ key: "text", type: "text", label: `${TIP_KEYS}\n${TIP_COND}\n\n§fLine text`, value: def.lines[index] ?? "" }],
    });
    if (res) {
        if (!requireAdmin(player)) return undefined;
        const live = liveDef(player, id);
        if (live && index < live.lines.length) {
            const copy = [...live.lines];
            copy[index] = res.text || " ";
            setLines(live, copy);
            ok(player, "Line saved.");
        }
    }
    return openLine(player, id, index, back);
}

// ------------------------------------------------------------------------------ edit all at once

const EXTRA_FIELDS = 3;
const DELETE_WORD = "del";

async function editAll(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const head = `§7Every line in one form. An empty box is a blank line; type §f${DELETE_WORD}§7 to remove a line.\n${TIP_COND}\n${TIP_KEYS}\n\n`;
    const fields = def.lines.map((raw, i) => ({
        key: `l${i}`,
        type: "text",
        label: `${i === 0 ? head : ""}§fLine ${i + 1}${lineTags(raw).includes(WARN) ? ` ${WARN}` : ""}`,
        placeholder: "(blank line)",
        value: raw.trim() ? raw : "",
    }));
    for (let i = 0; i < EXTRA_FIELDS; i++) {
        fields.push({
            key: `n${i}`,
            type: "text",
            label: `${def.lines.length === 0 && i === 0 ? head : ""}§aNew line ${i + 1} §7(optional, added at the bottom)`,
            placeholder: "leave empty to add nothing",
        });
    }
    const res = await modal(player, { title: `Edit All: ${def.name}`, fields, submit: "Save" });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const live = liveDef(player, id);
    if (!live) return back();
    const out = [];
    def.lines.forEach((_, i) => {
        const v = res[`l${i}`] ?? "";
        if (v.toLowerCase() !== DELETE_WORD) out.push(v || " ");
    });
    for (let i = 0; i < EXTRA_FIELDS; i++) {
        const v = res[`n${i}`] ?? "";
        if (v && v.toLowerCase() !== DELETE_WORD) out.push(v);
    }
    setLines(live, out.slice(0, MAX_DISPLAY_LINES));
    ok(player, `Saved ${live.lines.length} line${live.lines.length === 1 ? "" : "s"}.`);
    return back();
}

async function clearLines(player, id, back) {
    const yes = await confirm(player, "Clear every line?", "§7The header stays. The display shows only its header (or '(empty display)') until you add lines.", "Clear");
    const live = yes && requireAdmin(player) ? liveDef(player, id) : undefined;
    if (live) {
        setLines(live, []);
        ok(player, "Lines cleared.");
    }
    return back();
}

// ---------------------------------------------------------------------------- header & colours

async function openStyle(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const names = colorOptions();
    const res = await modal(player, {
        title: "Header & Colours",
        fields: [
            { key: "header", type: "text", label: "Header - the first line, e.g. {server} or Welcome!\n§7Leave empty for no header.", placeholder: "{server}", value: def.header?.text ?? "" },
            { key: "hc", type: "dropdown", label: "Header colour", options: ["Its own colours (none added)", ...names], value: def.header?.color ? colorIndex(def.header.color) + 1 : 0 },
            { key: "bold", type: "toggle", label: "Bold header", value: !!def.header?.bold },
            {
                key: "anim",
                type: "dropdown",
                label: "Header animation\n§7Changes at most once a second, only while someone is near.",
                options: ANIMATIONS.map((a) => a.name),
                value: Math.max(0, ANIMATIONS.findIndex((a) => a.id === def.header?.anim)),
            },
            { key: "label", type: "dropdown", label: "Label colour (the 'Online:' part of new stat lines)", options: names, value: colorIndex(def.lc) },
            { key: "value", type: "dropdown", label: "Value colour (the number)", options: names, value: colorIndex(def.vc) },
            { key: "recolor", type: "toggle", label: "Recolour the lines already on the display\n§7Lines given their own colours keep them.", value: true },
            { key: "every", type: "slider", label: "Refresh every (seconds)\n§7Only matters for placeholders such as {online} or {clock}.", min: 1, max: 60, value: def.every ?? 5 },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const live = liveDef(player, id);
    if (!live) return back();
    const label = COLORS[res.label].code;
    const value = COLORS[res.value].code;
    if (res.recolor && (label !== live.lc || value !== live.vc)) {
        // Swap through placeholders so picking the old value colour as the new label colour is safe.
        live.lines = live.lines.map((line) =>
            line.replaceAll(live.lc, "\u0001").replaceAll(live.vc, "\u0002").replaceAll("\u0001", label).replaceAll("\u0002", value),
        );
    }
    live.header = { text: res.header, color: res.hc > 0 ? COLORS[res.hc - 1].code : "", bold: res.bold, anim: ANIMATIONS[res.anim]?.id ?? "off" };
    live.lc = label;
    live.vc = value;
    live.every = res.every;
    saveDisplay(live);
    ok(player, "Header & colours saved.");
    return back();
}
