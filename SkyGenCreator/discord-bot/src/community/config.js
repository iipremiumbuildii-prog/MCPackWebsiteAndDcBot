// Community settings live in store.settings: one "community.config" object (channels, roles, toggles) plus a
// small state key per feature. A channel id string = set by staff, null = find it by name, false = turned off.
// Finding by name means a server laid out by the setup script works with no /community setup at all.

import { ChannelType } from "discord.js";

export const KEYS = Object.freeze({
  config: "community.config",
  counting: "community.counting",
  suggestions: "community.suggestions",
  qotd: "community.qotd",
  status: "community.status",
  posted: "community.posted",
});

const SNOWFLAKE = /^\d{15,25}$/;
export const isId = (v) => typeof v === "string" && SNOWFLAKE.test(v);

export const TEXT_TYPES = Object.freeze([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
export const VOICE_TYPES = Object.freeze([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

export const DEFAULTS = Object.freeze({
  serverName: "PREMIUM SKYGEN",
  verify: { roleId: null, strict: false, minAgeDays: 3, alertChannelId: null },
  welcome: { channelId: null, mode: "auto", goodbye: true },
  status: { channelId: null, playerlistChannelId: null, statChannelId: null, joinInfo: "" },
  suggestions: { channelId: null },
  counting: { channelId: null },
  qotd: { channelId: null, hour: 17, timezone: "UTC", roleId: null },
  panels: null,
});

/** Channel names (after normalizeName) each feature looks for when no channel is configured. */
export const CHANNEL_NAMES = Object.freeze({
  verify: ["verify", "verification"],
  rules: ["rules"],
  roles: ["reaction-roles", "roles", "self-roles"],
  general: ["general", "chat"],
  welcome: ["welcome", "welcomes"],
  suggestions: ["suggestions", "suggestion"],
  counting: ["counting", "count"],
  status: ["server-status", "status"],
  playerlist: ["realm-playerlist", "playerlist", "player-list"],
  qotd: ["qotd", "question-of-the-day"],
  updates: ["realm-updates", "updates"],
  bots: ["bot-commands", "commands"],
});

/** "🎮・realm-playerlist" -> "realm-playerlist"; "🟢 Online: 5" -> "online-5". */
export function normalizeName(name) {
  return String(name ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function section(stored, key) {
  const base = DEFAULTS[key];
  const value = stored?.[key];
  if (!base || typeof base !== "object") return value ?? base;
  return { ...base, ...(value && typeof value === "object" ? value : {}) };
}

export function readSetting(store, key, fallback = null) {
  try {
    const v = store?.settings?.get(key, fallback);
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export async function writeSetting(store, key, value) {
  await store.settings.set(key, value);
}

/** The full community config with defaults filled in (a fresh copy; mutate freely). */
export function getConfig(store) {
  const stored = readSetting(store, KEYS.config, {}) ?? {};
  return {
    serverName: typeof stored.serverName === "string" && stored.serverName.trim() ? stored.serverName.trim().slice(0, 60) : DEFAULTS.serverName,
    verify: section(stored, "verify"),
    welcome: section(stored, "welcome"),
    status: section(stored, "status"),
    suggestions: section(stored, "suggestions"),
    counting: section(stored, "counting"),
    qotd: section(stored, "qotd"),
    panels: Array.isArray(stored.panels) ? stored.panels : null,
  };
}

/** Merges `patch` into one section ("verify", "welcome"...) or sets a top-level key ("panels", "serverName"). */
export async function updateConfig(store, key, patch) {
  const stored = readSetting(store, KEYS.config, {}) ?? {};
  const next = { ...stored };
  if (DEFAULTS[key] && typeof DEFAULTS[key] === "object" && !Array.isArray(patch) && patch && typeof patch === "object") {
    next[key] = { ...(stored[key] ?? {}), ...patch };
  } else {
    next[key] = patch;
  }
  await writeSetting(store, KEYS.config, next);
  return getConfig(store);
}

function cachedChannels(guild) {
  const cache = guild?.channels?.cache;
  if (!cache) return [];
  return typeof cache.values === "function" ? [...cache.values()] : [];
}

/** First channel of one of `types` whose normalized name matches the feature's names (exact first). */
export function findChannelByName(guild, feature, types = TEXT_TYPES) {
  const names = CHANNEL_NAMES[feature] ?? [feature];
  const list = cachedChannels(guild).filter((c) => !types || types.includes(c.type));
  for (const n of names) {
    const hit = list.find((c) => normalizeName(c.name) === n);
    if (hit) return hit;
  }
  const first = names[0];
  return list.find((c) => normalizeName(c.name).endsWith(`-${first}`) || normalizeName(c.name).startsWith(`${first}-`)) ?? null;
}

/** The stat voice channel: a voice channel named like "🟢 Online: 5" / "🔴 Server Offline". */
export function findStatChannel(guild) {
  return cachedChannels(guild).find((c) => VOICE_TYPES.includes(c.type) && /^(online|offline|server-offline|players-online)(-|$)/.test(normalizeName(c.name))) ?? null;
}

export async function channelById(guild, id) {
  if (!isId(id) || !guild) return null;
  const hit = guild.channels?.cache?.get(id);
  if (hit) return hit;
  try {
    return (await guild.channels.fetch(id)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolves a feature channel: configured id -> that channel; false -> null (off); null -> found by name.
 * `configured` is the raw config value, `feature` a CHANNEL_NAMES key or "stat".
 */
export async function resolveChannel(guild, configured, feature, types = TEXT_TYPES) {
  if (configured === false || !guild) return null;
  if (isId(configured)) return channelById(guild, configured);
  if (feature === "stat") return findStatChannel(guild);
  return findChannelByName(guild, feature, types);
}

/** Valid IANA time zone name (Intl knows it), else null. */
export function cleanTimeZone(tz) {
  const t = String(tz ?? "").trim();
  if (!t || t.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: t });
    return t;
  } catch {
    return null;
  }
}
