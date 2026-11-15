// Game -> Discord for redeem codes: the game's answer to code.create (active / refused) updates the record and
// the staff member's reply (even after the 15 s wait, for up to 14 minutes); code.redeemed and code.revoked
// (an admin revoked it in game) are logged.
// The bridge already saved both in its sync transaction; applying them here again is a no-op for the real
// store and keeps any bridge that doesn't (or a test double) correct.

import { editOf } from "./embeds.js";
import { createdEmbed, redeemedLog, revokedLog } from "./redeem-view.js";
import { REPLY_KEEP_MS } from "../commands/generate.js";

export async function onCodeResult(ctx, evt, cmd) {
  if (cmd?.type !== "code.create" || !ctx.store.redeem) return;
  const ok = evt.ok !== false && evt.status !== "failed";
  const rec = ctx.store.redeem.setCreateResult(cmd.code, ok, evt.detail ?? "");
  const waiting = ctx.state.codeReplies?.get(cmd.id);
  if (!waiting) return;
  ctx.state.codeReplies.delete(cmd.id);
  if (!rec || Date.now() - waiting.at > REPLY_KEEP_MS) return;
  await waiting.interaction
    .editReply({ ...editOf(createdEmbed(rec)), components: [] })
    .catch((err) => ctx.log.debug(`[discord] couldn't update the /generate reply: ${err?.message ?? err}`));
}

export async function onCodeRedeemed(ctx, ev, record) {
  const applied = ctx.store.redeem ? ctx.store.redeem.applyRedeemed(ev) : null;
  const rec = applied?.record ?? record ?? null;
  await ctx.audit.send(redeemedLog(ev, rec));
}

/** An admin revoked a code in game (Discord Link > Codes): mark it revoked here too (idempotent) and log it. */
export async function onCodeRevoked(ctx, ev, record) {
  const applied = ctx.store.redeem ? ctx.store.redeem.revokedInGame(ev.code, ev.by) : null;
  const rec = applied?.record ?? record ?? null;
  await ctx.audit.send(revokedLog(ev, rec));
}
