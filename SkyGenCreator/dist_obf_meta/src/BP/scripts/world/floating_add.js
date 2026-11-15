// world/floating_add.js — Floating Text editor, part 2: every way to add a line (text, stat, top
// player, named score, server rules, separator, blank), plus the helpers the editor shares. The
// forms mirror the Scoreboard Creator's (hud/add.js); the stat list is the hud catalogue filtered
// to the values one shared name tag can show (hud/values.js GLOBAL_KEYS).
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { CATEGORIES, categoryName, ENTRIES } from "../hud/catalog.js";
import { boldify, COLORS, separator, SEPARATORS, statLine } from "../hud/presets.js";
import { stripCodes, visibleLength } from "../hud/render.js";
import { GLOBAL_KEYS } from "../hud/values.js";
import { statChoices } from "./floating_board.js";
import { floatingContext, MAX_LINE, OBJ, renderParts, SOURCES, sourceLabel, unavailableTokens } from "./floating_render.js";
import { getDisplay, MAX_DISPLAY_LINES, saveDisplay } from "./holograms.js";

export const WARN = "§c(!)";
const NONE = "- none -";
export const PER_PLAYER_WHY =
    "A floating display is one name tag that every player reads at the same time, so there is no \"your\" " +
    "kills or money to fill in - only values that are the same for everybody can show.";

// ------------------------------------------------------------------------------ shared helpers

export function liveDef(player, id) {
    const def = getDisplay(id);
    if (!def) err(player, "That display no longer exists.");
    return def;
}

export const colorOptions = () => COLORS.map((c) => `${c.code}${c.name}`);

// First option = the display's own label / value colour (Header & Colours can recolour it later).
export function colorField(key, label, displayCode) {
    const current = COLORS.find((c) => c.code === displayCode)?.name ?? "custom";
    return { key, type: "dropdown", label, options: [`Display colour (${current})`, ...colorOptions()], value: 0 };
}

export function pickColor(index, displayCode) {
    return index > 0 ? COLORS[index - 1].code : displayCode;
}

export function positionField(count) {
    return { key: "at", type: "slider", label: "Insert at position (1 = top)", min: 1, max: count + 1, value: count + 1 };
}

const boldField = () => ({ key: "bold", type: "toggle", label: "Bold", value: false });
const condField = () => ({
    key: "cond",
    type: "toggle",
    label: "Only show when it has a value\n§7Hides the line while it is 0, none or empty.",
    value: false,
});

// What one raw line looks like on the display right now.
export function shownLine(raw) {
    const parts = renderParts({ kind: "text", lines: [raw] }, floatingContext(world.getAllPlayers()));
    return parts[0] === "§8(empty display)" ? "§8(hidden right now - no value)" : parts.join(" / ");
}

export function insertLine(def, text, at) {
    const lines = [...def.lines];
    const i = Math.min(Math.max(at - 1, 0), lines.length);
    lines.splice(i, 0, text);
    def.lines = lines;
    saveDisplay(def);
    return i;
}

function added(player, id, text, at, what) {
    const def = liveDef(player, id);
    if (!def) return;
    if (def.lines.length >= MAX_DISPLAY_LINES) {
        err(player, `A display holds at most ${MAX_DISPLAY_LINES} lines - delete one first.`);
        return;
    }
    const i = insertLine(def, text, at);
    const shown = shownLine(text);
    ok(player, `${what} added as line ${i + 1}: §r${shown}`);
    if (visibleLength(shown) > MAX_LINE) {
        info(player, `§cThat line is ${visibleLength(shown)} characters§7 - past ${MAX_LINE} it is hard to read from a distance. Split it with Edit a Line.`);
    }
    const bad = unavailableTokens(text);
    if (bad.length) info(player, `§c${bad.join(" ")}§7 cannot show here. ${PER_PLAYER_WHY}`);
}

// Answers of a stat-like form -> the colours to use.
function colours(res, def) {
    return { L: pickColor(res.lc, def.lc), V: pickColor(res.vc, def.vc) };
}

// ------------------------------------------------------------------------------------ text

export async function addText(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, {
        title: "Add Text",
        fields: [
            { key: "label", type: "text", label: "Label (optional), e.g. Discord", placeholder: "Discord" },
            { key: "text", type: "text", label: "Text\n§7Shared placeholders like {online} or {clock} work here; per-player ones like {kills} cannot.", placeholder: "discord.gg/yourserver" },
            colorField("lc", "Label colour", def.lc),
            colorField("vc", "Text colour", def.vc),
            boldField(),
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!res.label && !res.text) {
        err(player, "Type some text to show.");
        return addText(player, id, back);
    }
    const { L, V } = colours(res, def);
    let text = res.label ? `${L}${res.label.replace(/:\s*$/, "")}: ${V}${res.text}` : `${V}${res.text}`;
    if (res.bold) text = boldify(text);
    added(player, id, text, res.at, "Text");
    return back();
}

// ------------------------------------------------------------------------------------ stats

const globalEntries = (catId) => ENTRIES.filter((e) => e.cat === catId && e.pick !== false && GLOBAL_KEYS.includes(e.key));

export function addStat(player, id, back) {
    const again = () => addStat(player, id, back);
    return menu(player, {
        title: "Add Stat",
        body: `§7${PER_PLAYER_WHY}\n§7Grey categories hold per-player stats - tap one to see what to use instead.`,
        buttons: [
            ...CATEGORIES.map((c) => {
                const n = globalEntries(c.id).length;
                if (!n) return { text: `§8${c.name}\n§8per-player only`, icon: c.icon, run: () => explainCategory(player, c.id, again) };
                return { text: `${c.name}\n§8${n} shared value${n === 1 ? "" : "s"}`, icon: c.icon, run: () => addGlobalStat(player, id, c.id, again) };
            }),
            { text: "Top Players\n§8#1 of a stat or score", icon: "textures/ui/permissions_op_crown", run: () => addTop(player, id, again) },
            { text: "Scoreboard Score\n§8one named score holder", icon: "textures/ui/icon_book_writable", run: () => addScore(player, id, again) },
            { text: "Server Rules\n§8from Messages > Rules", icon: "textures/items/book_writable", run: () => addRules(player, id, again) },
        ],
        back,
    });
}

function explainCategory(player, catId, back) {
    const keys = ENTRIES.filter((e) => e.cat === catId && e.pick !== false).map((e) => `§f{${e.key}} §8- §7${e.desc}`);
    return menu(player, {
        title: `${categoryName(catId)}: not available`,
        body:
            `§7These values belong to one player each:\n${keys.join("\n")}\n\n§7${PER_PLAYER_WHY}\n\n` +
            "§7Use §fTop Players§7 for the #1 of a stat, or make a §fLeaderboard§7 (top 3 to 25) from the main Floating Text screen.",
        buttons: [],
        back,
    });
}

async function addGlobalStat(player, id, catId, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const stats = globalEntries(catId);
    const names = stats.map((e) => `${e.label} §8- ${e.desc}`);
    const res = await modal(player, {
        title: `Add Stat: ${categoryName(catId)}`,
        fields: [
            { key: "a", type: "dropdown", label: "Value", options: names },
            { key: "b", type: "dropdown", label: "Second value on the same line (optional)", options: [NONE, ...names] },
            { key: "label", type: "text", label: "Custom label for the first value (optional)", placeholder: stats[0].label },
            colorField("lc", "Label colour", def.lc),
            colorField("vc", "Value colour", def.vc),
            boldField(),
            condField(),
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const keys = [stats[res.a].key];
    if (res.b > 0) keys.push(stats[res.b - 1].key);
    const { L, V } = colours(res, def);
    const text = statLine(keys, L, V, { label: res.label.replace(/:\s*$/, ""), bold: res.bold, cond: res.cond });
    added(player, id, text, res.at, "Stat");
    return back();
}

const TOP_SHOWS = ["Name and value", "Name only", "Value only"];

async function addTop(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const choices = statChoices();
    const res = await modal(player, {
        title: "Add Top Player",
        fields: [
            { key: "stat", type: "dropdown", label: "The #1 player for", options: choices.labels },
            { key: "shows", type: "dropdown", label: "Show", options: TOP_SHOWS },
            { key: "label", type: "text", label: "Label (optional - \"Top <stat>\" if empty)", placeholder: "Top Killer" },
            colorField("lc", "Label colour", def.lc),
            colorField("vc", "Value colour", def.vc),
            boldField(),
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const key = choices.keys[res.stat] ?? SOURCES[0].id;
    const { L, V } = colours(res, def);
    const label = res.label.replace(/:\s*$/, "") || `Top ${sourceLabel(key)}`;
    const value = [`${V}{top:${key}} §8(${V}{topvalue:${key}}§8)`, `${V}{top:${key}}`, `${V}{topvalue:${key}}`][res.shows] ?? `${V}{top:${key}}`;
    let text = `${L}${label}: ${value}`;
    if (res.bold) text = boldify(text);
    added(player, id, text, res.at, "Top player");
    return back();
}

const BAD_NAME = /[{}\n]/;

async function addScore(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const objs = statChoices().keys.filter((k) => k.startsWith(OBJ)).map((k) => k.slice(OBJ.length));
    const res = await modal(player, {
        title: "Add Scoreboard Score",
        fields: [
            {
                key: "pick",
                type: "dropdown",
                label: "Objective\n§7One named holder's score, e.g. a command-block counter on #total. Per-player scores cannot show.",
                options: ["Type a name below", ...objs],
                value: objs.length ? 1 : 0,
            },
            { key: "typed", type: "text", label: "Objective name (only for 'Type a name below')", placeholder: "coins" },
            { key: "holder", type: "text", label: "Score holder (fake player or player name)", placeholder: "#total" },
            { key: "label", type: "text", label: "Label (optional - the holder's name if empty)", placeholder: "Total Coins" },
            colorField("lc", "Label colour", def.lc),
            colorField("vc", "Value colour", def.vc),
            boldField(),
            condField(),
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const objective = res.pick > 0 ? objs[res.pick - 1] : res.typed;
    if (!objective || !res.holder) {
        err(player, "Pick an objective and type the score holder's name.");
        return addScore(player, id, back);
    }
    if (BAD_NAME.test(objective) || BAD_NAME.test(res.holder) || objective.includes(":")) {
        err(player, "Names cannot contain { } : or a line break.");
        return addScore(player, id, back);
    }
    const { L, V } = colours(res, def);
    let text = `${L}${res.label.replace(/:\s*$/, "") || res.holder}: ${V}{score:${objective}:${res.holder}}`;
    if (res.bold) text = boldify(text);
    added(player, id, (res.cond ? "{?}" : "") + text, res.at, "Score line");
    if (!world.scoreboard.getObjective(objective)) info(player, `There is no objective called "${objective}" yet - the line stays empty until it exists.`);
    return back();
}

async function addRules(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, {
        title: "Add Server Rules",
        fields: [
            { key: "title", type: "toggle", label: "Put the rules' title above them\n§7The rules are read from Messages > Rules every refresh, so edits there show up here.", value: true },
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (res.title) added(player, id, "§6§l{rulestitle}", res.at, "Rules title");
    added(player, id, "{rules}", res.at + (res.title ? 1 : 0), "Rules");
    return back();
}

// ------------------------------------------------------------------------- separators & blanks

export async function addSeparator(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, {
        title: "Add Separator",
        fields: [
            { key: "style", type: "dropdown", label: "Style", options: SEPARATORS.map((x) => x.name) },
            { key: "length", type: "slider", label: `Length (characters, ${MAX_LINE} max stays readable)`, min: 4, max: MAX_LINE, value: 20 },
            { key: "color", type: "dropdown", label: "Colour", options: colorOptions(), value: COLORS.findIndex((c) => c.code === "§8") },
            positionField(def.lines.length),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const style = SEPARATORS[res.style] ?? SEPARATORS[0];
    added(player, id, separator(res.length, COLORS[res.color]?.code ?? "§8", style.unit), res.at, "Separator");
    return back();
}

export async function addBlank(player, id, back) {
    const def = liveDef(player, id);
    if (!def) return back();
    const res = await modal(player, { title: "Add Blank Line", fields: [positionField(def.lines.length)] });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    added(player, id, " ", res.at, "Blank line");
    return back();
}

// ------------------------------------------------------------------------------------ help

export function openPlaceholderList(player, back) {
    const shared = ENTRIES.filter((e) => GLOBAL_KEYS.includes(e.key)).map((e) => `§f{${e.key}} §8- §7${e.desc}`);
    const stats = [...SOURCES.map((s) => s.id), "obj:<objective>"].join(", ");
    const perPlayer = CATEGORIES.filter((c) => !globalEntries(c.id).length).map((c) => c.name);
    return menu(player, {
        title: "Placeholder List",
        body: [
            "§l§aWorks on floating text§r",
            ...shared,
            `§f{top:<stat>} §8- §7name of the #1 player (stat: ${stats})`,
            "§f{topvalue:<stat>} §8- §7that player's value",
            "§f{score:<objective>:<holder>} §8- §7one named holder's score, e.g. {score:coins:#total}",
            "§f{rulestitle} §8/ §f{rules} §8- §7the server rules (Messages > Rules), one per line",
            "§f{?}§7 at the very start of a line hides it while it has no value.",
            "",
            "§l§cDoes not work here§r",
            `§7${perPlayer.join(", ")}: every value in these belongs to one player (kills, money, rank, health, {score:<objective>} ...).`,
            `§7${PER_PLAYER_WHY} They stay on the line exactly as typed.`,
            `§7For "who is best" use {top:<stat>} or a Leaderboard.`,
        ].join("\n"),
        buttons: [],
        back,
    });
}

// Used by the editor to explain a line that holds per-player placeholders.
export function perPlayerNote(raw) {
    const bad = unavailableTokens(raw);
    return bad.length ? `${WARN} §7${bad.map((t) => stripCodes(t)).join(" ")}: per-player - shown as typed.` : "";
}

