// /setup donations-channel and /setup donations-refresh (wired into commands/setup.js), and the /setup view line.
// The replies are private: besides what changed they tell staff how to deliver each item (the Discord role and
// the /give command, or a /generate code for a donation package), which chat ranks to make in game first, what
// was left out of the catalog and why, and which new or changed built-in items an edited catalog doesn't have
// yet (add-defaults:True appends the new ones and updates the unedited ones).

import { ChannelType } from "discord.js";
import { ok, warn, error, info, field, FOOTER } from "../discord/embeds.js";
import { setSetting } from "../discord/settings.js";
import { clip } from "../discord/format.js";
import { isProduct, productPhrase } from "../discord/redeem-products.js";
import { CHANNEL_KEY, donationsOf, missingPerms } from "./index.js";
import { MC_COLORS, displayFile } from "./catalog.js";
import { DEFAULTS_VERSION } from "./defaults.js";

const RANKS_MENU = "Admin > Players & Staff > Chat Ranks > + New rank";
const GIVE_RANK_RE = /^[A-Za-z0-9 _\-+]+$/; // what /give rank accepts (commands/give.js)
const BUYER = "member:@buyer"; // commands/give.js: member (linked) or mcname (discord/targets.js)
const EMBED_MAX = 6000; // Discord: all the text of one embed
const FIELD_MAX = 1024;
const MORE = 80; // room kept for the "...and N more" line and its field name

/** The /setup subcommands (added in commands/setup.js with .addSubcommand(...)). */
export const donationsChannelSub = (s) =>
  s
    .setName("donations-channel")
    .setDescription("Where the donation items are posted (empty = the channel named like #donation-items)")
    .addChannelOption((o) => o.setName("channel").setDescription("Donation items channel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addBooleanOption((o) => o.setName("enabled").setDescription("False = remove the bot's donation posts and stop updating them"));
export const donationsRefreshSub = (s) =>
  s
    .setName("donations-refresh")
    .setDescription("Read data/donations.json again now and update the donation item posts")
    .addBooleanOption((o) => o.setName("repost").setDescription("Remove all the posts and post them again in order"))
    .addBooleanOption((o) => o.setName("add-defaults").setDescription("Add the new built-in items and update the built-in ones you haven't edited (your prices stay)"));

/**
 * The rank text for /give rank: the name, or its tag when the name has a character /give rank refuses ("Fan!" ->
 * "Fan"; the game finds a rank by its tag too, which is the name without those characters - social/chatranks.js).
 */
export function giveRankName(name) {
  return GIVE_RANK_RE.test(name) ? name : name.replace(/[^A-Za-z0-9_]/g, "");
}

/**
 * How staff deliver one item: the Discord role, then /give package (it holds the item's chat rank too) - or a
 * /generate code for a donation package - or /give rank, then the item's staff note.
 */
export function deliveryText(item) {
  const steps = [];
  if (item.discordRole) steps.push(`role **${item.discordRole}**`);
  if (item.package) {
    const code = isProduct(item.package) ? ` (or a code: \`/generate prompt:${productPhrase(item.package)}\`)` : "";
    steps.push(`\`/give package package:${item.package} ${BUYER}\`${code}`);
  } else if (item.chatRank) steps.push(`\`/give rank rank:${giveRankName(item.chatRank.name)} ${BUYER}\``);
  const text = `\`${item.id}\`: ${steps.join(" + ") || "see the note"}`;
  return item.staffNote ? `${text} - ${clip(item.staffNote, 200)}` : text;
}

/** The first line of "How staff deliver": where roles are given and who /give reaches. */
function deliveryTip(items) {
  const pack = items.some((it) => it.package) ? " The packages come with the SkyGen add-on and hold the item's chat rank: nothing to make in game." : "";
  return `Roles: right-click the buyer > Roles. \`member:\` works once they've linked (/connect), else use \`mcname:\` with their Minecraft name; offline players get it when they next join.${pack}`;
}

/**
 * Lines -> fields of at most 1024 characters ("name", "name (2)"...) using at most `budget` characters, names
 * included. Lines that no longer fit end the list with "...and N more".
 */
export function packLines(name, lines, budget) {
  const fields = [];
  let rows = [];
  let left = budget - MORE;
  const label = () => (fields.length ? `${name} (${fields.length + 1})` : name);
  const flush = () => {
    if (rows.length) fields.push(field(label(), rows.join("\n"), false));
    rows = [];
  };
  let i = 0;
  for (; i < lines.length; i++) {
    const line = clip(lines[i], FIELD_MAX - MORE);
    if (rows.length && rows.join("\n").length + 1 + line.length > FIELD_MAX - MORE) flush();
    const cost = rows.length ? line.length + 1 : label().length + line.length;
    if (cost > left) break;
    rows.push(line);
    left -= cost;
  }
  if (i < lines.length) rows.push(`...and ${lines.length - i} more (see the staffNote in the file)`);
  flush();
  return fields;
}

const rankLine = (r) => `**${r.name}**: ${MC_COLORS[r.color][0]}${r.bold ? ", bold" : ""}, /nick ${r.nick ? "on" : "off"}`;
const list = (rows) => rows.join("\n");
const sizeOf = (texts, fields) => [...texts, ...fields.flatMap((f) => [f.name, f.value])].reduce((n, s) => n + String(s ?? "").length, 0);
const itemList = (items) => items.map((it) => `\`${it.id}\` ${it.name}`).join(", ");

function fileField(res) {
  if (!res.file) return field("Catalog file", "the built-in list (no data folder)", false);
  const name = displayFile(res.file);
  let note = "";
  if (res.seeded) note = " (just written - edit it)";
  else if (res.upgraded) note = ` - it was still the built-in list you never edited, so it was replaced by the new one (version ${res.upgraded.to}); the old one is kept as \`${name}.bak\``;
  return field("Catalog file", `\`${name}\`${note}`, false);
}

/** The new built-in items: the ones just added (add-defaults), the ones the edited file doesn't have, or the error. */
function defaultsFields(res) {
  const name = displayFile(res.file) ?? "data/donations.json";
  const out = [];
  if (res.added?.length) out.push(field("New built-in items added", clip(`${itemList(res.added)} - at the end of \`${name}\` (the old file is kept as \`${name}.bak\`), posted at the end.`, 700), false));
  if (res.updated?.length) out.push(field("Built-in items updated", clip(`${itemList(res.updated)} - to the new built-in version, with your price (the old file is kept as \`${name}.bak\`).`, 700), false));
  if (res.addError) out.push(field("Couldn't add the new built-in items", clip(res.addError, 300), false));
  if (res.newDefaults?.length) {
    const how = `\`/setup donations-refresh add-defaults:True\` adds them to the end of \`${name}\`; your own items and prices stay as they are. Or set \`"defaultsVersion": ${DEFAULTS_VERSION}\` in the file to stop this note.`;
    out.push(field("New built-in items available", clip(`${itemList(res.newDefaults)}\n${how}`, 700), false));
  }
  if (res.staleDefaults?.length) {
    const how = `Your file still has their older built-in text (you haven't edited them). \`/setup donations-refresh add-defaults:True\` updates them and keeps their price; items you edited are never touched.`;
    out.push(field("Newer built-in versions available", clip(`${itemList(res.staleDefaults)}\n${how}`, 700), false));
  }
  return out;
}

function okEmbed(res) {
  const changed = res.posted + res.edited + res.removed > 0;
  const fields = [fileField(res), ...defaultsFields(res)];
  if (!res.pricesConfirmed) {
    fields.push(field("Prices", 'Still the **suggested placeholders**, so every post says *(not final)*. Put your prices in the file and set `"pricesConfirmed": true`.', false));
  }
  // shorter than a field may be, so the whole reply stays under Discord's 6000 characters per embed
  if (res.skipped.length) fields.push(field("Left out", clip(list(res.skipped.map((s) => `\`${s.id}\`: ${s.reason}`)), 700), false));
  if (res.off.length) fields.push(field("Turned off in the file", clip(res.off.map((id) => `\`${id}\``).join(", "), 300), false));
  if (res.warnings.length) fields.push(field("Heads up", clip(list(res.warnings), 700), false));
  const ranks = res.items.filter((it) => it.chatRank && !it.package).map((it) => rankLine(it.chatRank)); // a package brings its own rank
  if (ranks.length) fields.push(field("Make these chat ranks in game once", clip(`${RANKS_MENU}:\n${list(ranks)}`, 700), false));
  const kind = res.skipped.length || res.warnings.length || !res.pricesConfirmed || res.newDefaults?.length || res.staleDefaults?.length || res.addError ? warn : ok;
  const title = changed ? "Donation items updated" : "Donation items up to date";
  const text = `${res.channel}: **${res.posted}** posted, **${res.edited}** edited, **${res.removed}** removed, **${res.unchanged}** unchanged. The bot edits these posts from now on - it never posts them twice.`;
  if (res.items.length) {
    const budget = EMBED_MAX - sizeOf([title, text, FOOTER], fields) - 50;
    fields.push(...packLines("How staff deliver", [deliveryTip(res.items), ...res.items.map(deliveryText)], budget));
  }
  return kind(title, text, fields);
}

/** The private reply for a sync result (see donations/index.js run()). */
export function reportEmbed(res) {
  switch (res?.state) {
    case "ok":
      return okEmbed(res);
    case "failed":
      return warn(
        "Donation items couldn't be updated",
        `${res.posted ?? 0} posted, ${res.edited ?? 0} edited, ${res.failed ?? 0} still to do: ${res.error}. Nothing was posted twice. The bot tries again within 5 minutes, or run /setup donations-refresh. If it keeps failing, check the bot's permissions in ${res.channel ?? "the channel"}.`,
      );
    case "bad-file":
      return error("The donation catalog has a mistake", `${res.error}\n\nFix \`${displayFile(res.file) ?? "data/donations.json"}\` and run /setup donations-refresh. The posts were left as they are.`);
    case "no-channel":
      return warn(
        "No donation items channel",
        res.configured
          ? `The channel set with /setup donations-channel (<#${res.configured}>) can't be opened - pick another one.`
          : "No channel named like #donation-items was found. Create one, or pick a channel with `/setup donations-channel channel:`.",
      );
    case "no-permission":
      return error("Missing permissions", `The bot can't keep its posts in ${res.channel}. Give it: **${res.missing.join(", ")}** there, then run /setup donations-refresh.`);
    case "off":
      return info("Donation items off", `The bot removed its ${res.removed} donation post(s) and stops updating them. Turn them on again with /setup donations-channel.`);
    case "no-guild":
      return warn("Can't see the server", "The bot can't see the server set as GUILD_ID right now - try again in a moment.");
    default:
      return warn("Not ready yet", "Discord isn't connected yet - try again in a moment.");
  }
}

/** /setup donations-channel [channel] [enabled]. -> { embed, changed } */
export async function setDonationsChannel(interaction, ctx, me) {
  const o = interaction.options;
  const channel = o.getChannel("channel");
  if (o.getBoolean("enabled") === false) {
    await setSetting(ctx.store, CHANNEL_KEY, false);
    return { changed: true, embed: reportEmbed(await donationsOf(ctx).sync()) };
  }
  const missing = channel ? missingPerms(channel, me) : [];
  if (missing.length) {
    return { changed: false, embed: error("Missing permissions", `The bot can't keep the donation items in ${channel}. Give it: **${missing.join(", ")}** in that channel, then run this again.`) };
  }
  await setSetting(ctx.store, CHANNEL_KEY, channel ? channel.id : null);
  return { changed: true, embed: reportEmbed(await donationsOf(ctx).sync()) };
}

/**
 * /setup donations-refresh [repost] [add-defaults]: re-read the catalog file now (add-defaults: first append the
 * new built-in items to it) and update the posts. -> { embed, changed }
 */
export async function refreshDonations(interaction, ctx) {
  const o = interaction.options;
  const res = await donationsOf(ctx).sync({ rebuild: o.getBoolean("repost") === true, addDefaults: o.getBoolean("add-defaults") === true });
  return { changed: (res.posted ?? 0) + (res.edited ?? 0) + (res.removed ?? 0) > 0, embed: reportEmbed(res) };
}

/** The "Donation items" line of /setup view. */
export function donationsView(ctx) {
  try {
    return donationsOf(ctx).describe();
  } catch {
    return "-";
  }
}
