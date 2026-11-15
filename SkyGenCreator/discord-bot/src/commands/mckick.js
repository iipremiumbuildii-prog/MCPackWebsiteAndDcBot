// /mckick - staff kick an online player from the Minecraft server. A kick only makes sense now, so one the
// server hasn't picked up within 10 minutes is dropped (SHORT_TTL_MS).

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { error, replyOf, field } from "../discord/embeds.js";
import { cleanReason } from "../discord/format.js";
import { requireLevel } from "../discord/permissions.js";
import { addTargetOptions, resolveTarget } from "../discord/targets.js";
import { runGameCommand, SHORT_TTL_MS } from "../discord/deliver.js";
import { nameAutocomplete } from "./mcban.js";

export const data = addTargetOptions(
  new SlashCommandBuilder().setName("mckick").setDescription("Staff: kick a player from the Minecraft server").setContexts(InteractionContextType.Guild),
  "kick",
).addStringOption((o) => o.setName("reason").setDescription("Shown to the player").setMaxLength(200));

export const autocomplete = nameAutocomplete;

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const t = await resolveTarget(interaction, ctx);
  if (!t.ok) {
    await interaction.reply(replyOf(error("Who?", t.error)));
    return;
  }
  const reason = cleanReason(interaction.options.getString("reason"));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await runGameCommand(interaction, ctx, {
    fields: { type: "mod.kick", target: t.target, reason },
    title: "Minecraft kick",
    label: t.label,
    logExtra: [field("Reason", reason, false)],
    ttlMs: SHORT_TTL_MS,
  });
}
