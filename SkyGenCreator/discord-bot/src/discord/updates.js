// The update log on Discord: on every start (and with /setup updates-post) the bot posts each changelog entry
// (discord/changelog.js, content/changelog.json) the server hasn't seen yet - ONE message per kind per version,
// MAIN UPDATES and STAFF UPDATES in it. Discord-bot lines go to the Discord updates channel (default: the one
// named like "🌐🆕・discord-updates"), game lines to the game updates channel (default: "🎮🆕・game-updates", the
// old "realm-updates" name works too); /setup updates-channel picks others. A new post pings the matching ping
// role ("🆙・Discord Update Ping" / "🆙・Realm Update Ping") unless that is switched off - never @everyone.
//
// Never twice: the newest version posted per kind is saved in the store right after each post, and before
// posting the bot also reads the channel's last messages for its own posts (the footer carries the version), so
// a post sent just before a crash or a lost data folder is found again; with no trace at all it posts only the
// newest entry, not the whole history. Nothing is posted without View Channel, Send Messages and Embed Links.
// The newest entry's post is kept up to date: when its text changed (or it is in an older layout) the bot edits
// its own message in place - no new message, no second ping. Other people's messages are never touched.

import { ChannelType, PermissionFlagsBits } from "discord.js";
import { getSetting, setSetting } from "./settings.js";
import { KINDS, STYLE, CHANGELOG_FILE, compareVersions, lineCount, loadChangelog, lookOf, updateMessages, versionOfPost } from "./changelog.js";
import { getConfig, normalizeName } from "../community/config.js";

export const UPDATES_KEY = "discord.updates"; // { discord|game: { channelId, enabled, ping, roleId } } (/setup updates-channel)
export const UPDATES_POSTED_KEY = "discord.updatesPosted"; // { discord|game: { upTo, last: { version, channelId, messageIds }, at } }
/** At most this many missed entries are posted in one go (older ones are skipped, not dumped into the channel). */
export const MAX_BACKLOG = 5;
const SCAN_LIMIT = 50;
const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const POST_NEEDS = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.SendMessages, "Send Messages"],
  [PermissionFlagsBits.EmbedLinks, "Embed Links"],
];
const SNOWFLAKE = /^\d{15,25}$/;
const isId = (v) => typeof v === "string" && SNOWFLAKE.test(v);
const VERSION = /^\d{1,6}(\.\d{1,6}){0,3}$/;

/** Channel names (after normalizeName) each kind looks for when no channel is set, best first. */
export const CHANNEL_NAMES = Object.freeze({
  discord: ["discord-updates", "discord-update", "discord-news", "bot-updates"],
  game: ["game-updates", "game-update", "realm-updates", "realm-update", "server-updates", "updates"],
});
/** Ping role names (after normalizeName): exact names first, then any role whose name contains `contains`. */
export const ROLE_NAMES = Object.freeze({
  discord: { exact: ["discord-update-ping", "discord-updates-ping"], contains: "discord-update" },
  game: { exact: ["realm-update-ping", "realm-updates-ping", "game-update-ping", "update-ping", "updates-ping"], contains: "realm-update" },
});

/** The update log settings with defaults filled in: everything on, channels and roles found by name. */
export function updatesSettings(store) {
  const s = getSetting(store, UPDATES_KEY, null) ?? {};
  const out = {};
  for (const kind of KINDS) {
    const k = s[kind] && typeof s[kind] === "object" ? s[kind] : {};
    out[kind] = { channelId: isId(k.channelId) ? k.channelId : null, enabled: k.enabled !== false, ping: k.ping !== false, roleId: isId(k.roleId) ? k.roleId : null };
  }
  return out;
}

const postedState = (store) => getSetting(store, UPDATES_POSTED_KEY, null) ?? {};

async function saveRecord(store, kind, record) {
  await setSetting(store, UPDATES_POSTED_KEY, { ...postedState(store), [kind]: { ...record, at: Date.now() } });
}

const listOf = (cache) => (cache && typeof cache.values === "function" ? [...cache.values()] : []);

async function guildOf(ctx) {
  const c = ctx.client;
  const id = ctx.config.guildId;
  if (!c || !id) return null;
  return c.guilds?.cache?.get(id) ?? (await c.guilds?.fetch?.(id).catch(() => null)) ?? null;
}

/** The text channel of the first name in `names` (exact first, then "...-name" / "name-..."). */
function channelByName(guild, names) {
  const list = listOf(guild?.channels?.cache).filter((c) => TEXT_TYPES.includes(c.type));
  for (const n of names) {
    const hit = list.find((c) => normalizeName(c.name) === n);
    if (hit) return hit;
  }
  const first = names[0];
  return list.find((c) => normalizeName(c.name).endsWith(`-${first}`) || normalizeName(c.name).startsWith(`${first}-`)) ?? null;
}

/** Where this kind is posted: the channel set with /setup updates-channel, else found by name. -> { channel, auto } */
export async function updatesChannel(ctx, guild, kind, cfg = updatesSettings(ctx.store)[kind]) {
  if (cfg.channelId) {
    const c = ctx.client;
    const ch = guild?.channels?.cache?.get?.(cfg.channelId) ?? c?.channels?.cache?.get?.(cfg.channelId) ?? (await c?.channels?.fetch?.(cfg.channelId).catch(() => null));
    return { channel: ch && typeof ch.send === "function" ? ch : null, auto: false };
  }
  return { channel: channelByName(guild, CHANNEL_NAMES[kind]), auto: true };
}

/** The role a new post of this kind pings, or null. Never @everyone, never a bot's own role. */
export function pingRole(guild, kind, cfg = {}) {
  const roles = listOf(guild?.roles?.cache);
  let role = cfg.roleId ? roles.find((r) => r.id === cfg.roleId) ?? null : null;
  if (!role) {
    const { exact, contains } = ROLE_NAMES[kind];
    for (const n of exact) role ??= roles.find((r) => normalizeName(r.name) === n) ?? null;
    role ??= roles.find((r) => normalizeName(r.name).includes(contains)) ?? null;
  }
  if (!role || role.id === guild?.id || role.managed) return null;
  return role;
}

/** Why a ping of `role` in `channel` won't notify anyone, or null. (Advice only - the bot never changes roles.) */
export function pingProblem(guild, channel, role) {
  if (!role || role.mentionable) return null;
  const me = guild?.members?.me;
  const perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : me?.permissions;
  if (!perms || typeof perms.has !== "function" || perms.has(PermissionFlagsBits.MentionEveryone)) return null;
  return `the bot can't ping <@&${role.id}> (it isn't mentionable): give the bot's role **Mention @everyone, @here and All Roles**, or make that role mentionable`;
}

/** Permissions the bot needs to post an update (without Embed Links Discord drops the embed). -> missing names */
export function missingPostPerms(channel, me) {
  const perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : null;
  if (!perms || typeof perms.has !== "function") return [];
  return POST_NEEDS.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/**
 * Our own posts of this kind among the channel's last messages, newest first: [{ version, message }].
 * null when the messages couldn't be read (a network error): "no posts" and "don't know" are not the same.
 * (Without Read Message History Discord answers with no messages - then only the saved record counts.)
 */
async function ownPosts(ctx, channel, kind) {
  const me = ctx.client?.user?.id;
  if (!me || typeof channel?.messages?.fetch !== "function") return [];
  let recent;
  try {
    recent = await channel.messages.fetch({ limit: SCAN_LIMIT });
  } catch {
    return null;
  }
  const out = [];
  for (const m of listOf(recent)) {
    const version = m?.author?.id === me ? versionOfPost(m, kind) : null;
    if (version) out.push({ version, message: m });
  }
  return out;
}

function formatOpts(ctx, guild) {
  let iconURL = null;
  try {
    iconURL = typeof guild?.iconURL === "function" ? guild.iconURL({ size: 128 }) : null;
  } catch {
    iconURL = null;
  }
  const link = (name) => {
    const ch = channelByName(guild, [normalizeName(name)]);
    return ch ? `<#${ch.id}>` : null;
  };
  return { serverName: getConfig(ctx.store).serverName, link, iconURL };
}

/** Sends one entry: ONE message, pinging the role when asked. -> the message, or null when it didn't go out. */
async function sendEntry(ctx, guild, channel, kind, entry, role) {
  const [p] = updateMessages(entry, kind, formatOpts(ctx, guild));
  if (!p) return null;
  const payload = { ...p, allowedMentions: { parse: [] } };
  if (role) {
    payload.content = `${STYLE[kind].emoji} <@&${role.id}> ${STYLE[kind].ping}`;
    payload.allowedMentions = { parse: [], roles: [role.id] }; // only this role, never @everyone / @here
  }
  try {
    return await channel.send(payload);
  } catch (err) {
    ctx.log.warn(`[discord] can't post the ${kind} update v${entry.version} in #${channel.name ?? channel.id}: ${err?.message ?? err} - the bot needs View Channel, Send Messages, Embed Links and Read Message History there; fix that, then run /setup updates-post`);
    return null;
  }
}

const snowflake = (id) => (isId(id) ? BigInt(id) : 0n);
const byAge = (a, b) => (snowflake(a.id) < snowflake(b.id) ? -1 : snowflake(a.id) > snowflake(b.id) ? 1 : 0); // oldest first
const sameVersion = (a, b) => VERSION.test(String(a ?? "")) && compareVersions(a, b) === 0;

/**
 * Our posts of `entry` in `channel`, oldest first: the message ids saved in the record PLUS any found among the
 * channel's last messages (`scan`), so a copy left by a restart mid re-post (or an old "part 2/2") is found too.
 * Only the bot's own messages whose footer names this kind and version count - never someone else's message.
 */
async function postsOf(ctx, channel, kind, entry, record, scan) {
  const me = ctx.client?.user?.id;
  const ours = (m) => Boolean(me && m && m.author?.id === me && sameVersion(versionOfPost(m, kind), entry.version));
  const found = new Map();
  if (sameVersion(record?.last?.version, entry.version) && record.last.channelId === channel.id) {
    for (const id of record.last.messageIds ?? []) {
      if (!isId(id)) continue;
      const m = channel.messages?.cache?.get?.(id) ?? (await channel.messages?.fetch?.(id).catch(() => null));
      if (ours(m)) found.set(m.id, m);
    }
  }
  for (const p of scan ?? []) if (ours(p.message)) found.set(p.message.id, p.message);
  return [...found.values()].sort(byAge);
}

const timeOf = (embed) => {
  const t = Date.parse((embed?.data ?? embed)?.timestamp ?? "");
  return Number.isFinite(t) ? new Date(t) : null;
};

/**
 * Brings an entry that is already out up to date: the oldest of our posts of it is edited in place when it looks
 * different from the current text (its ping line and time stay as they are - no new message, no new ping), and
 * any other copy of that version is deleted (one message per version). -> { message, changed } or null when the
 * post couldn't be edited (deleted meanwhile / not editable).
 */
async function editInPlace(ctx, guild, channel, kind, entry, posts) {
  const [keep, ...extra] = posts;
  const old = keep.embeds?.[0];
  const [payload] = updateMessages(entry, kind, { ...formatOpts(ctx, guild), timestamp: timeOf(old) });
  if (!payload) return null;
  const edit = keep.embeds?.length !== 1 || lookOf(old) !== lookOf(payload.embeds[0]);
  if (edit) {
    try {
      await keep.edit({ embeds: payload.embeds, allowedMentions: { parse: [] } });
    } catch (err) {
      ctx.log.warn(`[discord] update log: can't edit the ${kind} update v${entry.version} in #${channel.name ?? channel.id}: ${err?.message ?? err}`);
      return null;
    }
  }
  for (const m of extra) await Promise.resolve(m.delete?.()).catch(() => {});
  return { message: keep, changed: edit || extra.length > 0 };
}

/** Remembers `id` as the one post of `version` (the newest version posted only ever goes up). */
async function rememberPost(store, kind, version, channel, id) {
  const upTo = postedState(store)[kind]?.upTo;
  const keepUpTo = VERSION.test(String(upTo ?? "")) && compareVersions(upTo, version) > 0;
  await saveRecord(store, kind, { upTo: keepUpTo ? upTo : version, last: { version, channelId: channel.id, messageIds: [id] } });
}

async function publishKind(ctx, guild, kind, entries, repost) {
  const cfg = updatesSettings(ctx.store)[kind];
  if (!cfg.enabled) return { status: "off" };
  const list = entries.filter((e) => lineCount(e, kind) > 0);
  if (!list.length) return { status: "empty" };
  if (!guild) return { status: "failed", detail: "the bot can't see the server" };
  const { channel } = await updatesChannel(ctx, guild, kind, cfg);
  if (!channel) return { status: "no-channel", set: Boolean(cfg.channelId) };
  const missing = missingPostPerms(channel, guild.members?.me);
  // The saved record AND our own posts in the channel: a post that went out just before a crash (or a lost /
  // restored data folder) is found there, so it is never posted twice.
  const record = postedState(ctx.store)[kind] ?? null;
  let upTo = VERSION.test(String(record?.upTo ?? "")) ? record.upTo : null; // a broken record must not block every post
  const scan = missing.includes("View Channel") ? null : await ownPosts(ctx, channel, kind);
  if (!scan && !upTo && !missing.length) {
    ctx.log.warn(`[discord] update log: couldn't read #${channel.name ?? channel.id} to check what was posted before - trying again on the next start (or /setup updates-post)`);
    return { status: "failed", channel, versions: [], detail: "couldn't read the channel's messages" };
  }
  const seen = (scan ?? []).map((p) => p.version).sort(compareVersions).at(-1) ?? null;
  if (seen && (!upTo || compareVersions(seen, upTo) > 0)) {
    upTo = seen;
    await saveRecord(ctx.store, kind, { upTo, last: record?.last ?? null });
  }
  const fresh = !upTo;
  const pending = list.filter((e) => !upTo || compareVersions(e.version, upTo) > 0);
  const limit = fresh ? 1 : MAX_BACKLOG; // a brand-new install shows the newest update, not the whole history
  const skipped = pending.slice(0, Math.max(0, pending.length - limit)).map((e) => e.version);
  if (missing.length && (pending.length || repost)) {
    const detail = `the bot is missing ${missing.join(", ")} in #${channel.name ?? channel.id}`;
    ctx.log.warn(`[discord] update log: ${detail} - nothing posted; fix that, then run /setup updates-post`);
    return { status: "failed", channel, versions: [], detail };
  }
  if (skipped.length) ctx.log.info(`[discord] update log: skipping older ${kind} entries ${skipped.join(", ")} (only the newest ${limit} are posted at once)`);
  const posted = [];
  let role = cfg.ping ? pingRole(guild, kind, cfg) : null;
  if (role && pending.length) {
    const why = pingProblem(guild, channel, role);
    if (why) ctx.log.warn(`[discord] update log: ${why.replace(/\*\*/g, "")}`);
  }
  for (const entry of pending.slice(-limit)) {
    const message = await sendEntry(ctx, guild, channel, kind, entry, role);
    if (!message) return { status: posted.length ? "partial" : "failed", channel, versions: posted };
    role = null; // one ping per run, even when several entries go out together
    posted.push(entry.version);
    await saveRecord(ctx.store, kind, { upTo: entry.version, last: { version: entry.version, channelId: channel.id, messageIds: [message.id] } });
  }
  if (posted.length) {
    ctx.log.info(`[discord] update log: posted ${kind} update ${posted.map((v) => `v${v}`).join(", ")} in #${channel.name ?? channel.id}`);
    return { status: "posted", channel, versions: posted };
  }
  // Nothing new: the newest entry is already out. Its post gets the current text, edited in place (no ping).
  const latest = list.at(-1);
  const current = postedState(ctx.store)[kind] ?? record;
  const posts = missing.length ? [] : await postsOf(ctx, channel, kind, latest, current, scan);
  const kept = posts.length ? await editInPlace(ctx, guild, channel, kind, latest, posts) : null;
  if (!repost) {
    // on start: a deleted post stays deleted (/setup updates-post brings it back)
    if (!kept) return { status: "up-to-date", channel, versions: [] };
    const last = current?.last;
    const known = sameVersion(last?.version, latest.version) && last.channelId === channel.id && last.messageIds?.length === 1 && last.messageIds[0] === kept.message.id;
    if (!known) await rememberPost(ctx.store, kind, latest.version, channel, kept.message.id);
    if (!kept.changed) return { status: "up-to-date", channel, versions: [] };
    ctx.log.info(`[discord] update log: edited the ${kind} update v${latest.version} in #${channel.name ?? channel.id} to the current text (no new post, no ping)`);
    return { status: "refreshed", channel, versions: [latest.version] };
  }
  // /setup updates-post: the post edited in place, or - deleted / not editable - posted again without a ping
  let id = kept?.message.id;
  if (!kept) {
    const sent = await sendEntry(ctx, guild, channel, kind, latest, null);
    if (!sent) return { status: "failed", channel, versions: [] };
    for (const m of posts) await Promise.resolve(m.delete?.()).catch(() => {}); // no duplicate left behind
    id = sent.id;
  }
  await rememberPost(ctx.store, kind, latest.version, channel, id);
  return { status: kept ? "refreshed" : "reposted", channel, versions: [latest.version] };
}

async function publishNow(ctx, { kinds = KINDS, repost = false, file = CHANGELOG_FILE } = {}) {
  const { entries, problems } = loadChangelog(file);
  for (const p of problems) ctx.log.warn(`[discord] update log: ${p}`);
  const guild = await guildOf(ctx);
  const report = { problems };
  for (const kind of kinds.filter((k) => KINDS.includes(k))) {
    try {
      report[kind] = await publishKind(ctx, guild, kind, entries, repost);
    } catch (err) {
      ctx.log.warn(`[discord] update log (${kind}) failed: ${err?.stack ?? err}`);
      report[kind] = { status: "failed", detail: String(err?.message ?? err) };
    }
    if (report[kind].status === "no-channel" && !repost) {
      const label = kind === "game" ? "game" : "Discord";
      ctx.log.warn(
        report[kind].set
          ? `[discord] update log: the ${label} updates channel picked with /setup updates-channel can't be opened (deleted, or the bot can't see it) - pick it again`
          : `[discord] update log: no ${label} updates channel found (looked for #${CHANNEL_NAMES[kind][0]}) - pick one with /setup updates-channel`,
      );
    }
  }
  return report;
}

/**
 * Posts every changelog entry not posted yet, else edits the newest one's post to the current text (refreshed);
 * repost (/setup updates-post): a deleted newest post is posted again, without a ping. One run at a time, so a
 * /setup updates-post during the start-up run can't double-post. Never throws.
 * opts: { kinds = ["discord", "game"], repost = false, file } -> { discord: { status, channel?, versions }, game, problems }
 * status: posted | refreshed | reposted | up-to-date | off | empty | no-channel | partial | failed
 */
export function publishUpdates(ctx, opts = {}) {
  const run = (ctx.state.updatesRun ?? Promise.resolve())
    .then(() => publishNow(ctx, opts))
    .catch((err) => {
      ctx.log.warn(`[discord] update log failed: ${err?.stack ?? err}`);
      return { problems: [String(err?.message ?? err)] };
    });
  ctx.state.updatesRun = run;
  return run;
}
