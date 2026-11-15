// Text helpers shared by the commands: durations, timestamps, ids, names, item ids, chat text and
// one-line summaries of queued game commands. Pure functions (no Discord objects) so they are easy to test.

export const SHORT_ID_LEN = 8;
export const MAX_BAN_SECONDS = 10 * 365 * 86400;
export const MC_NAME_MAX = 32;
export const CHAT_MAX = 200;
export const REASON_MAX = 200;

// Built from code points so the source stays plain ASCII: control chars, zero-width chars, bidi overrides,
// line/paragraph separators and the BOM become spaces; Minecraft colour codes (section sign + one char) go.
const hex = (n) => `\\u${n.toString(16).padStart(4, "0")}`;
const INVISIBLE_RANGES = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]];
const INVISIBLE = new RegExp(`[${INVISIBLE_RANGES.map(([a, b]) => `${hex(a)}-${hex(b)}`).join("")}]`, "g");
const SECTION = String.fromCharCode(0xa7);
const SECTION_CODES = new RegExp(`${SECTION}.?`, "gs");

const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31536000 };
const PERMANENT = new Set(["", "perm", "permanent", "forever", "never", "0"]);

/** "7d", "1d12h", "30m", "2 weeks", "perm" -> seconds (0 = permanent); null when it can't be read. */
export function parseDuration(text) {
  const t = String(text ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (PERMANENT.has(t)) return 0;
  const re = /(\d{1,6})(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)/g;
  let total = 0;
  let used = 0;
  let m;
  while ((m = re.exec(t)) !== null) {
    if (m.index !== used) return null;
    total += Number(m[1]) * UNIT_SECONDS[m[2][0]];
    used += m[0].length;
  }
  if (used !== t.length || total <= 0 || total > MAX_BAN_SECONDS) return null;
  return total;
}

/** 0 -> "permanent", 90061 -> "1 day 1 hour". At most two parts. */
export function formatDuration(seconds) {
  const s = Math.floor(Number(seconds) || 0);
  if (s <= 0) return "permanent";
  const parts = [];
  let left = s;
  for (const [label, size] of [["year", 31536000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]]) {
    if (left >= size && parts.length < 2) {
      const n = Math.floor(left / size);
      parts.push(`${n} ${label}${n === 1 ? "" : "s"}`);
      left -= n * size;
    }
  }
  return parts.join(" ");
}

/** Discord timestamp markup (<t:unix:R>); "unknown" for a missing time. */
export function ts(ms, style = "R") {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "unknown";
  return `<t:${Math.floor(n / 1000)}:${style}>`;
}

export function shortId(id) {
  return String(id ?? "").slice(0, SHORT_ID_LEN);
}

export function clip(text, max) {
  const s = String(text ?? "");
  if (s.length <= max) return s;
  return max <= 3 ? s.slice(0, max) : `${s.slice(0, max - 3)}...`;
}

/** Escapes Discord markdown so player names and chat show literally. */
export function esc(text) {
  return String(text ?? "").replace(/([\\*_`~|>#\-\[\]()])/g, "\\$1");
}

/** Minecraft (Xbox) names: letters, digits, spaces, _ - # . ; 1-32 chars. Returns the cleaned name or null. */
export function cleanMcName(raw) {
  const s = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!s || s.length > MC_NAME_MAX) return null;
  if (!/^[A-Za-z0-9 _\-#.]+$/.test(s)) return null;
  return s;
}

/** "diamond" -> "minecraft:diamond"; "sg:gen_coal" kept. null when not a plausible item id. */
export function cleanItemId(raw) {
  let s = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if (!s) return null;
  if (!s.includes(":")) s = `minecraft:${s}`;
  // Same shape the main pack accepts (BP/scripts/discord/protocol.js ITEM_RE): namespace:name, no slashes.
  if (s.length > 64 || !/^[a-z0-9_-]+:[a-z0-9_][a-z0-9_.-]*$/.test(s)) return null;
  return s;
}

/** Plain one-line chat text: colour codes, control chars and newlines removed, custom emoji -> :name:. */
export function cleanChatText(raw, max = CHAT_MAX) {
  const s = String(raw ?? "")
    .replace(/<a?:(\w{1,32}):\d{5,25}>/g, ":$1:")
    .replace(SECTION_CODES, "")
    .replace(INVISIBLE, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clip(s, max);
}

/** Reason text for bans/kicks: one line, no colour codes, capped. */
export function cleanReason(raw, fallback = "No reason given") {
  const s = cleanChatText(raw, REASON_MAX);
  return s || fallback;
}

/** Console command: one line, no leading slash, 1-500 chars. null when unusable. */
export function cleanConsoleCommand(raw) {
  const s = String(raw ?? "");
  if (/[\r\n\u0000]/.test(s)) return null;
  const t = s.trim().replace(/^\/+/, "").trim();
  if (!t || t.length > 500) return null;
  return t;
}

export function fmtNumber(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString("en-US") : String(n);
}

function who(target) {
  return target && typeof target === "object" ? (target.name || target.playerId || "?") : String(target ?? "?");
}

/** "SG-AB2C-D3EF" -> "SG-AB2C-****". */
export function maskCode(code) {
  const s = String(code ?? "");
  return /^SG-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(s) ? `${s.slice(0, 8)}****` : "SG-****-****";
}

/** One-line human summary of a queued game command. */
export function describeCommand(cmd) {
  if (!cmd || typeof cmd !== "object") return "unknown command";
  const t = who(cmd.target);
  switch (cmd.type) {
    case "give.item": return `${fmtNumber(cmd.amount ?? 1)} x ${cmd.item}${cmd.name ? ` "${cmd.name}"` : ""} to ${t}`;
    case "give.money": return `$${fmtNumber(cmd.amount)} money to ${t}`;
    case "give.rank": return `rank ${cmd.rank} to ${t}`;
    case "give.package": return `package ${cmd.package} to ${t}`;
    case "mod.ban": return `ban ${t} (${formatDuration(cmd.seconds)})`;
    case "mod.unban": return `unban ${t}`;
    case "mod.kick": return `kick ${t}`;
    case "console": return `console: /${cmd.command}`;
    case "chat": return `chat from ${cmd.author}`;
    case "unlink": return `unlink ${cmd.playerId}`;
    case "packages.list": return "refresh package list";
    case "link.result": return `link answer for code ${cmd.code}`;
    // Redeem codes are masked here: this text goes to the log channel and /delivery lists.
    case "code.create": {
      const n = Array.isArray(cmd.rewards) ? cmd.rewards.length : 0;
      return `redeem code ${maskCode(cmd.code)} (${n} reward${n === 1 ? "" : "s"}, ${cmd.forPlayer ? `for ${who(cmd.forPlayer)}` : "anyone"})`;
    }
    case "code.revoke": return `revoke code ${maskCode(cmd.code)}`;
    case "inv.see": return `look at the inventory of ${t}`;
    default: return String(cmd.type ?? "unknown");
  }
}

export const STATUS_LABELS = {
  pending: "Waiting for the server",
  sent: "Sent, waiting for the server to confirm",
  acked: "Received by the server",
  done: "Done",
  queued: "Parked until the player joins",
  delivered: "Delivered",
  failed: "Failed",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  expired: "Expired",
};

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? (status ? String(status) : "Waiting for the server");
}

/** Who did it, as the game sees it (shown in game logs). */
export function actorTag(user) {
  if (!user) return "Discord";
  return `@${user.username ?? user.tag ?? user.id}`;
}
