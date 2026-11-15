// Shared helpers for the community features: brand embeds, private replies, role safety checks, text helpers.
// Nothing here talks to Discord on its own; every function works with plain fake objects in tests.

import { EmbedBuilder, MessageFlags, PermissionFlagsBits, escapeMarkdown } from "discord.js";

export const COLOR = Object.freeze({
  brand: 0xf5a623,
  ok: 0x57f287,
  info: 0x5865f2,
  warn: 0xfee75c,
  error: 0xed4245,
  muted: 0x80848e,
});

export const NO_PINGS = Object.freeze({ parse: [] });
export const DAY_MS = 86_400_000;

export function clip(text, max) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, Math.max(0, max - 3))}...` : s;
}

/** Markdown-safe, single-line, length-capped user text (names, suggestions). */
export function esc(text, max = 200) {
  return escapeMarkdown(clip(String(text ?? "").replace(/\s+/g, " ").trim(), max));
}

export function ordinal(n) {
  const v = Math.abs(Math.floor(Number(n) || 0));
  const tens = v % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[v % 10] ?? "th";
  return `${v}${suffix}`;
}

export const ts = (ms, style = "R") => (Number(ms) > 0 ? `<t:${Math.floor(Number(ms) / 1000)}:${style}>` : "never");
export const channelMention = (ch) => (ch?.id ? `<#${ch.id}>` : null);

/** Brand embed. kind picks the colour; footer defaults to the server name. */
export function embed(kind, { title, description, fields = [], footer, thumbnail, timestamp = true } = {}) {
  const e = new EmbedBuilder().setColor(COLOR[kind] ?? COLOR.brand);
  if (title) e.setTitle(clip(title, 256));
  if (description) e.setDescription(clip(description, 4096));
  const list = fields
    .filter((f) => f && f[1] !== undefined && f[1] !== null && f[1] !== "")
    .slice(0, 25)
    .map(([name, value, inline = false]) => ({ name: clip(name, 256), value: clip(String(value), 1024), inline }));
  if (list.length) e.addFields(list);
  if (footer) e.setFooter({ text: clip(footer, 2048) });
  if (thumbnail) e.setThumbnail(thumbnail);
  if (timestamp) e.setTimestamp(new Date());
  return e;
}

/** Private reply (or edit of a deferred one) with one embed. Never throws. */
export async function privateReply(interaction, kind, title, description, fields = []) {
  const payload = { embeds: [embed(kind, { title, description, fields, timestamp: false })], allowedMentions: NO_PINGS };
  try {
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
    else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    return true;
  } catch {
    return false; // the interaction expired
  }
}

export async function deferPrivate(interaction) {
  if (interaction.deferred || interaction.replied) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
}

// Roles that must never be handed out by a button: anything with moderation or admin power.
export const POWER_FLAGS = Object.freeze([
  ["Administrator", PermissionFlagsBits.Administrator],
  ["Manage Server", PermissionFlagsBits.ManageGuild],
  ["Manage Roles", PermissionFlagsBits.ManageRoles],
  ["Manage Channels", PermissionFlagsBits.ManageChannels],
  ["Ban Members", PermissionFlagsBits.BanMembers],
  ["Kick Members", PermissionFlagsBits.KickMembers],
  ["Timeout Members", PermissionFlagsBits.ModerateMembers],
  ["Manage Webhooks", PermissionFlagsBits.ManageWebhooks],
  ["Manage Messages", PermissionFlagsBits.ManageMessages],
  ["Manage Nicknames", PermissionFlagsBits.ManageNicknames],
  ["Manage Threads", PermissionFlagsBits.ManageThreads],
  ["Manage Expressions", PermissionFlagsBits.ManageGuildExpressions],
  ["Manage Events", PermissionFlagsBits.ManageEvents],
  ["View Audit Log", PermissionFlagsBits.ViewAuditLog],
  ["Mention @everyone", PermissionFlagsBits.MentionEveryone],
]);

export function powerPerms(role) {
  const p = role?.permissions;
  if (!p || typeof p.has !== "function") return [];
  return POWER_FLAGS.filter(([, flag]) => {
    try {
      return p.has(flag, false);
    } catch {
      return false;
    }
  }).map(([name]) => name);
}

export function botMember(guild) {
  return guild?.members?.me ?? null;
}

/**
 * Why the bot can't (or mustn't) hand out this role, or null when it is safe. The text is for staff.
 * Checks: exists, not @everyone, not bot-managed, no power permissions, below the bot's top role, Manage Roles.
 */
export function roleProblem(role, guild) {
  if (!role) return "That role no longer exists.";
  if (role.id === guild?.id) return "That's @everyone.";
  if (role.managed) return `${role.name ?? "That role"} belongs to a bot or integration.`;
  const power = powerPerms(role);
  if (power.length) return `**${role.name}** has ${power.join(", ")} - buttons never hand out roles with moderation power.`;
  const me = botMember(guild);
  if (me?.permissions && typeof me.permissions.has === "function" && !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return "The bot needs the **Manage Roles** permission.";
  }
  const top = me?.roles?.highest?.position;
  if (Number.isFinite(top) && Number(role.position) >= top) {
    return `Drag the bot's role **above** **${role.name}** in Server Settings > Roles.`;
  }
  return null;
}

export async function roleById(guild, id) {
  if (!guild || !id) return null;
  const hit = guild.roles?.cache?.get(id);
  if (hit) return hit;
  try {
    return (await guild.roles.fetch(id)) ?? null;
  } catch {
    return null;
  }
}

export function memberHas(member, roleId) {
  const cache = member?.roles?.cache;
  return Boolean(cache && typeof cache.has === "function" && cache.has(roleId));
}

/** A member of the guild, or null when they left / can't be fetched. */
export async function memberById(guild, userId) {
  if (!guild || !userId) return null;
  const hit = guild.members?.cache?.get?.(userId);
  if (hit) return hit;
  try {
    return (await guild.members.fetch(userId)) ?? null;
  } catch {
    return null;
  }
}

/** A text channel's message by id (cache first), or null. */
export async function messageById(channel, id) {
  if (!channel?.messages || !id) return null;
  const hit = channel.messages.cache?.get?.(id);
  if (hit) return hit;
  try {
    return (await channel.messages.fetch(id)) ?? null;
  } catch {
    return null;
  }
}

/** Sends and returns the message, or null (missing permission etc.). The failure is logged once per channel. */
export async function safeSend(rt, channel, payload) {
  if (!channel || typeof channel.send !== "function") return null;
  try {
    return await channel.send({ allowedMentions: NO_PINGS, ...payload });
  } catch (err) {
    rt.warnOnce(`send:${channel.id}`, `[community] can't post in #${channel.name ?? channel.id}: ${err?.message ?? err} - the bot needs View Channel, Send Messages and Embed Links there`);
    return null;
  }
}

export async function safeReact(message, emoji) {
  try {
    await message.react(emoji);
    return true;
  } catch {
    return false;
  }
}

/** A member's display name, plain text. */
export function nameOf(member, user = member?.user) {
  return member?.displayName ?? user?.globalName ?? user?.username ?? "someone";
}

export function avatarOf(user) {
  try {
    return typeof user?.displayAvatarURL === "function" ? user.displayAvatarURL({ size: 256 }) : null;
  } catch {
    return null;
  }
}
