// The update log's data: content/changelog.json lists what changed in each update, split into Discord-bot lines
// ("discord") and game / add-on lines ("game"), and each of those into "main" lines (for everyone) and "staff"
// lines (staff / admin only). discord/updates.js posts the entries the server hasn't seen yet as ONE message per
// kind per version: MAIN UPDATES, a line of dashes, then STAFF UPDATES. This file only reads, checks and formats -
// it never talks to Discord.
//
// Adding an update: put a new entry at the TOP of "entries" with a HIGHER version than the last one, today's
// date and short player-friendly lines, then restart the bot (or run /setup updates-post). "discord" and "game"
// are { "main": [...], "staff": [...] } (a plain list still works: all main). A line may start with its own emoji
// (else it gets a "▸"), and {#channel-name} becomes a clickable channel when that channel exists.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EmbedBuilder } from "discord.js";

export const CHANGELOG_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../content/changelog.json");
export const KINDS = Object.freeze(["discord", "game"]);
/** The two parts of each kind, in the order they are shown, and their headings. */
export const SECTIONS = Object.freeze(["main", "staff"]);
export const HEADINGS = Object.freeze({ main: "MAIN UPDATES", staff: "STAFF UPDATES" });
/** The line between MAIN UPDATES and STAFF UPDATES. */
export const DIVIDER = "-".repeat(40);
/** entries kept, lines per part (main / staff) per kind per entry, characters per line, characters per embed description. */
export const LIMITS = Object.freeze({ entries: 200, lines: 60, line: 300, description: 3900 });

/**
 * How each kind looks. `marker` goes in the footer: it is how the bot recognises its own posts again. `legacy`:
 * markers of older posts, still recognised (the game updates were called "Realm updates" before).
 */
export const STYLE = Object.freeze({
  discord: { emoji: "🌐", label: "Discord Update", marker: "Discord update", legacy: [], color: 0x5865f2, ping: "a new Discord update is out!" },
  game: { emoji: "🎮", label: "Game Update", marker: "Game update", legacy: ["Realm update"], color: 0x22c55e, ping: "a new game update is out!" },
});

const VERSION_RE = /^\d{1,6}(\.\d{1,6}){0,3}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const STARTS_WITH_EMOJI = /^\p{Extended_Pictographic}/u;

/** "1.10.0" > "1.9.2"; missing parts count as 0 ("1.1" = "1.1.0"). */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

function cleanDate(raw) {
  const m = DATE_RE.exec(String(raw ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? m[0] : null;
}

/** Cuts a line to at most `max` characters (on a space near the end when there is one) and ends it with "…". */
function clip(text, max) {
  if (text.length <= max) return text;
  let cut = "";
  for (const ch of text) {
    if (cut.length + ch.length > max - 1) break; // whole characters only: an emoji is never cut in half
    cut += ch;
  }
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function cleanLines(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const l of raw) {
    if (typeof l !== "string") continue;
    const s = l.replace(/\s+/g, " ").trim();
    if (s) out.push(clip(s, LIMITS.line));
    if (out.length >= LIMITS.lines) break;
  }
  return out;
}

/** One kind of one entry: a plain list (= all main, the old format) or { main: [...], staff: [...] }. -> { main, staff } */
function cleanKind(raw, where, problems) {
  if (raw === undefined || raw === null) return { main: [], staff: [] };
  if (Array.isArray(raw)) return { main: cleanLines(raw), staff: [] };
  if (typeof raw !== "object") {
    problems.push(`${where} must be a list of lines or { "main": [...], "staff": [...] } - left out`);
    return { main: [], staff: [] };
  }
  const unknown = Object.keys(raw).filter((k) => !SECTIONS.includes(k));
  if (unknown.length) problems.push(`${where} has ${unknown.map((k) => `"${k}"`).join(", ")} - only "main" and "staff" are read`);
  const out = {};
  for (const s of SECTIONS) {
    if (raw[s] !== undefined && raw[s] !== null && !Array.isArray(raw[s])) problems.push(`${where} "${s}" must be a list of lines - left out`);
    out[s] = cleanLines(raw[s]);
  }
  return out;
}

/**
 * Parses the changelog text: { entries: [...] } (or a bare array of entries). -> { entries, problems }
 * entries are sorted oldest first: { version, date, title, discord: { main, staff }, game: { main, staff } }.
 * A broken entry is skipped and named in `problems` (shown in the bot log); the rest still work.
 */
export function parseChangelog(text) {
  let data;
  try {
    data = JSON.parse(String(text).replace(/^﻿/, ""));
  } catch (err) {
    return { entries: [], problems: [`changelog.json is not valid JSON (${err.message}) - nothing is posted until it is fixed`] };
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.entries) ? data.entries : null;
  if (!list) return { entries: [], problems: ['changelog.json needs an "entries" list'] };
  const problems = [];
  const byVersion = new Map();
  for (const [i, raw] of list.slice(0, LIMITS.entries).entries()) {
    const version = typeof raw?.version === "string" ? raw.version.trim().replace(/^v/i, "") : "";
    if (!VERSION_RE.test(version)) {
      problems.push(`entry ${i + 1} has no usable "version" (like "1.2.0") - skipped`);
      continue;
    }
    const key = version.split(".").map(Number).join(".").replace(/(\.0)+$/, "");
    if (byVersion.has(key)) {
      problems.push(`version ${version} is listed twice - only the first one is used`);
      continue;
    }
    const date = cleanDate(raw.date);
    if (raw.date !== undefined && !date) problems.push(`version ${version} has a date that isn't YYYY-MM-DD - shown without a date`);
    const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.replace(/\s+/g, " ").trim().slice(0, 200) : null;
    const kinds = Object.fromEntries(KINDS.map((k) => [k, cleanKind(raw[k], `version ${version} "${k}"`, problems)]));
    byVersion.set(key, { version, date, title, ...kinds });
  }
  if (list.length > LIMITS.entries) problems.push(`only the first ${LIMITS.entries} entries are read`);
  const entries = [...byVersion.values()].sort((a, b) => compareVersions(a.version, b.version));
  return { entries, problems };
}

/** Reads the changelog file. A missing or broken file means "nothing to post" (+ a problem), never a crash. */
export function loadChangelog(file = CHANGELOG_FILE) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    return { entries: [], problems: [err.code === "ENOENT" ? `no changelog file at ${file}` : `can't read ${file}: ${err.message}`] };
  }
  return parseChangelog(text);
}

/** An entry's lines of one kind as { main, staff } (a parsed entry already is; a plain list counts as main). */
export function sectionsOf(entry, kind) {
  const raw = entry?.[kind];
  if (Array.isArray(raw)) return { main: raw, staff: [] };
  return { main: Array.isArray(raw?.main) ? raw.main : [], staff: Array.isArray(raw?.staff) ? raw.staff : [] };
}

/** How many lines an entry has for this kind (main + staff); 0 = nothing to post there. */
export function lineCount(entry, kind) {
  const s = sectionsOf(entry, kind);
  return s.main.length + s.staff.length;
}

/** The footer of a post: "💎 PREMIUM SKYGEN • Game update v1.1.0". */
export function footerFor(kind, version, serverName = "PREMIUM SKYGEN") {
  return `💎 ${serverName} • ${STYLE[kind].marker} v${version}`;
}

/** The version of one of our posts of this kind, read from its embed footer (old markers too), or null. */
export function versionOfPost(message, kind) {
  const e = message?.embeds?.[0];
  const text = e?.footer?.text ?? e?.data?.footer?.text ?? "";
  for (const marker of [STYLE[kind].marker, ...STYLE[kind].legacy]) {
    const m = new RegExp(`${marker} v(\\d+(?:\\.\\d+){0,3})$`).exec(text);
    if (m) return m[1];
  }
  return null;
}

/** What shows of a post's embed (everything but its time): the same look = nothing to edit. */
export function lookOf(embed) {
  const d = embed?.data ?? embed ?? {};
  const t = (v) => (typeof v === "string" ? v.trim() : v ?? null);
  return JSON.stringify([d.title, d.description, d.color, d.footer?.text, d.author?.name, d.author?.icon_url].map(t).concat(d.fields?.length ?? 0));
}

/** "{#report}" -> link(name) (e.g. "<#id>") or "#report"; a line without an emoji in front gets "▸ ". */
export function formatLine(line, link = null) {
  const text = line.replace(/\{#([^{}\s]{1,100})\}/g, (_, name) => link?.(name) ?? `#${name}`);
  return STARTS_WITH_EMOJI.test(text) ? text : `▸ ${text}`;
}

/** The description: the head (title, date), then each part under its heading - the dashes between MAIN and STAFF. */
function compose(head, parts) {
  const blocks = parts.map((p) => [`### ${HEADINGS[p.name]}`, ...p.lines, ...(p.more ? [`▸ ...and ${p.more} more`] : [])].join("\n"));
  return [head, blocks.join(`\n\n${DIVIDER}\n`)].filter(Boolean).join("\n\n");
}

/**
 * Fits a whole entry into one description - it is never split over several messages: long lines are shortened
 * step by step, and when that is not enough the last lines of the longest part give way to "...and N more".
 */
function fit(head, parts, max = LIMITS.description) {
  let text = compose(head, parts);
  for (const cap of [200, 150, 110, 80]) {
    if (text.length <= max) return text;
    parts = parts.map((p) => ({ ...p, lines: p.lines.map((l) => clip(l, cap)) }));
    text = compose(head, parts);
  }
  const cut = parts.map((p) => ({ ...p, lines: [...p.lines], more: 0 }));
  while (text.length > max) {
    // staff gives way first on a tie: the players' part keeps the most
    const longest = [...cut].reverse().reduce((best, p) => (p.lines.length > (best?.lines.length ?? 0) ? p : best), null);
    if (!longest) return clip(text, max);
    longest.lines.pop();
    longest.more++;
    text = compose(head, cut);
  }
  return text;
}

/**
 * The message for one entry of one kind: always ONE message with one embed, inside Discord's limits (4096
 * description, 6000 per message) - MAIN UPDATES, a line of dashes, STAFF UPDATES (a part without lines is left
 * out; too much text is shortened, never split). [] when the entry has no lines of this kind.
 * opts: { serverName, link(name) -> "<#id>" | null, iconURL, timestamp (keeps a post's own time when it is edited) }.
 */
export function updateMessages(entry, kind, { serverName = "PREMIUM SKYGEN", link = null, iconURL = null, timestamp = null } = {}) {
  const style = STYLE[kind];
  if (!style) return [];
  const s = sectionsOf(entry, kind);
  const parts = SECTIONS.map((name) => ({ name, lines: s[name].map((l) => formatLine(String(l), link)) })).filter((p) => p.lines.length);
  if (!parts.length) return [];
  const when = entry.date ? `📅 <t:${Math.floor(Date.parse(`${entry.date}T12:00:00Z`) / 1000)}:D>` : "";
  const head = [entry.title ? `## ${entry.title}` : "", when].filter(Boolean).join("\n");
  const e = new EmbedBuilder()
    .setColor(style.color)
    .setAuthor({ name: `${serverName} • Update Log`, ...(iconURL ? { iconURL } : {}) })
    .setTitle(`${style.emoji} ${style.label} • v${entry.version}`)
    .setDescription(fit(head, parts))
    .setFooter({ text: footerFor(kind, entry.version, serverName) })
    .setTimestamp(timestamp ?? new Date());
  return [{ embeds: [e] }];
}
