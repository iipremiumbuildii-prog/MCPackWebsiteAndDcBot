// The shared "send a command to the game and report back" flow used by /give, /mcban, /mcunban, /mckick
// and /console. The interaction must already be deferred (ephemeral). The reply is edited when the game
// answers (~15 s max), otherwise it says "queued" with the id to check later. The log channel gets the action;
// the result is logged by events.js when cmd.result arrives (even if that is hours later).

import { ok, info, warn, error, editOf, field, codeBlock } from "./embeds.js";
import { describeCommand, shortId, actorTag, esc } from "./format.js";
import { actionEmbed } from "./logs.js";
import { statusOf } from "./context.js";

/**
 * Life time of /console and /mckick commands that the server hasn't picked up yet. A console command typed
 * while the server is down must not run days later (maybe after that admin lost the role); a kick is only
 * meaningful now. Gives and bans never expire.
 */
export const SHORT_TTL_MS = 10 * 60 * 1000;

/** Where an admin can cancel a parked delivery (the bot can't once the server has it). */
export const IN_GAME_DELIVERIES = "Admin > Server & Setup > Discord Link > Deliveries";

export async function runGameCommand(interaction, ctx, { fields, title, label, logExtra = [], codeDetail = false, ttlMs = null }) {
  let cmd;
  try {
    const opts = ttlMs ? { ttlMs } : {};
    cmd = await ctx.bridge.send({ ...fields, by: actorTag(interaction.user) }, opts);
  } catch (err) {
    if (err?.name === "ProtocolError" || err?.code === "INVALID") {
      await interaction.editReply(editOf(error(`${title}: not sent`, `The command was rejected: ${esc(err.message)}`)));
      return { cmd: null, result: null };
    }
    ctx.log.error(`[discord] queueing ${fields?.type} failed: ${err?.stack ?? err}`);
    await interaction.editReply(
      editOf(error(`${title}: not sent`, "The bot couldn't save this command, so nothing was sent. Try again; if it keeps failing, check the bot's console.")),
    );
    return { cmd: null, result: null };
  }
  void ctx.audit.send(actionEmbed({ actor: interaction.user, title, cmd, target: label, extra: logExtra }));

  const what = esc(describeCommand(cmd));
  const idField = field("Id", `\`${shortId(cmd.id)}\``);
  const targetField = field("Target", label ?? "-");
  if (!statusOf(ctx).connected) {
    const when = ttlMs
      ? `This is saved and runs if the server reconnects within ${Math.round(ttlMs / 60000)} minutes. After that it's dropped, so an old command never runs by surprise.`
      : "This is saved and runs as soon as the server reconnects.";
    await interaction.editReply(
      editOf(warn(`${title}: saved`, `${what}\n\nThe Minecraft server isn't connected to the bot right now. ${when}`, [targetField, idField])),
    );
    return { cmd, result: null };
  }
  await interaction.editReply(editOf(info(`${title}: sending...`, `${what}\n\nWaiting for the server to confirm...`, [targetField, idField])));
  const result = await ctx.results.wait(cmd.id, ctx.resultWaitMs);
  await interaction.editReply(editOf(resultEmbed(title, cmd, result, label, { codeDetail })));
  return { cmd, result };
}

/** Embed for a command's outcome: done / delivered, parked (offline, banned...), failed, or still queued. */
export function resultEmbed(title, cmd, result, label, { codeDetail = false } = {}) {
  const id = shortId(cmd?.id);
  const what = esc(describeCommand(cmd));
  const fields = [field("Target", label ?? "-"), field("Id", `\`${id}\``)];
  if (!result) {
    return info(
      `${title}: queued`,
      `${what}\n\nThe server hasn't answered yet. It's saved and will run on the next sync - check later with \`/delivery status id:${id}\`.`,
      fields,
    );
  }
  const raw = result.detail === undefined || result.detail === null ? "" : String(result.detail);
  const detail = raw ? (codeDetail ? codeBlock(raw, 3500) : esc(raw)) : "";
  if (result.ok === false || result.status === "failed") {
    return error(`${title}: failed`, `${what}\n\n${detail || "The server reported a failure (no detail)."}`, fields);
  }
  if (result.status === "queued") {
    // The game says why it parked it (offline, banned, never joined...); only fall back to a generic line.
    const why = detail || "The player can't receive it right now (usually: they're offline). It's parked and arrives when they next join.";
    const cancel = field("Cancel it", `In game: ${IN_GAME_DELIVERIES}`, false);
    return info(`${title}: parked`, `${what}\n\n${why}`, [...fields, cancel]);
  }
  return ok(`${title}: done`, `${what}${detail ? `\n\n${detail}` : ""}`, fields);
}
