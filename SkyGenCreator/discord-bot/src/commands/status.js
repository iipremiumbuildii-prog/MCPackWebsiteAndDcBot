// /status - is the Minecraft server connected to the bot, players online, TPS, waiting deliveries.

import { SlashCommandBuilder, InteractionContextType } from "discord.js";
import { ok, warn, replyOf, field } from "../discord/embeds.js";
import { ts, fmtNumber } from "../discord/format.js";
import { statusOf } from "../discord/context.js";

export const data = new SlashCommandBuilder()
  .setName("status")
  .setDescription("Show whether the Minecraft server is online and connected")
  .setContexts(InteractionContextType.Guild);

/** { waiting, parked } from store.queue.stats() (falls back to list() when stats is missing). */
function queueCounts(store) {
  try {
    if (typeof store.queue.stats === "function") {
      const s = store.queue.stats() ?? {};
      return { waiting: (s.pending ?? 0) + (s.sent ?? 0), parked: s.queued ?? 0 };
    }
    return { waiting: store.queue.list({ status: ["pending", "sent"], limit: 500 }).length, parked: null };
  } catch {
    return { waiting: null, parked: null };
  }
}

function linkCount(store) {
  try {
    return typeof store.links.count === "function" ? store.links.count() : null;
  } catch {
    return null;
  }
}

export async function execute(interaction, ctx) {
  const s = statusOf(ctx);
  const q = queueCounts(ctx.store);
  const links = linkCount(ctx.store);
  const players = s.max ? `${s.count} / ${s.max}` : String(s.count);
  const fields = [
    field("Server", s.connected ? "Online" : "Not connected"),
    field("Players", s.connected ? players : "-"),
    field("TPS", s.connected && s.tps ? s.tps.toFixed(1) : "-"),
    field("Last contact", s.lastSyncAt ? ts(s.lastSyncAt) : "never"),
  ];
  if (q.waiting !== null) fields.push(field("Waiting to send", fmtNumber(q.waiting)));
  if (q.parked !== null) fields.push(field("Parked for offline players", fmtNumber(q.parked)));
  if (links !== null) fields.push(field("Linked accounts", fmtNumber(links)));
  const embed = s.connected
    ? ok("Minecraft server", "The server is online and talking to the bot.", fields)
    : warn("Minecraft server", "The server isn't talking to the bot right now. Deliveries are saved and sent when it's back.", fields);
  await interaction.reply(replyOf(embed, { ephemeral: false }));
}
