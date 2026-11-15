// Reads and checks the owner's donation catalog: <DATA_DIR>/donations.json, written from defaults.js the first
// time and never overwritten after that - unless it is still exactly an older built-in list (nobody edited it):
// then it is replaced by the new one, so the posts are edited in place. A broken file never breaks the posts:
// the result says what is wrong (with the line for a JSON typo) and the bot leaves its posts as they are. One
// bad item is left out with the reason and the others are posted.
// What is never sold (the owner allows "a little bit of p2w": perk passes, kits, ender chest slots, classes):
// crate keys, loot boxes and other random rewards, and in-game money - an item that mentions them anywhere
// buyers or staff read it is left out - and staff titles (a chat rank or Discord role). Only the pack's
// built-in packages can be sold: a package made in game can hold money and crate keys the bot can't see.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { normalizeName } from "../community/config.js";
import { AUTO_STAFF_NAMES } from "../tickets/config.js";
import { ADDED_IN, CATALOG_FILE, DEFAULT_CATALOG, DEFAULTS_VERSION, PREVIOUS_DEFAULTS, PREVIOUS_HEADERS, PREVIOUS_HELP, PREVIOUS_ITEMS, SELLABLE_PACKAGES } from "./defaults.js";

export const MAX_ITEMS = 15;
export const MAX_PERKS = 10;
export const HEADER_KEY = "header"; // the how-to-buy post; no item may use this id
const ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const RANK_NAME_RE = /^[A-Za-z0-9 _+!-]{1,16}$/; // the game's rule (social/chatranks.js cleanRankName)
/** Staff titles, as a whole name or one word of it ("Head Admin"): Owner and Admin even unlock /money in game. */
const STAFF_WORDS = new Set(["owner", "coowner", "admin", "admins", "administrator", "mod", "mods", "moderator", "staff", "helper", "support", "dev", "developer", "coder", "builder", "founder", "manager", "console", "operator", "op"]);
const STAFF_MARK = /🛠/u; // tickets/config.js: every role with 🛠 in its name handles tickets

/** True when `name` reads as a staff title: a staff word, a ticket staff role name or the 🛠 mark. */
export function isStaffTitle(name) {
  const s = String(name ?? "");
  const norm = normalizeName(s);
  const words = norm.split("-").filter(Boolean);
  return STAFF_MARK.test(s) || AUTO_STAFF_NAMES.includes(norm) || STAFF_WORDS.has(words.join("")) || words.some((w) => STAFF_WORDS.has(w));
}

/** "data/donations.json": the catalog file as shown in Discord (the full path stays in the bot's console). */
export function displayFile(file) {
  return file ? `${path.basename(path.dirname(file))}/${path.basename(file)}` : null;
}

/** Minecraft colour codes -> [name, embed colour]. */
export const MC_COLORS = Object.freeze({
  0: ["black", 0x000000], 1: ["dark blue", 0x0000aa], 2: ["dark green", 0x00aa00], 3: ["dark aqua", 0x00aaaa],
  4: ["dark red", 0xaa0000], 5: ["dark purple", 0xaa00aa], 6: ["gold", 0xffaa00], 7: ["gray", 0xaaaaaa],
  8: ["dark gray", 0x555555], 9: ["blue", 0x5555ff], a: ["green", 0x55ff55], b: ["aqua", 0x55ffff],
  c: ["red", 0xff5555], d: ["light purple", 0xff55ff], e: ["yellow", 0xffff55], f: ["white", 0xffffff],
});

/**
 * What is never sold for real money -> what it is. Checked on everything buyers see (name, about, perks, price,
 * emoji, role, chat rank, the how-to-buy text) and on the staff note (it tells staff what to hand out). Perks
 * (auto-sell, haste, magnet, sell boost, double drops, keep inventory, ender chest slots, kits, classes) pass.
 */
export const NEVER_SOLD = Object.freeze([
  [/\b(crates?|keys?|loot ?(box(es)?|crates?)|mystery|gacha|lottery|raffles?|lucky ?(blocks?|draws?)|random (rewards?|items?|loot|drops?|prizes?))\b/i, "crate keys or random rewards"],
  [/\b(money|cash|coins?|currency|balance)\b|\$\s?\d[\d,.]*\s?(k|m|b|mil|million|billion)\b/i, "in-game money"],
]);

/** -> "mentions \"crate keys\" (crate keys or random rewards) - ..." or null. */
export function notForSale(text) {
  for (const [re, what] of NEVER_SOLD) {
    const m = re.exec(String(text ?? ""));
    if (m) return `mentions "${m[0]}" (${what}) - never sold for real money`;
  }
  return null;
}

/** JSON with every object's keys sorted, so the same data always gives the same text. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** sha256 of parsed catalog data: whitespace, key order and a byte-order mark don't change it, any edit does. */
export function fingerprint(data) {
  return crypto.createHash("sha256").update(canonical(data)).digest("hex");
}

/** The built-in list a parsed file started from: its "defaultsVersion", else 1 (files from before it existed). */
export function fileVersion(data) {
  const v = data?.defaultsVersion;
  return Number.isInteger(v) && v >= 1 ? v : 1;
}

/** The built-in items added after the file's defaultsVersion that it doesn't have (by id). */
export function newDefaultItems(data) {
  const have = new Set((Array.isArray(data?.items) ? data.items : []).map((it) => String(it?.id ?? "").trim().toLowerCase()));
  const v = fileVersion(data);
  return DEFAULT_CATALOG.items.filter((it) => (ADDED_IN[it.id] ?? 1) > v && !have.has(it.id));
}

/** fingerprint() of an item without what the owner sets on every item (price, enabled). */
export function itemFingerprint(item) {
  const { price: _price, enabled: _enabled, ...rest } = item ?? {};
  return fingerprint(rest);
}

/**
 * The file's items that are still an older built-in item (only the price or "enabled" changed) -> [{ index, item }]
 * with `item` the current built-in one. add-defaults brings them up to date; the owner's own edits are never touched.
 */
export function staleDefaultItems(data) {
  const out = [];
  (Array.isArray(data?.items) ? data.items : []).forEach((it, index) => {
    if (!it || typeof it !== "object" || Array.isArray(it)) return;
    const id = PREVIOUS_ITEMS[itemFingerprint(it)];
    const item = id && id === it.id ? DEFAULT_CATALOG.items.find((d) => d.id === id) : null;
    if (item) out.push({ index, item });
  });
  return out;
}

const copyOf = (v) => JSON.parse(JSON.stringify(v));

/** The current built-in item with the owner's price and "enabled" from the old one (the key order stays the built-in one). */
function updatedItem(old, item) {
  const out = { ...copyOf(item), ...(old.price === undefined ? {} : { price: old.price }) };
  if (old.enabled !== undefined) out.enabled = old.enabled;
  return out;
}

/** Writes the catalog as readable JSON: a temp file renamed over it; the version it replaces is kept as .bak. */
function writeCatalog(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * /setup donations-refresh add-defaults: appends the new built-in items the file doesn't have (by id), brings the
 * built-in items it still has unedited up to date (their price and "enabled" stay) and raises its
 * "defaultsVersion"; everything else stays as the owner wrote it (the old file is kept as .bak). An older
 * built-in "_help" or how-to-buy header is replaced by the current one. A file that is still exactly an older
 * built-in list is left to loadCatalog, which replaces it whole (upgradeCatalog): patched here it would keep the
 * old header and never be recognised as a built-in list again.
 * -> { ok: true, added: [items], updated: [items] } | { ok: false, error }
 */
export function addDefaultItems(file) {
  const none = { ok: true, added: [], updated: [] };
  if (!file) return none;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch (err) {
    if (err.code === "ENOENT") return none; // written from the defaults on the next sync
    return { ok: false, error: `${path.basename(file)} can't be read (${err.message})` };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.items)) {
    return { ok: false, error: `${path.basename(file)} has no "items" list to add to` };
  }
  if (PREVIOUS_DEFAULTS[fingerprint(data)]) return none; // never edited: the sync right after replaces it whole
  const added = newDefaultItems(data);
  const stale = new Map(staleDefaultItems(data).map((s) => [s.index, s.item]));
  if (!added.length && !stale.size && fileVersion(data) >= DEFAULTS_VERSION) return none;
  const { _help: help, ...rest } = data;
  delete rest.defaultsVersion; // written again right after _help
  if (rest.header !== undefined && PREVIOUS_HEADERS.includes(fingerprint(rest.header))) rest.header = copyOf(DEFAULT_CATALOG.header);
  const out = {
    ...(help === undefined ? {} : { _help: PREVIOUS_HELP.includes(fingerprint(help)) ? [...DEFAULT_CATALOG._help] : help }),
    defaultsVersion: Math.max(fileVersion(data), DEFAULTS_VERSION),
    ...rest,
    items: [...data.items.map((it, i) => (stale.has(i) ? updatedItem(it, stale.get(i)) : it)), ...added.map(copyOf)],
  };
  try {
    writeCatalog(file, out);
  } catch (err) {
    return { ok: false, error: `couldn't write ${path.basename(file)} (${err.message})` };
  }
  return { ok: true, added, updated: [...stale.values()] };
}

/** The catalog file of this bot (null when there is no data folder, e.g. in tests: the built-in list is used). */
export function catalogPath(ctx) {
  const dir = ctx?.store?.dataDir ?? ctx?.config?.dataDir;
  return typeof dir === "string" && dir ? path.join(dir, CATALOG_FILE) : null;
}

/** "mtime:size" of the file, or null when it is missing - a cheap "did the owner save it?" check. */
export function fileStamp(file) {
  if (!file) return null;
  try {
    const st = fs.statSync(file);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return null;
  }
}

/** Writes the default catalog when the file does not exist yet. -> true when it wrote it. Never overwrites. */
export function seedCatalog(file) {
  if (!file || fs.existsSync(file)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, `${JSON.stringify(DEFAULT_CATALOG, null, 2)}\n`, { flag: "wx" });
  } catch (err) {
    if (err.code === "EEXIST") return false;
    throw err;
  }
  return true;
}

function jsonError(raw, err) {
  const text = raw.replace(/^﻿/, "");
  const msg = String(err?.message ?? err);
  if (/line \d+/i.test(msg)) return `not valid JSON: ${msg}`;
  const pos = Number(/position (\d+)/.exec(msg)?.[1]);
  if (!Number.isFinite(pos)) return `not valid JSON: ${msg}`;
  const lines = text.slice(0, pos).split("\n");
  return `not valid JSON: ${msg} (line ${lines.length}, column ${lines.at(-1).length + 1})`;
}

/**
 * Replaces parsed file data that is still exactly an older built-in list (nobody edited it) with the current
 * one, on disk too (the old file is kept as .bak). -> { data, upgraded: { from, to } | null, warning? }
 */
export function upgradeCatalog(file, data) {
  const from = PREVIOUS_DEFAULTS[fingerprint(data)];
  if (!from) return { data, upgraded: null };
  const fresh = copyOf(DEFAULT_CATALOG);
  try {
    writeCatalog(file, fresh);
  } catch (err) {
    // the owner never touched it, so the new list is used anyway; the next sync tries to write it again
    return { data: fresh, upgraded: null, warning: `couldn't update ${path.basename(file)} to the new built-in list (${err.message}) - showing the new list anyway` };
  }
  return { data: fresh, upgraded: { from, to: DEFAULTS_VERSION } };
}

/**
 * Reads the catalog. file null -> the built-in defaults. A missing file is written from the defaults first, and
 * an untouched older built-in list is replaced by the current one (upgrade, default = seed).
 * -> { ok: true, file, seeded, upgraded, newDefaults: [items], staleDefaults: [items], pricesConfirmed, header, items,
 *      skipped: [{ id, reason }], off: [ids], warnings } | { ok: false, file, error }
 * (staleDefaults: the current built-in items of the ones the file still has in an older, unedited version.)
 */
export function loadCatalog(file, { seed = true, upgrade = seed } = {}) {
  const fresh = { seeded: false, upgraded: null, newDefaults: [], staleDefaults: [] };
  if (!file) return { ...parseCatalog(DEFAULT_CATALOG), file: null, ...fresh };
  let seeded = false;
  const warnings = [];
  if (seed) {
    try {
      seeded = seedCatalog(file);
    } catch (err) {
      warnings.push(`couldn't write ${file} (${err.message}) - using the built-in list`);
      const res = parseCatalog(DEFAULT_CATALOG);
      return { ...res, file, ...fresh, warnings: [...warnings, ...res.warnings] };
    }
  }
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT" && !seed) return { ...parseCatalog(DEFAULT_CATALOG), file, ...fresh };
    return { ok: false, file, error: `can't read ${path.basename(file)}: ${err.message}` };
  }
  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, "")); // Notepad may save a byte-order mark
  } catch (err) {
    return { ok: false, file, error: jsonError(text, err) };
  }
  let upgraded = null;
  if (upgrade) {
    const up = upgradeCatalog(file, data);
    ({ data, upgraded } = up);
    if (up.warning) warnings.push(up.warning);
  }
  const res = parseCatalog(data);
  if (!res.ok) return { ...res, file };
  const staleDefaults = staleDefaultItems(data).map((s) => s.item);
  return { ...res, file, seeded, upgraded, newDefaults: newDefaultItems(data), staleDefaults, warnings: [...warnings, ...res.warnings] };
}

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const lines = (v, maxLines, maxLen) => (Array.isArray(v) ? v.map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxLines) : []);

/** "#55FF55", "55ff55", 0x55ff55 or a Minecraft colour code ("a") -> a number; anything else -> fallback. */
export function parseColor(v, fallback) {
  if (Number.isInteger(v) && v >= 0 && v <= 0xffffff) return v;
  const s = String(v ?? "").trim().toLowerCase();
  const hex = /^#?([0-9a-f]{6})$/.exec(s);
  if (hex) return parseInt(hex[1], 16);
  return MC_COLORS[s]?.[1] ?? fallback;
}

/** A Minecraft colour code from "6", "gold" or "Dark Aqua"; else null. */
export function colorCode(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/^§/, "");
  if (MC_COLORS[s]) return s;
  const hit = Object.entries(MC_COLORS).find(([, [name]]) => name === s.replace(/[_-]+/g, " "));
  return hit ? hit[0] : null;
}

/** -> { rank } | { problem }. null/undefined -> { rank: null }. */
function parseRank(v) {
  if (v === null || v === undefined || v === false) return { rank: null };
  if (typeof v !== "object" || Array.isArray(v)) return { problem: "chatRank must be { name, color, bold, nick } or null" };
  const name = str(v.name, 40).replace(/\s+/g, " ");
  if (!RANK_NAME_RE.test(name) || !/[A-Za-z0-9]/.test(name)) {
    return { problem: `chatRank name "${name}" won't work in game: 1-16 letters, numbers, spaces or _ + ! -` };
  }
  if (isStaffTitle(name)) return { problem: `chatRank "${name}" is a staff title - it can't be sold` };
  const code = v.color === undefined ? "f" : colorCode(v.color);
  if (!code) return { problem: `chatRank color "${String(v.color).slice(0, 20)}" is not a Minecraft colour (0-9, a-f or a name like gold)` };
  return { rank: { name, color: code, bold: v.bold === true, nick: v.nick === true } };
}

/** -> { item } | { skip: reason } | { off: true } */
function parseItem(raw, index, seen) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { skip: `item ${index + 1} is not an object` };
  const id = str(raw.id, 40).toLowerCase();
  if (!ID_RE.test(id)) return { skip: `item ${index + 1}: id "${id}" must be 1-32 of a-z, 0-9 and - (e.g. donator-1)` };
  if (id === HEADER_KEY) return { skip: `"${HEADER_KEY}" is reserved - pick another id` };
  if (seen.has(id)) return { skip: "the same id is used twice - ids must be different" };
  seen.add(id);
  if (raw.enabled === false) return { off: true, id };
  const name = str(raw.name, 80);
  if (!name) return { skip: "it has no name" };
  const pkg = str(raw.package, 64).toLowerCase() || null;
  if (pkg && !SELLABLE_PACKAGES.includes(pkg)) {
    return {
      skip: `package "${pkg.slice(0, 24)}" can't be sold: a package made in game can hold money and crate keys the bot can't see - only the pack's own packages (${SELLABLE_PACKAGES.join(", ")})`,
    };
  }
  const rank = parseRank(raw.chatRank);
  if (rank.problem) return { skip: rank.problem };
  const item = {
    id,
    name,
    emoji: str(raw.emoji, 64),
    price: str(raw.price, 40) || "Ask in a ticket",
    color: parseColor(raw.color, rank.rank ? MC_COLORS[rank.rank.color][1] : 0xf5b301),
    about: str(raw.about, 1000),
    perks: lines(raw.perks, MAX_PERKS, 200),
    discordRole: str(raw.discordRole, 100) || null,
    chatRank: rank.rank,
    package: pkg,
    staffNote: str(raw.staffNote, 300),
  };
  if (!item.perks.length && !item.discordRole && !item.chatRank && !item.package) return { skip: "it gives nothing: add perks, a discordRole, a chatRank or a package" };
  if (item.discordRole && isStaffTitle(item.discordRole)) return { skip: `the role ${item.discordRole} is a staff role - it can't be sold` };
  const bad = notForSale([item.name, item.about, ...item.perks, item.price, item.emoji, item.discordRole ?? "", item.chatRank?.name ?? "", item.staffNote].join("\n"));
  if (bad) return { skip: bad };
  return { item };
}

/** The how-to-buy lines without the ones that mention what is never sold (each one left out is a warning). */
function cleanHeaderLines(list, what, warnings) {
  return list.filter((line) => {
    const bad = notForSale(line);
    if (bad) warnings.push(`a how-to-buy ${what} was left out: it ${bad}`);
    return !bad;
  });
}

/** Checks a parsed catalog object (see loadCatalog for the result). */
export function parseCatalog(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "the file must hold one JSON object { header, items }" };
  if (!Array.isArray(data.items)) return { ok: false, error: '"items" must be a list: "items": [ { ... }, { ... } ]' };
  const h = data.header && typeof data.header === "object" && !Array.isArray(data.header) ? data.header : {};
  const warnings = [];
  const [title, intro] = [["title", str(h.title, 200)], ["intro", str(h.intro, 1500)]].map(([what, v]) => (v ? cleanHeaderLines([v], what, warnings)[0] ?? "" : ""));
  const header = {
    title: title || "💎 Support the server",
    color: parseColor(h.color, 0xf5b301),
    intro,
    steps: cleanHeaderLines(lines(h.steps, 8, 300), "step", warnings),
    notes: cleanHeaderLines(lines(h.notes, 5, 300), "note", warnings),
  };
  const items = [];
  const skipped = [];
  const off = [];
  const seen = new Set();
  data.items.forEach((raw, i) => {
    const res = parseItem(raw, i, seen);
    if (res.off) off.push(res.id);
    else if (res.skip) skipped.push({ id: typeof raw?.id === "string" ? raw.id.slice(0, 40) : `#${i + 1}`, reason: res.skip });
    else if (items.length >= MAX_ITEMS) skipped.push({ id: res.item.id, reason: `only ${MAX_ITEMS} items fit - remove some` });
    else items.push(res.item);
  });
  if (!items.length) warnings.push("no item can be posted - only the how-to-buy post is shown");
  return { ok: true, defaultsVersion: fileVersion(data), pricesConfirmed: data.pricesConfirmed === true, header, items, skipped, off, warnings };
}
