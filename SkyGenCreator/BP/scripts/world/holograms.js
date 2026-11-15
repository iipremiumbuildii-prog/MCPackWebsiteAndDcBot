// world/holograms.js — floating displays (text signs and leaderboards): the saved records, the
// migration from the first hologram system, and every create / edit / move / delete.
//   floating_sync.js    keeps one sg:hologram entity per display and its name tag in step
//   floating_render.js  works out what a display says
//   floating_menu.js    the admin screens (Admin Panel > Floating Text & Leaderboards, /floating)
// The first system's exports (createHologram, createLeaderboard, editHologram, ...) still work, so
// /holo and /leaderboard keep their meaning.
//
// Record (v2), stored under the SAME key the first system used ("holograms"):
//   { v: 2, id, name, kind: "text"|"board", dim, pos: {x,y,z}, hidden,
//     header: { text, color, bold, anim },     the first line (text may hold placeholders; anim =
//                                              off | blink | wave | shine, see floating_render.js)
//     lines: [raw],                            text displays: one string per line, like hudLines
//     board: { key, count, order, format, showRank, ranks: [c1, c2, c3], num, name, value,
//              deco, decoColor, every },       leaderboards (see defaultBoard in floating_render.js)
//     lc, vc,                                  label / value colours new stat lines start with
//     carry? }                                 migrated text: joined exactly as it used to be
// Entities are tagged sgholo:<id> - unchanged, so a world's existing entities are adopted as is.
import { Store } from "../core/db.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { ANIMATIONS, boardTitle, defaultBoard, MAX_ROWS, validSource } from "./floating_render.js";
import { despawn, placeEntity, refreshNow, startSync } from "./floating_sync.js";

const VERSION = 2;
export const MIN_ROWS = 1;
export { MAX_ROWS };
export const MAX_DISPLAY_LINES = 30;
const MAX_NAME = 32;
const MAX_RAW = 200;

const store = new Store("holograms", () => []);
let migrated = false;

// ------------------------------------------------------------------------------------ records

function round2(n) {
    return Math.round(Number(n) * 100) / 100;
}

function cleanPos(p) {
    if (!p || ![p.x, p.y, p.z].every((n) => Number.isFinite(Number(n)))) return undefined;
    return { x: round2(p.x), y: round2(p.y), z: round2(p.z) };
}

export function cleanName(text) {
    return String(text ?? "")
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, MAX_NAME);
}

export function cleanLines(lines) {
    return (Array.isArray(lines) ? lines : [])
        .slice(0, MAX_DISPLAY_LINES)
        .map((l) => String(l ?? "").replace(/[\r\n]+/g, " ").slice(0, MAX_RAW));
}

function cleanBoard(raw) {
    const base = defaultBoard(validSource(raw?.key) ? raw.key : "money", 10);
    const b = { ...base, ...(raw && typeof raw === "object" ? raw : {}) };
    b.key = base.key;
    b.count = clamp(Math.trunc(Number(b.count)) || 10, MIN_ROWS, MAX_ROWS);
    b.every = clamp(Math.round(Number(b.every)) || 10, 5, 120);
    b.order = b.order === "asc" ? "asc" : "desc";
    b.showRank = b.showRank !== false;
    b.ranks = Array.isArray(b.ranks) && b.ranks.length === 3 ? b.ranks.map(String) : [...base.ranks];
    b.deco = typeof b.deco === "string" ? b.deco.slice(0, 4) : "";
    return b;
}

function cleanHeader(h, fallback) {
    const src = h && typeof h === "object" ? h : fallback;
    return {
        text: String(src.text ?? "").replace(/[\r\n]+/g, " ").slice(0, MAX_RAW),
        color: String(src.color ?? ""),
        bold: !!src.bold,
        anim: ANIMATIONS.some((a) => a.id === src.anim) ? src.anim : "off",
    };
}

// A record from any version -> a v2 record, or undefined when it cannot be displayed at all.
function upgrade(raw) {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return undefined;
    const pos = cleanPos(raw.pos);
    if (!pos) return undefined;
    if (raw.v === VERSION) return raw;
    // v1: { id, dim, pos, text } or { id, dim, pos, board: { key, count } }
    const isBoard = !!raw.board;
    const board = isBoard ? cleanBoard(raw.board) : undefined;
    return {
        v: VERSION,
        id: raw.id,
        name: cleanName(raw.name ?? raw.id) || raw.id,
        kind: isBoard ? "board" : "text",
        dim: DIM_IDS.includes(raw.dim) ? raw.dim : DIM_IDS[0],
        pos,
        hidden: !!raw.hidden,
        header: isBoard ? { text: boardTitle(board.key), color: "§6", bold: true, anim: "off" } : { text: "", color: "", bold: false, anim: "off" },
        lines: isBoard ? [] : cleanLines(String(raw.text ?? "").split("\n")),
        board,
        lc: "§6",
        vc: "§f",
        carry: !isBoard, // v1 text was joined with a bare "\n"; keep its colours flowing the same way
    };
}

// The live list, migrated on first use (once) and saved back if anything changed.
function defs() {
    if (!Array.isArray(store.data)) store.data = [];
    if (!migrated) {
        migrated = true;
        const seen = new Set();
        const out = [];
        let changed = false;
        for (const raw of store.data) {
            const def = upgrade(raw);
            if (!def || seen.has(def.id)) {
                console.warn(`[SkyGen] floating displays: dropped an unreadable or duplicate record ${JSON.stringify(raw)?.slice(0, 120)}`);
                changed = true;
                continue;
            }
            if (def !== raw) changed = true;
            seen.add(def.id);
            out.push(def);
        }
        if (changed) store.data = out;
    }
    return store.data;
}

export function listDisplays() {
    return defs();
}

export function getDisplay(id) {
    return defs().find((d) => d.id === id);
}

// By id, or by name when exactly one display has it (commands accept either).
export function findDisplay(query) {
    const q = String(query ?? "");
    const byId = getDisplay(q);
    if (byId) return byId;
    const named = defs().filter((d) => d.name.toLowerCase() === q.toLowerCase());
    return named.length === 1 ? named[0] : undefined;
}

function newId(kind) {
    const base = `${kind === "board" ? "lb" : "tx"}_${Date.now().toString(36)}`;
    let id = base;
    for (let n = 2; getDisplay(id); n++) id = `${base}_${n}`;
    return id;
}

// ---------------------------------------------------------------------------------------- CRUD

// spec: { id?, name?, kind: "text"|"board", dim, pos, header?, lines?, board?, lc?, vc? }
export function createDisplay(spec) {
    const kind = spec.kind === "board" ? "board" : "text";
    const pos = cleanPos(spec.pos);
    if (!pos) return { ok: false, error: "That position is not valid." };
    if (!DIM_IDS.includes(spec.dim)) return { ok: false, error: "That dimension is not valid." };
    if (kind === "board" && !validSource(spec.board?.key)) return { ok: false, error: "Pick a stat or objective for the leaderboard." };
    const id = spec.id === undefined ? newId(kind) : String(spec.id).replace(/[\r\n]/g, "").trim();
    if (!id) return { ok: false, error: "A display needs an id." };
    if (getDisplay(id)) return { ok: false, error: `A display "${id}" already exists.` };
    const board = kind === "board" ? cleanBoard(spec.board) : undefined;
    const def = {
        v: VERSION,
        id,
        name: cleanName(spec.name) || (board ? boardTitle(board.key) : id),
        kind,
        dim: spec.dim,
        pos,
        hidden: false,
        header: cleanHeader(spec.header, board ? { text: boardTitle(board.key), color: "§6", bold: true } : { text: "" }),
        lines: kind === "text" ? cleanLines(spec.lines ?? []) : [],
        board,
        lc: spec.lc ?? "§6",
        vc: spec.vc ?? "§f",
    };
    if (spec.carry && kind === "text") def.carry = true; // a copy of a migrated sign looks the same
    defs().push(def);
    store.save();
    refreshNow(def);
    return { ok: true, def };
}

// The editors change a record in place, then call this: saved, and the name tag redrawn at once.
export function saveDisplay(def) {
    if (def.kind === "text") def.lines = cleanLines(def.lines);
    if (def.kind === "board") def.board = cleanBoard(def.board);
    def.header = cleanHeader(def.header, { text: "" });
    def.name = cleanName(def.name) || def.id;
    store.save();
    return refreshNow(def);
}

export function renameDisplay(id, name) {
    const def = getDisplay(id);
    const clean = cleanName(name);
    if (!def) return { ok: false, error: "That display no longer exists." };
    if (!clean) return { ok: false, error: "Type a name." };
    def.name = clean;
    store.save();
    return { ok: true, def };
}

export function moveDisplay(id, dim, pos) {
    const def = getDisplay(id);
    const clean = cleanPos(pos);
    if (!def) return { ok: false, error: "That display no longer exists." };
    if (!clean || !DIM_IDS.includes(dim)) return { ok: false, error: "That position is not valid." };
    if (dim !== def.dim) despawn(def);
    def.dim = dim;
    def.pos = clean;
    store.save();
    placeEntity(def);
    return { ok: true, def };
}

export function nudgeDisplay(id, dy) {
    const def = getDisplay(id);
    if (!def) return { ok: false, error: "That display no longer exists." };
    def.pos = { ...def.pos, y: round2(def.pos.y + dy) };
    store.save();
    placeEntity(def);
    return { ok: true, def };
}

export function duplicateDisplay(id, dim, pos) {
    const def = getDisplay(id);
    if (!def) return { ok: false, error: "That display no longer exists." };
    const copy = JSON.parse(JSON.stringify(def));
    delete copy.id;
    return createDisplay({ ...copy, name: cleanName(`${def.name} copy`), dim, pos });
}

export function setHidden(id, hidden) {
    const def = getDisplay(id);
    if (!def) return { ok: false, error: "That display no longer exists." };
    def.hidden = !!hidden;
    store.save();
    if (def.hidden) despawn(def);
    else refreshNow(def);
    return { ok: true, def };
}

export function deleteDisplay(id) {
    const list = defs();
    const i = list.findIndex((d) => d.id === id);
    if (i < 0) return false;
    despawn(list[i]);
    list.splice(i, 1);
    store.save();
    return true;
}

// "Refresh now": the status floating_sync.js reports ("written", "same", "spawned", "unloaded" ...).
export function refreshDisplay(id) {
    const def = getDisplay(id);
    return def ? refreshNow(def) : "gone";
}

// --------------------------------------------------------------- the first system's API (kept)

export const listHolograms = listDisplays;
export const getHologram = getDisplay;

export function createHologram(id, dimId, pos, text) {
    return createDisplay({ id, name: id, kind: "text", dim: dimId, pos, lines: String(text ?? "").split("\n") });
}

// The row count is clamped: the board is one name tag, and /leaderboard money 100000 would
// otherwise ask for every row in the world and rebuild that string on every refresh.
export function createLeaderboard(key, dimId, pos, count) {
    const rows = clamp(Math.trunc(Number(count)) || 10, MIN_ROWS, MAX_ROWS);
    return createDisplay({ kind: "board", dim: dimId, pos, board: defaultBoard(key, rows) });
}

export function editHologram(id, text) {
    const def = findDisplay(id);
    if (!def) return { ok: false, error: `No display "${id}".` };
    if (def.kind === "board") return { ok: false, error: "That is a leaderboard - change it in /floating > Manage Displays." };
    def.lines = String(text ?? "").split("\n");
    saveDisplay(def);
    return { ok: true, def };
}

export function moveHologram(id, dimId, pos) {
    const def = findDisplay(id);
    if (!def) return { ok: false, error: `No display "${id}".` };
    return moveDisplay(def.id, dimId, pos);
}

export function deleteHologram(id) {
    const def = findDisplay(id);
    return def ? deleteDisplay(def.id) : false;
}

// Called from world/index.js's init() (after worldLoad): the only place here that touches the
// world immediately; everything after it runs from the sync interval or an admin action.
export function init() {
    startSync(defs);
}
