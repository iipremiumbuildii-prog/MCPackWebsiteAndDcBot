// /setup tickets: ticket panels on/off, which channels (default: found by name - #report, #tickets,
// #transcripts), the staff roles that handle tickets and how buried a panel may get. With no options it shows
// the status. Every change is applied at once (panels posted, moved or removed).

import { ChannelType } from "discord.js";
import { ok, warn, error, field } from "../discord/embeds.js";
import { BURY_MAX, BURY_MIN, MAX_STAFF_ROLES, getState, getTicketConfig, isId, staffRoleIds, ticketChannel, updateTicketConfig } from "./config.js";

/** Adds the "tickets" subcommand to /setup: `.addSubcommand(ticketsSubcommand)`. */
export function ticketsSubcommand(s) {
  return s
    .setName("tickets")
    .setDescription("Ticket panels in #report and #tickets: channels, staff roles, on/off (no options = status)")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Ticket panels on or off (off removes the bot's panels)"))
    .addChannelOption((o) => o.setName("report-channel").setDescription("Panel where members report players (default: the channel named like #report)").addChannelTypes(ChannelType.GuildText))
    .addChannelOption((o) => o.setName("tickets-channel").setDescription("Second panel + where the private ticket threads go (default: #tickets)").addChannelTypes(ChannelType.GuildText))
    .addChannelOption((o) => o.setName("transcripts-channel").setDescription("Staff-only channel for transcripts of closed tickets (default: #transcripts)").addChannelTypes(ChannelType.GuildText))
    .addStringOption((o) => o.setName("staff-roles").setDescription("Roles that handle tickets: @mention them, or type auto (Tickets Support/Admin + 🛠️ roles)").setMaxLength(1000))
    .addIntegerOption((o) => o.setName("bury-after").setDescription("Move the panel down when this many messages are below it (default 8)").setMinValue(BURY_MIN).setMaxValue(BURY_MAX))
    .addBooleanOption((o) => o.setName("default-channels").setDescription("Go back to finding the channels by name"));
}

/** "auto" -> null (automatic); role mentions / ids -> { ids } or { problem }. */
export function parseStaffRoles(text, guild) {
  const s = String(text ?? "").trim();
  if (/^(auto|default|reset)$/i.test(s)) return { ids: null };
  const found = [...new Set([...s.matchAll(/<@&(\d{15,25})>|\b(\d{15,25})\b/g)].map((m) => m[1] ?? m[2]))];
  if (!found.length) return { problem: "Mention the roles (type @ and pick them), or type **auto**." };
  const ids = [];
  for (const id of found) {
    const role = guild?.roles?.cache?.get(id);
    if (!role) return { problem: `<@&${id}> isn't a role in this server.` };
    if (id === guild.id) return { problem: "That's @everyone - every member would be staff for tickets." };
    if (role.managed) return { problem: `${role.name ?? "That role"} belongs to a bot.` };
    ids.push(id);
  }
  return { ids: ids.slice(0, MAX_STAFF_ROLES) };
}

const where = (ch, chosen) => (ch ? `<#${ch.id}>${chosen ? "" : " (found by name)"}` : "not found - pick one");

/** The status fields + problems for the current setup. */
export async function ticketStatus(ctx, guild) {
  const cfg = getTicketConfig(ctx.store);
  const state = getState(ctx.store);
  const [report, tickets, transcripts] = [await ticketChannel(guild, cfg, "report"), await ticketChannel(guild, cfg, "tickets"), await ticketChannel(guild, cfg, "transcripts")];
  const roles = staffRoleIds(ctx, guild, cfg);
  const problems = [];
  if (!tickets) problems.push("No tickets channel: tickets need one (private threads are made there).");
  if (!transcripts) problems.push("No transcripts channel: closed tickets won't be saved.");
  if (!roles.length) problems.push("No staff roles: nobody gets pinged in new tickets (use staff-roles).");
  const perms = ctx.tickets ? await ctx.tickets.permissionProblems(guild) : [];
  for (const p of perms) problems.push(`The bot is missing **${p.missing.join(", ")}** in <#${p.channel.id}> - the owner has to grant it there.`);
  const panelOf = (ch) => (ch && state.panels[ch.id]?.messageId ? " - panel up" : "");
  const fields = [
    field("Ticket panels", cfg.enabled ? "On" : "Off"),
    field("Report channel", where(report, cfg.reportChannelId) + (cfg.enabled ? panelOf(report) : "")),
    field("Tickets channel", where(tickets, cfg.ticketsChannelId) + (cfg.enabled ? panelOf(tickets) : "")),
    field("Transcripts", where(transcripts, cfg.transcriptsChannelId)),
    field("Staff roles", roles.length ? roles.map((id) => `<@&${id}>`).join(" ") + (cfg.staffRoleIds ? "" : " (automatic)") : "none found", false),
    field("Panel moves down", `after ${cfg.buryAfter} messages below it, or when the channel is quiet for 15 minutes`, false),
    field("Open tickets", String(Object.keys(state.open).length)),
    field("Problems", problems.length ? problems.map((p) => `- ${p}`).join("\n") : "None found", false),
  ];
  return { fields, problems };
}

/** /setup tickets. -> { changed, embed } */
export async function runTicketsSetup(interaction, ctx) {
  const o = interaction.options;
  const guild = interaction.guild;
  const patch = {};
  const enabled = o.getBoolean("enabled");
  if (enabled !== null && enabled !== undefined) patch.enabled = enabled;
  if (o.getBoolean("default-channels")) Object.assign(patch, { reportChannelId: null, ticketsChannelId: null, transcriptsChannelId: null });
  for (const [opt, key] of [["report-channel", "reportChannelId"], ["tickets-channel", "ticketsChannelId"], ["transcripts-channel", "transcriptsChannelId"]]) {
    const ch = o.getChannel(opt);
    if (!ch) continue;
    if (!isId(ch.id)) return { changed: false, embed: error("Can't use that channel", `${ch} can't be used.`) };
    if (key === "ticketsChannelId" && ch.type !== undefined && ch.type !== ChannelType.GuildText) {
      return { changed: false, embed: error("Can't use that channel", "Ticket threads need a normal text channel.") };
    }
    patch[key] = ch.id;
  }
  const staff = o.getString("staff-roles");
  if (staff !== null && staff !== undefined) {
    const parsed = parseStaffRoles(staff, guild);
    if (parsed.problem) return { changed: false, embed: error("Staff roles not changed", parsed.problem) };
    patch.staffRoleIds = parsed.ids;
  }
  const bury = o.getInteger("bury-after");
  if (Number.isInteger(bury)) patch.buryAfter = Math.min(BURY_MAX, Math.max(BURY_MIN, bury));

  const changed = Object.keys(patch).length > 0;
  if (changed) await updateTicketConfig(ctx.store, patch);
  if (ctx.tickets) await ctx.tickets.tick({ wait: true }); // apply now: post, move or remove panels
  const { fields, problems } = await ticketStatus(ctx, guild);
  const title = changed ? "Tickets updated" : "Tickets";
  const text = "Members press a button on the panel, fill in a short form and get a **private thread** with staff. Staff press **Claim** and **Close**; closing saves a transcript.";
  return { changed, embed: (problems.length ? warn : ok)(title, text, fields) };
}
