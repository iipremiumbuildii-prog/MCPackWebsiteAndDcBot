import { requireAdmin } from "../core/perm.js";
import { setSetting, settings } from "../core/settings.js";
import { clip, confirm, menu, modal, ok } from "../core/ui.js";
import { refreshHud } from "./hud.js";
import { COLORS } from "./presets.js";
import { COND, isLong, MAX_VISIBLE, parseLine, renderDetailed, setConditional, stripCodes, visibleLength } from "./render.js";

// Scoreboard Creator, part 2: editing the lines already on the board, plus the helpers the other
// creator screens share (saving, inserting, previews, colour and position fields).

export const WARN = "§c(!)";
const TIP_COND = `§7Start a line with §f${COND}§7 to hide it while it has no value (0, none, no).`;
const TIP_KEYS = "§7Placeholders look like §f{kills}§7 - the full list is under §fPlaceholder List§7.";

export function saveLines(lines) {
    setSetting("hudLines", lines);
    refreshHud();
}

export function insertLine(text, at) {
    const copy = [...settings().hudLines];
    copy.splice(Math.min(Math.max(at - 1, 0), copy.length), 0, text);
    saveLines(copy);
    return Math.min(Math.max(at - 1, 0), copy.length - 1);
}

// Where a new line goes: a slider from "top" to "bottom", defaulting to the bottom.
export function positionField(count) {
    return { key: "at", type: "slider", label: "Insert at position (1 = top)", min: 1, max: count + 1, value: count + 1 };
}

// Colour dropdowns: the first option is "the board's colour" so an admin who never touches it
// gets lines that Header & Colours can still recolour later.
export function colorField(key, label, boardCode) {
    const board = COLORS.find((c) => c.code === boardCode)?.name ?? "custom";
    return { key, type: "dropdown", label, options: [`Board colour (${board})`, ...COLORS.map((c) => `${c.code}${c.name}`)], value: 0 };
}

export function pickColor(index, boardCode) {
    return index > 0 ? COLORS[index - 1].code : boardCode;
}

// One preview line: what this admin sees, dimmed when the line is currently hidden, with a warning
// when it is long enough to reach the edge of a phone screen.
function previewLine(row) {
    const warn = isLong(row.text) ? ` ${WARN}` : "";
    if (row.hidden) return `§8(hidden now) ${stripCodes(row.text)}${warn}§r`;
    return `${row.text}§r${warn}`;
}

export function preview(player, lines = settings().hudLines) {
    if (!lines.length) return "§8(no lines yet)";
    const rows = renderDetailed(player, lines);
    let text = rows.map(previewLine).join("\n");
    if (rows.some((r) => isLong(r.text))) {
        text += `\n\n${WARN}§7 = over ${MAX_VISIBLE} characters: may run off the edge of phone screens. Split it into two lines.`;
    }
    return text;
}

// ---------------------------------------------------------------------------------- line list

export function openLines(player, back) {
    const lines = settings().hudLines;
    const again = () => openLines(player, back);
    const rows = lines.length ? renderDetailed(player, lines) : [];
    return menu(player, {
        title: "Scoreboard Lines",
        body: lines.length ? `§7Tap a line to edit, move, copy or delete it.\n§8[if]§7 = only shown when it has a value.\n${WARN}§7 = too long for phone screens.` : "§7The board is empty. Add lines from the Creator.",
        buttons: lines.map((line, i) => {
            const p = parseLine(line);
            const tags = `${p.cond ? "§8[if] " : ""}${isLong(rows[i]?.text ?? "") ? `${WARN} ` : ""}`;
            // the owner's own line, shown as far as it fits
            return { text: clip(`${i + 1}. ${tags}§r${p.text.trim() ? p.text : "§8(blank)"}§r`), run: () => openLine(player, i, again) };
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

export function openLine(player, index, back) {
    const lines = settings().hudLines;
    if (index >= lines.length) return back();
    const p = parseLine(lines[index]);
    const row = renderDetailed(player, [lines[index]])[0];
    const last = lines.length - 1;
    const move = (to) => () => {
        saveLines(moveTo(lines, index, to));
        return openLine(player, to, back);
    };
    const length = visibleLength(row.text);
    const body = [
        `§7Raw: §r${p.text}§r`,
        `§7Shows: §r${row.hidden ? "§8(hidden right now - no value)" : row.text}§r`,
        `§7Only show when it has a value: ${p.cond ? "§aON" : "§8OFF"}`,
        length > MAX_VISIBLE ? `${WARN} §7${length} characters - may run off phone screens.` : `§8${length} characters`,
    ].join("\n");
    return menu(player, {
        title: `Line ${index + 1} of ${lines.length}`,
        body,
        buttons: [
            { text: "Edit Text", icon: "textures/ui/editIcon", run: () => editLine(player, index, back) },
            index > 0 && { text: "Move Up", icon: "textures/ui/up_arrow", run: move(index - 1) },
            index < last && { text: "Move Down", icon: "textures/ui/arrow_down", run: move(index + 1) },
            index > 1 && { text: "Move to Top", run: move(0) },
            index < last - 1 && { text: "Move to Bottom", run: move(last) },
            {
                text: "Duplicate",
                icon: "textures/ui/copy",
                run: () => {
                    const copy = [...lines];
                    copy.splice(index + 1, 0, lines[index]);
                    saveLines(copy);
                    return back();
                },
            },
            {
                text: p.cond ? "Hide when empty: §aON\n§8Tap to always show" : "Hide when empty: §8OFF\n§8Tap to hide when empty",
                run: () => {
                    const copy = [...lines];
                    copy[index] = setConditional(lines[index], !p.cond);
                    saveLines(copy);
                    ok(player, p.cond ? "The line always shows now." : "The line now hides while it has no value.");
                    return openLine(player, index, back);
                },
            },
            {
                text: "§cDelete",
                icon: "textures/ui/trash_default",
                run: () => {
                    saveLines(lines.filter((_, i) => i !== index));
                    ok(player, "Line removed.");
                    return back();
                },
            },
        ],
        back,
    });
}

async function editLine(player, index, back) {
    const lines = settings().hudLines;
    const res = await modal(player, {
        title: `Edit Line ${index + 1}`,
        fields: [{ key: "text", type: "text", label: `${TIP_KEYS}\n${TIP_COND}\n\n§fLine text`, value: lines[index] }],
    });
    if (res) {
        if (!requireAdmin(player)) return undefined;
        const copy = [...settings().hudLines];
        if (index < copy.length) {
            copy[index] = res.text || " ";
            saveLines(copy);
            ok(player, "Line saved.");
        }
    }
    return openLine(player, index, back);
}

// ------------------------------------------------------------------------------ edit all at once

const EXTRA_FIELDS = 3;
const DELETE_WORD = "del";

export async function editAll(player, back) {
    const lines = settings().hudLines;
    const rows = lines.length ? renderDetailed(player, lines) : [];
    const head = `§7Every line in one form. An empty box is a blank line; type §f${DELETE_WORD}§7 to remove a line.\n${TIP_COND}\n${TIP_KEYS}\n\n`;
    const fields = lines.map((line, i) => ({
        key: `l${i}`,
        type: "text",
        label: `${i === 0 ? head : ""}§fLine ${i + 1}${isLong(rows[i]?.text ?? "") ? ` ${WARN} §7too long for phones` : ""}`,
        placeholder: "(blank line)",
        value: line.trim() ? line : "",
    }));
    for (let i = 0; i < EXTRA_FIELDS; i++) {
        fields.push({
            key: `n${i}`,
            type: "text",
            label: `${lines.length === 0 && i === 0 ? head : ""}§aNew line ${i + 1} §7(optional, added at the bottom)`,
            placeholder: "leave empty to add nothing",
        });
    }
    const res = await modal(player, { title: "Edit All Lines", fields, submit: "Save" });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const out = [];
    lines.forEach((_, i) => {
        const v = res[`l${i}`] ?? "";
        if (v.toLowerCase() === DELETE_WORD) return;
        out.push(v || " ");
    });
    for (let i = 0; i < EXTRA_FIELDS; i++) {
        const v = res[`n${i}`] ?? "";
        if (v && v.toLowerCase() !== DELETE_WORD) out.push(v);
    }
    saveLines(out);
    ok(player, `Saved ${out.length} line${out.length === 1 ? "" : "s"}.`);
    return back();
}

export async function clearBoard(player, back) {
    const yes = await confirm(player, "Clear the board?", "§7Every line is removed. Colours and display settings stay.\nYou can load a preset or reset to the default afterwards.", "Clear");
    if (yes && requireAdmin(player)) {
        saveLines([]);
        ok(player, "The board is empty now.");
    }
    return back();
}
