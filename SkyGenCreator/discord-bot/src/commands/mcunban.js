// /mcunban - staff lift a Minecraft ban (by linked member or name).

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { error, replyOf } from "../discord/embeds.js";
import { requireLevel } from "../discord/permissions.js";
import { addTargetOptions, resolveTarget } from "../discord/targets.js";
import { runGameCommand } from "../discord/deliver.js";
import { nameAutocomplete } from "./mcban.js";

export const data = addTargetOptions(
  new SlashCommandBuilder().setName("mcunban").setDescription("Staff: unban a player on the Minecraft server").setContexts(InteractionContextType.Guild),
  "unban",
);

export const autocomplete = nameAutocomplete;

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const t = await resolveTarget(interaction, ctx);
  if (!t.ok) {
    await interaction.reply(replyOf(error("Who?", t.error)));
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await runGameCommand(interaction, ctx, { fields: { type: "mod.unban", target: t.target }, title: "Minecraft unban", label: t.label });
}
