// /codes list|info|revoke - staff look after the redeem codes made with /generate. Replies are private, so they
// show full codes; the log channel only ever shows SG-XXXX-****. Revoking tells the game with `code.revoke`;
// a code whose code.create never left the bot is simply cancelled.

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { ok, info, warn, error, replyOf, field } from "../discord/embeds.js";
import { esc, clip, actorTag } from "../discord/format.js";
import { requireLevel, isStaff } from "../discord/permissions.js";
import { runGameCommand } from "../discord/deliver.js";
import { describeRewards } from "../discord/redeem-grammar.js";
import { recordEmbed, listLine, forText, stateOf, maskRedeemCode, STATE_LABELS } from "../discord/redeem-view.js";
import { normalizeRedeemCode } from "../store/redeem.js";

const LIST_MAX = 20;

export const data = new SlashCommandBuilder()
  .setName("codes")
  .setDescription("Staff: list, check or revoke redeem codes made with /generate")
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) =>
    s.setName("list").setDescription("Codes that can still be redeemed, newest first")
      .addBooleanOption((o) => o.setName("all").setDescription("Also show used, expired, revoked and failed codes")),
  )
  .addSubcommand((s) =>
    s.setName("info").setDescription("Everything about one code")
      .addStringOption((o) => o.setName("code").setDescription("The code, e.g. SG-AB2C-D3EF").setRequired(true).setMaxLength(20).setAutocomplete(true)),
  )
  .addSubcommand((s) =>
    s.setName("revoke").setDescription("Stop a code from working")
      .addStringOption((o) => o.setName("code").setDescription("The code to revoke").setRequired(true).setMaxLength(20).setAutocomplete(true)),
  );

function findCode(ctx, raw) {
  const code = normalizeRedeemCode(raw);
  if (!code) return { error: "That doesn't look like a code. Codes look like `SG-AB2C-D3EF`." };
  const rec = ctx.store.redeem.get(code);
  if (!rec) return { error: `No code \`${code}\` here (finished codes are cleaned up after 180 days).` };
  return { rec };
}

async function doList(interaction, ctx) {
  const all = Boolean(interaction.options.getBoolean("all"));
  const rows = ctx.store.redeem.list({ open: !all, limit: 200 });
  const title = all ? "Redeem codes - all" : "Redeem codes - open";
  if (!rows.length) return interaction.reply(replyOf(info(title, all ? "No codes yet. Make one with /generate." : "No open codes. Make one with /generate.")));
  const now = Date.now();
  const lines = rows.slice(0, LIST_MAX).map((r) => listLine(r, now));
  if (rows.length > LIST_MAX) lines.push(`...and ${rows.length - LIST_MAX} more. Use \`/codes info\` for one code.`);
  return interaction.reply(replyOf(info(title, lines.join("\n"))));
}

async function doInfo(interaction, ctx) {
  const found = findCode(ctx, interaction.options.getString("code"));
  if (found.error) return interaction.reply(replyOf(error("Not found", found.error)));
  return interaction.reply(replyOf(recordEmbed(found.rec)));
}

async function doRevoke(interaction, ctx) {
  const found = findCode(ctx, interaction.options.getString("code"));
  if (found.error) return interaction.reply(replyOf(error("Not found", found.error)));
  const rec = found.rec;
  if (rec.status === "revoked") return interaction.reply(replyOf(warn("Already revoked", `\`${rec.code}\` was revoked before.`)));
  const by = actorTag(interaction.user);
  const masked = maskRedeemCode(rec.code);

  // Still waiting in the bot's queue (never sent): cancel it there, the game never hears of the code.
  const queued = rec.cmdId ? ctx.store.queue.get(rec.cmdId) : null;
  if (queued?.status === "pending") {
    const res = ctx.store.queue.cancel(rec.cmdId);
    if (res?.ok && !res.wasSent) {
      ctx.store.redeem.revoke(rec.code, { by });
      void ctx.audit.send(warn("Redeem code revoked", "It had not reached the server yet, so it was cancelled in the bot's queue.", [field("Code", `\`${masked}\``), field("Staff", `<@${interaction.user.id}>`)]));
      return interaction.reply(replyOf(ok("Revoked", `\`${rec.code}\` never reached the server, so it was cancelled. It can't be redeemed.`)));
    }
  }

  const before = rec.status;
  ctx.store.redeem.revoke(rec.code, { by });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const label = `${masked} (for ${forText(rec.forPlayer)})`;
  const extra = [field("Rewards", esc(clip(describeRewards(rec.rewards), 200)), false)];
  const { cmd } = await runGameCommand(interaction, ctx, { fields: { type: "code.revoke", code: rec.code }, title: "Revoke code", label, logExtra: extra });
  if (!cmd) {
    ctx.store.redeem.unrevoke(rec.code, before);
    return undefined;
  }
  ctx.store.redeem.revoke(rec.code, { by, cmdId: cmd.id });
  return undefined;
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  if (!ctx.store.redeem) {
    await interaction.reply(replyOf(error("Not available", "This bot's store has no redeem codes (update bot-core).")));
    return;
  }
  const sub = interaction.options.getSubcommand();
  if (sub === "list") return doList(interaction, ctx);
  if (sub === "info") return doInfo(interaction, ctx);
  if (sub === "revoke") return doRevoke(interaction, ctx);
  return interaction.reply(replyOf(error("Unknown option", "Use list, info or revoke.")));
}

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx) || !ctx.store.redeem) return interaction.respond([]);
  const focused = interaction.options.getFocused(true);
  if (focused.name !== "code") return interaction.respond([]);
  const sub = interaction.options.getSubcommand(false);
  const q = String(focused.value ?? "").toUpperCase().replace(/[\s_-]/g, "");
  const now = Date.now();
  const rows = ctx.store.redeem.list({ open: sub === "revoke", limit: 200 });
  const choices = rows
    .filter((r) => r.code.replace(/-/g, "").includes(q))
    .slice(0, 25)
    .map((r) => ({ name: clip(`${r.code} - ${STATE_LABELS[stateOf(r, now)].split(" - ")[0]} - ${forText(r.forPlayer).replace(/\\/g, "")} - ${describeRewards(r.rewards)}`, 100), value: r.code }));
  return interaction.respond(choices);
}
