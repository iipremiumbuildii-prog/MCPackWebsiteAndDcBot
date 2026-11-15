import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { CATEGORIES, categoryName, statsIn } from "./catalog.js";
import { colorField, insertLine, pickColor, positionField } from "./editor.js";
import { BOARD_SEPARATOR, boldify, COLORS, scoreLine, separator, SEPARATORS, statLine } from "./presets.js";
import { isLong, MAX_VISIBLE, renderDetailed, stripCodes } from "./render.js";

// Scoreboard Creator, part 3: everything that adds a line - stats (category first), scoreboard
// objectives, text, separators and blank lines. All forms, no typing of placeholders needed.

const NONE = "- none -";

const condField = (value = false) => ({
    key: "cond",
    type: "toggle",
    label: "Only show when it has a value\n§7Hides the line while it is 0, none or no - handy for Combat, Bounty or a booster.",
    value,
});
const boldField = () => ({ key: "bold", type: "toggle", label: "Bold", value: false });

// Insert, confirm, and point out a line that is too long for a phone screen.
function added(player, text, at, what) {
    const index = insertLine(text, at);
    const row = renderDetailed(player, [text])[0];
    ok(player, `${what} added as line ${index + 1}: §r${row.text}`);
    if (isLong(row.text)) {
        info(player, `§cThat line is ${stripCodes(row.text).length} characters§7 - past ${MAX_VISIBLE} it can run off the edge of phone screens. Split it with Edit Lines.`);
    }
}

// ------------------------------------------------------------------------------------ stats

export function addStat(player, back) {
    return menu(player, {
        title: "Add Stat",
        body: "§7Pick a category, then the stat (up to three on one line).",
        buttons: CATEGORIES.map((c) => ({
            text: `${c.name}\n§8${statsIn(c.id).length} stats`,
            icon: c.icon,
            run: () => addStatIn(player, c.id, back),
        })),
        back,
    });
}

async function addStatIn(player, catId, back) {
    const s = settings();
    const stats = statsIn(catId);
    const names = stats.map((e) => `${e.label} §8- ${e.desc}`);
    const res = await modal(player, {
        title: `Add Stat: ${categoryName(catId)}`,
        fields: [
            { key: "a", type: "dropdown", label: "Stat", options: names },
            { key: "b", type: "dropdown", label: "Second stat on the same line (optional)", options: [NONE, ...names] },
            { key: "c", type: "dropdown", label: "Third stat on the same line (optional)\n§7Two or three stats make a long line - check the preview.", options: [NONE, ...names] },
            { key: "label", type: "text", label: "Custom label for the first stat (optional)", placeholder: stats[0].label },
            colorField("lc", "Label colour", s.hudLabelColor),
            colorField("vc", "Value colour", s.hudValueColor),
            boldField(),
            condField(),
            positionField(s.hudLines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const keys = [stats[res.a].key];
    if (res.b > 0) keys.push(stats[res.b - 1].key);
    if (res.c > 0) keys.push(stats[res.c - 1].key);
    const text = statLine(keys, pickColor(res.lc, s.hudLabelColor), pickColor(res.vc, s.hudValueColor), {
        label: res.label.replace(/:\s*$/, ""),
        bold: res.bold,
        cond: res.cond,
    });
    added(player, text, res.at, "Stat");
    return back();
}

// ------------------------------------------------------------------------------ objectives

function objectiveList() {
    return world.scoreboard
        .getObjectives()
        .filter((o) => o.isValid)
        .map((o) => ({ id: o.id, name: stripCodes(o.displayName || o.id) }))
        .sort((a, b) => a.id.localeCompare(b.id));
}

const BAD_OBJECTIVE = /[{}\n]/;

export async function addObjective(player, back) {
    const s = settings();
    const objectives = objectiveList();
    const options = ["Type a name below", ...objectives.map((o) => (o.name && o.name !== o.id ? `${o.id} §8(${o.name})` : o.id))];
    const res = await modal(player, {
        title: "Add Scoreboard Objective",
        fields: [
            {
                key: "pick",
                type: "dropdown",
                label: "Show this player's score on an objective\n§7For command-block systems or other add-ons. The line shows {score:<objective>}.",
                options,
                value: objectives.length ? 1 : 0,
            },
            { key: "typed", type: "text", label: "Objective name (only for 'Type a name below')", placeholder: "coins" },
            { key: "label", type: "text", label: "Label (optional - the objective's name if empty)", placeholder: "Coins" },
            colorField("lc", "Label colour", s.hudLabelColor),
            colorField("vc", "Value colour", s.hudValueColor),
            boldField(),
            condField(),
            positionField(s.hudLines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const chosen = res.pick > 0 ? objectives[res.pick - 1] : undefined;
    const id = chosen ? chosen.id : res.typed;
    if (!id) {
        err(player, "Pick an objective, or type its name.");
        return addObjective(player, back);
    }
    if (BAD_OBJECTIVE.test(id)) {
        err(player, "An objective name cannot contain { } or a line break.");
        return addObjective(player, back);
    }
    const label = res.label.replace(/:\s*$/, "") || chosen?.name || id;
    const text = scoreLine(id, label, pickColor(res.lc, s.hudLabelColor), pickColor(res.vc, s.hudValueColor), { bold: res.bold, cond: res.cond });
    added(player, text, res.at, "Objective line");
    if (!chosen && !world.scoreboard.getObjective(id)) {
        info(player, `There is no objective called "${id}" yet - the line shows no value until it exists.`);
    }
    return back();
}

// ------------------------------------------------------------------------------- text lines

export async function addText(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Add Text",
        fields: [
            { key: "label", type: "text", label: "Label (optional), e.g. Discord", placeholder: "Discord" },
            { key: "text", type: "text", label: "Text\n§7Placeholders like {player} work here too.", placeholder: "DkwrP4nPJD" },
            colorField("lc", "Label colour", s.hudLabelColor),
            colorField("vc", "Text colour", s.hudValueColor),
            boldField(),
            positionField(s.hudLines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!res.label && !res.text) {
        err(player, "Type some text to show.");
        return addText(player, back);
    }
    const L = pickColor(res.lc, s.hudLabelColor);
    const V = pickColor(res.vc, s.hudValueColor);
    let text = res.label ? `${L}${res.label.replace(/:\s*$/, "")}: ${V}${res.text}` : `${V}${res.text}`;
    if (res.bold) text = boldify(text);
    added(player, text, res.at, "Text");
    return back();
}

// ------------------------------------------------------------------------------- separators

export async function addSeparator(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Add Separator",
        fields: [
            { key: "style", type: "dropdown", label: "Style", options: SEPARATORS.map((x) => x.name) },
            { key: "length", type: "slider", label: `Length (characters, ${MAX_VISIBLE} max fits phones)`, min: 4, max: MAX_VISIBLE, value: BOARD_SEPARATOR },
            { key: "color", type: "dropdown", label: "Colour", options: COLORS.map((c) => `${c.code}${c.name}`), value: COLORS.findIndex((c) => c.code === "§7") },
            positionField(s.hudLines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const style = SEPARATORS[res.style] ?? SEPARATORS[0];
    added(player, separator(res.length, COLORS[res.color]?.code ?? "§7", style.unit), res.at, "Separator");
    return back();
}

export async function addBlank(player, back) {
    const s = settings();
    const res = await modal(player, { title: "Add Blank Line", fields: [positionField(s.hudLines.length)] });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    added(player, " ", res.at, "Blank line");
    return back();
}

