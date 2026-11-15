// Ticket settings and state in store.settings. "tickets.config" holds what the owner sets with /setup tickets
// (a channel id = chosen, null = found by name, enabled, staff roles, how buried a panel may get); "tickets.state"
// holds what the bot needs after a restart: its panel message per channel, the ticket counter and the open tickets.
// The ticket types (buttons, form questions, thread names) are defined here too.

import { ButtonStyle, ChannelType, PermissionFlagsBits as P, TextInputStyle } from "discord.js";
import { normalizeName } from "../community/config.js";
import { roleIdFor } from "../discord/permissions.js";

export const TICKET_KEYS = Object.freeze({ config: "tickets.config", state: "tickets.state" });
export const PREFIX = "sgtk:"; // our buttons and forms; the command router and the community router never take these

const SNOWFLAKE = /^\d{15,25}$/;
export const isId = (v) => typeof v === "string" && SNOWFLAKE.test(v);

export const BURY_MIN = 3;
export const BURY_MAX = 40;
export const DEFAULTS = Object.freeze({
  enabled: true,
  reportChannelId: null,
  ticketsChannelId: null,
  transcriptsChannelId: null,
  staffRoleIds: null, // null = automatic (see AUTO_STAFF_NAMES); a list = exactly these roles
  buryAfter: 8, // re-post a panel when this many messages are below it
});

/** Channel names (after normalizeName) used when no channel is chosen. Exact match first. */
export const TICKET_CHANNEL_NAMES = Object.freeze({
  report: ["report", "reports", "report-a-player"],
  tickets: ["tickets", "ticket", "support-tickets"],
  transcripts: ["transcripts", "ticket-transcripts", "transcript", "ticket-logs"],
});

/** Roles that handle tickets when none are chosen: these names, plus every role with 🛠 in its name. */
export const AUTO_STAFF_NAMES = Object.freeze(["tickets-support", "tickets-admin", "ticket-support", "ticket-admin", "ticket-staff", "support-team"]);
const STAFF_MARK = /🛠/u;
export const MAX_STAFF_ROLES = 15;

const short = (id, label, max, required = true, placeholder = "") => ({ id, label, style: TextInputStyle.Short, max, required, placeholder });
const long = (id, label, max, required = true, placeholder = "") => ({ id, label, style: TextInputStyle.Paragraph, max, required, placeholder });

/** The four ticket buttons. key = custom id part and thread name start; questions = the form (max 5). */
export const TICKET_TYPES = Object.freeze({
  report: {
    key: "report",
    label: "Report a Player",
    emoji: "🚨",
    style: ButtonStyle.Danger,
    about: "cheating, griefing, scamming or breaking the rules",
    questions: [
      short("player", "Player name (in game or Discord)", 64, true, "Who are you reporting?"),
      long("what", "What happened?", 1000, true, "Tell staff what they did, where and when."),
      long("details", "Proof / details (links, time, place)", 1000, false, "Screenshot or clip links help a lot."),
    ],
  },
  support: {
    key: "support",
    label: "Support",
    emoji: "🛠️",
    style: ButtonStyle.Primary,
    about: "bugs, lost items, questions or anything else",
    questions: [
      short("topic", "What do you need help with?", 100, true, "e.g. lost my items after a crash"),
      long("details", "Details", 1000, true, "What happened, and what have you tried?"),
      short("ign", "Your in-game name", 32, false),
    ],
  },
  donation: {
    key: "donation",
    label: "Purchase / Donation",
    emoji: "💲",
    style: ButtonStyle.Success,
    about: "store purchases, donator ranks and payments",
    questions: [
      short("ign", "Your in-game name", 32, true),
      short("what", "What did you buy (or want to buy)?", 100, true, "e.g. 2nd Level Donator"),
      long("details", "Details (order id, time, problem)", 1000, false),
    ],
  },
  appeal: {
    key: "appeal",
    label: "Ban Appeal",
    emoji: "⚖️",
    style: ButtonStyle.Secondary,
    about: "appeal an in-game ban or punishment",
    questions: [
      short("ign", "Your in-game name", 32, true),
      long("why", "Why were you banned?", 1000, true),
      long("unban", "Why should we unban you?", 1000, true),
    ],
  },
});
export const TYPE_KEYS = Object.freeze(Object.keys(TICKET_TYPES));

/** Permissions the bot needs, per job. Shown by name when one is missing (the owner grants them; the bot never does). */
export const NEEDS = Object.freeze({
  panel: [[P.ViewChannel, "View Channel"], [P.SendMessages, "Send Messages"], [P.EmbedLinks, "Embed Links"], [P.ReadMessageHistory, "Read Message History"]],
  threads: [[P.ViewChannel, "View Channel"], [P.CreatePrivateThreads, "Create Private Threads"], [P.SendMessagesInThreads, "Send Messages in Threads"], [P.ManageThreads, "Manage Threads"], [P.EmbedLinks, "Embed Links"], [P.ReadMessageHistory, "Read Message History"]],
  transcripts: [[P.ViewChannel, "View Channel"], [P.SendMessages, "Send Messages"], [P.EmbedLinks, "Embed Links"], [P.AttachFiles, "Attach Files"]],
});

function read(store, key) {
  try {
    const v = store?.settings?.get(key, null);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

const idOrNull = (v) => (isId(v) ? v : null);

/** The ticket config with defaults filled in (a fresh copy). */
export function getTicketConfig(store) {
  const s = read(store, TICKET_KEYS.config);
  const bury = Number(s.buryAfter);
  return {
    enabled: s.enabled !== false,
    reportChannelId: idOrNull(s.reportChannelId),
    ticketsChannelId: idOrNull(s.ticketsChannelId),
    transcriptsChannelId: idOrNull(s.transcriptsChannelId),
    staffRoleIds: Array.isArray(s.staffRoleIds) ? s.staffRoleIds.filter(isId).slice(0, MAX_STAFF_ROLES) : null,
    buryAfter: Number.isInteger(bury) && bury >= BURY_MIN && bury <= BURY_MAX ? bury : DEFAULTS.buryAfter,
  };
}

export async function updateTicketConfig(store, patch) {
  const next = { ...read(store, TICKET_KEYS.config), ...patch };
  await store.settings.set(TICKET_KEYS.config, next);
  return getTicketConfig(store);
}

/**
 * { panels: { channelId: { messageId, at } }, n, open: { threadId: { userId, type, n, at, claimedBy } },
 *   closed: { threadId: at } } - closed = tickets the bot closed (so a thread it couldn't lock is never "open" again)
 */
export function getState(store) {
  const s = read(store, TICKET_KEYS.state);
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  return {
    panels: obj(s.panels),
    n: Number.isInteger(s.n) && s.n > 0 ? s.n : 0,
    open: obj(s.open),
    closed: obj(s.closed),
  };
}

const MAX_OPEN_KEPT = 500;
const MAX_CLOSED_KEPT = 300;

/** Read, change and write the state in one go (no await in between, so two handlers never undo each other). */
export function mutateState(store, fn) {
  const s = getState(store);
  const out = fn(s);
  // never let a leak grow the store: drop the oldest entries
  for (const [key, max] of [["open", MAX_OPEN_KEPT], ["closed", MAX_CLOSED_KEPT]]) {
    const ids = Object.keys(s[key]);
    if (ids.length > max) for (const id of ids.slice(0, ids.length - max)) delete s[key][id];
  }
  store.settings.set(TICKET_KEYS.state, s);
  return out;
}

function cachedChannels(guild) {
  const cache = guild?.channels?.cache;
  return cache && typeof cache.values === "function" ? [...cache.values()] : [];
}

/** First text channel whose name matches the job's names (exact first, then "<name>-..." / "...-<name>"). */
export function findTicketChannel(guild, job) {
  const names = TICKET_CHANNEL_NAMES[job] ?? [job];
  const list = cachedChannels(guild).filter((c) => c.type === ChannelType.GuildText);
  for (const n of names) {
    const hit = list.find((c) => normalizeName(c.name) === n);
    if (hit) return hit;
  }
  const first = names[0];
  return list.find((c) => normalizeName(c.name).startsWith(`${first}-`) || normalizeName(c.name).endsWith(`-${first}`)) ?? null;
}

async function channelById(guild, id) {
  const hit = guild?.channels?.cache?.get(id);
  if (hit) return hit;
  try {
    return (await guild.channels.fetch(id)) ?? null;
  } catch {
    return null;
  }
}

/** The channel for "report" | "tickets" | "transcripts": the chosen one, else found by name. */
export async function ticketChannel(guild, cfg, job) {
  if (!guild) return null;
  const id = cfg[`${job}ChannelId`];
  if (isId(id)) return channelById(guild, id);
  return findTicketChannel(guild, job);
}

/** Role ids that handle tickets: the chosen list (or the automatic one) plus the /setup staff and admin roles. */
export function staffRoleIds(ctx, guild, cfg = getTicketConfig(ctx.store)) {
  const ids = new Set();
  const roles = guild?.roles?.cache && typeof guild.roles.cache.values === "function" ? [...guild.roles.cache.values()] : [];
  const usable = (r) => r && r.id !== guild?.id && !r.managed;
  if (cfg.staffRoleIds) {
    for (const id of cfg.staffRoleIds) if (!roles.length || usable(guild.roles.cache.get(id))) ids.add(id);
  } else {
    const auto = roles.filter((r) => usable(r) && (AUTO_STAFF_NAMES.includes(normalizeName(r.name)) || STAFF_MARK.test(String(r.name ?? ""))));
    auto.sort((a, b) => Number(b.position ?? 0) - Number(a.position ?? 0));
    for (const r of auto) ids.add(r.id);
  }
  for (const which of ["staff", "admin"]) {
    const id = roleIdFor(ctx, which);
    if (id && id !== guild?.id) ids.add(id);
  }
  return [...ids].slice(0, MAX_STAFF_ROLES);
}

/** Names of the permissions in `need` the bot lacks in `channel` ([] when it can't tell). */
export function missingPerms(channel, me, need) {
  let perms = null;
  try {
    perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : null;
  } catch {
    perms = null;
  }
  if (!perms || typeof perms.has !== "function") return [];
  return need.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/** "report-alex-12": type, the opener's name (a-z 0-9 only) and the ticket number. */
export function threadName(type, user, n) {
  const raw = String(user?.username ?? user?.globalName ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
  return `${type}-${raw.slice(0, 20) || "user"}-${n}`;
}

/** A thread name we made ("report-alex-12") -> its type, else null. */
export function typeFromThreadName(name) {
  const m = /^([a-z]+)-[a-z0-9]+-\d+$/.exec(String(name ?? ""));
  return m && TICKET_TYPES[m[1]] ? m[1] : null;
}
