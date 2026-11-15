// world/floating_render.js — what a floating display says.
//
// A floating display is ONE name tag that every player reads at the same time, so it can only show
// values that come out the same for everybody:
//   - the hud catalogue's global placeholders (hud/values.js GLOBAL_KEYS: {server} {online} {clock}
//     {day} {date} {time} {richest} {richestmoney} {currency}), resolved by the hud's own code;
//   - {top:<stat>} / {topvalue:<stat>}: the #1 name / value of any leaderboard source below;
//   - {score:<objective>:<holder>}: one named score holder's score (a command-block "fake player");
//   - {rules} / {rulestitle}: the server rules from social/rules.js, one numbered rule per line.
// Anything else ({kills}, {money}, {score:coins} with no holder ...) is a per-player value: there is
// no "you" on a shared sign, so it is left on the line exactly as typed and the editor says why.
//
// Rendering is split in two so a title animation never re-sorts a leaderboard: renderPieces() does
// the expensive part (placeholders, rows) once per refresh; composeTag() turns those pieces into the
// name tag for one animation frame, which is only string work.
import { world } from "@minecraft/server";
import { getMoney } from "../core/money.js";
import { setBoardValue, topOf } from "../core/stats.js";
import { warnThrottled } from "../core/events.js";
import { clamp } from "../core/util.js";
import { separator } from "../hud/presets.js";
import { isEmptyValue, parseLine, stripCodes, visibleLength } from "../hud/render.js";
import { GLOBAL_KEYS, isFixed, newContext, resolve } from "../hud/values.js";
import { listBounties } from "../pvp/bounties.js";
import { getBank } from "../social/bank.js";
import { rulesData } from "../social/rules.js";
// Namespace import on purpose: gens/ is another builder's module, and a renamed export must cost
// the "Gens Owned" board its rows, not break the whole pack at link time.
import * as genStore from "../gens/storage.js";
import { formatValue, isObjectiveSource, OBJ, objectiveRows, sourceLabel, validSource } from "./floating_sources.js";

export { FORMATS, formatValue, isObjectiveSource, OBJ, participantName, SOURCES, sourceLabel, validSource } from "./floating_sources.js";

// ------------------------------------------------------------------------------------ limits

// Past this many visible characters a line is hard to read from a few blocks away.
export const MAX_LINE = 40;
// Leaderboards past this many rows make a very tall tag; the forms warn, they do not refuse.
export const TALL_ROWS = 20;
export const MAX_ROWS = 50;
// The 2.1.0 typings document no limit on Entity.nameTag. These caps hold a 50-row board with its
// title (~2.5k characters) and make an absurd size impossible; anything past them is cut at a line
// boundary with a "..." line, never thrown. (floating_sync.js also catches a refused write.)
export const MAX_TAG_LINES = 60;
export const MAX_TAG_CHARS = 3000;
const MAX_RAW_LINE = 200;
const MORE = "§8...";
const MAX_NAME = 20;

// ------------------------------------------------------------------------------ leaderboard rows

// Net worth (cash + bank) is kept on core/stats.js's offline-safe board like every other ranked
// value: online players' totals are written there at most every 5 s, and only while a display
// actually shows net worth (this runs from computeRows).
const NETWORTH_EVERY = 100;
let networthAt = -Infinity;

function trackNetWorth(tick, force) {
    if (!force && tick - networthAt < NETWORTH_EVERY) return;
    networthAt = tick;
    for (const p of world.getAllPlayers()) setBoardValue(p, "networth", getMoney(p) + getBank(p));
}

function genOwners(limit) {
    if (typeof genStore.topOwners !== "function") return [];
    return genStore.topOwners(limit).map((r) => ({ name: r.name, value: r.count }));
}

// Best-first rows for a source (at most MAX_ROWS), or null for an objective that does not exist.
// "asc" is the lowest values first; zero rows are left out of the stats boards, like topOf does.
function computeRows(key, order, tick, fresh) {
    const asc = order === "asc";
    if (isObjectiveSource(key)) return objectiveRows(key.slice(OBJ.length), asc, tick, MAX_ROWS);
    let rows;
    if (key === "bounty") rows = listBounties().map((r) => ({ name: r.name, value: r.total }));
    else if (key === "gens") rows = genOwners(asc ? Infinity : MAX_ROWS);
    else {
        if (key === "networth") trackNetWorth(tick, fresh);
        rows = topOf(key, asc ? Infinity : MAX_ROWS);
    }
    return (asc ? rows.reverse() : rows).slice(0, MAX_ROWS);
}

// Rows are kept for one second per source and order, so several boards (and {top:...} lines)
// showing the same stat share one sort instead of each re-sorting the board store.
const ROW_TTL = 20;
const rowCache = new Map(); // "key|order" -> { until, rows }

export function topRows(key, count, tick, fresh = false, order = "desc") {
    const cacheKey = `${key}|${order}`;
    let hit = rowCache.get(cacheKey);
    if (fresh || !hit || tick >= hit.until) {
        hit = { until: tick + ROW_TTL, rows: computeRows(key, order, tick, fresh) };
        rowCache.set(cacheKey, hit);
    }
    return hit.rows === null ? null : hit.rows.slice(0, count);
}

export const DEFAULT_RANKS = ["§e", "§7", "§6"]; // 1st gold-yellow, 2nd silver, 3rd bronze-orange

export function defaultBoard(key, count = 10) {
    return {
        key,
        count,
        order: "desc",
        format: "auto",
        showRank: true,
        ranks: [...DEFAULT_RANKS], // podium: rank number AND name colour for 1st / 2nd / 3rd
        num: "§7", // rank number colour from 4th down
        name: "§f", // name colour from 4th down
        value: "§a",
        deco: "", // decoration line under the title: "" or a separator unit ("-", "=", ". " ...)
        decoColor: "§8",
        every: 10,
    };
}

function shortName(name) {
    const s = String(name ?? "?");
    return visibleLength(s) > MAX_NAME ? `${stripCodes(s).slice(0, MAX_NAME - 1)}.` : s;
}

function boardLines(b, tick, fresh) {
    const rows = topRows(b.key, b.count, tick, fresh, b.order);
    if (rows === null) return [`§c(no objective "${String(b.key).slice(OBJ.length)}")`];
    if (!rows.length) return ["§7No data yet."];
    return rows.map((r, i) => {
        const podium = i < 3 ? b.ranks?.[i] ?? DEFAULT_RANKS[i] : undefined;
        const rank = b.showRank === false ? "" : `${podium ?? b.num ?? "§7"}${i + 1}. `;
        return `${rank}${podium ?? b.name ?? "§f"}${shortName(r.name)} §8- ${b.value ?? "§a"}${formatValue(r.value, b.format, b.key)}`;
    });
}

// ----------------------------------------------------------------------------- text placeholders

const TOKEN = /\{(\w+)(?::([^{}]*))?\}/g; // the same {key} / {key:arg} shape hud/render.js reads
const GLOBAL = new Set(GLOBAL_KEYS);
const RULE_KEYS = new Set(["rules", "rulestitle"]);

function holderArg(arg) {
    const i = arg.indexOf(":");
    if (i <= 0 || i === arg.length - 1) return undefined;
    return { objective: arg.slice(0, i), holder: arg.slice(i + 1) };
}

// Can a floating display fill this token?
export function isFloatingToken(key, arg) {
    if (arg === undefined) return GLOBAL.has(key) || RULE_KEYS.has(key);
    if (key === "top" || key === "topvalue") return validSource(arg);
    if (key === "score") return holderArg(arg) !== undefined;
    return false;
}

// The tokens in one raw line that a floating display cannot fill, e.g. ["{kills}", "{score:coins}"].
export function unavailableTokens(raw) {
    const out = [];
    for (const m of String(raw ?? "").matchAll(TOKEN)) if (!isFloatingToken(m[1], m[2])) out.push(m[0]);
    return out;
}

function holderScore(objectiveId, holder) {
    const obj = world.scoreboard.getObjective(objectiveId);
    if (!obj || !obj.isValid) return ""; // a typo shows as a gap, like {score:x} on the hud
    try {
        return obj.getScore(holder) ?? 0;
    } catch {
        return 0; // a name that never had a score has no identity yet - that is a 0, not an error
    }
}

// Word-wrap to `width` visible characters; continuation lines start with `indent`.
export function wrap(text, width, indent = "") {
    const out = [];
    let line = "";
    for (const word of String(text).split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (line && visibleLength(next) > width) {
            out.push(line);
            line = indent + word;
        } else line = next;
    }
    if (line) out.push(line);
    return out.join("\n");
}

function rulesText() {
    const lines = rulesData().lines ?? [];
    if (!lines.length) return "§7No rules have been set.";
    return lines.map((l, i) => wrap(`§f${i + 1}. §7${l}`, MAX_LINE, "§7   ")).join("\n");
}

function tokenValue(ctx, key, arg, fresh) {
    if (arg === undefined) {
        if (GLOBAL.has(key)) return resolve(ctx, key);
        if (key === "rules") return rulesText();
        if (key === "rulestitle") return rulesData().title || "Server Rules";
        return undefined;
    }
    if ((key === "top" || key === "topvalue") && validSource(arg)) {
        const row = topRows(arg, 1, ctx.tick, fresh)?.[0];
        if (key === "top") return row ? shortName(row.name) : "none";
        return row ? formatValue(row.value, "auto", arg) : "0";
    }
    if (key === "score") {
        const h = holderArg(arg);
        if (h) return holderScore(h.objective, h.holder);
    }
    return undefined;
}

function safeValue(ctx, key, arg, fresh) {
    try {
        return tokenValue(ctx, key, arg, fresh);
    } catch (e) {
        warnThrottled(`floating.value.${key}`, e); // one bad value must not blank the whole display
        return "?";
    }
}

// One raw line filled in; undefined when it is a {?} line with nothing to show right now.
function fillLine(ctx, line, fresh) {
    if (!line.keys.length) return line.text;
    let dynamic = false;
    let hasValue = false;
    const text = line.text.replace(TOKEN, (all, key, arg) => {
        const v = safeValue(ctx, key, arg, fresh);
        if (v === undefined) return all; // per-player or unknown: left as typed
        const s = String(v);
        if (!isFixed(key)) {
            dynamic = true;
            if (!isEmptyValue(s)) hasValue = true;
        }
        return s;
    });
    return line.cond && dynamic && !hasValue ? undefined : text;
}

// ------------------------------------------------------------------------------ title animation

export const ANIM_TICKS = 20; // one frame per second at most, whatever the style
export const ANIMATIONS = [
    { id: "off", name: "Off" },
    { id: "blink", name: "Blink (title colour, then grey)" },
    { id: "wave", name: "Colour wave (a rainbow moving along)" },
    { id: "shine", name: "Shine (a white glint sweeps across)" },
];
const WAVE = ["§c", "§6", "§e", "§a", "§b", "§9", "§d"];
const SHINE_GAP = 6; // frames with no glint between two sweeps (the tag is not rewritten then)

export function isAnimated(def) {
    const a = def.header?.anim;
    return !!a && a !== "off" && !!String(def.header?.text ?? "").trim();
}

// The title line for one frame; frame undefined = the still title (previews, "off").
function titleLine(h, filled, frame) {
    const color = h.color ?? "";
    const bold = h.bold ? "§l" : "";
    const anim = h.anim ?? "off";
    if (anim === "off" || frame === undefined) return `${color}${bold}${filled}`;
    if (anim === "blink") return frame % 2 === 0 ? `${color}${bold}${filled}` : `§8${bold}${stripCodes(filled)}`;
    const chars = [...stripCodes(filled)];
    if (anim === "wave") {
        return chars.map((ch, i) => (ch === " " ? " " : `${WAVE[(((i - frame) % WAVE.length) + WAVE.length) % WAVE.length]}${bold}${ch}`)).join("");
    }
    // shine: a two-character glint in white (yellow on a white title) sweeping left to right
    const base = color || "§f";
    const glint = base === "§f" ? "§e" : "§f";
    const at = frame % (chars.length + SHINE_GAP);
    let out = "";
    let current = "";
    chars.forEach((ch, i) => {
        const c = i === at || i === at - 1 ? glint : base;
        if (c !== current) {
            out += c + bold;
            current = c;
        }
        out += ch;
    });
    return out;
}

// ------------------------------------------------------------------------------------ rendering

// A render context with no player: values.js only ever resolves GLOBAL_KEYS with it, and it is
// shared by every display drawn in the same tick, so {online} and friends are worked out once.
export function floatingContext(players) {
    return newContext(undefined, players);
}

// The expensive half: the filled-in title text (no colour yet) and the body lines.
export function renderPieces(def, ctx, fresh = false) {
    const h = def.header;
    let head;
    if (h && String(h.text ?? "").trim()) head = fillLine(ctx, parseLine(h.text), fresh);
    const body = [];
    if (def.kind === "board" && def.board) body.push(...boardLines(def.board, ctx.tick, fresh));
    else {
        for (const raw of def.lines ?? []) {
            const text = fillLine(ctx, parseLine(raw), fresh);
            if (text !== undefined) body.push(...text.split("\n"));
        }
    }
    return { head, body };
}

// Every line of the tag for one frame, before any trimming.
export function tagLines(def, pieces, frame) {
    const out = [];
    if (pieces.head !== undefined) out.push(titleLine(def.header, pieces.head, frame));
    const b = def.kind === "board" ? def.board : undefined;
    if (b?.deco) {
        const width = clamp(pieces.head !== undefined ? visibleLength(pieces.head) + 2 : 20, 10, MAX_LINE);
        out.push(separator(width, b.decoColor ?? "§8", b.deco));
    }
    out.push(...pieces.body);
    if (!out.length) out.push("§8(empty display)");
    return out;
}

// Lines joined for a name tag and cut to MAX_TAG_LINES / MAX_TAG_CHARS at a line boundary.
export function fitTag(parts, joiner = "§r\n") {
    let out = parts.map((p) => (p.length > MAX_RAW_LINE ? p.slice(0, MAX_RAW_LINE) : p));
    const text = out.join(joiner);
    if (out.length <= MAX_TAG_LINES && text.length <= MAX_TAG_CHARS) return text;
    out = out.slice(0, MAX_TAG_LINES - 1);
    while (out.length && out.join(joiner).length + joiner.length + MORE.length > MAX_TAG_CHARS) out.pop();
    return [...out, MORE].join(joiner);
}

// The name tag for one frame. Lines are joined with a reset so a bold title cannot bleed into the
// rows below it; records migrated from the first hologram system (`carry`) keep their plain "\n"
// join so they look exactly as they did.
export function composeTag(def, pieces, frame) {
    return fitTag(tagLines(def, pieces, frame), def.carry ? "\n" : "§r\n");
}

export function renderDisplay(def, ctx, fresh = false, frame = undefined) {
    return composeTag(def, renderPieces(def, ctx, fresh), frame);
}

// The still lines (no animation frame) - previews and the editor.
export function renderParts(def, ctx, fresh = false) {
    return tagLines(def, renderPieces(def, ctx, fresh), undefined);
}

// Does the text ever change on its own? (A sign with no placeholders only needs a rare check.)
export function isDynamic(def) {
    if (def.kind === "board") return true;
    return [def.header?.text ?? "", ...(def.lines ?? [])].some((raw) => /\{\w+(?::[^{}]*)?\}/.test(String(raw)));
}

// The creator's live preview: the lines as everybody will see them, long ones flagged, and a note
// for every placeholder that cannot show on a shared sign.
export function previewBody(def, ctx) {
    const parts = renderParts(def, ctx);
    let long = false;
    const shown = parts.slice(0, MAX_TAG_LINES).map((p) => {
        if (visibleLength(p) <= MAX_LINE) return `${p}§r`;
        long = true;
        return `${p}§r §c(!)`;
    });
    const notes = [];
    if (isAnimated(def)) notes.push(`§7Title animation: §f${ANIMATIONS.find((a) => a.id === def.header.anim)?.name ?? def.header.anim}§7 (shown still here).`);
    if (parts.length > MAX_TAG_LINES) notes.push(`§c(!)§7 Only the first ${MAX_TAG_LINES} lines fit on one display.`);
    if (def.kind === "board" && (def.board?.count ?? 0) > TALL_ROWS) notes.push(`§c(!)§7 ${def.board.count} rows make a very tall display - hard to read up close.`);
    if (long) notes.push(`§c(!)§7 = over ${MAX_LINE} characters: hard to read from a distance. Split it into two lines.`);
    const bad = [...new Set([def.header?.text, ...(def.lines ?? [])].flatMap(unavailableTokens))];
    if (bad.length) {
        notes.push(
            `§c(!)§7 ${bad.join(" ")}: per-player value${bad.length === 1 ? "" : "s"}. Everybody reads the same name tag, ` +
                "so there is no one player's value to show - it stays as typed. A Leaderboard shows the top players instead.",
        );
    }
    return shown.join("\n") + (notes.length ? `\n\n${notes.join("\n")}` : "");
}

export function boardTitle(key) {
    return `Top ${sourceLabel(key)}`;
}
