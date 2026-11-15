// Turns the checked catalog into the messages the bot keeps in the donation items channel: one how-to-buy post
// (steps, what is never sold, the price list of every posted item, link buttons to the ticket and report
// channels) and one post per item. Every post carries a footer marker ("PREMIUM SKYGEN • Donation items • ref
// donator-2") so the bot knows its own posts again after a restart even without saved ids, and a signature so
// an unchanged post is never edited.

import crypto from "node:crypto";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { findChannelByName, isId, normalizeName } from "../community/config.js";
import { forbiddenRolePerms } from "../discord/permissions.js";
import { clip } from "../discord/format.js";
import { findTicketChannel, getTicketConfig, staffRoleIds } from "../tickets/config.js";
import { HEADER_KEY, MC_COLORS, isStaffTitle } from "./catalog.js";

export const MARKER = "Donation items";
const MARKER_RE = /• Donation items(?: • ref ([a-z0-9][a-z0-9-]{0,31}))?$/;
/** The how-to-buy post's rule line: what a purchase gives is on each item; crate keys and in-game money never. */
export const SOLD_LINE =
  "**🧾 Each item below lists exactly what you get.** Crate keys, loot boxes and in-game money are never sold - you earn those by playing.";
export const DISCLAIMER = "*Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.*";
const NO_PINGS = Object.freeze({ parse: [] });
export const EMBED_MAX = 6000; // Discord: all the text of one embed (title, description, fields, footer) or it refuses the post
const DESCRIPTION_MAX = 4096;

/** The post's key ("header" or an item id) from the bot's footer marker, else null (not one of ours). */
export function markerKey(message) {
  const e = message?.embeds?.[0];
  const footer = e?.footer?.text ?? e?.data?.footer?.text ?? "";
  const m = MARKER_RE.exec(String(footer));
  return m ? (m[1] ?? HEADER_KEY) : null;
}

/** The ticket channel the ticket panel is in: the one chosen with /setup tickets (if cached), else found by name. */
function ticketLink(guild, cfg, job) {
  if (!guild) return null;
  const id = cfg?.[`${job}ChannelId`];
  return isId(id) ? (guild.channels?.cache?.get?.(id) ?? null) : findTicketChannel(guild, job);
}

/** The channels the how-to-buy text links to (null = not found). ctx: the ticket settings (/setup tickets). */
export function storeChannels(guild, ctx = null) {
  const cfg = ctx?.store ? getTicketConfig(ctx.store) : null;
  return {
    tickets: ticketLink(guild, cfg, "tickets"),
    report: ticketLink(guild, cfg, "report"),
    bots: guild ? findChannelByName(guild, "bots") : null, // community CHANNEL_NAMES.bots: bot-commands, commands
  };
}

/** "{tickets}" -> <#id> (or "#tickets" when that channel isn't there). */
function fillChannels(text, channels) {
  return text.replace(/\{(tickets|report|bots)\}/g, (_, k) => (channels[k] ? `<#${channels[k].id}>` : `#${k === "bots" ? "bot-commands" : k}`));
}

function findRole(guild, name) {
  const want = normalizeName(name);
  const cache = guild?.roles?.cache;
  if (!want || !cache || typeof cache.values !== "function") return null;
  return [...cache.values()].find((r) => normalizeName(r.name) === want) ?? null;
}

const sigOf = (payload) =>
  crypto
    .createHash("sha1")
    .update(JSON.stringify({ e: payload.embeds.map((x) => x.toJSON()), c: payload.components.map((x) => x.toJSON()) }))
    .digest("hex");

export const PRICES_FIELD = "💵 Prices";

/**
 * The how-to-buy post's price list: one line per posted item ("💰 **Donator I** - $4.99 · `donator-1`"), in
 * fields of at most 1024 characters. While the prices aren't confirmed the field name says so.
 */
export function priceFields(items, pricesConfirmed) {
  const name = pricesConfirmed ? PRICES_FIELD : `${PRICES_FIELD} (not final)`;
  const fields = [];
  let rows = [];
  for (const it of items) {
    const line = clip(`${it.emoji ? `${it.emoji} ` : ""}**${it.name}** - ${it.price} · \`${it.id}\``, 200);
    if (rows.length && rows.join("\n").length + 1 + line.length > 1024) {
      fields.push({ name: fields.length ? `${name} (${fields.length + 1})` : name, value: rows.join("\n"), inline: false });
      rows = [];
    }
    rows.push(line);
  }
  if (rows.length) fields.push({ name: fields.length ? `${name} (${fields.length + 1})` : name, value: rows.join("\n"), inline: false });
  return fields;
}

/**
 * The how-to-buy text in at most `max` characters: the owner's intro and steps (`own`), the rule line, the owner's
 * notes, the disclaimer. Too long: the owner's text is shortened (the notes first), the rule line and the
 * disclaimer always stay.
 */
function headerText(own, notes, max) {
  const join = (a, b) => [...(a ? [a, ""] : []), SOLD_LINE, "", ...(b ? [b, ""] : []), DISCLAIMER].join("\n");
  const full = join(own, notes);
  if (full.length <= max) return full;
  const fit = (text, room) => (room >= 20 ? clip(text, room) : ""); // a few characters and "..." say nothing
  const room = max - join("", "").length; // each part costs its text and a blank line
  const a = fit(own, room - 2);
  return join(a, fit(notes, room - (a ? a.length + 2 : 0) - 2));
}

function headerPost(catalog, items, { guild, guildId, serverName, ctx }) {
  const h = catalog.header;
  const channels = storeChannels(guild, ctx);
  const steps = h.steps.length ? ["**🛒 How to buy**", ...h.steps.map((s, i) => `${i + 1}. ${fillChannels(s, channels)}`)].join("\n") : "";
  const own = [h.intro ? fillChannels(h.intro, channels) : "", steps].filter(Boolean).join("\n\n");
  const title = clip(h.title, 256);
  const footer = `${serverName} • ${MARKER}`;
  const prices = priceFields(items, catalog.pricesConfirmed);
  // the price list counts towards Discord's 6000 characters per embed: the description gets what is left
  const used = title.length + footer.length + prices.reduce((n, f) => n + f.name.length + f.value.length, 0);
  const text = headerText(own, h.notes.map((n) => fillChannels(n, channels)).join("\n"), Math.min(DESCRIPTION_MAX, EMBED_MAX - used));
  const embed = new EmbedBuilder().setColor(h.color).setTitle(title).setDescription(text).setFooter({ text: footer });
  if (prices.length) embed.addFields(prices);
  const buttons = [];
  const gid = guildId ?? guild?.id;
  for (const [key, label, emoji] of [["tickets", "Tickets", "🎫"], ["report", "Report", "❗"]]) {
    const ch = channels[key];
    if (ch && gid) buttons.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setEmoji(emoji).setURL(`https://discord.com/channels/${gid}/${ch.id}`));
  }
  const components = buttons.length ? [new ActionRowBuilder().addComponents(buttons)] : [];
  return { embeds: [embed], components, allowedMentions: NO_PINGS };
}

/** -> { payload } | { skip: reason, warning? } */
function itemPost(item, catalog, { guild, serverName, staffIds }) {
  const perks = [];
  let warning = null;
  if (item.discordRole) {
    const role = findRole(guild, item.discordRole);
    if (role) {
      const power = role.managed ? ["it belongs to a bot"] : forbiddenRolePerms(role);
      if (power.length) return { skip: `the role ${item.discordRole} has ${power.join(", ")} - a bought role must be a plain role` };
      if (staffIds.has(role.id) || isStaffTitle(role.name)) {
        return { skip: `the role ${item.discordRole} is a staff role (it handles tickets or staff commands) - it can't be sold` };
      }
      perks.push(`The <@&${role.id}> role on Discord`);
    } else {
      perks.push(`The **${item.discordRole}** role on Discord`);
      if (guild?.roles?.cache) warning = `${item.id}: no role called "${item.discordRole}" in the server (shown as plain text)`;
    }
  }
  if (item.chatRank) {
    const r = item.chatRank;
    perks.push(`**[${r.name}]** chat tag in ${r.bold ? "bold " : ""}${MC_COLORS[r.color][0]} - in chat and above your head in game`);
    if (r.nick) perks.push("**/nick** - pick a nickname in game (3-16 letters, numbers or _)");
  }
  perks.push(...item.perks);
  const price = catalog.pricesConfirmed ? item.price : `${item.price} *(not final)*`;
  const embed = new EmbedBuilder()
    .setColor(item.color)
    .setTitle(clip(item.emoji ? `${item.emoji} ${item.name}` : item.name, 256))
    .addFields(
      { name: "💵 Price", value: clip(price, 1024), inline: true },
      { name: "🧾 Ref", value: `\`${item.id}\` - say it in your ticket`, inline: true },
      { name: "✨ You get", value: clip(perks.map((p) => `▸ ${p}`).join("\n"), 1024) || "Our thanks 💜", inline: false }, // Discord refuses an empty field
    )
    .setFooter({ text: `${serverName} • ${MARKER} • ref ${item.id}` });
  if (item.about) embed.setDescription(clip(item.about, 4096));
  return { payload: { embeds: [embed], components: [], allowedMentions: NO_PINGS }, warning };
}

/**
 * The posts, in channel order: the header, then the items. opts: { guild, guildId?, serverName, ctx? } (ctx: the
 * bot's /setup staff and admin roles and /setup tickets, so ticket links and staff roles follow them).
 * -> { posts: [{ key, payload, sig }], skipped: [{ id, reason }], warnings: [] }
 */
export function buildPosts(catalog, { guild = null, guildId = null, serverName = "PREMIUM SKYGEN", ctx = null } = {}) {
  const staffIds = new Set(ctx?.store && guild ? staffRoleIds(ctx, guild) : []);
  const opts = { guild, guildId, serverName: clip(serverName, 60), ctx, staffIds };
  const itemPosts = [];
  const posted = [];
  const skipped = [];
  const warnings = [];
  for (const item of catalog.items) {
    const res = itemPost(item, catalog, opts);
    if (res.skip) {
      skipped.push({ id: item.id, reason: res.skip });
      continue;
    }
    if (res.warning) warnings.push(res.warning);
    itemPosts.push({ key: item.id, payload: res.payload, sig: sigOf(res.payload) });
    posted.push(item);
  }
  const header = headerPost(catalog, posted, opts); // the price list names only the items that are posted
  return { posts: [{ key: HEADER_KEY, payload: header, sig: sigOf(header) }, ...itemPosts], skipped, warnings };
}
