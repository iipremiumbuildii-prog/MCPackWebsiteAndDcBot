// /setup reaction-roles: where the bot's role panels go, which panels show, on/off, and a refresh. The panels are
// kept up to date by rolesync.js (at start, after role changes, every 15 minutes); this saves the choice, runs
// one sync right away and shows the result (new roles, roles left off and why).

import { ChannelType, PermissionFlagsBits } from "discord.js";
import { ok, warn, error, field } from "../discord/embeds.js";
import { DEFAULT_PANELS } from "./roles.js";
import { normalizeName, resolveChannel } from "./config.js";
import { allPanels, createRolePanels, rolePanelSettings, saveRolePanelSettings } from "./rolesync.js";

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const PANEL_CHOICES = DEFAULT_PANELS.map((p) => ({ name: p.title.replace(/^\S+\s/, ""), value: p.id }));
const NEEDS = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.SendMessages, "Send Messages"],
  [PermissionFlagsBits.EmbedLinks, "Embed Links"],
  [PermissionFlagsBits.ReadMessageHistory, "Read Message History"], // finds its own panels again after a restart
];

/** The subcommand for commands/setup.js: .addSubcommand(reactionRolesSub) */
export function reactionRolesSub(s) {
  return s
    .setName("reaction-roles")
    .setDescription("Role panels (pings, platform, region, playstyle, name colour): channel, show/hide, refresh")
    .addChannelOption((o) => o.setName("channel").setDescription("Where the panels go (default: the channel named like #reaction-roles)").addChannelTypes(...TEXT_CHANNELS))
    .addStringOption((o) => o.setName("panel").setDescription("A panel to show or hide (use with show)").addChoices(...PANEL_CHOICES))
    .addBooleanOption((o) => o.setName("show").setDescription("True = show that panel, False = hide it (the bot removes its message)"))
    .addBooleanOption((o) => o.setName("enabled").setDescription("False = stop posting and updating the panels, True = on again"));
}

function missingPerms(channel, me) {
  let perms = null;
  try {
    perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : null;
  } catch {
    perms = null;
  }
  if (!perms || typeof perms.has !== "function") return [];
  return NEEDS.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/**
 * Showing a panel again lets the bot remake that panel's roles that were deleted or renamed: it forgets the ids of
 * its deleted bot-made roles and every role it found by name (found again on the next sync). -> { made, seen }
 */
function forgetGone(s, panelId, store, guild) {
  const panel = allPanels(store).find((p) => p.id === panelId);
  const keys = new Set((panel?.roles ?? []).map((r) => normalizeName(r.name)));
  const exists = (id) => Boolean(guild?.roles?.cache?.get?.(id));
  return {
    made: Object.fromEntries(Object.entries(s.made).filter(([k, id]) => !keys.has(k) || exists(id))),
    seen: Object.fromEntries(Object.entries(s.seen).filter(([k]) => !keys.has(k))),
  };
}

async function channelText(guild, s, res) {
  if (s.channelId === false) return "Off - turn on with `enabled:True`";
  if (res?.channel) return `<#${res.channel.id}>${s.channelId ? "" : " (found by name)"}`;
  const ch = await resolveChannel(guild, s.channelId, "roles").catch(() => null);
  if (ch) return `<#${ch.id}>${s.channelId ? "" : " (found by name)"}`;
  return s.channelId ? `<#${s.channelId}> - can't be opened, pick it again` : "No #reaction-roles channel found - pick one with `channel:`";
}

function panelLines(store, s, res) {
  return allPanels(store)
    .map((p) => {
      if (s.hidden.includes(p.id)) return `${p.title} - hidden`;
      const shown = res?.panels?.find((x) => x.id === p.id);
      return `${p.title} - ${shown ? `${shown.roles} role${shown.roles === 1 ? "" : "s"}` : "no usable roles yet"}`;
    })
    .join("\n");
}

const list = (names, max = 900) => {
  const text = names.join(", ");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};

/** /setup reaction-roles. -> { changed, embed } (commands/setup.js shows it and logs the change). */
export async function setReactionRoles(interaction, ctx, me) {
  const o = interaction.options;
  const channel = o.getChannel("channel");
  const panelId = o.getString("panel");
  const show = o.getBoolean("show");
  const enabled = o.getBoolean("enabled");
  const hasShow = show === true || show === false;
  if (Boolean(panelId) !== hasShow) {
    return { changed: false, embed: error("Pick a panel and show", "Use **panel** and **show** together, e.g. `/setup reaction-roles panel:Name Colour show:False`.") };
  }
  const before = rolePanelSettings(ctx.store);
  const patch = {};
  if (enabled === false) {
    if (before.channelId !== false) patch.channelId = false;
  } else if (channel) {
    const missing = missingPerms(channel, me);
    if (missing.length) {
      return { changed: false, embed: error("Missing permissions", `The bot can't keep the role panels in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
    }
    if (channel.id !== before.channelId) patch.channelId = channel.id;
  } else if (enabled === true && before.channelId === false) patch.channelId = null;
  if (panelId) {
    const hidden = new Set(before.hidden);
    if (show) hidden.delete(panelId);
    else hidden.add(panelId);
    if ([...hidden].sort().join() !== [...before.hidden].sort().join()) patch.hidden = [...hidden];
    if (show) Object.assign(patch, forgetGone(before, panelId, ctx.store, interaction.guild));
  }
  const changed = Boolean(patch.channelId !== undefined || patch.hidden);
  if (Object.keys(patch).length) await saveRolePanelSettings(ctx.store, patch);
  const s = rolePanelSettings(ctx.store);
  const panels = ctx.rolePanels ?? createRolePanels(ctx);
  const res = s.channelId === false ? null : await panels.sync({ force: true });

  const fields = [field("Channel", await channelText(interaction.guild, s, res), false), field("Panels", panelLines(ctx.store, s, res), false)];
  if (res?.channel) {
    const parts = [`${res.posted} posted`, `${res.edited} updated`, `${res.unchanged} unchanged`];
    if (res.removed) parts.push(`${res.removed} removed`);
    if (res.failed) parts.push(`${res.failed} failed (see the bot's console)`);
    fields.push(field("Messages", parts.join(", "), false));
  }
  if (res?.created?.length) fields.push(field(`New roles (${res.created.length}, no permissions)`, list(res.created), false));
  if (res?.rolesProblem === "manage_roles") fields.push(field("Heads up", "The bot needs the **Manage Roles** permission to make the missing roles and to hand roles out.", false));
  else if (res?.rolesProblem) fields.push(field("Heads up", `A role couldn't be made: ${res.rolesProblem}`, false));
  if (res?.blocked?.length) {
    const below = res.blocked.filter((b) => b.problem.startsWith("Drag the bot's role"));
    const lines = [];
    if (below.length) lines.push(`Drag the bot's role **above** ${list(below.map((b) => `<@&${b.roleId}>`), 700)} in Server Settings > Roles.`);
    for (const b of res.blocked.filter((x) => !below.includes(x)).slice(0, 8)) lines.push(`<@&${b.roleId}>: ${b.problem}`);
    fields.push(field("Left off the panels until fixed", lines.join("\n"), false));
  }
  if (res?.gone?.length) fields.push(field("Deleted or renamed roles", `${list(res.gone)} - deleted or renamed on the server, so they're left off and not made again. Show that panel again (\`show:True\`) to make them again.`, false));
  if (res?.colourBlockers?.length) {
    const roles = list(res.colourBlockers.map((r) => `<@&${r.id}>`), 600);
    fields.push(field("Name colours", `A name shows the colour of its highest coloured role, so ${roles} win over the 🎨 name colours for members who have them. To let the picked colour show, drag the name-colour roles above the ones most members have (keep the bot's role above them).`, false));
  }
  if (res && !res.channel && res.reason === "no_guild") fields.push(field("Heads up", "The bot isn't connected to the server right now - the panels update when it is.", false));

  const trouble = !res ? false : !res.ok || res.blocked?.length || res.gone?.length;
  const title = changed ? "Role panels updated" : "Role panels";
  const text =
    s.channelId === false
      ? "The bot doesn't post or update the role panels. Buttons already posted keep working."
      : "The bot keeps one message per panel there and edits it when roles change (it never posts a second copy). Members click to get or remove roles. Other bots' posts in that channel are left alone.";
  return { changed, embed: (trouble ? warn : ok)(title, text, fields) };
}
