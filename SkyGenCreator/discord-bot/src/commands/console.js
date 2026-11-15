// /console - admin only: run one command on the Minecraft server as the server (the "RCON" part).
// Logged in the Discord log channel and in game. Bedrock scripts can't read a command's text output, so the
// reply shows whether it worked (how many succeeded) or the game's error. A command the server hasn't picked
// up within 10 minutes is dropped (SHORT_TTL_MS), so it never runs days later by surprise.

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { error, replyOf, field, codeBlock } from "../discord/embeds.js";
import { cleanConsoleCommand } from "../discord/format.js";
import { requireLevel } from "../discord/permissions.js";
import { runGameCommand, SHORT_TTL_MS } from "../discord/deliver.js";

export const data = new SlashCommandBuilder()
  .setName("console")
  .setDescription("Admin: run a command on the Minecraft server (like RCON)")
  .setContexts(InteractionContextType.Guild)
  .addStringOption((o) =>
    o.setName("command").setDescription("e.g. time set day (no /). Shows if it worked (how many succeeded) or the error").setRequired(true).setMaxLength(500),
  );

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "admin"))) return;
  const command = cleanConsoleCommand(interaction.options.getString("command"));
  if (!command) {
    await interaction.reply(replyOf(error("Bad command", "Give one command on one line (1-500 characters).")));
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await runGameCommand(interaction, ctx, {
    fields: { type: "console", command },
    title: "Console",
    label: "server",
    logExtra: [field("Command", codeBlock(`/${command}`), false)],
    codeDetail: true,
    ttlMs: SHORT_TTL_MS,
  });
}
