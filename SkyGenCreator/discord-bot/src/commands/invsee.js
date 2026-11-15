// /invsee player:<name> - staff see a player's inventory as a picture of the Minecraft inventory screen, with
// the same items as text in the embed. The game answers live for an online player, or with the snapshot it
// saved when they last left (labelled with when that was). The bot asks over the bridge ("inv.see"), waits for
// the game's "inv.data" event (or its failed result) for up to WAIT_MS, then draws the PNG (src/invsee/).
//
// Privacy: the reply is private (ephemeral) to the staff member who asked. A "Post in channel" button under
// it lets that same staff member share it with the channel, once, within the 15 minutes Discord keeps the
// reply editable. Every look (and every share) goes to the log channel.

import { SlashCommandBuilder, InteractionContextType, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } from "discord.js";
import crypto from "node:crypto";
import { makeEmbed, error, warn, info, muted, replyOf, editOf, field, NO_MENTIONS } from "../discord/embeds.js";
import { actorTag, cleanMcName, esc, ts } from "../discord/format.js";
import { requireLevel, isStaff } from "../discord/permissions.js";
import { nameChoices } from "../discord/targets.js";
import { statusOf } from "../discord/context.js";
import { actionEmbed } from "../discord/logs.js";
import { summarize } from "../invsee/summary.js";

export const BUTTON_PREFIX = "sginv:";
export const WAIT_MS = 20_000;
/** The bot stops sending the request after this (a late answer would reach nobody). */
export const REQUEST_TTL_MS = 2 * 60_000;
/** The data arrives in the same sync as the "done" result; this is how long a lone "done" waits for it. */
export const DATA_GRACE_MS = 3000;
export const SHARE_MS = 14 * 60_000;
const OPT = "player";

export const data = new SlashCommandBuilder()
  .setName("invsee")
  .setDescription("Staff: see a player's Minecraft inventory as a picture (live, or as they left)")
  .setContexts(InteractionContextType.Guild)
  .addStringOption((o) =>
    o.setName(OPT).setDescription("Minecraft name (online, linked, or anyone who has played)").setRequired(true).setMinLength(1).setMaxLength(32).setAutocomplete(true),
  );

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  return interaction.respond(nameChoices(ctx, interaction.options.getFocused()));
}

/**
 * Waits for the game's answer to one inv.see -> { data } | { result } (failed, or "done" whose data never
 * came: lost = true) | { timeout: true }.
 */
export function waitAnswer(ctx, cmdId, ms = WAIT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    const dataP = ctx.invData.wait(cmdId, ms);
    const resultP = ctx.results.wait(cmdId, ms);
    dataP.then((d) => d && finish({ data: d }));
    resultP.then(async (r) => {
      if (!r || settled) return;
      if (r.ok === false || r.status === "failed") return finish({ result: r });
      const d = await ctx.invData.wait(cmdId, DATA_GRACE_MS);
      finish(d ? { data: d } : { result: r, lost: true });
    });
    Promise.all([dataP, resultP]).then(([d, r]) => !d && !r && finish({ timeout: true }));
  });
}

const fileName = (name) => `invsee-${String(name).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 32) || "player"}.png`;

/** The picture, or null when it can't be drawn (logged; the text in the embed still says everything). */
async function picture(ctx, inv) {
  try {
    const { png } = await ctx.invsee.render(inv);
    return png;
  } catch (err) {
    ctx.log.warn(`[invsee] couldn't draw ${inv.name}'s inventory: ${err?.stack ?? err}`);
    return null;
  }
}

/** The reply payload: summary embed, the picture attached and shown inside it, optional extra fields. */
export function invPayload(inv, png, { extra = [], components } = {}) {
  const s = summarize(inv, { when: inv.live ? "" : ts(inv.taken) });
  const embed = makeEmbed(inv.live ? "ok" : "info", s.title, s.description, [...s.fields, ...extra]);
  const name = fileName(inv.name);
  if (png) embed.setImage(`attachment://${name}`);
  else embed.addFields(field("Picture", "Couldn't be drawn this time - the list above is complete.", false));
  const payload = { ...editOf(embed), files: png ? [new AttachmentBuilder(png, { name })] : [] };
  if (components) payload.components = components;
  return payload;
}

const shareRow = (token) =>
  new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}share:${token}`).setLabel("Post in channel").setStyle(ButtonStyle.Secondary));

function prune(ctx) {
  const now = Date.now();
  for (const [token, s] of ctx.state.invseeShares) if (now - s.at > SHARE_MS) ctx.state.invseeShares.delete(token);
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const name = cleanMcName(interaction.options.getString(OPT));
  if (!name) {
    await interaction.reply(replyOf(error("Bad name", "That doesn't look like a Minecraft name (letters, numbers, spaces, _ - # . up to 32).")));
    return;
  }
  if (!statusOf(ctx).connected) {
    await interaction.reply(
      replyOf(error("Server not connected", "The Minecraft server isn't connected to the bot right now. Inventories come from the server - even the ones saved for offline players - so try again once it's back (`/status`).")),
    );
    return;
  }
  const link = ctx.store.links.byName(name);
  const target = link ? { playerId: link.playerId, name: link.name } : { name };
  const label = link?.discordId ? `${esc(target.name)} (<@${link.discordId}>)` : esc(target.name);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let cmd;
  try {
    cmd = await ctx.bridge.send({ type: "inv.see", by: actorTag(interaction.user), target }, { ttlMs: REQUEST_TTL_MS });
  } catch (err) {
    ctx.log.error(`[invsee] queueing inv.see failed: ${err?.stack ?? err}`);
    await interaction.editReply(editOf(error("Not sent", "The bot couldn't send the request, so nothing was asked. Try again in a moment.")));
    return;
  }
  void ctx.audit.send(actionEmbed({ actor: interaction.user, title: "Inventory viewed", cmd, target: label }));

  const answer = await waitAnswer(ctx, cmd.id, ctx.invseeWaitMs ?? WAIT_MS);
  if (answer.timeout) {
    await interaction.editReply(
      editOf(warn("No answer", `The server didn't answer within ${Math.round((ctx.invseeWaitMs ?? WAIT_MS) / 1000)} seconds (it may be busy or restarting). Try again in a moment.`)),
    );
    return;
  }
  if (!answer.data) {
    const r = answer.result;
    const text = answer.lost
      ? "The server answered, but the inventory itself didn't arrive. Try again; if it keeps happening, check the bot's console."
      : esc(r.detail || "The server couldn't read that inventory.");
    await interaction.editReply(editOf(error(`Can't show ${target.name}'s inventory`, text)));
    return;
  }

  const inv = answer.data;
  const png = await picture(ctx, inv);
  prune(ctx);
  const token = crypto.randomBytes(8).toString("hex");
  ctx.state.invseeShares.set(token, { userId: interaction.user.id, inv, png, at: Date.now() });
  try {
    await interaction.editReply(invPayload(inv, png, { components: [shareRow(token)] }));
  } catch (err) {
    // the picture could not go out (a permission, a hiccup): the text alone is still worth showing
    ctx.log.warn(`[invsee] reply with the picture failed: ${err?.message ?? err}`);
    await interaction.editReply(invPayload(inv, null, { extra: [field("Note", "The picture couldn't be attached here.", false)] }));
  }
}

/** "Post in channel" under a private /invsee reply (custom id sginv:share:<token>). */
export async function onButton(interaction, ctx) {
  const [, , token] = String(interaction.customId).split(":");
  const s = ctx.state.invseeShares.get(token);
  if (!s || Date.now() - s.at > SHARE_MS) {
    ctx.state.invseeShares.delete(token);
    return interaction.reply(replyOf(muted("Too old", "That /invsee reply is too old to share. Run /invsee again.")));
  }
  if (interaction.user?.id !== s.userId) {
    return interaction.reply(replyOf(error("Not yours", "Only the staff member who ran this /invsee can post it.")));
  }
  if (!isStaff(interaction, ctx)) return interaction.reply(replyOf(error("Not allowed", "You're no longer staff.")));
  if (s.posted) return interaction.reply(replyOf(muted("Already posted", "This /invsee reply is already in the channel. Run /invsee again for a fresh look.")));
  // one post per reply: the entry stays (without the picture) until it is pruned, so a second press is told why
  const { inv, png } = s;
  Object.assign(s, { posted: true, inv: null, png: null });
  const shared = field("Shared by", `<@${interaction.user.id}>`);
  try {
    await interaction.reply({ ...invPayload(inv, png, { extra: [shared] }), allowedMentions: NO_MENTIONS });
  } catch (err) {
    ctx.log.warn(`[invsee] posting in the channel failed: ${err?.message ?? err}`);
    const why = "I couldn't post here. Give the bot **Send Messages**, **Embed Links** and **Attach Files** in this channel, then run /invsee again.";
    return interaction.reply(replyOf(error("Not posted", why))).catch(() => {});
  }
  void ctx.audit.send(info("Inventory shared", `${esc(inv.name)}'s inventory was posted in <#${interaction.channelId ?? "?"}>.`, [field("Staff", `<@${interaction.user.id}>`)]));
  return undefined;
}
