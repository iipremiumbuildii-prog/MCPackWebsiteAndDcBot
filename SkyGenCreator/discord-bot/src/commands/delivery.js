// /delivery status|list|cancel - staff look at the command queue: what was sent, what is waiting for an
// offline player, what failed, and cancel something that hasn't reached the server yet. Console commands
// (and their results) are only shown to admins: staff who can't use /console can't read or cancel them.

import { SlashCommandBuilder, InteractionContextType } from "discord.js";
import { ok, info, warn, error, replyOf, field, codeBlock } from "../discord/embeds.js";
import { describeCommand, statusLabel, shortId, ts, esc, clip } from "../discord/format.js";
import { requireLevel, isStaff, isAdmin } from "../discord/permissions.js";
import { addTargetOptions, resolveTarget, nameChoices, NAME_OPT } from "../discord/targets.js";
import { IN_GAME_DELIVERIES } from "../discord/deliver.js";

const HIDDEN_TYPES = new Set(["chat", "packages.list", "link.result"]);
const ADMIN_ONLY_TYPES = new Set(["console"]);

/** Filter for the records this member may see. */
export function visibleTo(interaction, ctx) {
  const admin = isAdmin(interaction, ctx);
  return (rec) => {
    const type = rec?.cmd?.type;
    if (HIDDEN_TYPES.has(type)) return false;
    return admin || !ADMIN_ONLY_TYPES.has(type);
  };
}
const STATUS_CHOICES = [
  ["Open (not finished yet)", "open"], ["Waiting to send", "pending"], ["Sent, not confirmed", "sent"],
  ["Received by the server", "acked"], ["Parked (player offline)", "queued"], ["Done", "done"],
  ["Delivered", "delivered"], ["Failed", "failed"], ["Cancelled", "cancelled"], ["Expired", "expired"], ["Everything", "all"],
];

export const data = new SlashCommandBuilder()
  .setName("delivery")
  .setDescription("Staff: check, list or cancel commands sent to Minecraft")
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) =>
    s.setName("status").setDescription("Show one delivery")
      .addStringOption((o) => o.setName("id").setDescription("Delivery id (the first 8 characters are enough)").setRequired(true).setMinLength(4).setMaxLength(64).setAutocomplete(true)),
  )
  .addSubcommand((s) =>
    addTargetOptions(
      s.setName("list").setDescription("List recent deliveries")
        .addStringOption((o) => o.setName("status").setDescription("Which ones (default: open)").addChoices(...STATUS_CHOICES.map(([name, value]) => ({ name, value })))),
      "filter by",
    ),
  )
  .addSubcommand((s) =>
    s.setName("cancel").setDescription("Cancel a delivery that hasn't reached the server yet")
      .addStringOption((o) => o.setName("id").setDescription("Delivery id").setRequired(true).setMinLength(4).setMaxLength(64).setAutocomplete(true)),
  );

/** Finds a queue record by full id or unique prefix, among the ones `visible` allows. -> { rec } | { error } */
export async function findRecord(store, raw, visible = () => true) {
  const id = String(raw ?? "").trim().replace(/^#/, "").toLowerCase();
  if (id.length < 4) return { error: "Give at least the first 4 characters of the id." };
  const notFound = { error: `No delivery with id \`${esc(id)}\` (old finished ones are cleaned up after 30 days).` };
  const exact = await store.queue.get(id);
  if (exact) return visible(exact) ? { rec: exact } : notFound;
  const all = await store.queue.list({ limit: 500 });
  const hits = all.filter((r) => visible(r) && String(r.id).toLowerCase().startsWith(id));
  if (hits.length === 1) return { rec: hits[0] };
  if (hits.length > 1) return { error: `More than one delivery starts with \`${esc(id)}\` - type more of the id.` };
  return notFound;
}

function recordChoices(store, typed, statuses, visible) {
  const q = String(typed ?? "").trim().toLowerCase();
  return store.queue
    .list({ status: statuses, limit: 100 })
    .filter((r) => visible(r) && String(r.id).toLowerCase().startsWith(q))
    .slice(0, 25)
    .map((r) => ({ name: clip(`${shortId(r.id)} - ${statusLabel(r.status)} - ${describeCommand(r.cmd)}`, 100), value: r.id }));
}

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  const focused = interaction.options.getFocused(true);
  if (focused.name === NAME_OPT) return interaction.respond(nameChoices(ctx, focused.value));
  if (focused.name !== "id") return interaction.respond([]);
  const sub = interaction.options.getSubcommand(false);
  const statuses = sub === "cancel" ? ["pending", "sent"] : undefined;
  return interaction.respond(recordChoices(ctx.store, focused.value, statuses, visibleTo(interaction, ctx)));
}

function kindOf(status) {
  if (status === "done" || status === "delivered") return ok;
  if (status === "failed" || status === "expired") return error;
  if (status === "cancelled") return warn;
  return info;
}

export function recordEmbed(rec) {
  const cmd = rec.cmd ?? {};
  const fields = [
    field("Status", statusLabel(rec.status)),
    field("Id", `\`${shortId(rec.id)}\``),
    field("By", esc(cmd.by ?? "-")),
    field("Created", ts(rec.createdAt)),
    field("Updated", ts(rec.updatedAt)),
    field("Sends", String(rec.tries ?? 0)),
  ];
  if (rec.detail) fields.push(field("Server said", cmd.type === "console" ? codeBlock(rec.detail) : esc(rec.detail), false));
  const history = Array.isArray(rec.history) ? rec.history.slice(-6) : [];
  if (history.length) {
    fields.push(field("History", history.map((h) => `${ts(h.at)} ${statusLabel(h.status)}${h.detail ? ` - ${esc(clip(h.detail, 80))}` : ""}`).join("\n"), false));
  }
  return kindOf(rec.status)(`Delivery ${shortId(rec.id)}`, esc(describeCommand(cmd)), fields);
}

async function doStatus(interaction, ctx) {
  const found = await findRecord(ctx.store, interaction.options.getString("id"), visibleTo(interaction, ctx));
  if (found.error) return interaction.reply(replyOf(error("Not found", found.error)));
  return interaction.reply(replyOf(recordEmbed(found.rec)));
}

async function doList(interaction, ctx) {
  const choice = interaction.options.getString("status") ?? "open";
  const t = await resolveTarget(interaction, ctx, { required: false });
  if (!t.ok) return interaction.reply(replyOf(error("Who?", t.error)));
  const query = { limit: 200 };
  if (choice !== "all") query.status = choice;
  if (!t.none) query.target = t.target;
  const rows = (await ctx.store.queue.list(query)).filter(visibleTo(interaction, ctx));
  const label = STATUS_CHOICES.find(([, v]) => v === choice)?.[0] ?? choice;
  const title = `Deliveries - ${label}${t.none ? "" : ` - ${t.target.name}`}`;
  if (!rows.length) return interaction.reply(replyOf(info(title, "Nothing here.")));
  const lines = rows.slice(0, 20).map((r) => `\`${shortId(r.id)}\` ${ts(r.createdAt)} **${statusLabel(r.status)}** - ${esc(clip(describeCommand(r.cmd), 90))}`);
  if (rows.length > 20) lines.push(`...and ${rows.length - 20} more. Narrow it down with \`status\` or a player.`);
  return interaction.reply(replyOf(info(title, lines.join("\n"))));
}

/** Parked or received by the server: an admin can still cancel it in game. */
const CANCEL_IN_GAME = new Set(["acked", "queued"]);

async function doCancel(interaction, ctx) {
  const found = await findRecord(ctx.store, interaction.options.getString("id"), visibleTo(interaction, ctx));
  if (found.error) return interaction.reply(replyOf(error("Not found", found.error)));
  const res = await ctx.store.queue.cancel(found.rec.id);
  const what = esc(describeCommand(found.rec.cmd));
  if (!res?.ok) {
    const status = res?.record?.status ?? found.rec.status;
    let text = "That delivery doesn't exist any more.";
    if (res?.reason === "too_late") {
      text = `Too late for the bot - the server already has it (${statusLabel(status).toLowerCase()}).\n${what}`;
      if (CANCEL_IN_GAME.has(status)) text += `\n\nIf it's waiting for the player, an admin can still cancel it **in game**: ${IN_GAME_DELIVERIES}.`;
    }
    return interaction.reply(replyOf(warn("Can't cancel", text)));
  }
  const note = res.wasSent ? "\n\nIt had already been sent once, so the server *might* still apply it - check `/delivery status` in a minute." : "";
  void ctx.audit.send(warn("Delivery cancelled", what, [field("Staff", `<@${interaction.user.id}>`), field("Id", `\`${shortId(found.rec.id)}\``)]));
  return interaction.reply(replyOf(ok("Cancelled", `${what}${note}`)));
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const sub = interaction.options.getSubcommand();
  if (sub === "status") return doStatus(interaction, ctx);
  if (sub === "list") return doList(interaction, ctx);
  if (sub === "cancel") return doCancel(interaction, ctx);
  return interaction.reply(replyOf(error("Unknown option", "Use status, list or cancel.")));
}
