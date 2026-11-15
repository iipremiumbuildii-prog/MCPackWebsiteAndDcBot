// world/floating_board.js — the leaderboard forms. Two short forms instead of one long one:
//   Options  what to rank (a built-in stat or ANY scoreboard objective), order, rows, title,
//            number format, refresh interval - this is also the "New Leaderboard" form;
//   Style    title colour / bold / animation, a decoration line, rank numbers on or off, podium
//            colours and the colours of rank numbers, names and values.
// No typing is needed except an optional title.
//
// There is deliberately no "you are #X" line: a floating board is one name tag that every player
// reads, so it cannot say something different to each of them.
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { err, info, modal, ok } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { COLORS, colorIndex, SEPARATORS } from "../hud/presets.js";
import { stripCodes } from "../hud/render.js";
import { createDisplay, getDisplay, saveDisplay } from "./holograms.js";
import { spotFor } from "./floating_place.js";
import { ANIMATIONS, boardTitle, defaultBoard, FORMATS, MAX_ROWS, OBJ, SOURCES, TALL_ROWS } from "./floating_render.js";

export const MIN_SLIDER_ROWS = 3;
const ORDERS = [
    { id: "desc", name: "Highest first (most money, most kills ...)" },
    { id: "asc", name: "Lowest first (fewest deaths, fastest time ...)" },
];

function objectives() {
    return world.scoreboard
        .getObjectives()
        .filter((o) => o.isValid)
        .map((o) => ({ id: o.id, name: stripCodes(o.displayName || o.id) }))
        .sort((a, b) => a.id.localeCompare(b.id));
}

// The "Rank players by" dropdown: the built-in stats, then every objective in the world. A board
// whose objective has since been removed keeps it as a "(missing)" entry so the form still opens on it.
export function statChoices(current) {
    const objs = objectives();
    const keys = [...SOURCES.map((s) => s.id), ...objs.map((o) => OBJ + o.id)];
    const labels = [...SOURCES.map((s) => s.label), ...objs.map((o) => `Objective: ${o.id}${o.name && o.name !== o.id ? ` §8(${o.name})` : ""}`)];
    if (current && !keys.includes(current)) {
        keys.push(current);
        labels.push(`Objective: ${String(current).slice(OBJ.length)} §c(missing)`);
    }
    return { keys, labels, objectiveCount: objs.length };
}

const colorOptions = () => COLORS.map((c) => `${c.code}${c.name}`);

// ---------------------------------------------------------------------------------- options form

function optionFields(draft, choices) {
    const b = draft.board;
    const note = choices.objectiveCount
        ? "Scoreboard objectives come after the built-in stats; fake players are ranked too."
        : "No scoreboard objectives exist in this world yet - built-in stats only.";
    return [
        { key: "name", type: "text", label: "Name (for the Manage list)", placeholder: "Top Money", value: draft.name },
        { key: "stat", type: "dropdown", label: `Rank players by\n§7${note}`, options: choices.labels, value: Math.max(0, choices.keys.indexOf(b.key)) },
        { key: "order", type: "dropdown", label: "Order", options: ORDERS.map((o) => o.name), value: b.order === "asc" ? 1 : 0 },
        { key: "count", type: "slider", label: `Rows\n§7Above ${TALL_ROWS} the name tag gets very tall and hard to read up close.`, min: MIN_SLIDER_ROWS, max: MAX_ROWS, value: clamp(b.count, MIN_SLIDER_ROWS, MAX_ROWS) },
        { key: "title", type: "text", label: "Title line (empty = no title)\n§7{server}, {online} and the other shared placeholders work here.", placeholder: "Top Money", value: draft.header.text },
        { key: "format", type: "dropdown", label: "Numbers", options: FORMATS.map((f) => f.name), value: Math.max(0, FORMATS.findIndex((f) => f.id === b.format)) },
        { key: "every", type: "slider", label: "Refresh every (seconds)", min: 5, max: 120, step: 5, value: clamp(b.every, 5, 120) },
    ];
}

// Copy the form's answers onto a record. A title / name still at its automatic value follows a
// change of stat ("Top Money" becomes "Top Kills"); one the admin typed is kept.
function applyOptions(draft, res, choices) {
    const oldKey = draft.board.key;
    const key = choices.keys[res.stat] ?? oldKey;
    const auto = boardTitle(oldKey);
    const follow = (typed, stored) => (key !== oldKey && typed === stored && stored === auto ? boardTitle(key) : typed);
    draft.board = {
        ...draft.board,
        key,
        order: ORDERS[res.order]?.id ?? "desc",
        count: res.count,
        format: FORMATS[res.format]?.id ?? "auto",
        every: res.every,
    };
    draft.header = { ...draft.header, text: follow(res.title, draft.header.text) };
    draft.name = follow(res.name, draft.name) || boardTitle(key);
}

function tallNote(player, count) {
    if (count > TALL_ROWS) info(player, `${count} rows make a very tall display - fine for a wall, hard to read up close.`);
}

// New leaderboard where the admin stands (or looks); `open(id)` shows the new display's page.
export async function newBoardFlow(player, back, open) {
    const title = boardTitle("money");
    const draft = { name: title, header: { text: title, color: "§6", bold: true, anim: "off" }, board: defaultBoard("money", 10) };
    const choices = statChoices();
    const res = await modal(player, { title: "New Leaderboard", fields: optionFields(draft, choices), submit: "Create" });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    applyOptions(draft, res, choices);
    const spot = spotFor(player);
    if (spot.error) {
        err(player, spot.error);
        return back();
    }
    const made = createDisplay({ kind: "board", name: draft.name, dim: spot.dim, pos: spot.pos, header: draft.header, board: draft.board });
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(player, `Leaderboard "${made.def.name}" created. Colours, animation and more: Leaderboard Style.`);
    tallNote(player, made.def.board.count);
    return open(made.def.id);
}

function boardOf(player, id) {
    const def = getDisplay(id);
    if (!def || def.kind !== "board") err(player, "That leaderboard no longer exists.");
    return def?.kind === "board" ? def : undefined;
}

export async function openBoardOptions(player, id, back) {
    const def = boardOf(player, id);
    if (!def) return back();
    const choices = statChoices(def.board.key);
    const res = await modal(player, { title: `Leaderboard: ${def.name}`, fields: optionFields(def, choices), submit: "Save" });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const live = boardOf(player, id);
    if (!live) return back();
    applyOptions(live, res, choices);
    saveDisplay(live);
    ok(player, "Leaderboard saved.");
    tallNote(player, live.board.count);
    return back();
}

// ------------------------------------------------------------------------------------ style form

const DECOS = [{ name: "None", unit: "" }, ...SEPARATORS];

export async function openBoardStyle(player, id, back) {
    const def = boardOf(player, id);
    if (!def) return back();
    const b = def.board;
    const h = def.header;
    const res = await modal(player, {
        title: `Style: ${def.name}`,
        fields: [
            { key: "tc", type: "dropdown", label: "Title colour", options: colorOptions(), value: colorIndex(h.color) },
            { key: "bold", type: "toggle", label: "Bold title", value: !!h.bold },
            {
                key: "anim",
                type: "dropdown",
                label: "Title animation\n§7Changes at most once a second, only while someone is near.",
                options: ANIMATIONS.map((a) => a.name),
                value: Math.max(0, ANIMATIONS.findIndex((a) => a.id === h.anim)),
            },
            { key: "deco", type: "dropdown", label: "Line under the title", options: DECOS.map((d) => d.name), value: Math.max(0, DECOS.findIndex((d) => d.unit === b.deco)) },
            { key: "dc", type: "dropdown", label: "Colour of that line", options: colorOptions(), value: colorIndex(b.decoColor) },
            { key: "showRank", type: "toggle", label: "Show rank numbers (1. 2. 3. ...)", value: b.showRank !== false },
            { key: "r1", type: "dropdown", label: "1st place colour (number and name)", options: colorOptions(), value: colorIndex(b.ranks[0]) },
            { key: "r2", type: "dropdown", label: "2nd place colour", options: colorOptions(), value: colorIndex(b.ranks[1]) },
            { key: "r3", type: "dropdown", label: "3rd place colour", options: colorOptions(), value: colorIndex(b.ranks[2]) },
            { key: "num", type: "dropdown", label: "Rank number colour (4th and below)", options: colorOptions(), value: colorIndex(b.num) },
            { key: "name", type: "dropdown", label: "Name colour (4th and below)", options: colorOptions(), value: colorIndex(b.name) },
            { key: "value", type: "dropdown", label: "Value colour", options: colorOptions(), value: colorIndex(b.value) },
        ],
        submit: "Save",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const live = boardOf(player, id);
    if (!live) return back();
    const code = (i) => COLORS[i]?.code ?? "§f";
    live.header = { ...live.header, color: code(res.tc), bold: res.bold, anim: ANIMATIONS[res.anim]?.id ?? "off" };
    live.board = {
        ...live.board,
        deco: DECOS[res.deco]?.unit ?? "",
        decoColor: code(res.dc),
        showRank: res.showRank,
        ranks: [code(res.r1), code(res.r2), code(res.r3)],
        num: code(res.num),
        name: code(res.name),
        value: code(res.value),
    };
    saveDisplay(live);
    ok(player, "Style saved.");
    return back();
}
