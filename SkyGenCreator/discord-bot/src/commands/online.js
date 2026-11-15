// /online - who is playing right now (from the server's status report every 30 s).

import { SlashCommandBuilder, InteractionContextType } from "discord.js";
import { info, warn, replyOf } from "../discord/embeds.js";
import { esc, ts } from "../discord/format.js";
import { statusOf } from "../discord/context.js";

export const data = new SlashCommandBuilder()
  .setName("online")
  .setDescription("List the players online in Minecraft")
  .setContexts(InteractionContextType.Guild);

export async function execute(interaction, ctx) {
  const s = statusOf(ctx);
  if (!s.connected) {
    const since = s.lastSyncAt ? ` Last contact ${ts(s.lastSyncAt)}.` : "";
    await interaction.reply(replyOf(warn("Players online", `The server isn't connected to the bot right now.${since}`), { ephemeral: false }));
    return;
  }
  const names = [...(s.names ?? [])].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  const head = s.max ? `${names.length || s.count} / ${s.max} online` : `${names.length || s.count} online`;
  let body;
  if (names.length) {
    body = names.map((n) => esc(n)).join(", ");
    if (body.length > 3900) body = `${body.slice(0, 3900)}... and more`;
  } else {
    body = s.count > 0 ? "The player list hasn't arrived yet - try again in a few seconds." : "Nobody is online right now.";
  }
  await interaction.reply(replyOf(info(`Players online - ${head}`, body), { ephemeral: false }));
}
