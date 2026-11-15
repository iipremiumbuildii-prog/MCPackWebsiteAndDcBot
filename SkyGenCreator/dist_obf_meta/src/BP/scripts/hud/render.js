import { settings } from "../core/settings.js";
import { isFixed, newContext, resolve } from "./values.js";

// Turns settings().hudLines into the text on one player's screen.
//
// Lines stay plain strings (worlds already store them that way). Two things are read out of them:
//   {key} / {key:arg}  placeholders, filled from values.js - only the ones a line actually uses,
//                      each at most once per render;
//   a leading "{?}"    "only show when it has a value": the line is dropped while every
//                      placeholder in it is empty, 0, "none", "no" or "off". The marker itself is
//                      never shown. A line without it behaves exactly as before.

export const COND = "{?}";

// Past roughly this many visible characters a line reaches the edge of a phone screen.
export const MAX_VISIBLE = 28;

const TOKEN = /\{(\w+)(?::([^{}]*))?\}/g;

// "§6Kills: §f{kills}" -> { text, cond, keys: ["kills"] }. Pure, so it can be cached per line set.
export function parseLine(raw) {
    let text = String(raw ?? "");
    const cond = text.startsWith(COND);
    if (cond) text = text.slice(COND.length);
    const keys = [];
    for (const m of text.matchAll(TOKEN)) keys.push(m[2] === undefined ? m[1] : `${m[1]}:${m[2]}`);
    return { raw: String(raw ?? ""), text, cond, keys };
}

// The saved board is parsed once and reused until an edit replaces the array (setSetting always
// stores a new one). Drafts shown in the creator are parsed on the spot.
let cachedLines;
let cachedParsed = [];

export function parseBoard(lines) {
    if (lines === cachedLines) return cachedParsed;
    const parsed = lines.map(parseLine);
    if (lines === settings().hudLines) {
        cachedLines = lines;
        cachedParsed = parsed;
    }
    return parsed;
}

// Every placeholder a set of lines uses, e.g. ["server", "kills", "score:coins"].
export function usedKeys(lines = settings().hudLines) {
    const out = new Set();
    for (const line of parseBoard(lines)) for (const k of line.keys) out.add(k);
    return [...out];
}

export function stripCodes(text) {
    return String(text).replace(/§./g, "");
}

export function visibleLength(text) {
    return stripCodes(text).length;
}

// A value like {onlinelist} adds rows under its line; each row is measured on its own.
export function isLong(text) {
    return String(text).split(/\r?\n/).some((row) => visibleLength(row) > MAX_VISIBLE);
}

// What counts as "no value" for a conditional line.
export function isEmptyValue(value) {
    const s = stripCodes(value).trim().toLowerCase();
    if (s === "" || s === "none" || s === "no" || s === "off" || s === "-") return true;
    return /^[-+]?0+(?:[.,]0+)?[a-z%]?$/.test(s); // 0, 0.00, 0s, 0%
}

function fill(ctx, line) {
    let dynamic = false;
    let hasValue = false;
    const text = line.text.replace(TOKEN, (all, key, arg) => {
        const value = resolve(ctx, key, arg);
        if (value === undefined) return all; // unknown name: left as typed, like before
        const s = String(value);
        if (!isFixed(key)) {
            dynamic = true;
            if (!isEmptyValue(s)) hasValue = true;
        }
        return s;
    });
    return { text, hidden: line.cond && dynamic && !hasValue };
}

// One entry per line: { raw, text, cond, hidden }. The creator's preview uses this directly.
export function renderDetailed(player, lines = settings().hudLines, players) {
    const ctx = newContext(player, players);
    return parseBoard(lines).map((line) => {
        if (!line.keys.length) return { raw: line.raw, text: line.text, cond: line.cond, hidden: false };
        const { text, hidden } = fill(ctx, line);
        return { raw: line.raw, text, cond: line.cond, hidden };
    });
}

// The lines that go on screen, hidden ones dropped. hud.js calls this for every player each pass.
export function renderBoard(player, lines = settings().hudLines, players) {
    const ctx = newContext(player, players);
    const out = [];
    for (const line of parseBoard(lines)) {
        if (!line.keys.length) {
            out.push(line.text);
            continue;
        }
        const { text, hidden } = fill(ctx, line);
        if (!hidden) out.push(text);
    }
    return out;
}

// The part of a stored line that is on screen for every player all the time: {server} and
// {currency} filled in, every other placeholder left out. undefined for a {?} line, which can hide.
export function alwaysShown(raw) {
    const line = parseLine(raw);
    if (line.cond) return undefined;
    const ctx = newContext(undefined, []);
    return line.text.replace(TOKEN, (all, key, arg) => (isFixed(key) ? String(resolve(ctx, key, arg) ?? "") : ""));
}

// Toggle the "only show when it has a value" marker on a stored line.
export function setConditional(raw, on) {
    const line = parseLine(raw);
    return on ? COND + line.text : line.text;
}
