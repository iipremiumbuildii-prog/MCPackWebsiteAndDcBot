// Opening a ticket: a panel button shows a short form (Discord modal); sending it makes a PRIVATE thread under
// the tickets channel ("report-alex-12"), adds the member and mentions the staff roles - in a private thread a
// mention is what adds people, so no channel permissions are changed. One open ticket per member per type
// (pressing again links the open one), a cooldown between tickets and an overall limit against floods.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, TextInputBuilder, ThreadAutoArchiveDuration, escapeMarkdown } from "discord.js";
import { NO_MENTIONS } from "../discord/embeds.js";
import { NEEDS, PREFIX, TICKET_TYPES, getState, getTicketConfig, missingPerms, mutateState, staffRoleIds, threadName, ticketChannel } from "./config.js";

export const FORM_ID = `${PREFIX}form`; // sgtk:form:<type>
export const CLAIM_ID = `${PREFIX}claim`;
export const CLOSE_ID = `${PREFIX}close`;
export const OPEN_COOLDOWN_MS = 60_000; // one new ticket per member per minute
export const MAX_OPEN_PER_USER = 3;
export const FLOOD_WINDOW_MS = 10 * 60_000;
export const FLOOD_MAX = 15; // tickets per 10 minutes for the whole server
const MAX_EXTRA_ADDS = 25; // members added by hand when a staff role can't be mentioned

/** The form for one ticket type. */
export function ticketModal(type) {
  const t = TICKET_TYPES[type];
  const modal = new ModalBuilder().setCustomId(`${FORM_ID}:${type}`).setTitle(`${t.emoji} ${t.label}`.slice(0, 45));
  modal.addLabelComponents(
    t.questions.map((q) => {
      const input = new TextInputBuilder().setCustomId(q.id).setStyle(q.style).setRequired(q.required).setMaxLength(q.max);
      if (q.placeholder) input.setPlaceholder(q.placeholder.slice(0, 100));
      return new LabelBuilder().setLabel(q.label.slice(0, 45)).setTextInputComponent(input);
    }),
  );
  return modal;
}

/** Claim / Close buttons under the ticket's first message. */
export function ticketButtons({ claimedName = null } = {}) {
  const claim = new ButtonBuilder().setCustomId(CLAIM_ID).setEmoji("🙋").setStyle(ButtonStyle.Success);
  if (claimedName) claim.setLabel(`Claimed by ${claimedName}`.slice(0, 80)).setDisabled(true);
  else claim.setLabel("Claim");
  const close = new ButtonBuilder().setCustomId(CLOSE_ID).setLabel("Close").setEmoji("🔒").setStyle(ButtonStyle.Danger);
  return [new ActionRowBuilder().addComponents(claim, close)];
}

/** Form text for an embed field: markdown escaped, never over Discord's 1024 (escaping can make it longer). */
function answerText(v) {
  const s = escapeMarkdown(String(v ?? "").trim().slice(0, 1000));
  return s.length > 1024 ? `${s.slice(0, 1020).replace(/\\+$/, "")}...` : s;
}

function readAnswers(interaction, type) {
  const out = [];
  for (const q of TICKET_TYPES[type].questions) {
    let v = "";
    try {
      v = interaction.fields?.getTextInputValue(q.id) ?? "";
    } catch {
      v = ""; // optional question left out
    }
    out.push({ label: q.label, value: answerText(v) });
  }
  return out;
}

export function ticketEmbed(type, user, n, answers) {
  const t = TICKET_TYPES[type];
  const e = new EmbedBuilder()
    .setColor(0xf5a623)
    .setTitle(`${t.emoji} ${t.label} - ticket #${n}`)
    .setDescription(`Thanks <@${user.id}>! Staff will be with you soon. Add screenshots or anything else here while you wait.\n\n**Staff:** press **Claim** to take this ticket and **Close** when it's done.`)
    .addFields(answers.map((a) => ({ name: a.label, value: a.value || "-", inline: false })))
    .setFooter({ text: "Only you and staff can see this thread." })
    .setTimestamp(new Date());
  return e;
}

/** One saved ticket's thread -> { thread } (open) | { closed: true } (deleted or locked) | { unsure: true }. */
async function threadState(guild, threadId, lookup) {
  const cached = guild.channels?.cache?.get(threadId);
  if (cached) return cached.locked ? { closed: true } : { thread: cached };
  if (!lookup) return { unsure: true };
  let gone = false;
  const thread = await Promise.resolve(guild.channels?.fetch?.(threadId)).catch((err) => {
    gone = err?.code === 10003 || /unknown channel/i.test(String(err?.message)); // a network hiccup is not "deleted"
    return null;
  });
  if (thread) return thread.locked ? { closed: true } : { thread };
  return gone ? { closed: true } : { unsure: true };
}

/**
 * The member's open tickets (of `type`, or all), dropping ones whose thread was deleted or locked. lookup:false =
 * cache only (the panel button must answer within 3 seconds; the form checks again with Discord), and a thread
 * that isn't cached is left out. With lookup, one Discord can't tell us about still counts. -> [{ threadId, thread }]
 */
export async function openTicketsOf(t, guild, userId, { type = null, lookup = true } = {}) {
  const mine = Object.entries(getState(t.ctx.store).open).filter(([, x]) => x.userId === userId && (!type || x.type === type));
  const out = [];
  for (const [threadId] of mine) {
    const st = await threadState(guild, threadId, lookup);
    if (st.closed) {
      mutateState(t.ctx.store, (s) => {
        delete s.open[threadId];
      });
    } else if (st.thread || lookup) out.push({ threadId, thread: st.thread ?? null });
  }
  return out;
}

/** The member's open ticket of this type. -> { threadId, thread } | null */
export async function existingTicket(t, guild, userId, type, { lookup = true } = {}) {
  return (await openTicketsOf(t, guild, userId, { type, lookup }))[0] ?? null;
}

/** An idle (archived) ticket is woken up after the member got their answer, so the link shows it in their list. */
const wake = (thread) => (thread?.archived ? Promise.resolve(thread.setArchived?.(false)).catch(() => {}) : undefined);

/** Why the tickets channel can't take tickets now (for the member), or null. Logs the missing permissions. */
async function channelProblem(t, guild, cfg) {
  const ch = await ticketChannel(guild, cfg, "tickets");
  if (!ch) {
    t.warnOnce("no-tickets-channel", "[tickets] no tickets channel - name one like #tickets or pick it with /setup tickets tickets-channel");
    return { problem: "Tickets aren't set up yet. Staff have been told." };
  }
  if (ch.type !== ChannelType.GuildText) {
    t.warnOnce("tickets-type", `[tickets] #${ch.name} can't hold private threads (it must be a normal text channel) - pick another with /setup tickets`);
    return { problem: "Tickets aren't set up right. Staff have been told." };
  }
  const missing = missingPerms(ch, guild.members?.me, NEEDS.threads);
  if (missing.length) {
    void t.reportPerms();
    return { problem: "Tickets can't be opened right now (the bot is missing a permission). Staff have been told." };
  }
  return { channel: ch };
}

/** Tells the owner once when members can't write in their own tickets (Send Messages in Threads denied in #tickets). */
function checkMembersCanWrite(t, channel, member) {
  try {
    const p = member && typeof channel.permissionsFor === "function" ? channel.permissionsFor(member) : null;
    if (!p || typeof p.has !== "function" || p.has(PermissionFlagsBits.SendMessagesInThreads)) return;
    t.warnOnce(`member-threads:${channel.id}`, `[tickets] members can't write in their own tickets: "Send Messages in Threads" is denied for them in #${channel.name} - allow it there for the members' role (the owner changes it; the bot never does)`);
  } catch {
    // no permission data
  }
}

function cooldownLeft(t, userId) {
  const at = t.recent.get(userId);
  return at === undefined ? 0 : Math.max(0, at + OPEN_COOLDOWN_MS - t.now());
}

async function ephemeral(interaction, text, components = []) {
  const payload = { content: text, components, allowedMentions: NO_MENTIONS };
  try {
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
    else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  } catch {
    // the interaction expired
  }
}

/** Panel button: show the form, or say why not. */
export async function onOpenButton(t, interaction, type) {
  const cfg = getTicketConfig(t.ctx.store);
  if (!TICKET_TYPES[type]) return ephemeral(interaction, "This button isn't used any more.");
  if (!cfg.enabled) return ephemeral(interaction, "Tickets are closed right now. Please try again later.");
  const guild = interaction.guild;
  // Cache only: the form must be the FIRST answer, within 3 seconds (the form checks again with Discord).
  const have = await existingTicket(t, guild, interaction.user.id, type, { lookup: false });
  if (have) {
    await ephemeral(interaction, `You already have an open ${TICKET_TYPES[type].label} ticket: <#${have.threadId}>`);
    return wake(have.thread);
  }
  const wait = cooldownLeft(t, interaction.user.id);
  if (wait > 0) return ephemeral(interaction, `You just opened a ticket. Please wait ${Math.ceil(wait / 1000)} seconds before opening another.`);
  const { channel, problem } = await channelProblem(t, guild, cfg);
  if (problem) return ephemeral(interaction, problem);
  if (!canSee(channel, interaction.member)) {
    return ephemeral(interaction, `You can't see <#${channel.id}> yet, so your ticket wouldn't show up for you. Verify first, or ask a staff member.`);
  }
  checkMembersCanWrite(t, channel, interaction.member);
  await interaction.showModal(ticketModal(type));
}

/** False only when Discord says the member can't view the channel (unknown = true). */
function canSee(channel, member) {
  try {
    const p = member && typeof channel.permissionsFor === "function" ? channel.permissionsFor(member) : null;
    return !p || typeof p.has !== "function" || p.has(PermissionFlagsBits.ViewChannel);
  } catch {
    return true;
  }
}

/** Members of `roleIds` the bot can't ping (not mentionable, and no Mention @everyone): added by hand instead. */
async function membersToAdd(t, guild, channel, roleIds) {
  const me = guild.members?.me;
  let canPingAll = false;
  try {
    const p = me && typeof channel.permissionsFor === "function" ? channel.permissionsFor(me) : me?.permissions; // threads use the channel's
    canPingAll = Boolean(p?.has?.(PermissionFlagsBits.MentionEveryone));
  } catch {
    canPingAll = false;
  }
  if (canPingAll) return [];
  const quiet = roleIds.map((id) => guild.roles?.cache?.get(id)).filter((r) => r && !r.mentionable);
  if (!quiet.length) return [];
  t.warnOnce("role-mentions", `[tickets] the bot can't ping ${quiet.map((r) => `@${r.name}`).join(", ")} (not mentionable and the bot has no "Mention @everyone, @here and All Roles"), so their members are added to tickets one by one instead`);
  await t.fetchMembers(guild);
  const ids = new Set();
  for (const r of quiet) for (const m of r.members?.values?.() ?? []) if (!m.user?.bot) ids.add(m.id);
  return [...ids].slice(0, MAX_EXTRA_ADDS);
}

/** Form sent: make the private thread. */
export async function onForm(t, interaction, type) {
  if (!TICKET_TYPES[type]) return ephemeral(interaction, "This form isn't used any more.");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const cfg = getTicketConfig(t.ctx.store);
  if (!cfg.enabled) return ephemeral(interaction, "Tickets are closed right now. Please try again later.");
  const user = interaction.user;
  const guild = interaction.guild;
  const lock = `${user.id}:${type}`;
  if (t.opening.has(lock)) return ephemeral(interaction, "Your ticket is already being made - one moment.");
  t.opening.add(lock);
  try {
    const have = await existingTicket(t, guild, user.id, type);
    if (have) {
      await ephemeral(interaction, `You already have an open ${TICKET_TYPES[type].label} ticket: <#${have.threadId}>`);
      return wake(have.thread);
    }
    const mine = (await openTicketsOf(t, guild, user.id)).length; // checked with Discord: hand-deleted threads don't count
    if (mine >= MAX_OPEN_PER_USER) return ephemeral(interaction, `You have ${mine} open tickets. Please wait until staff close one.`);
    const { channel, problem } = await channelProblem(t, guild, cfg);
    if (problem) return ephemeral(interaction, problem);

    // Cooldown and flood limit: checked and taken in one go (no await in between), so two forms sent at the same
    // time (two devices) can't both pass. Given back when the ticket couldn't be made.
    const wait = cooldownLeft(t, user.id);
    if (wait > 0) return ephemeral(interaction, `You just opened a ticket. Please wait ${Math.ceil(wait / 1000)} seconds before opening another.`);
    t.flood = t.flood.filter((at) => t.now() - at < FLOOD_WINDOW_MS);
    if (t.flood.length >= FLOOD_MAX) {
      t.warnOnce("flood", `[tickets] ${FLOOD_MAX} tickets in ${FLOOD_WINDOW_MS / 60_000} minutes - new tickets are paused for a few minutes`);
      return ephemeral(interaction, "Lots of tickets are being opened right now. Please try again in a few minutes.");
    }
    const undo = take(t, user.id);

    const answers = readAnswers(interaction, type);
    const n = mutateState(t.ctx.store, (s) => ++s.n);
    let thread;
    try {
      thread = await channel.threads.create({
        name: threadName(type, user, n),
        type: ChannelType.PrivateThread,
        invitable: false,
        autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
        reason: `${TICKET_TYPES[type].label} ticket for ${user.username ?? user.id}`,
      });
    } catch (err) {
      undo();
      t.ctx.log.warn(`[tickets] couldn't make a ticket thread in #${channel.name}: ${err?.message ?? err} - the bot needs Create Private Threads there`);
      void t.reportPerms(true);
      return ephemeral(interaction, "The ticket couldn't be opened (a bot permission is missing). Staff have been told.");
    }
    mutateState(t.ctx.store, (s) => {
      s.open[thread.id] = { userId: user.id, type, n, at: t.now(), claimedBy: null };
    });

    const roles = staffRoleIds(t.ctx, guild, cfg);
    if (!roles.length) t.warnOnce("no-staff", "[tickets] no staff roles found for tickets (named like Tickets Support / Tickets Admin or with 🛠 in the name) - pick them with /setup tickets staff-roles");
    const pings = [`<@${user.id}>`, ...roles.map((id) => `<@&${id}>`)].join(" ");
    try {
      await thread.send({
        content: pings.slice(0, 2000),
        embeds: [ticketEmbed(type, user, n, answers)],
        components: ticketButtons(),
        allowedMentions: { users: [user.id], roles },
      });
    } catch (err) {
      // Without its first message a ticket has no Claim / Close buttons: lock it away (nothing is in it yet, the
      // member wasn't added) and let the member try again.
      undo();
      t.ctx.log.warn(`[tickets] couldn't post in ${thread.name}: ${err?.message ?? err} - the bot needs Send Messages in Threads and Embed Links in #${channel.name}`);
      void t.reportPerms(true);
      mutateState(t.ctx.store, (s) => {
        delete s.open[thread.id];
        s.closed[thread.id] = t.now();
      });
      await Promise.resolve(thread.edit?.({ locked: true, archived: true, reason: "ticket message could not be posted" })).catch(() => {});
      return ephemeral(interaction, "The ticket couldn't be opened (the bot couldn't post in it). Staff have been told - please try again in a minute.");
    }
    await thread.members.add(user.id).catch((err) => t.ctx.log.warn(`[tickets] couldn't add ${user.id} to ${thread.name}: ${err?.message ?? err}`));
    void t.audit(`🎫 <@${user.id}> opened **${TICKET_TYPES[type].label}** ticket #${n}: <#${thread.id}>`);
    await ephemeral(interaction, `Your ticket is open: <#${thread.id}> - staff will reply there.`);

    // Staff in roles the bot can't ping are added one by one AFTER the member has their answer (this can be slow).
    const extra = await membersToAdd(t, guild, channel, roles);
    for (const id of extra) await thread.members.add(id).catch(() => {});
    return undefined;
  } finally {
    t.opening.delete(lock);
  }
}

/** Counts a new ticket for the member's cooldown and the flood limit now. -> undo() for when it couldn't be made. */
function take(t, userId) {
  const stamp = t.now();
  const before = t.recent.get(userId);
  t.recent.set(userId, stamp);
  t.flood.push(stamp);
  if (t.recent.size > 1000) for (const [id, at] of t.recent) if (stamp - at >= OPEN_COOLDOWN_MS) t.recent.delete(id);
  return () => {
    if (before === undefined) t.recent.delete(userId);
    else t.recent.set(userId, before);
    const k = t.flood.lastIndexOf(stamp);
    if (k >= 0) t.flood.splice(k, 1);
  };
}
