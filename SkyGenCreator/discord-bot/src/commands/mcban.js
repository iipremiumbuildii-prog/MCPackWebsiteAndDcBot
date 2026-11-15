// /mcban - staff ban a player in Minecraft (works when they're offline, by name). Duration like 7d, 12h,
// 1d12h, 30m or "perm" (default).

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { error, replyOf, field } from "../discord/embeds.js";
import { parseDuration, formatDuration, cleanReason } from "../discord/format.js";
import { requireLevel, isStaff } from "../discord/permissions.js";
import { addTargetOptions, resolveTarget, nameChoices, NAME_OPT } from "../discord/targets.js";
import { runGameCommand } from "../discord/deliver.js";

export const data = addTargetOptions(
  new SlashCommandBuilder().setName("mcban").setDescription("Staff: ban a player from the Minecraft server").setContexts(InteractionContextType.Guild),
  "ban",
)
  .addStringOption((o) => o.setName("duration").setDescription("e.g. 30m, 12h, 7d, 1d12h, perm (default: perm)").setMaxLength(20))
  .addStringOption((o) => o.setName("reason").setDescription("Shown to the player").setMaxLength(200));

/** Shared by /mcban, /mcunban, /mckick. */
export async function nameAutocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  const focused = interaction.options.getFocused(true);
  if (focused.name !== NAME_OPT) return interaction.respond([]);
  return interaction.respond(nameChoices(ctx, focused.value));
}

export const autocomplete = nameAutocomplete;

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const rawDuration = interaction.options.getString("duration");
  const seconds = parseDuration(rawDuration);
  if (seconds === null) {
    await interaction.reply(replyOf(error("Bad duration", "Use something like `30m`, `12h`, `7d`, `1d12h`, `2w` or `perm` (max 10 years).")));
    return;
  }
  const t = await resolveTarget(interaction, ctx);
  if (!t.ok) {
    await interaction.reply(replyOf(error("Who?", t.error)));
    return;
  }
  const reason = cleanReason(interaction.options.getString("reason"));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await runGameCommand(interaction, ctx, {
    fields: { type: "mod.ban", target: t.target, seconds, reason },
    title: "Minecraft ban",
    label: t.label,
    logExtra: [field("Length", formatDuration(seconds)), field("Reason", reason, false)],
  });
}
