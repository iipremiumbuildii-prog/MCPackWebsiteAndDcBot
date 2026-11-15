// Inside a ticket thread: Claim (a staff member takes it) and Close (asks once, then posts the transcript as a
// text file in the transcripts channel and locks + archives the thread). Both are staff only. Staff = the bot's
// staff/admin roles or Manage Server (see discord/permissions.js), Manage Threads, or one of the ticket staff roles.
// A ticket thread the state forgot (new data folder) is recognised by its name and owner, so its buttons still work.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, MessageType, PermissionFlagsBits } from "discord.js";
import { NO_MENTIONS } from "../discord/embeds.js";
import { isStaff, memberHasRole } from "../discord/permissions.js";
import { NEEDS, PREFIX, TICKET_TYPES, getState, getTicketConfig, missingPerms, mutateState, staffRoleIds, ticketChannel, typeFromThreadName } from "./config.js";
import { ticketButtons } from "./open.js";

export const CLOSE_YES_ID = `${PREFIX}closeyes`;
export const TRANSCRIPT_MAX = 1000; // messages kept in a transcript (the newest ones)

async function ephemeral(interaction, text, components = []) {
  const payload = { content: text, components, allowedMentions: NO_MENTIONS };
  try {
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
    else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  } catch {
    // the interaction expired
  }
}

export function isTicketStaff(t, interaction) {
  if (isStaff(interaction, t.ctx)) return true;
  try {
    const perms = interaction.memberPermissions ?? interaction.member?.permissions;
    if (perms && typeof perms.has === "function" && perms.has(PermissionFlagsBits.ManageThreads)) return true;
  } catch {
    // no permission data: fall through to the roles
  }
  return staffRoleIds(t.ctx, interaction.guild).some((id) => memberHasRole(interaction.member, id));
}

async function threadOf(t, interaction) {
  if (interaction.channel) return interaction.channel;
  try {
    return (await t.ctx.client?.channels?.fetch(interaction.channelId)) ?? null;
  } catch {
    return null;
  }
}

/** The open ticket for this thread -> { threadId, userId, type, n, at, claimedBy } | null. */
export function ticketOf(t, thread) {
  if (!thread?.id) return null;
  const state = getState(t.ctx.store);
  const hit = state.open[thread.id];
  if (hit) return { threadId: thread.id, ...hit };
  // Not in the state (lost data folder): a thread the bot made with a ticket name still counts while it's open -
  // unless the bot closed it itself (a thread it couldn't lock is only archived).
  const type = typeFromThreadName(thread.name);
  if (!type || thread.locked || state.closed[thread.id] || thread.ownerId !== t.ctx.client?.user?.id) return null;
  const n = Number(/-(\d+)$/.exec(thread.name)?.[1]) || 0;
  const entry = { userId: null, type, n, at: Number(thread.createdTimestamp) || t.now(), claimedBy: null };
  mutateState(t.ctx.store, (s) => {
    s.open[thread.id] = entry;
  });
  return { threadId: thread.id, ...entry };
}

const displayName = (interaction) => interaction.member?.displayName ?? interaction.member?.nick ?? interaction.user?.globalName ?? interaction.user?.username ?? "staff";

export async function onClaim(t, interaction) {
  const thread = await threadOf(t, interaction);
  const ticket = ticketOf(t, thread);
  if (!ticket) return ephemeral(interaction, "This ticket is already closed.");
  if (!isTicketStaff(t, interaction)) return ephemeral(interaction, "Only staff can claim tickets.");
  if (ticket.claimedBy) return ephemeral(interaction, `<@${ticket.claimedBy}> already claimed this ticket.`);
  const staffId = interaction.user.id;
  mutateState(t.ctx.store, (s) => {
    if (s.open[thread.id]) s.open[thread.id].claimedBy = staffId;
  });
  const first = interaction.message?.embeds?.[0];
  const embeds = first ? [EmbedBuilder.from(first).addFields({ name: "Claimed by", value: `<@${staffId}>`, inline: true })] : [];
  try {
    await interaction.update({ embeds, components: ticketButtons({ claimedName: displayName(interaction) }), allowedMentions: NO_MENTIONS });
  } catch {
    await ephemeral(interaction, "Claimed.");
  }
  const opener = ticket.userId ? ` <@${ticket.userId}>, they will help you here.` : "";
  await Promise.resolve(thread.send({ content: `🙋 <@${staffId}> claimed this ticket.${opener}`, allowedMentions: { users: ticket.userId ? [ticket.userId] : [] } })).catch(() => {});
  void t.audit(`🙋 <@${staffId}> claimed ticket #${ticket.n}: <#${thread.id}>`);
}

export async function onClose(t, interaction) {
  const thread = await threadOf(t, interaction);
  const ticket = ticketOf(t, thread);
  if (!ticket) return ephemeral(interaction, "This ticket is already closed.");
  if (!isTicketStaff(t, interaction)) return ephemeral(interaction, "Only staff can close tickets.");
  const yes = new ButtonBuilder().setCustomId(CLOSE_YES_ID).setLabel("Yes, close it").setEmoji("🔒").setStyle(ButtonStyle.Danger);
  return ephemeral(interaction, "Close this ticket? The thread gets locked and archived, and a transcript goes to the transcripts channel.", [new ActionRowBuilder().addComponents(yes)]);
}

const iso = (ms) => (Number(ms) > 0 ? `${new Date(Number(ms)).toISOString().replace("T", " ").slice(0, 19)} UTC` : "?");
const who = (u, member) => (u ? `${member?.displayName ?? u.globalName ?? u.username ?? "?"} (${u.username ?? "?"}, ${u.id})${u.bot ? " [bot]" : ""}` : "unknown");
const indent = (s) => String(s ?? "").replace(/\r?\n/g, "\n    ");

function embedLines(e) {
  const d = e?.data ?? e ?? {};
  const out = [];
  const head = [d.title, d.description].filter(Boolean).map(indent).join(" - ");
  if (head) out.push(`    [embed] ${head}`);
  for (const f of d.fields ?? []) out.push(`    - ${f.name}: ${indent(f.value)}`);
  return out;
}

const count = (c) => (typeof c?.size === "number" ? c.size : Array.isArray(c) ? c.length : 0);

/**
 * A member's message that came back with nothing in it. Discord blanks what members write (text, embeds, files)
 * for bots without the Message Content Intent - on reads too - so transcripts would be empty.
 */
export function textHidden(m) {
  if (!m?.author || m.author.bot || m.system) return false;
  return !String(m.content ?? "").trim() && !count(m.embeds) && !count(m.attachments) && !count(m.stickers) && !count(m.messageSnapshots) && !m.poll;
}

/** "added alex to the thread" for Discord's own thread messages (they have no text). */
function systemText(m) {
  const names = typeof m.mentions?.users?.values === "function" ? [...m.mentions.users.values()].map((u) => u.username ?? u.id) : [];
  if (m.type === MessageType.RecipientAdd) return `added ${names.join(", ") || "a member"} to the thread`;
  if (m.type === MessageType.RecipientRemove) return `removed ${names.join(", ") || "a member"} from the thread`;
  return "system message";
}

/** One transcript line (plus embed / file lines) per message. */
export function messageLines(m) {
  const text = textHidden(m) ? HIDDEN : m.system && !m.content ? `(${systemText(m)})` : indent(m.content);
  const lines = [`[${iso(m.createdTimestamp)}] ${who(m.author, m.member)}: ${text}`.trimEnd()];
  for (const e of m.embeds ?? []) lines.push(...embedLines(e));
  const files = typeof m.attachments?.values === "function" ? [...m.attachments.values()] : [];
  for (const a of files) lines.push(`    [file] ${a.name ?? "file"} ${a.url ?? ""}`.trimEnd());
  return lines;
}

const HIDDEN = "(text hidden by Discord - Message Content Intent is off)";
export const HIDDEN_NOTE = "Note: members' messages came back empty. Turn on Message Content Intent (Developer Portal > Bot) and restart the bot so transcripts show what members wrote.";

/** The transcript text: a header, then every message oldest first. */
export function transcriptText({ thread, ticket, closedBy, closedAt, messages, truncated = false }) {
  const t = TICKET_TYPES[ticket.type];
  const head = [
    ...(messages.some(textHidden) ? [HIDDEN_NOTE, ""] : []),
    `Ticket: ${thread.name} (#${ticket.n})`,
    `Type: ${t?.label ?? ticket.type}`,
    `Opened by: ${ticket.userId ?? "unknown"}`,
    `Opened: ${iso(ticket.at)}`,
    `Claimed by: ${ticket.claimedBy ?? "nobody"}`,
    `Closed by: ${who(closedBy)}`,
    `Closed: ${iso(closedAt)}`,
    `Messages: ${messages.length}${truncated ? ` (only the last ${TRANSCRIPT_MAX})` : ""}`,
    "",
  ];
  return [...head, ...messages.flatMap(messageLines), ""].join("\n");
}

const byIdAsc = (a, b) => {
  const x = BigInt(a.id);
  const y = BigInt(b.id);
  return x === y ? 0 : x < y ? -1 : 1;
};

/** Every message of the thread (newest TRANSCRIPT_MAX), oldest first. -> { messages, truncated } */
export async function collectMessages(thread, max = TRANSCRIPT_MAX) {
  const out = [];
  let before = null;
  let truncated = false;
  for (;;) {
    const got = await thread.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    const list = [...(typeof got?.values === "function" ? got.values() : got ?? [])];
    if (!list.length) break;
    out.push(...list);
    before = list.reduce((low, m) => (BigInt(m.id) < BigInt(low) ? m.id : low), list[0].id);
    if (list.length < 100) break;
    if (out.length >= max) {
      truncated = true;
      break;
    }
  }
  return { messages: out.sort(byIdAsc).slice(-max), truncated };
}

export const TRANSCRIPT_MAX_BYTES = 8 * 1024 * 1024; // Discord takes 10 MB per file from a bot in a normal server

/** The transcript as a file Discord will take: cut at TRANSCRIPT_MAX_BYTES (on a whole line) with a note. */
export function transcriptFile(text, max = TRANSCRIPT_MAX_BYTES) {
  const buf = Buffer.from(text, "utf8");
  if (buf.length <= max) return buf;
  const note = Buffer.from("\n[transcript cut here: too long for one Discord file - the rest is in the thread]\n", "utf8");
  const cut = buf.subarray(0, max - note.length);
  const end = cut.lastIndexOf(0x0a);
  return Buffer.concat([end > 0 ? cut.subarray(0, end) : cut, note]);
}

/** Posts the transcript file + a summary in the transcripts channel. -> { ok, channel?, count } */
async function postTranscript(t, guild, thread, ticket, closer) {
  const ch = await ticketChannel(guild, getTicketConfig(t.ctx.store), "transcripts");
  if (!ch || typeof ch.send !== "function") {
    t.warnOnce("no-transcripts", "[tickets] no transcripts channel - name one like #transcripts or pick it with /setup tickets transcripts-channel");
    return { ok: false, count: 0 };
  }
  if (missingPerms(ch, guild.members?.me, NEEDS.transcripts).length) await t.reportPerms(true);
  let collected = { messages: [], truncated: false };
  try {
    collected = await collectMessages(thread);
  } catch (err) {
    t.ctx.log.warn(`[tickets] couldn't read ${thread.name} for its transcript: ${err?.message ?? err}`);
  }
  if (collected.messages.some(textHidden)) t.warnOnce("transcript-hidden", `[tickets] the transcript of ${thread.name} is missing what members wrote: Discord hides message text from bots without the Message Content Intent - turn it on in the Developer Portal (Bot tab) and restart`);
  const closedAt = t.now();
  const file = transcriptFile(transcriptText({ thread, ticket, closedBy: closer, closedAt, ...collected }));
  const type = TICKET_TYPES[ticket.type];
  const summary = new EmbedBuilder()
    .setColor(0x80848e)
    .setTitle(`🧾 ${thread.name} closed`.slice(0, 256))
    .addFields(
      { name: "Type", value: type?.label ?? ticket.type, inline: true },
      { name: "Opened by", value: ticket.userId ? `<@${ticket.userId}>` : "unknown", inline: true },
      { name: "Claimed by", value: ticket.claimedBy ? `<@${ticket.claimedBy}>` : "nobody", inline: true },
      { name: "Closed by", value: `<@${closer.id}>`, inline: true },
      { name: "Opened", value: ticket.at ? `<t:${Math.floor(ticket.at / 1000)}:f>` : "?", inline: true },
      { name: "Messages", value: String(collected.messages.length), inline: true },
      { name: "Thread", value: `<#${thread.id}>`, inline: false },
    )
    .setTimestamp(new Date(closedAt));
  try {
    await ch.send({ embeds: [summary], files: [{ attachment: file, name: `${thread.name}.txt` }], allowedMentions: NO_MENTIONS });
    return { ok: true, channel: ch, count: collected.messages.length };
  } catch (err) {
    t.warnOnce(`transcript-send:${ch.id}`, `[tickets] can't post transcripts in #${ch.name ?? ch.id}: ${err?.message ?? err} - the bot needs Send Messages, Embed Links and Attach Files there (the owner grants them)`);
    return { ok: false, count: collected.messages.length };
  }
}

const PERMISSION_CODES = new Set([50001, 50013]); // Missing Access, Missing Permissions

async function lockAndArchive(t, thread, reason) {
  try {
    await thread.edit({ locked: true, archived: true, reason });
    return true;
  } catch (err) {
    const perms = PERMISSION_CODES.has(err?.code) || /missing (permissions|access)/i.test(String(err?.message));
    const why = perms ? " - the bot needs Manage Threads in the tickets channel" : "";
    t.ctx.log.warn(`[tickets] couldn't lock ${thread.name} (${err?.message ?? err})${why}; archiving only`);
    if (perms) await t.reportPerms(true);
    try {
      await thread.setArchived(true, reason);
    } catch {
      // nothing else we can do; the state already says closed
    }
    return false;
  }
}

/** "Yes, close it": transcript, then lock + archive. */
export async function onCloseYes(t, interaction) {
  const thread = await threadOf(t, interaction);
  const ticket = ticketOf(t, thread);
  if (!ticket) return ephemeral(interaction, "This ticket is already closed.");
  if (!isTicketStaff(t, interaction)) return ephemeral(interaction, "Only staff can close tickets.");
  if (t.closing.has(thread.id)) return ephemeral(interaction, "This ticket is already being closed.");
  t.closing.add(thread.id);
  try {
    try {
      await interaction.update({ content: "Closing the ticket...", components: [], allowedMentions: NO_MENTIONS });
    } catch {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    }
    const closer = interaction.user;
    const done = new EmbedBuilder().setColor(0x80848e).setTitle("🔒 Ticket closed").setDescription(`Closed by <@${closer.id}>. This thread is locked now - need more help? Open a new ticket from the panel.`);
    await Promise.resolve(thread.send({ embeds: [done], allowedMentions: NO_MENTIONS })).catch(() => {});
    const transcript = await postTranscript(t, interaction.guild, thread, ticket, closer);
    mutateState(t.ctx.store, (s) => {
      delete s.open[thread.id];
      s.closed[thread.id] = t.now();
    });
    const locked = await lockAndArchive(t, thread, `Ticket closed by ${closer.username ?? closer.id}`);
    void t.audit(`🔒 <@${closer.id}> closed ticket #${ticket.n} (${TICKET_TYPES[ticket.type]?.label ?? ticket.type})${transcript.ok ? ` - transcript in <#${transcript.channel.id}>` : ""}`);
    const notes = [transcript.ok ? `Transcript saved in <#${transcript.channel.id}>.` : "The transcript couldn't be saved (see the bot's console).", locked ? "" : "The thread couldn't be locked (the bot needs Manage Threads) - it was archived."];
    return ephemeral(interaction, ["Ticket closed.", ...notes].filter(Boolean).join(" "));
  } finally {
    t.closing.delete(thread.id);
  }
}
