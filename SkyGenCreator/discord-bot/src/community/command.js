// /community (staff): pick channels and roles for every community feature, manage the role panels, post the
// panels and manage Question of the Day. Default permission Manage Server (the owner can let the staff role
// see it in Server Settings > Integrations); the runtime check is "staff".

import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { TEXT_TYPES, VOICE_TYPES, cleanTimeZone, getConfig, updateConfig, writeSetting, KEYS } from "./config.js";
import { DEFAULT_PANELS, cleanEmoji, cleanPanels, createDefaultRoles, resolvePanels } from "./roles.js";
import { postRolePanels, postVerifyPanel } from "./panels.js";
import { addQuestion, loadQotd, removeQuestion } from "./qotd.js";
import { QOTD_QUESTIONS } from "./qotd-questions.js";
import { deferPrivate, esc, privateReply, roleProblem } from "./util.js";
import { viewFields, channelProblems, NEEDS } from "./view.js";

const PANEL_CHOICES = DEFAULT_PANELS.map((p) => ({ name: p.title.replace(/^\S+\s/, ""), value: p.id }));
const textCh = (o, name, desc) => o.setName(name).setDescription(desc).addChannelTypes(...TEXT_TYPES);
const enabled = (o) => o.setName("enabled").setDescription("false = turn this feature off; true with no channel = find the channel by name");

export const communityData = new SlashCommandBuilder()
  .setName("community")
  .setDescription("Staff: welcome, verify, role panels, live status, suggestions, counting, QOTD")
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((s) => s.setName("view").setDescription("Show the community setup"))
  .addSubcommandGroup((g) =>
    g.setName("setup").setDescription("Pick channels and roles for each feature")
      .addSubcommand((s) =>
        s.setName("verify").setDescription("Verify button: role, new-account check, alerts")
          .addRoleOption((o) => o.setName("role").setDescription("Role the Verify button gives (empty = found from channel permissions)"))
          .addBooleanOption((o) => o.setName("strict").setDescription("Brand-new accounts wait for a staff click instead of getting in"))
          .addIntegerOption((o) => o.setName("min_age_days").setDescription("Accounts younger than this alert staff (0 = off, default 3)").setMinValue(0).setMaxValue(60))
          .addChannelOption((o) => textCh(o, "alerts", "Where new-account alerts go (default: the bot log channel)"))
          .addBooleanOption((o) => o.setName("auto_role").setDescription("Forget the chosen role and find it from channel permissions again")),
      )
      .addSubcommand((s) =>
        s.setName("welcome").setDescription("Welcome and goodbye messages")
          .addChannelOption((o) => textCh(o, "channel", "Welcome channel"))
          .addStringOption((o) =>
            o.setName("mode").setDescription("When to greet").addChoices(
              { name: "When they verify (recommended)", value: "verify" },
              { name: "When they join", value: "join" },
              { name: "Automatic", value: "auto" },
            ),
          )
          .addBooleanOption((o) => o.setName("goodbye").setDescription("Post a goodbye when someone leaves"))
          .addBooleanOption(enabled),
      )
      .addSubcommand((s) =>
        s.setName("status").setDescription("Live server status, player list and the Online: N channel")
          .addChannelOption((o) => textCh(o, "channel", "Status board channel (#server-status)"))
          .addChannelOption((o) => textCh(o, "playerlist", "Player list channel (#realm-playerlist)"))
          .addChannelOption((o) => o.setName("stat_channel").setDescription("Voice channel renamed to 'Online: N'").addChannelTypes(...VOICE_TYPES))
          .addStringOption((o) => o.setName("join_info").setDescription("How to join, shown on the board (e.g. play.example.com:19132)").setMaxLength(100))
          .addBooleanOption(enabled),
      )
      .addSubcommand((s) =>
        s.setName("suggestions").setDescription("Suggestions channel for /suggest")
          .addChannelOption((o) => textCh(o, "channel", "Suggestions channel"))
          .addBooleanOption(enabled),
      )
      .addSubcommand((s) =>
        s.setName("counting").setDescription("Counting game channel")
          .addChannelOption((o) => textCh(o, "channel", "Counting channel"))
          .addBooleanOption((o) => o.setName("reset").setDescription("Reset the current count to 0 (the best score is kept)"))
          .addBooleanOption(enabled),
      )
      .addSubcommand((s) =>
        s.setName("qotd").setDescription("Question of the Day")
          .addChannelOption((o) => textCh(o, "channel", "QOTD channel"))
          .addIntegerOption((o) => o.setName("hour").setDescription("Hour to post (0-23) in the time zone below").setMinValue(0).setMaxValue(23))
          .addStringOption((o) => o.setName("timezone").setDescription("Time zone, e.g. America/New_York, Europe/London (default UTC)").setMaxLength(64))
          .addRoleOption((o) => o.setName("ping_role").setDescription("Role to ping with each question"))
          .addBooleanOption((o) => o.setName("no_ping").setDescription("Stop pinging a role"))
          .addBooleanOption(enabled),
      ),
  )
  .addSubcommandGroup((g) =>
    g.setName("roles").setDescription("Role panels (buttons and menus)")
      .addSubcommand((s) =>
        s.setName("add").setDescription("Add a role to a panel")
          .addStringOption((o) => o.setName("panel").setDescription("Which panel").setRequired(true).addChoices(...PANEL_CHOICES))
          .addRoleOption((o) => o.setName("role").setDescription("Role").setRequired(true))
          .addStringOption((o) => o.setName("label").setDescription("Button text (default: role name)").setMaxLength(80))
          .addStringOption((o) => o.setName("emoji").setDescription("Emoji (one emoji)").setMaxLength(64))
          .addStringOption((o) => o.setName("about").setDescription("Short description").setMaxLength(100)),
      )
      .addSubcommand((s) =>
        s.setName("remove").setDescription("Remove a role from the panels")
          .addRoleOption((o) => o.setName("role").setDescription("Role").setRequired(true)),
      )
      .addSubcommand((s) => s.setName("defaults").setDescription("Create the standard ping/platform/region roles that are missing and use them"))
      .addSubcommand((s) => s.setName("list").setDescription("Show the role panels")),
  )
  .addSubcommandGroup((g) =>
    g.setName("post").setDescription("Post or refresh a panel")
      .addSubcommand((s) => s.setName("verify").setDescription("Post the Verify panel").addChannelOption((o) => textCh(o, "channel", "Channel (default #verify)")))
      .addSubcommand((s) => s.setName("roles").setDescription("Post the role panels").addChannelOption((o) => textCh(o, "channel", "Channel (default #reaction-roles)"))),
  )
  .addSubcommandGroup((g) =>
    g.setName("qotd").setDescription("Question of the Day questions")
      .addSubcommand((s) => s.setName("add").setDescription("Add a question (yours go first)").addStringOption((o) => o.setName("question").setDescription("The question").setRequired(true).setMinLength(5).setMaxLength(300)))
      .addSubcommand((s) => s.setName("remove").setDescription("Remove one of your questions").addIntegerOption((o) => o.setName("number").setDescription("Number from /community qotd list").setRequired(true).setMinValue(1)))
      .addSubcommand((s) => s.setName("now").setDescription("Post a question right now"))
      .addSubcommand((s) => s.setName("list").setDescription("Show your questions")),
  );

function channelSetting(opts, key) {
  const ch = opts.getChannel(key);
  return ch ? ch.id : undefined;
}

/** enabled:false -> false (off); enabled:true without a channel -> null (find by name); channel -> its id. */
function channelPatch(opts, field, key = "channel") {
  const id = channelSetting(opts, key);
  const on = opts.getBoolean("enabled");
  if (id) return { [field]: id };
  if (on === false) return { [field]: false };
  if (on === true) return { [field]: null };
  return {};
}

async function setupFeature(rt, interaction, sub) {
  const o = interaction.options;
  const guild = interaction.guild;
  const notes = [];
  if (sub === "verify") {
    const patch = {};
    const role = o.getRole("role");
    if (role) {
      const problem = roleProblem(role, guild);
      if (problem) return { kind: "error", title: "Can't use that role", text: problem };
      patch.roleId = role.id;
    } else if (o.getBoolean("auto_role")) patch.roleId = null;
    if (o.getBoolean("strict") !== null) patch.strict = o.getBoolean("strict");
    if (o.getInteger("min_age_days") !== null) patch.minAgeDays = o.getInteger("min_age_days");
    const alerts = o.getChannel("alerts");
    if (alerts) {
      patch.alertChannelId = alerts.id;
      notes.push(...channelProblems(alerts, guild, NEEDS.text).map((n) => `Alerts channel: ${n}`));
    }
    await updateConfig(rt.store, "verify", patch);
  } else if (sub === "welcome") {
    const patch = channelPatch(o, "channelId");
    if (o.getString("mode")) patch.mode = o.getString("mode");
    if (o.getBoolean("goodbye") !== null) patch.goodbye = o.getBoolean("goodbye");
    await updateConfig(rt.store, "welcome", patch);
    if (o.getChannel("channel")) notes.push(...channelProblems(o.getChannel("channel"), guild, NEEDS.text));
  } else if (sub === "status") {
    const patch = channelPatch(o, "channelId");
    if (o.getBoolean("enabled") === false) Object.assign(patch, { playerlistChannelId: false, statChannelId: false });
    if (o.getBoolean("enabled") === true) Object.assign(patch, { playerlistChannelId: null, statChannelId: null });
    for (const [key, field, needs] of [["playerlist", "playerlistChannelId", NEEDS.board], ["stat_channel", "statChannelId", NEEDS.stat]]) {
      const ch = o.getChannel(key);
      if (ch) {
        patch[field] = ch.id;
        notes.push(...channelProblems(ch, guild, needs).map((n) => `${ch.name}: ${n}`));
      }
    }
    if (o.getChannel("channel")) notes.push(...channelProblems(o.getChannel("channel"), guild, NEEDS.board));
    if (o.getString("join_info") !== null) patch.joinInfo = String(o.getString("join_info")).trim().slice(0, 100);
    await updateConfig(rt.store, "status", patch);
    rt.status.reset();
    void rt.status.tick();
  } else if (sub === "suggestions") {
    await updateConfig(rt.store, "suggestions", channelPatch(o, "channelId"));
    if (o.getChannel("channel")) notes.push(...channelProblems(o.getChannel("channel"), guild, NEEDS.suggestions));
  } else if (sub === "counting") {
    await updateConfig(rt.store, "counting", channelPatch(o, "channelId"));
    if (o.getChannel("channel")) notes.push(...channelProblems(o.getChannel("channel"), guild, NEEDS.counting));
    if (o.getBoolean("reset")) {
      const cur = rt.store.settings.get(KEYS.counting, {}) ?? {};
      await writeSetting(rt.store, KEYS.counting, { ...cur, count: 0, lastUserId: null, lastMessageId: null });
      notes.push("The count was reset to 0 - the next number is 1.");
    }
    if (rt.intents && !rt.intents.messages) notes.push("The bot can't read messages yet: turn on **Message Content Intent** (Developer Portal > Bot) and restart the bot.");
  } else if (sub === "qotd") {
    const patch = channelPatch(o, "channelId");
    if (o.getInteger("hour") !== null) patch.hour = o.getInteger("hour");
    if (o.getString("timezone") !== null) {
      const tz = cleanTimeZone(o.getString("timezone"));
      if (!tz) return { kind: "error", title: "Unknown time zone", text: "Use a name like `America/New_York`, `Europe/London` or `Australia/Sydney`." };
      patch.timezone = tz;
    }
    const role = o.getRole("ping_role");
    if (role) {
      patch.roleId = role.id;
      if (!role.mentionable) notes.push(`${role} isn't mentionable: turn on "Allow anyone to @mention this role", or give the bot "Mention @everyone, @here, and All Roles".`);
    } else if (o.getBoolean("no_ping")) patch.roleId = null;
    if (o.getChannel("channel")) notes.push(...channelProblems(o.getChannel("channel"), guild, NEEDS.qotd));
    await updateConfig(rt.store, "qotd", patch);
  }
  return { kind: notes.length ? "warn" : "ok", title: `${sub[0].toUpperCase()}${sub.slice(1)} saved`, text: notes.join("\n") || "Done.", showView: true };
}

async function refreshPostedRoles(rt, guild) {
  const refs = rt.store.settings.get(KEYS.posted, {})?.roles ?? {};
  const first = Object.values(refs)[0];
  if (!first?.channelId) return null;
  const ch = guild.channels?.cache?.get(first.channelId);
  if (!ch) return null;
  try {
    return await postRolePanels(rt, guild, ch);
  } catch (err) {
    rt.log.warn(`[community] couldn't refresh the role panels: ${err?.message ?? err}`);
    return null;
  }
}

async function rolesCommand(rt, interaction, sub) {
  const guild = interaction.guild;
  const cfg = getConfig(rt.store);
  let panels = cfg.panels?.length ? cleanPanels(cfg.panels) : resolvePanels(DEFAULT_PANELS, guild).panels;
  if (sub === "list") {
    const lines = panels.map((p) => `**${p.title}** (${p.mode})\n${p.roles.map((r) => `${r.emoji ?? "•"} <@&${r.roleId}> - ${esc(r.label, 80)}`).join("\n") || "_no roles_"}`);
    return { kind: "info", title: "Role panels", text: lines.join("\n\n") || "No panels yet. Try /community roles defaults." };
  }
  if (sub === "defaults") {
    let created = [];
    try {
      created = await createDefaultRoles(guild);
    } catch (err) {
      return { kind: "error", title: "Couldn't create roles", text: `Discord said: ${esc(err?.message ?? err, 200)}. The bot needs **Manage Roles**.` };
    }
    const fresh = resolvePanels(DEFAULT_PANELS, guild).panels;
    for (const p of fresh) {
      const old = panels.find((x) => x.id === p.id);
      if (old) p.roles = [...old.roles, ...p.roles.filter((r) => !old.roles.some((x) => x.roleId === r.roleId))].slice(0, 24);
    }
    panels = [...fresh, ...panels.filter((x) => !fresh.some((p) => p.id === x.id))];
  } else if (sub === "add") {
    const role = interaction.options.getRole("role");
    const problem = roleProblem(role, guild) ?? (rt.protectedRoleIds(guild).has(role.id) ? "That's a staff, linked or verify role - it can't be self-assigned." : null);
    if (problem) return { kind: "error", title: "Can't use that role", text: problem };
    const panelId = interaction.options.getString("panel");
    let panel = panels.find((p) => p.id === panelId);
    if (!panel) {
      const meta = DEFAULT_PANELS.find((p) => p.id === panelId);
      panel = { id: meta.id, mode: meta.mode, title: meta.title, description: meta.description, roles: [] };
      panels.push(panel);
    }
    for (const p of panels) p.roles = p.roles.filter((r) => r.roleId !== role.id);
    if (panel.roles.length >= 24) return { kind: "error", title: "Panel full", text: "A panel holds at most 24 roles." };
    const emojiText = interaction.options.getString("emoji");
    const emoji = cleanEmoji(emojiText);
    if (emojiText && !emoji) return { kind: "error", title: "Bad emoji", text: "Use one emoji, like 🎮 or a server emoji." };
    panel.roles.push({ roleId: role.id, name: role.name, label: interaction.options.getString("label") ?? role.name, emoji, about: interaction.options.getString("about") ?? "" });
  } else if (sub === "remove") {
    const role = interaction.options.getRole("role");
    for (const p of panels) p.roles = p.roles.filter((r) => r.roleId !== role.id);
  }
  await updateConfig(rt.store, "panels", cleanPanels(panels));
  const refreshed = await refreshPostedRoles(rt, guild);
  const tail = refreshed?.ok ? `The panels in <#${refreshed.channel.id}> were updated.` : "Run **/community post roles** to post the panels.";
  return { kind: "ok", title: "Role panels saved", text: tail };
}

async function postCommand(rt, interaction, sub) {
  const guild = interaction.guild;
  const ch = interaction.options.getChannel("channel");
  let res;
  try {
    res = sub === "verify" ? await postVerifyPanel(rt, guild, ch) : await postRolePanels(rt, guild, ch);
  } catch (err) {
    return { kind: "error", title: "Not posted", text: `Discord said: ${esc(err?.message ?? err, 200)}. The bot needs View Channel, Send Messages and Embed Links in that channel.` };
  }
  if (!res.ok) return { kind: "error", title: "Not posted", text: res.problem };
  const what = sub === "verify" ? `Verify panel (gives ${res.role})` : `${res.posted} new / ${res.edited} updated role panel(s)`;
  const extra = res.problem ? `\n\nHeads up: ${res.problem}` : "";
  return { kind: res.problem ? "warn" : "ok", title: "Panel posted", text: `${what} in <#${res.channel.id}>.${extra}` };
}

async function qotdCommand(rt, interaction, sub) {
  if (sub === "add") {
    const res = await addQuestion(rt.store, interaction.options.getString("question"), interaction.user.id);
    if (!res.ok) return { kind: "error", title: "Not added", text: { full: "You already have 200 questions.", duplicate: "That question is already on the list.", too_short: "That's too short." }[res.reason] };
    return { kind: "ok", title: `Question #${res.id} added`, text: "Your questions are asked before the built-in ones." };
  }
  if (sub === "remove") {
    const ok = await removeQuestion(rt.store, interaction.options.getInteger("number"));
    return ok ? { kind: "ok", title: "Removed", text: "Question removed." } : { kind: "error", title: "Not found", text: "No question with that number." };
  }
  if (sub === "now") {
    const res = await rt.qotd.post({ force: true });
    if (!res.ok) return { kind: "error", title: "Not posted", text: res.reason === "no_channel" ? "No QOTD channel - set one with /community setup qotd." : `Couldn't post (${res.reason}).` };
    return { kind: "ok", title: `QOTD #${res.number} posted`, text: esc(res.question, 300) };
  }
  const st = loadQotd(rt.store);
  const used = new Set(st.used);
  const lines = st.custom.map((c) => `**${c.id}.** ${esc(c.text, 150)}${used.has(`c${c.id}`) ? " _(asked)_" : ""}`);
  return { kind: "info", title: "Your QOTD questions", text: `${lines.join("\n") || "_none yet - add some with /community qotd add_"}\n\nPlus ${QOTD_QUESTIONS.length} built-in questions. Posted so far: ${st.number}.` };
}

export async function runCommunity(rt, interaction) {
  if (!rt.isStaff(interaction)) {
    await privateReply(interaction, "error", "Staff only", "Only staff can change the community setup.");
    return;
  }
  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand();
  await deferPrivate(interaction);
  if (!group && sub === "view") {
    await privateReply(interaction, "info", "Community setup", "Channels marked *(found by name)* are picked automatically.", await viewFields(rt, interaction.guild));
    return;
  }
  let res;
  if (group === "setup") res = await setupFeature(rt, interaction, sub);
  else if (group === "roles") res = await rolesCommand(rt, interaction, sub);
  else if (group === "post") res = await postCommand(rt, interaction, sub);
  else if (group === "qotd") res = await qotdCommand(rt, interaction, sub);
  else res = { kind: "error", title: "Unknown option", text: "Try /community view." };
  const fields = res.showView ? await viewFields(rt, interaction.guild, group === "setup" ? sub : null) : [];
  await privateReply(interaction, res.kind, res.title, res.text, fields);
  rt.log.info(`[community] ${interaction.user?.id} ran /community ${group ? `${group} ` : ""}${sub}: ${res.title}`);
}
