// One embed style for every reply and log line: a coloured bar, a short title, a description and optional
// fields. All text is clipped to Discord's limits so a long player name or console output never breaks a reply.

import { EmbedBuilder, MessageFlags } from "discord.js";
import { clip } from "./format.js";

export const COLORS = {
  ok: 0x3ba55c,
  info: 0x5865f2,
  warn: 0xf0b232,
  error: 0xed4245,
  muted: 0x80848e,
};

const LIMIT = { title: 256, description: 4096, name: 256, value: 1024, fields: 25, footer: 2048 };
export const FOOTER = "SkyGen Discord Link";
export const NO_MENTIONS = Object.freeze({ parse: [] });

export function field(name, value, inline = true) {
  const v = value === undefined || value === null || value === "" ? "-" : String(value);
  return { name: clip(name, LIMIT.name), value: clip(v, LIMIT.value), inline };
}

/** kind: ok | info | warn | error | muted. fields: array of field() results or [name, value, inline?]. */
export function makeEmbed(kind, title, description, fields = []) {
  const e = new EmbedBuilder().setColor(COLORS[kind] ?? COLORS.info);
  if (title) e.setTitle(clip(title, LIMIT.title));
  if (description) e.setDescription(clip(description, LIMIT.description));
  const list = (fields ?? [])
    .filter(Boolean)
    .map((f) => (Array.isArray(f) ? field(f[0], f[1], f[2] ?? true) : field(f.name, f.value, f.inline ?? true)))
    .slice(0, LIMIT.fields);
  if (list.length) e.addFields(list);
  e.setFooter({ text: FOOTER });
  e.setTimestamp(new Date());
  return e;
}

export const ok = (title, description, fields) => makeEmbed("ok", title, description, fields);
export const info = (title, description, fields) => makeEmbed("info", title, description, fields);
export const warn = (title, description, fields) => makeEmbed("warn", title, description, fields);
export const error = (title, description, fields) => makeEmbed("error", title, description, fields);
export const muted = (title, description, fields) => makeEmbed("muted", title, description, fields);

/** Payload for interaction.reply / followUp. Private (ephemeral) unless { ephemeral: false }. */
export function replyOf(embed, { ephemeral = true } = {}) {
  const payload = { embeds: [embed], allowedMentions: NO_MENTIONS };
  if (ephemeral) payload.flags = MessageFlags.Ephemeral;
  return payload;
}

/** Payload for interaction.editReply (flags can't change on edit). */
export function editOf(embed) {
  return { embeds: [embed], allowedMentions: NO_MENTIONS };
}

/** Wraps console output or detail text in a code block, clipped to a field value. */
export function codeBlock(text, max = LIMIT.value - 8) {
  const s = String(text ?? "").replace(/```/g, "'''");
  return `\`\`\`\n${clip(s, max) || " "}\n\`\`\``;
}
