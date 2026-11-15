// /suggest -> an embed in #suggestions with ✅/❌ votes and a discussion thread.
// /suggestion approve|deny (staff) -> recolours the embed, shows the votes and the reason, and tells the
// author in the thread. Records (number -> message) are kept in store.settings (last 300).

import { EmbedBuilder, InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { KEYS, channelById, getConfig, readSetting, resolveChannel, writeSetting } from "./config.js";
import { COLOR, NO_PINGS, avatarOf, clip, deferPrivate, embed, esc, messageById, nameOf, privateReply, safeReact } from "./util.js";

export const SUGGEST_COOLDOWN_MS = 2 * 60_000;
const KEEP = 300;
const STATUS_FIELD = "Status";

function loadState(store) {
  const s = readSetting(store, KEYS.suggestions, null);
  return { next: Number(s?.next) > 0 ? Number(s.next) : 1, items: Array.isArray(s?.items) ? s.items : [] };
}

async function saveState(store, state) {
  await writeSetting(store, KEYS.suggestions, { next: state.next, items: state.items.slice(-KEEP) });
}

export const suggestData = new SlashCommandBuilder()
  .setName("suggest")
  .setDescription("Suggest something for the server or the Minecraft server")
  .setContexts(InteractionContextType.Guild)
  .addStringOption((o) => o.setName("idea").setDescription("Your idea - be specific!").setRequired(true).setMinLength(10).setMaxLength(1000));

export const suggestionData = new SlashCommandBuilder()
  .setName("suggestion")
  .setDescription("Staff: approve or deny a suggestion")
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
  .addSubcommand((s) =>
    s.setName("approve").setDescription("Approve a suggestion")
      .addIntegerOption((o) => o.setName("number").setDescription("Suggestion number (#)").setRequired(true).setMinValue(1))
      .addStringOption((o) => o.setName("reason").setDescription("Why (shown publicly)").setMaxLength(500)),
  )
  .addSubcommand((s) =>
    s.setName("deny").setDescription("Deny a suggestion")
      .addIntegerOption((o) => o.setName("number").setDescription("Suggestion number (#)").setRequired(true).setMinValue(1))
      .addStringOption((o) => o.setName("reason").setDescription("Why (shown publicly)").setMaxLength(500)),
  );

export function suggestionEmbed({ n, text, member, user }) {
  const e = embed("brand", {
    title: `💡 Suggestion #${n}`,
    description: clip(String(text).trim(), 2000),
    fields: [[STATUS_FIELD, "🗳️ Open - vote with ✅ or ❌ below!"]],
    footer: "Discuss it in the thread • staff review the top ideas",
  });
  e.setAuthor({ name: clip(nameOf(member, user), 100), iconURL: avatarOf(user) ?? undefined });
  return e;
}

export async function runSuggest(rt, interaction) {
  const text = String(interaction.options.getString("idea") ?? "").trim();
  if (text.length < 10) {
    await privateReply(interaction, "error", "Too short", "Describe your idea in at least 10 characters.");
    return;
  }
  const key = `suggest:${interaction.user.id}`;
  const wait = rt.waitLeft(key, SUGGEST_COOLDOWN_MS);
  if (wait > 0) {
    await privateReply(interaction, "muted", "One at a time", `You can suggest again in ${Math.ceil(wait / 1000)} seconds.`);
    return;
  }
  const guild = interaction.guild;
  const cfg = getConfig(rt.store);
  const channel = await resolveChannel(guild, cfg.suggestions.channelId, "suggestions");
  if (!channel) {
    await privateReply(interaction, "error", "Suggestions are off", "There's no suggestions channel yet. Staff can set one with /community setup suggestions.");
    return;
  }
  await deferPrivate(interaction);
  // Reserve the number before any await so two suggestions at once never share one.
  const reserved = loadState(rt.store);
  const n = reserved.next;
  reserved.next = n + 1;
  await saveState(rt.store, reserved);
  const msg = await channel.send({ embeds: [suggestionEmbed({ n, text, member: interaction.member, user: interaction.user })], allowedMentions: NO_PINGS }).catch((err) => {
    rt.log.warn(`[community] can't post a suggestion: ${err?.message ?? err}`);
    return null;
  });
  if (!msg) {
    await privateReply(interaction, "error", "Couldn't post it", "The bot can't post in the suggestions channel. Staff have been told.");
    await rt.alertStaff(embed("error", { title: "Suggestions are broken", description: `The bot can't post in <#${channel.id}> (needs View Channel, Send Messages, Embed Links).` }));
    return;
  }
  rt.mark(key);
  await safeReact(msg, "✅");
  await safeReact(msg, "❌");
  let threadId = null;
  try {
    const thread = await msg.startThread({ name: clip(`#${n} ${text.replace(/\s+/g, " ")}`, 90), autoArchiveDuration: 10080, reason: "Suggestion discussion" });
    threadId = thread?.id ?? null;
  } catch (err) {
    rt.warnOnce(`thread:${channel.id}`, `[community] can't create suggestion threads in #${channel.name}: ${err?.message ?? err} - the bot needs Create Public Threads`);
  }
  const state = loadState(rt.store);
  state.items.push({ n, channelId: channel.id, messageId: msg.id, threadId, authorId: interaction.user.id, status: "open", at: rt.now() });
  await saveState(rt.store, state);
  const url = msg.url ? ` [Jump to it](${msg.url})` : "";
  await privateReply(interaction, "ok", `Suggestion #${n} posted! 💡`, `Thanks for helping make the server better.${url}\nMembers can vote and discuss it in the thread.`);
}

function votes(msg) {
  const count = (emoji) => {
    const r = msg?.reactions?.cache?.get(emoji);
    return r ? Math.max(0, Number(r.count || 0) - (r.me ? 1 : 0)) : 0;
  };
  return { yes: count("✅"), no: count("❌") };
}

export async function runSuggestion(rt, interaction) {
  if (!rt.isStaff(interaction)) {
    await privateReply(interaction, "error", "Staff only", "Only staff can approve or deny suggestions.");
    return;
  }
  const approve = interaction.options.getSubcommand() === "approve";
  const n = Number(interaction.options.getInteger("number"));
  const reason = String(interaction.options.getString("reason") ?? "").trim();
  const state = loadState(rt.store);
  const rec = state.items.find((r) => r.n === n);
  if (!rec) {
    await privateReply(interaction, "error", "Not found", `There's no suggestion #${n} (only the last ${KEEP} are kept).`);
    return;
  }
  await deferPrivate(interaction);
  const guild = interaction.guild;
  const channel = await channelById(guild, rec.channelId);
  const msg = await messageById(channel, rec.messageId);
  if (!msg) {
    await privateReply(interaction, "error", "Message gone", `Suggestion #${n}'s message was deleted.`);
    return;
  }
  const v = votes(msg);
  const old = msg.embeds?.[0];
  const e = old ? EmbedBuilder.from(old) : new EmbedBuilder().setTitle(`💡 Suggestion #${n}`);
  const fields = (e.data.fields ?? []).filter((f) => ![STATUS_FIELD, "Reason", "Votes"].includes(f.name));
  fields.push(
    { name: STATUS_FIELD, value: `${approve ? "✅ Approved" : "❌ Denied"} by <@${interaction.user.id}>`, inline: false },
    { name: "Votes", value: `✅ ${v.yes} • ❌ ${v.no}`, inline: true },
  );
  if (reason) fields.push({ name: "Reason", value: clip(reason, 1024), inline: false });
  e.setFields(fields).setColor(approve ? COLOR.ok : COLOR.error);
  try {
    await msg.edit({ embeds: [e], allowedMentions: NO_PINGS });
  } catch (err) {
    await privateReply(interaction, "error", "Couldn't edit it", `Discord said: ${esc(err?.message ?? err, 200)}`);
    return;
  }
  const fresh = loadState(rt.store); // re-read: other suggestions may have been saved while we waited
  const saved = fresh.items.find((r) => r.n === n);
  if (saved) {
    saved.status = approve ? "approved" : "denied";
    saved.by = interaction.user.id;
    await saveState(rt.store, fresh);
  }
  const thread = rec.threadId ? await channelById(guild, rec.threadId) : null;
  if (thread?.send) {
    const text = `<@${rec.authorId}> your suggestion was **${approve ? "approved ✅" : "denied ❌"}**${reason ? `: ${esc(reason, 500)}` : "."}${approve ? " Thanks for the idea!" : " Thanks for sharing - keep the ideas coming!"}`;
    await thread.send({ content: text, allowedMentions: { users: [rec.authorId] } }).catch(() => {});
  }
  await privateReply(interaction, approve ? "ok" : "muted", `Suggestion #${n} ${approve ? "approved" : "denied"}`, `Votes: ✅ ${v.yes} • ❌ ${v.no}`);
}
