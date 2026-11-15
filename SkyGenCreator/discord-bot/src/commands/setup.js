// /setup - Manage Server: log channel, chat-bridge channel, live player list channel, linked role, ban sync. The staff and admin roles
// need the server owner or Administrator (they control /give and /console). Each change is checked (bot
// permissions, role order, @everyone, roles that would hand out too much power) and logged.

import { SlashCommandBuilder, InteractionContextType, PermissionFlagsBits, ChannelType, MessageFlags } from "discord.js";
import { ok, warn, error, info, editOf, field } from "../discord/embeds.js";
import { requireLevel, roleIdFor, envRoleId, isEveryoneRole, linkedRoleProblem } from "../discord/permissions.js";
import { SETTING, getId, getSetting, setSetting } from "../discord/settings.js";
import { statusOf } from "../discord/context.js";
import { syncLinkedRoles } from "../discord/roles.js";
import { ts } from "../discord/format.js";
import fs from "node:fs";
import { WELCOME_KEY, welcomeSettings, welcomeChannel, welcomePayload } from "../discord/welcome.js";
import { DEFAULT_CIRCLE, BG_PATH } from "../discord/welcome-card.js";
import { updatesChannelSub, updatesPostSub, setUpdatesChannel, postUpdatesNow, describeUpdates } from "../discord/updates-setup.js";
import { ticketsSubcommand, runTicketsSetup } from "../tickets/setup.js";
import { donationsChannelSub, donationsRefreshSub, setDonationsChannel, refreshDonations, donationsView } from "../donations/setup.js";
import { reactionRolesSub, setReactionRoles } from "../community/roles-setup.js";

const TEXT_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

export const data = new SlashCommandBuilder()
  .setName("setup")
  .setDescription("Owner: set up the bot's channels, roles and ban sync")
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((s) => s.setName("view").setDescription("Show the current setup and any problems the bot can see"))
  .addSubcommand((s) =>
    s.setName("log-channel").setDescription("Where staff actions, deliveries, links and bans are logged (make it staff-only)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true).addChannelTypes(...TEXT_CHANNELS)),
  )
  .addSubcommand((s) =>
    s.setName("chat-channel").setDescription("Channel linked to Minecraft chat (leave empty to turn the chat bridge off)")
      .addChannelOption((o) => o.setName("channel").setDescription("Chat bridge channel").addChannelTypes(...TEXT_CHANNELS)),
  )
  .addSubcommand((s) =>
    s.setName("playerlist-channel").setDescription("Channel with a live list of who's online in Minecraft (leave empty to turn it off)")
      .addChannelOption((o) => o.setName("channel").setDescription("Player list channel, e.g. #world-players").addChannelTypes(...TEXT_CHANNELS)),
  )
  .addSubcommand((s) =>
    s.setName("welcome-channel").setDescription("Where new members get their welcome card (empty = the channel named like #welcome)")
      .addChannelOption((o) => o.setName("channel").setDescription("Welcome channel").addChannelTypes(...TEXT_CHANNELS)),
  )
  .addSubcommand((s) =>
    s.setName("welcome").setDescription("Welcome card on/off, the avatar circle's position, or a private preview")
      .addBooleanOption((o) => o.setName("enabled").setDescription("Post a welcome card when someone joins"))
      .addIntegerOption((o) => o.setName("circle-x").setDescription(`Avatar circle centre x on the background (default ${DEFAULT_CIRCLE.x})`).setMinValue(0).setMaxValue(4000))
      .addIntegerOption((o) => o.setName("circle-y").setDescription(`Avatar circle centre y (default ${DEFAULT_CIRCLE.y})`).setMinValue(0).setMaxValue(4000))
      .addIntegerOption((o) => o.setName("circle-radius").setDescription(`Avatar circle radius inside the ring (default ${DEFAULT_CIRCLE.r})`).setMinValue(10).setMaxValue(1000))
      .addBooleanOption((o) => o.setName("preview").setDescription("Show me my own card now (only you see it)")),
  )
  .addSubcommand((s) =>
    s.setName("staff-role").setDescription("Owner/Administrator: role that can use /give, /mcban, /mckick, /delivery")
      .addRoleOption((o) => o.setName("role").setDescription("Staff role (empty = clear)")),
  )
  .addSubcommand((s) =>
    s.setName("admin-role").setDescription("Owner/Administrator: role that can also use /console")
      .addRoleOption((o) => o.setName("role").setDescription("Admin role (empty = clear)")),
  )
  .addSubcommand((s) =>
    s.setName("linked-role").setDescription("Role given to members who linked their Minecraft account (empty = none)")
      .addRoleOption((o) => o.setName("role").setDescription("Linked role (a plain role with no extra permissions)")),
  )
  .addSubcommand((s) =>
    s.setName("ban-sync").setDescription("Discord ban also bans the member's linked Minecraft account")
      .addBooleanOption((o) => o.setName("enabled").setDescription("On or off").setRequired(true)),
  )
  .addSubcommand(updatesChannelSub) // the update log (discord/updates-setup.js)
  .addSubcommand(updatesPostSub)
  .addSubcommand(ticketsSubcommand) // ticket panels in #report and #tickets (tickets/setup.js)
  .addSubcommand(donationsChannelSub) // the donation items posts (donations/setup.js)
  .addSubcommand(donationsRefreshSub)
  .addSubcommand(reactionRolesSub); // the bot's role panels in #reaction-roles (community/roles-setup.js)

async function botMember(guild) {
  if (!guild?.members) return null;
  return guild.members.me ?? (await guild.members.fetchMe());
}

function channelProblems(channel, me, { history = false, files = false } = {}) {
  const perms = me ? channel.permissionsFor?.(me) : null;
  if (!perms) return [];
  const need = [
    [PermissionFlagsBits.ViewChannel, "View Channel"],
    [PermissionFlagsBits.SendMessages, "Send Messages"],
    [PermissionFlagsBits.EmbedLinks, "Embed Links"],
    // the player list finds its own message again after a restart
    ...(history ? [[PermissionFlagsBits.ReadMessageHistory, "Read Message History"]] : []),
    // the welcome card is an image
    ...(files ? [[PermissionFlagsBits.AttachFiles, "Attach Files"]] : []),
  ];
  return need.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/** /setup welcome-channel. -> { embed, changed } */
async function setWelcomeChannel(interaction, ctx, me) {
  const channel = interaction.options.getChannel("channel");
  const cfg = getSetting(ctx.store, WELCOME_KEY, null) ?? {};
  if (!channel) {
    await setSetting(ctx.store, WELCOME_KEY, { ...cfg, channelId: null });
    const found = await welcomeChannel(ctx, interaction.guild, welcomeSettings(ctx.store));
    const where = found ? `the channel named like #welcome (now ${found})` : "a channel named like #welcome (none found yet - create one or pick a channel)";
    return { changed: true, embed: ok("Welcome channel: automatic", `New members get their welcome card in ${where}.`) };
  }
  const missing = channelProblems(channel, me, { files: true });
  if (missing.length) {
    return { changed: false, embed: error("Missing permissions", `The bot can't post welcome cards in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
  }
  await setSetting(ctx.store, WELCOME_KEY, { ...cfg, channelId: channel.id });
  const off = welcomeSettings(ctx.store).enabled ? "" : "\n\nThe welcome card is **off** - turn it on with `/setup welcome enabled:True`.";
  return { changed: true, embed: ok("Welcome channel set", `New members get a welcome card with their profile picture in ${channel}.${off}`) };
}

/** /setup welcome: on/off, circle position, preview. -> { embed, changed, files? } */
async function setWelcome(interaction, ctx) {
  const o = interaction.options;
  const cfg = getSetting(ctx.store, WELCOME_KEY, null) ?? {};
  const next = { ...cfg };
  const enabled = o.getBoolean("enabled");
  if (enabled !== null && enabled !== undefined) next.enabled = enabled;
  const circle = { ...(cfg.circle ?? {}) };
  for (const [opt, key] of [["circle-x", "x"], ["circle-y", "y"], ["circle-radius", "r"]]) {
    const v = o.getInteger(opt);
    if (Number.isInteger(v)) circle[key] = v;
  }
  if (Object.keys(circle).length) next.circle = circle;
  const changed = JSON.stringify(next) !== JSON.stringify(cfg);
  if (changed) await setSetting(ctx.store, WELCOME_KEY, next);
  const s = welcomeSettings(ctx.store);
  const ch = await welcomeChannel(ctx, interaction.guild, s);
  const fields = [
    field("Status", s.enabled ? "On" : "Off"),
    field("Channel", ch ? `${ch}` : "none found - use /setup welcome-channel"),
    field("Avatar circle", `x ${s.circle.x}, y ${s.circle.y}, radius ${s.circle.r}`),
    field("Background", fs.existsSync(BG_PATH) ? "your template (assets/welcome-bg.png)" : "the built-in PREMIUM SKYGEN banner (put a template at assets/welcome-bg.png)", false),
  ];
  if (!ctx.state.intents.members) fields.push(field("Heads up", "**Server Members Intent** is off, so Discord doesn't tell the bot when someone joins. Turn it on (Developer Portal, Bot tab) and restart.", false));
  const embed = (s.enabled ? ok : warn)(changed ? "Welcome card updated" : "Welcome card", "New members get a picture with their profile photo in the circle and a welcome line that mentions them.", fields);
  if (!o.getBoolean("preview")) return { changed, embed };
  const member = interaction.member?.user ? interaction.member : { ...interaction.member, id: interaction.user.id, user: interaction.user, displayName: interaction.member?.displayName, guild: interaction.guild };
  const { files, content } = await welcomePayload(ctx, member, s);
  if (!files.length) return { changed, embed: warn("Preview failed", "The card couldn't be drawn - check the bot's console.", fields) };
  return { changed, embed, files, content };
}

/** /setup playerlist-channel: the live "who's online" message (discord/playerlist.js) and its count channel. -> { embed, changed } */
async function setPlayerlist(interaction, ctx, me) {
  const channel = interaction.options.getChannel("channel");
  if (!channel) {
    await setSetting(ctx.store, SETTING.playerlistChannel, null);
    ctx.playerlist?.reset();
    return { changed: true, embed: ok("Player list off", "The bot stops updating the player list and its live count channel. You can delete its old message and that channel.") };
  }
  const missing = channelProblems(channel, me, { history: true });
  if (missing.length) {
    return { changed: false, embed: error("Missing permissions", `The bot can't keep a list in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
  }
  await setSetting(ctx.store, SETTING.playerlistChannel, channel.id);
  ctx.playerlist?.reset();
  const done = ctx.playerlist ? await ctx.playerlist.flush().catch(() => "failed") : "later";
  const text = `${channel} now shows who is online in Minecraft. The bot keeps **editing one message** there (it never posts new ones): it updates when players join or leave (at most every 5 seconds) and says "Server offline" when the server stops talking to the bot for 2 minutes.`;
  const count = ctx.playerlist?.counter?.describe() ?? null;
  const fields = count ? [field("Live count", count.text, false)] : [];
  if (done === "failed") {
    return { changed: true, embed: warn("Player list set - couldn't post yet", `${text}\n\nThe first message couldn't be posted - check the bot's permissions there. It tries again on every update.`, fields) };
  }
  return { changed: true, embed: (count?.problem ? warn : ok)("Player list set", text, fields) };
}

/** -> { fatal } when the role can't be used for `sub`, else { notes } (warnings shown with the result). */
export function roleProblems(role, guild, me, { sub, ctx }) {
  if (role.id === guild?.id || isEveryoneRole(ctx, role.id)) return { fatal: "That's @everyone - pick a real role." };
  if (role.managed) return { fatal: "That role belongs to a bot or integration and can't be used." };
  const notes = [];
  if (sub === "linked-role") {
    const bad = linkedRoleProblem(ctx, role);
    if (bad) return { fatal: bad };
    if (!me?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
      notes.push("The bot needs the **Manage Roles** permission to give this role. Fix that, then run `/setup linked-role` again.");
    }
    if (me?.roles?.highest && me.roles.highest.position <= role.position) {
      notes.push(`Drag the bot's role **above** ${role} in Server Settings > Roles, then run \`/setup linked-role\` again so already-linked members get it.`);
    }
  } else if (role.id === getId(ctx.store, SETTING.linkedRole)) {
    const which = sub === "admin-role" ? "admin" : "staff";
    return { fatal: `That's the linked role - every member who links would become ${which}. Pick a separate role.` };
  } else if (sub === "admin-role" && role.id === roleIdFor(ctx, "staff")) {
    notes.push("This is also the staff role, so **every staff member can use /console**. Use a separate Admin role if that's not what you want.");
  }
  return { notes };
}

function mention(kind, id) {
  if (!id) return "not set";
  return kind === "channel" ? `<#${id}>` : `<@&${id}>`;
}

/** Problems the bot can see from here: channel permissions, the linked role, ignored .env roles, intents. */
async function setupProblems(ctx, guild) {
  const out = [];
  const me = await botMember(guild).catch(() => null);
  const channels = [[SETTING.logChannel, "log channel", "log-channel"], [SETTING.chatChannel, "chat channel", "chat-channel"], [SETTING.playerlistChannel, "player list channel", "playerlist-channel"]];
  for (const [key, label, sub] of channels) {
    const id = getId(ctx.store, key);
    if (!id) continue;
    const ch = await ctx.audit.channelFor(key);
    if (!ch) {
      out.push(`The ${label} <#${id}> can't be opened - pick it again with \`/setup ${sub}\`.`);
      continue;
    }
    const missing = channelProblems(ch, me, { history: key === SETTING.playerlistChannel });
    if (missing.length) out.push(`The bot is missing **${missing.join(", ")}** in the ${label} <#${id}>.`);
  }
  const count = getId(ctx.store, SETTING.playerlistChannel) ? ctx.playerlist?.counter?.describe() : null;
  if (count?.problem) out.push(count.text);
  const linkedId = getId(ctx.store, SETTING.linkedRole);
  const linked = linkedId ? guild?.roles?.cache?.get(linkedId) : null;
  if (linkedId && guild?.roles?.cache && !linked) out.push(`The linked role <@&${linkedId}> doesn't exist any more - set it again with \`/setup linked-role\`.`);
  if (linked) {
    const check = roleProblems(linked, guild, me, { sub: "linked-role", ctx });
    if (check.fatal) out.push(`Linked role: ${check.fatal}`);
    else out.push(...check.notes);
  }
  for (const which of ["staff", "admin"]) {
    if (isEveryoneRole(ctx, envRoleId(ctx, which))) {
      out.push(`${which.toUpperCase()}_ROLE_ID in .env is the server ID (that's @everyone), so it is ignored. Put a real role's ID there or use \`/setup ${which}-role\`.`);
    }
  }
  if (getId(ctx.store, SETTING.chatChannel) && !ctx.state.intents.chatBridge) {
    out.push("Discord -> Minecraft chat is off: turn on **Message Content Intent** (Developer Portal, Bot tab) and restart the bot.");
  }
  if (!ctx.state.intents.members) out.push("**Server Members Intent** is off: turn it on (Developer Portal, Bot tab) and restart the bot.");
  return out;
}

async function welcomeView(ctx, guild) {
  const s = welcomeSettings(ctx.store);
  if (!s.enabled) return "Off";
  const ch = await welcomeChannel(ctx, guild, s).catch(() => null);
  return ch ? `On - ${ch}${s.channelId ? "" : " (found by name)"}` : "On, but no channel (use /setup welcome-channel)";
}

async function viewEmbed(ctx, guild) {
  const s = statusOf(ctx);
  const intents = ctx.state.intents;
  const staffEnv = !getId(ctx.store, SETTING.staffRole) && roleIdFor(ctx, "staff") ? " (from .env)" : "";
  const adminEnv = !getId(ctx.store, SETTING.adminRole) && roleIdFor(ctx, "admin") ? " (from .env)" : "";
  const problems = await setupProblems(ctx, guild);
  const listId = getId(ctx.store, SETTING.playerlistChannel);
  const count = listId ? ctx.playerlist?.counter?.state() : null;
  return (problems.length ? warn : info)("Bot setup", undefined, [
    field("Log channel", mention("channel", getId(ctx.store, SETTING.logChannel))),
    field("Chat bridge", mention("channel", getId(ctx.store, SETTING.chatChannel))),
    field("Player list", mention("channel", listId) + (count?.state === "ok" ? ` (live count <#${count.channelId}>)` : "")),
    field("Welcome card", await welcomeView(ctx, guild)),
    field("Staff role", mention("role", roleIdFor(ctx, "staff")) + staffEnv),
    field("Admin role", mention("role", roleIdFor(ctx, "admin")) + adminEnv),
    field("Linked role", mention("role", getId(ctx.store, SETTING.linkedRole))),
    field("Ban sync", getSetting(ctx.store, SETTING.banSync, false) ? "On (links younger than 24 h are left to staff)" : "Off"),
    field("Update log", await describeUpdates(ctx, guild).catch(() => "-"), false),
    field("Donation items", donationsView(ctx), false),
    field("Minecraft server", s.connected ? `Connected (last sync ${ts(s.lastSyncAt)})` : s.lastSyncAt ? `Not connected (last seen ${ts(s.lastSyncAt)})` : "Never connected"),
    field("Discord -> Minecraft chat", intents.chatBridge ? "Reading messages" : "Off (needs Message Content intent + restart)"),
    field("Members intent", intents.members ? "On" : "Off (turn on Server Members Intent in the Developer Portal)"),
    field("Problems", problems.length ? problems.map((p) => `- ${p}`).join("\n") : "None found", false),
  ]);
}

/** -> { embed, changed } */
async function setChannel(interaction, ctx, sub, me) {
  const channel = interaction.options.getChannel("channel");
  const key = sub === "log-channel" ? SETTING.logChannel : SETTING.chatChannel;
  if (!channel) {
    await setSetting(ctx.store, key, null);
    return { changed: true, embed: ok("Chat bridge off", "Minecraft chat is no longer relayed to Discord, and Discord messages are no longer sent to the game.") };
  }
  const missing = channelProblems(channel, me);
  if (missing.length) {
    return { changed: false, embed: error("Missing permissions", `The bot can't post in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
  }
  await setSetting(ctx.store, key, channel.id);
  if (sub === "log-channel") {
    return { changed: true, embed: ok("Log channel set", `Staff actions, deliveries, links and bans will be logged in ${channel}. Keep it staff-only: it shows console commands and player ids.`) };
  }
  const fields = [];
  if (!ctx.state.intents.chatBridge) {
    fields.push(field("One more step", "Minecraft -> Discord works now. **Restart the bot once** so it starts reading this channel (and make sure **Message Content Intent** is on in the Developer Portal, Bot tab).", false));
  }
  return { changed: true, embed: ok("Chat bridge set", `Minecraft chat is relayed to ${channel} and messages there go to the game.`, fields) };
}

/** -> { embed, changed } */
async function setRole(interaction, ctx, sub, me) {
  const role = interaction.options.getRole("role");
  const key = { "staff-role": SETTING.staffRole, "admin-role": SETTING.adminRole, "linked-role": SETTING.linkedRole }[sub];
  const label = { "staff-role": "Staff role", "admin-role": "Admin role", "linked-role": "Linked role" }[sub];
  if (!role) {
    await setSetting(ctx.store, key, null);
    const text = sub === "linked-role" ? "Linking no longer gives a role." : "Only Manage Server / Administrator (and the .env role, if any) count now.";
    return { changed: true, embed: ok(`${label} cleared`, text) };
  }
  const check = roleProblems(role, interaction.guild, me, { sub, ctx });
  if (check.fatal) return { changed: false, embed: error("Can't use that role", check.fatal) };
  await setSetting(ctx.store, key, role.id);
  const notes = check.notes.map((n) => field("Heads up", n, false));
  if (sub === "linked-role" && !check.notes.length) {
    const count = syncLinkedRoles(ctx, interaction.guild, role.id);
    if (count > 0) notes.push(field("Existing links", `Giving the role to ${count} already-linked member(s) in the background.`, false));
  }
  return { changed: true, embed: (check.notes.length ? warn : ok)(`${label} set`, `${label}: ${role}`, notes) };
}

function setBanSync(interaction, ctx) {
  const on = Boolean(interaction.options.getBoolean("enabled"));
  const text = on
    ? "When someone is banned on Discord, their linked Minecraft account is banned too (permanent). Links younger than 24 hours are not banned automatically (so nobody can be framed with a shared code) - staff get a log line instead. Unbanning on Discord does not unban in Minecraft - use /mcunban."
    : "Discord bans no longer ban the linked Minecraft account.";
  return setSetting(ctx.store, SETTING.banSync, on).then(() => ({ changed: true, embed: ok(`Ban sync ${on ? "on" : "off"}`, text) }));
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "manager"))) return;
  const sub = interaction.options.getSubcommand();
  if ((sub === "staff-role" || sub === "admin-role") && !(await requireLevel(interaction, ctx, "owner"))) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (sub === "view") {
    await interaction.editReply(editOf(await viewEmbed(ctx, interaction.guild)));
    return;
  }
  const me = await botMember(interaction.guild);
  let result;
  if (sub === "log-channel" || sub === "chat-channel") result = await setChannel(interaction, ctx, sub, me);
  else if (sub === "playerlist-channel") result = await setPlayerlist(interaction, ctx, me);
  else if (sub === "welcome-channel") result = await setWelcomeChannel(interaction, ctx, me);
  else if (sub === "welcome") result = await setWelcome(interaction, ctx);
  else if (sub === "staff-role" || sub === "admin-role" || sub === "linked-role") result = await setRole(interaction, ctx, sub, me);
  else if (sub === "ban-sync") result = await setBanSync(interaction, ctx);
  else if (sub === "updates-channel") result = await setUpdatesChannel(interaction, ctx, me);
  else if (sub === "updates-post") result = await postUpdatesNow(interaction, ctx);
  else if (sub === "tickets") result = await runTicketsSetup(interaction, ctx);
  else if (sub === "donations-channel") result = await setDonationsChannel(interaction, ctx, me);
  else if (sub === "donations-refresh") result = await refreshDonations(interaction, ctx);
  else if (sub === "reaction-roles") result = await setReactionRoles(interaction, ctx, me);
  else result = { changed: false, embed: error("Unknown option", "Run /setup view to see the options.") };

  await interaction.editReply(result.files ? { ...editOf(result.embed), content: result.content, files: result.files } : editOf(result.embed));
  if (!result.changed) return;
  void ctx.audit.send(info("Setup changed", `<@${interaction.user.id}> ran **/setup ${sub}**`, [field("Result", result.embed.data?.title ?? "-")]));
}
