// How redeem codes look on Discord: status labels, the record embed for /codes info, and log lines. The log
// channel never shows a full code (SG-XXXX-****); only the staff member's private replies do.

import { makeEmbed, field } from "./embeds.js";
import { esc, ts, clip, fmtNumber } from "./format.js";
import { describeRewards } from "./redeem-grammar.js";
import { maskRedeemCode, stateOf } from "../store/redeem.js";

export { maskRedeemCode, stateOf };

export const STATE_LABELS = {
  active: "Active",
  pending: "Queued - works as soon as the server syncs",
  failed: "Failed - the server refused it",
  revoked: "Revoked",
  used: "Used up",
  expired: "Expired",
  missing: "Unknown",
};

const STATE_KIND = { active: "ok", pending: "info", failed: "error", revoked: "muted", used: "muted", expired: "warn" };

export function forText(forPlayer) {
  if (!forPlayer) return "Anyone";
  return esc(forPlayer.name ?? forPlayer.playerId ?? "?");
}

export function usesText(rec) {
  return `${fmtNumber(rec.usesLeft)} of ${fmtNumber(rec.uses)} left`;
}

/** The fields every code view shares (preview, created, info, log). */
export function codeFields(c, { now = Date.now() } = {}) {
  const fields = [field("For", forText(c.forPlayer)), field("Uses", c.usesLeft === undefined ? fmtNumber(c.uses) : usesText(c)), field("Expires", ts(c.expiresAt))];
  if (c.note) fields.push(field("Note", esc(c.note), false));
  if (c.expiresAt && c.expiresAt <= now) fields[2] = field("Expired", ts(c.expiresAt));
  return fields;
}

/** Bullet list of rewards for an embed description. */
export function rewardLines(rewards) {
  return (rewards ?? []).map((r) => `- ${esc(describeRewards([r]))}`).join("\n") || "- nothing";
}

/** /codes info: the full record (shown privately to staff). */
export function recordEmbed(rec, now = Date.now()) {
  const state = stateOf(rec, now);
  const fields = [
    field("Status", STATE_LABELS[state]),
    ...codeFields(rec, { now }),
    field("Made by", esc(rec.by)),
    field("Made", ts(rec.createdAt)),
  ];
  if (rec.detail && state === "failed") fields.push(field("Server said", esc(rec.detail), false));
  if (rec.status === "revoked") fields.push(field("Revoked", `${ts(rec.revokedAt)} by ${esc(rec.revokedBy ?? "-")}`, false));
  const used = (rec.redemptions ?? []).slice(-8);
  if (used.length) fields.push(field("Redeemed by", used.map((r) => `${esc(r.name)} ${ts(r.at)}`).join("\n"), false));
  return makeEmbed(STATE_KIND[state] ?? "info", `Code ${rec.code}`, `**Rewards**\n${rewardLines(rec.rewards)}`, fields);
}

/** One line for /codes list. */
export function listLine(rec, now = Date.now()) {
  const state = stateOf(rec, now);
  const label = state === "pending" ? "Queued" : STATE_LABELS[state];
  return `\`${rec.code}\` **${label}** ${forText(rec.forPlayer)} - ${esc(clip(describeRewards(rec.rewards), 70))} - ${usesText(rec)}, expires ${ts(rec.expiresAt)}`;
}

/** How a player uses a code (shown with the full code so staff can paste it to the buyer). */
// /redeem belongs to the quests module in game, so these codes use /claimcode (BP/scripts/discord/index.js).
export const REDEEM_HOW = "The player types **/claimcode CODE** in Minecraft (or uses **Money & Ranks > Redeem Store Code**). Dashes and case don't matter.";

/**
 * The staff member's private reply after Confirm. phase "sending" while waiting for the game; otherwise the
 * record's state decides (active / queued / failed with the game's reason).
 */
export function createdEmbed(rec, { phase = null, now = Date.now() } = {}) {
  const state = phase === "sending" ? "sending" : stateOf(rec, now);
  const codeBlock = `\`\`\`\n${rec.code}\n\`\`\``;
  const body = `${codeBlock}\n${REDEEM_HOW.replace("CODE", rec.code)}\n\n**Rewards**\n${rewardLines(rec.rewards)}`;
  const fields = codeFields(rec, { now });
  if (state === "sending") return makeEmbed("info", "Code created - sending...", body, [field("Status", "Waiting for the server to confirm..."), ...fields]);
  if (state === "failed") {
    const why = rec.detail ? esc(rec.detail) : "The server refused it (no reason given).";
    return makeEmbed("error", "Code refused by the server", `${codeBlock}\nThis code does **not** work: ${why}\nFix the prompt and run /generate again.`, fields);
  }
  if (state === "active") return makeEmbed("ok", "Code created - active", body, [field("Status", STATE_LABELS.active), ...fields]);
  if (state === "pending") return makeEmbed("info", "Code created - queued", body, [field("Status", STATE_LABELS.pending), ...fields]);
  return makeEmbed(STATE_KIND[state] ?? "info", `Code ${STATE_LABELS[state].toLowerCase()}`, body, fields);
}

/** Log channel: a code was made (masked). */
export function createdLog(rec, actor) {
  return makeEmbed("info", "Redeem code created", `**Rewards**\n${rewardLines(rec.rewards)}`, [
    field("Code", `\`${maskRedeemCode(rec.code)}\``),
    field("Staff", actor ? `<@${actor.id}>` : esc(rec.by)),
    ...codeFields(rec),
  ]);
}

/** Log channel: a player redeemed a code (masked). */
export function redeemedLog(ev, rec) {
  const fields = [field("Code", `\`${maskRedeemCode(ev.code)}\``), field("Player", esc(ev.name)), field("Uses left", fmtNumber(ev.usesLeft))];
  if (rec) fields.push(field("Made by", esc(rec.by)));
  if (rec?.note) fields.push(field("Note", esc(rec.note), false));
  return makeEmbed("ok", "Redeem code used", rec ? `**Rewards**\n${rewardLines(rec.rewards)}` : "A code the bot has no record of (made before this bot's data folder).", fields);
}

/** Log channel: an admin revoked a code in game (masked). */
export function revokedLog(ev, rec) {
  const fields = [field("Code", `\`${maskRedeemCode(ev.code)}\``), field("Revoked by", esc(ev.by))];
  if (rec) fields.push(field("Uses", usesText(rec)), field("Made by", esc(rec.by)));
  if (rec?.note) fields.push(field("Note", esc(rec.note), false));
  const body = rec ? `**Rewards**\n${rewardLines(rec.rewards)}` : "A code the bot has no record of (made before this bot's data folder).";
  return makeEmbed("muted", clip(`Redeem code revoked in game by ${esc(ev.by)}`, 256), body, fields);
}
