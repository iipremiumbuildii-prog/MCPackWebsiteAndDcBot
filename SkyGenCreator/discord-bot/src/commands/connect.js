// /connect - gives the member a one-time code to type in Minecraft (/link CODE). When the game confirms,
// events.js edits this same private reply to "Linked to <name>".

import { SlashCommandBuilder, InteractionContextType } from "discord.js";
import { ok, info, warn, replyOf, field } from "../discord/embeds.js";
import { esc, ts } from "../discord/format.js";
import { statusOf } from "../discord/context.js";

export const CODE_TTL_MS = 10 * 60 * 1000;

export const data = new SlashCommandBuilder()
  .setName("connect")
  .setDescription("Get a code to link your Minecraft account to Discord")
  .setContexts(InteractionContextType.Guild);

function expiryOf(peeked, now) {
  const p = peeked && typeof peeked === "object" ? peeked : {};
  const t = Number(p.expiresAt ?? p.expires ?? p.exp ?? 0);
  if (t > now) return t;
  const created = Number(p.at ?? p.createdAt ?? 0);
  return created > 0 ? created + CODE_TTL_MS : now + CODE_TTL_MS;
}

export async function execute(interaction, ctx) {
  const { store } = ctx;
  const user = interaction.user;
  const existing = await store.links.byDiscord(user.id);
  if (existing) {
    await interaction.reply(
      replyOf(info("Already linked", `Your Discord is linked to **${esc(existing.name)}**.\nTo link a different Minecraft account, use **/unlink** first.`)),
    );
    return;
  }

  let code;
  let again = false;
  try {
    code = await store.codes.create(user.id, { tag: user.username });
  } catch (err) {
    if (err?.code !== "RATE") throw err;
    // Too many /connect: show the code they already have instead of an error when there is one.
    const active = typeof store.codes.active === "function" ? await store.codes.active(user.id) : undefined;
    if (!active?.code) {
      const secs = Math.max(1, Math.ceil((Number(err.retryAfterMs) || 60000) / 1000));
      await interaction.reply(replyOf(warn("Slow down", `You asked for codes too quickly. Try **/connect** again in ${secs} seconds.`)));
      return;
    }
    code = active.code;
    again = true;
  }

  const now = Date.now();
  let peeked = null;
  try {
    peeked = await store.codes.peek(code);
  } catch {
    peeked = null;
  }
  const fields = [
    field("How", "In Minecraft, type this in chat:\n`/link " + code + "`\nor open your menu > **Money & Ranks** > **Link Discord** and enter the code.", false),
    field("Expires", ts(expiryOf(peeked, now)), true),
    field("Note", "Works once. Don't share it - whoever types it gets linked to you.", true),
  ];
  if (!statusOf(ctx).connected) {
    fields.push(field("Server", "The Minecraft server isn't connected to the bot right now. The code still works if it comes back before it expires.", false));
  }
  const title = again ? "Your link code (same as before)" : "Your link code";
  await interaction.reply(replyOf(ok(title, "```\n" + code + "\n```", fields)));
  const pending = ctx.state.pendingConnect;
  for (const [id, v] of pending) if (now - v.at > PENDING_KEEP_MS) pending.delete(id);
  pending.set(user.id, { interaction, at: now });
}

/** Interaction tokens last 15 minutes; keep a little margin. */
export const PENDING_KEEP_MS = 14 * 60 * 1000;
