// /setup updates-channel and /setup updates-post: where the update log (discord/updates.js) is posted, which
// role it pings, and posting / refreshing it right now. commands/setup.js adds the two subcommands and calls
// these; /setup view shows describeUpdates().

import { ChannelType, PermissionFlagsBits } from "discord.js";
import { ok, warn, error, field } from "./embeds.js";
import { getSetting, setSetting } from "./settings.js";
import { KINDS } from "./changelog.js";
import { UPDATES_KEY, UPDATES_POSTED_KEY, CHANNEL_NAMES, updatesSettings, updatesChannel, pingRole, pingProblem, publishUpdates } from "./updates.js";

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const KIND_CHOICES = [{ name: "Discord bot updates", value: "discord" }, { name: "Game updates", value: "game" }];
const LABEL = { discord: "Discord updates", game: "Game updates" };
const NEEDS = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.SendMessages, "Send Messages"],
  [PermissionFlagsBits.EmbedLinks, "Embed Links"],
  [PermissionFlagsBits.ReadMessageHistory, "Read Message History"], // finds its own posts again after a restart
];

export const updatesChannelSub = (s) =>
  s.setName("updates-channel").setDescription("Where the update log goes (Discord bot or game updates) and who it pings")
    .addStringOption((o) => o.setName("kind").setDescription("Which updates").setRequired(true).addChoices(...KIND_CHOICES))
    .addChannelOption((o) => o.setName("channel").setDescription("Channel (default: the one named like #discord-updates / #game-updates)").addChannelTypes(...TEXT_CHANNELS))
    .addBooleanOption((o) => o.setName("ping").setDescription("Ping the update ping role when a new update is posted (default on)"))
    .addRoleOption((o) => o.setName("ping-role").setDescription("Role to ping (default: the one named like Discord / Realm Update Ping)"))
    .addBooleanOption((o) => o.setName("enabled").setDescription("Post these updates at all (default on)"));

export const updatesPostSub = (s) =>
  s.setName("updates-post").setDescription("Post new update log entries now, and re-post (or refresh) the latest one")
    .addStringOption((o) => o.setName("kind").setDescription("Which updates (default: both)").addChoices(...KIND_CHOICES));

function missingPerms(channel, me) {
  const perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : null;
  if (!perms) return [];
  return NEEDS.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/** One line for one kind: channel, ping, last version posted (+ a second line with a problem). */
async function describeKind(ctx, guild, kind) {
  const cfg = updatesSettings(ctx.store)[kind];
  if (!cfg.enabled) return "off";
  const { channel, auto } = await updatesChannel(ctx, guild, kind, cfg).catch(() => ({ channel: null, auto: !cfg.channelId }));
  const where = channel ? `<#${channel.id}>${auto ? " (found by name)" : ""}` : cfg.channelId ? `<#${cfg.channelId}> can't be opened` : `no channel named like #${CHANNEL_NAMES[kind][0]}`;
  const role = cfg.ping ? pingRole(guild, kind, cfg) : null;
  const ping = !cfg.ping ? "no ping" : role ? `pings <@&${role.id}>` : "no ping role found";
  const last = (getSetting(ctx.store, UPDATES_POSTED_KEY, null) ?? {})[kind]?.upTo;
  const notes = [];
  const missing = channel ? missingPerms(channel, guild?.members?.me) : [];
  if (missing.length) notes.push(`the bot is missing **${missing.join(", ")}** there`);
  const why = role && channel ? pingProblem(guild, channel, role) : null;
  if (why) notes.push(why);
  return [where, ping, last ? `last posted v${last}` : "nothing posted yet"].join(" • ") + notes.map((n) => `\n⚠️ ${n}`).join("");
}

/** For /setup view: both kinds, one line each. */
export async function describeUpdates(ctx, guild) {
  const out = [];
  for (const kind of KINDS) out.push(`${LABEL[kind]}: ${await describeKind(ctx, guild, kind)}`);
  return out.join("\n");
}

/** /setup updates-channel: only the options given change. -> { embed, changed } */
export async function setUpdatesChannel(interaction, ctx, me) {
  const o = interaction.options;
  const kind = o.getString("kind") === "game" ? "game" : "discord";
  const guild = interaction.guild;
  const all = getSetting(ctx.store, UPDATES_KEY, null) ?? {};
  const before = all[kind] && typeof all[kind] === "object" ? all[kind] : {};
  const next = { ...before };
  const channel = o.getChannel("channel");
  if (channel) {
    const missing = missingPerms(channel, me);
    if (missing.length) {
      return { changed: false, embed: error("Missing permissions", `The bot can't post updates in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
    }
    next.channelId = channel.id;
  }
  const role = o.getRole("ping-role");
  if (role) {
    if (role.id === guild?.id || role.id === ctx.config.guildId) return { changed: false, embed: error("Can't use that role", "That's @everyone - the update log never pings everyone. Pick the update ping role.") };
    if (role.managed) return { changed: false, embed: error("Can't use that role", "That role belongs to a bot or integration. Pick the update ping role.") };
    next.roleId = role.id;
  }
  for (const key of ["ping", "enabled"]) {
    const v = o.getBoolean(key);
    if (v === true || v === false) next[key] = v;
  }
  const changed = JSON.stringify(next) !== JSON.stringify(before);
  if (changed) await setSetting(ctx.store, UPDATES_KEY, { ...all, [kind]: next });
  const now = await describeKind(ctx, guild, kind);
  const fields = [field("Now", now, false)];
  if (channel && channel.id !== before.channelId) {
    fields.push(field("Next", `New updates are posted there automatically. Run \`/setup updates-post kind:${kind}\` to post the latest one there now.`, false));
  }
  const title = changed ? `${LABEL[kind]} updated` : LABEL[kind];
  const text = "When the bot starts it posts every new entry of its update log (content/changelog.json) - Discord bot changes and game changes go to their own channels.";
  return { changed, embed: (now.includes("⚠️") ? warn : ok)(title, text, fields) };
}

function statusText(r) {
  const where = r?.channel ? `<#${r.channel.id}>` : "the channel";
  const v = (r?.versions ?? []).map((x) => `v${x}`).join(", ");
  switch (r?.status) {
    case "posted": return `posted ${v} in ${where}`;
    case "refreshed": return `${v} is already in ${where} - refreshed it with the current text`;
    case "reposted": return `posted ${v} again in ${where}`;
    case "up-to-date": return `up to date in ${where}`;
    case "off": return "off (turn it on with `/setup updates-channel enabled:True`)";
    case "empty": return "nothing in the changelog for these yet";
    case "no-channel": return r.set ? "the channel picked with `/setup updates-channel` can't be opened - pick it again" : "no channel found - pick one with `/setup updates-channel`";
    case "partial": return `posted ${v} in ${where}, then posting failed - check the bot's permissions there and run this again to post the rest`;
    default: return r?.detail ? `failed: ${r.detail}` : `couldn't post in ${where} - the bot needs View Channel, Send Messages, Embed Links and Read Message History there`;
  }
}

/** /setup updates-post: new entries first; when there are none, the latest is re-posted (or edited in place). */
export async function postUpdatesNow(interaction, ctx) {
  const pick = interaction.options.getString("kind");
  const kinds = KINDS.includes(pick) ? [pick] : [...KINDS];
  const report = await publishUpdates(ctx, { kinds, repost: true });
  const done = kinds.filter((k) => ["posted", "refreshed", "reposted"].includes(report[k]?.status));
  const bad = kinds.some((k) => ["failed", "partial", "no-channel"].includes(report[k]?.status ?? "failed"));
  const problems = report.problems ?? [];
  const fields = problems.length ? [field("changelog.json", problems.slice(0, 5).join("\n"), false)] : [];
  const text = kinds.map((k) => `**${LABEL[k]}:** ${statusText(report[k])}`).join("\n");
  return { changed: done.length > 0, embed: (bad || problems.length ? warn : ok)(done.length ? "Update log posted" : "Update log", text, fields) };
}
