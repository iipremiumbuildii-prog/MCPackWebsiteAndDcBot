// /generate prompt:<text> [for] [uses] [expires] [note] - staff make a redeem code for Minecraft (for example
// after someone bought something). The prompt is read by a simple parser (discord/redeem-grammar.js, no AI);
// a paid class or Donator tier is said in words ("hollowborn class", "donator 2") and becomes its donation
// package (discord/redeem-products.js), and the prompt may say the restrictions too ("3 uses", "for Steve",
// "expires 7d") - the same as the options; saying one differently in both is refused.
// Flow: parse -> private preview with Confirm / Cancel (only the staff member who ran it, 2 minutes) -> on
// Confirm the code is made (SG-XXXX-XXXX, crypto random), saved, and sent to the game as `code.create`; the
// reply shows the code + "active" when the game confirms or "queued" until the server syncs. The log channel
// gets the action with the code masked (SG-XXXX-****). See GENERATE_CODES_SPEC.md.

import crypto from "node:crypto";
import { SlashCommandBuilder, InteractionContextType, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { error, muted, info, replyOf, editOf, field } from "../discord/embeds.js";
import { cleanChatText, cleanMcName, parseDuration, formatDuration, esc, actorTag } from "../discord/format.js";
import { requireLevel, isStaff } from "../discord/permissions.js";
import { nameChoices } from "../discord/targets.js";
import { getPackages } from "../discord/settings.js";
import { statusOf } from "../discord/context.js";
import { parsePrompt, promptChoices, GRAMMAR_HELP, PROMPT_MAX } from "../discord/redeem-grammar.js";
import { productNote } from "../discord/redeem-products.js";
import { codeFields, rewardLines, createdEmbed, createdLog } from "../discord/redeem-view.js";
import { COMMON_ITEMS, refreshPackages } from "./give.js";
import { REDEEM_LIMITS } from "../bridge/protocol.js";

export const BUTTON_PREFIX = "sgcode:";
export const DRAFT_MS = 2 * 60 * 1000;
/** Discord lets the bot edit a reply for 15 minutes; a late game answer still updates it within that. */
export const REPLY_KEEP_MS = 14 * 60 * 1000;
export const DEFAULT_EXPIRES = "30d";
const MIN_EXPIRES_S = 60;
const MAX_EXPIRES_S = 365 * 86400;

export const data = new SlashCommandBuilder()
  .setName("generate")
  .setDescription("Staff: make a redeem code for Minecraft (e.g. after a purchase)")
  .setContexts(InteractionContextType.Guild)
  .addStringOption((o) =>
    o.setName("prompt").setDescription("What it gives, e.g. hollowborn class | donator 2 | money:50k item:diamond x5 | 3 uses for Steve")
      .setRequired(true).setMaxLength(PROMPT_MAX).setAutocomplete(true),
  )
  .addStringOption((o) => o.setName("for").setDescription("Only this player may redeem it (linked member or Minecraft name). Empty = anyone").setMaxLength(40).setAutocomplete(true))
  .addIntegerOption((o) => o.setName("uses").setDescription(`How many times it can be redeemed (1-${REDEEM_LIMITS.uses}, default 1)`).setMinValue(1).setMaxValue(REDEEM_LIMITS.uses))
  .addStringOption((o) => o.setName("expires").setDescription("Valid for, e.g. 30m, 12h, 7d (default 30d, max 365d)").setMaxLength(20))
  .addStringOption((o) => o.setName("note").setDescription("Private note for staff, e.g. the order number").setMaxLength(REDEEM_LIMITS.note));

/** for: "" -> anyone; "<@id>" / an id -> that member's link; else a Minecraft name. -> { forPlayer } | { error } */
export function resolveFor(ctx, raw) {
  const text = String(raw ?? "").trim();
  if (!text) return { forPlayer: null, label: "Anyone" };
  const mention = /^<@!?(\d{15,25})>$/.exec(text) ?? /^(\d{15,25})$/.exec(text);
  if (mention) {
    const link = ctx.store.links.byDiscord(mention[1]);
    if (!link) return { error: `<@${mention[1]}> hasn't linked a Minecraft account. Type their Minecraft name in \`for\` instead.` };
    return { forPlayer: { playerId: link.playerId, name: link.name } };
  }
  const name = cleanMcName(text.replace(/^@/, ""));
  if (!name) return { error: "`for` must be a linked member or a Minecraft name (letters, numbers, spaces, _ - # . up to 32)." };
  const byName = ctx.store.links.byName(name);
  if (byName) return { forPlayer: { playerId: byName.playerId, name: byName.name } };
  const byTag = (ctx.store.links.all?.() ?? []).find((l) => l.discordTag && l.discordTag.toLowerCase() === name.toLowerCase());
  if (byTag && text.startsWith("@")) return { forPlayer: { playerId: byTag.playerId, name: byTag.name } };
  return { forPlayer: { name } };
}

/**
 * One restriction from the option or the prompt (either may be empty). -> { value } | { error } when both say it
 * differently (`same` compares them).
 */
function either(name, option, prompt, same) {
  const has = (v) => v !== null && v !== undefined && String(v).trim() !== "";
  if (has(option) && has(prompt) && !same(option, prompt)) {
    return { error: `\`${name}\` is ${esc(String(option))} but the prompt says ${esc(String(prompt))} - say it in one place.` };
  }
  return { value: has(option) ? option : has(prompt) ? prompt : null };
}

/** Reads every option -> { draft } | { error, grammar? }. */
export function buildDraft(options, ctx) {
  const parsed = parsePrompt(options.getString("prompt"), { packages: getPackages(ctx).list });
  if (!parsed.ok) return { error: parsed.error, grammar: true };
  const said = parsed.restrictions ?? {};
  const forPick = either("for", options.getString("for"), said.forName, (a, b) => a.trim().replace(/^@/, "").toLowerCase() === b.trim().replace(/^@/, "").toLowerCase());
  const usesPick = either("uses", options.getInteger("uses"), said.uses, (a, b) => Number(a) === Number(b));
  const expiresPick = either("expires", options.getString("expires"), said.expires, (a, b) => parseDuration(String(a).trim()) === parseDuration(String(b).trim()));
  const clash = forPick.error ?? usesPick.error ?? expiresPick.error;
  if (clash) return { error: clash };
  const who = resolveFor(ctx, forPick.value);
  if (who.error) return { error: who.error };
  const uses = usesPick.value ?? 1;
  if (!Number.isInteger(uses) || uses < 1 || uses > REDEEM_LIMITS.uses) return { error: `uses must be 1-${REDEEM_LIMITS.uses}.` };
  const expiresText = String(expiresPick.value ?? "").trim() || DEFAULT_EXPIRES;
  const seconds = parseDuration(expiresText);
  if (!seconds || seconds < MIN_EXPIRES_S || seconds > MAX_EXPIRES_S) {
    return { error: `\`expires\` must be a time like 30m, 12h or 7d (1 minute to 365 days). Codes always expire.` };
  }
  const note = cleanChatText(options.getString("note"), REDEEM_LIMITS.note);
  return { draft: { rewards: parsed.rewards, forPlayer: who.forPlayer, uses, expiresInMs: seconds * 1000, note } };
}

function buttons(token) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}ok:${token}`).setLabel("Create code").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}no:${token}`).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
  );
}

export function previewEmbed(d) {
  const fields = codeFields({ ...d, expiresAt: null }).filter((f) => f.name !== "Expires");
  fields.splice(2, 0, field("Expires", `${formatDuration(d.expiresInMs / 1000)} after you confirm`));
  const withClass = d.rewards.some((r) => r.kind === "package" && /^class_/.test(r.package)); // Donator III's class of choice
  const notes = d.rewards.map((r) => (r.kind === "package" ? productNote(r.package, { withClass }) : null)).filter(Boolean);
  const inGame = notes.length ? `\n\n**In game**\n${notes.map((n) => `- ${n}`).join("\n")}` : "";
  return info("Make this code?", `**Rewards**\n${rewardLines(d.rewards)}${inGame}\n\nCheck it, then press **Create code** (within 2 minutes).`, fields);
}

function pruneDrafts(ctx) {
  const now = Date.now();
  for (const [token, d] of ctx.state.codeDrafts) if (now - d.at > DRAFT_MS) ctx.state.codeDrafts.delete(token);
  for (const [id, r] of ctx.state.codeReplies) if (now - r.at > REPLY_KEEP_MS) ctx.state.codeReplies.delete(id);
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const built = buildDraft(interaction.options, ctx);
  if (built.error) {
    const text = built.grammar ? `${built.error}\n\n**How to write a prompt**\n${GRAMMAR_HELP}` : built.error;
    await interaction.reply(replyOf(error("Can't make that code", text)));
    return;
  }
  pruneDrafts(ctx);
  const token = crypto.randomBytes(8).toString("hex");
  ctx.state.codeDrafts.set(token, { userId: interaction.user.id, draft: built.draft, at: Date.now() });
  await interaction.reply({ ...replyOf(previewEmbed(built.draft)), components: [buttons(token)] });
}

const closed = (embed) => ({ ...editOf(embed), components: [] });

/** Saves the code and queues code.create in one store write. -> { rec, cmd } (throws when it can't). */
function makeCode(ctx, draft, user) {
  const tx = typeof ctx.store.transaction === "function" ? (fn) => ctx.store.transaction(fn) : (fn) => fn();
  let rec;
  try {
    return tx(() => {
      const fields = { rewards: draft.rewards, forPlayer: draft.forPlayer, uses: draft.uses, expiresAt: Date.now() + draft.expiresInMs, note: draft.note };
      rec = ctx.store.redeem.create({ ...fields, by: actorTag(user), byId: user.id });
      const cmd = ctx.bridge.send({ type: "code.create", by: actorTag(user), code: rec.code, ...fields });
      return { rec: ctx.store.redeem.attach(rec.code, cmd.id), cmd };
    });
  } catch (err) {
    if (rec) ctx.store.redeem.discard(rec.code);
    throw err;
  }
}

/** Confirm / Cancel on the preview (custom id sgcode:ok:<token> / sgcode:no:<token>). */
export async function onButton(interaction, ctx) {
  const [, action, token] = String(interaction.customId).split(":");
  const d = ctx.state.codeDrafts.get(token);
  if (!d || Date.now() - d.at > DRAFT_MS) {
    ctx.state.codeDrafts.delete(token);
    return interaction.update(closed(muted("Preview expired", "Nothing was made. Run /generate again.")));
  }
  if (interaction.user?.id !== d.userId) {
    return interaction.reply(replyOf(error("Not yours", "Only the staff member who ran /generate can confirm or cancel it.")));
  }
  ctx.state.codeDrafts.delete(token); // one click only: a double click can never make two codes
  if (!isStaff(interaction, ctx)) return interaction.update(closed(error("Not allowed", "You're no longer staff, so no code was made.")));
  if (action !== "ok") return interaction.update(closed(muted("Cancelled", "No code was made.")));

  let made;
  try {
    made = makeCode(ctx, d.draft, interaction.user);
  } catch (err) {
    const why = err?.name === "ProtocolError" || err?.code === "INVALID" ? `The code was rejected: ${esc(err.message)}` : "The bot couldn't save the code, so nothing was made. Try again.";
    if (!(err?.name === "ProtocolError" || err?.code === "INVALID")) ctx.log.error(`[discord] /generate failed: ${err?.stack ?? err}`);
    return interaction.update(closed(error("No code made", why)));
  }
  const { rec, cmd } = made;
  void ctx.audit.send(createdLog(rec, interaction.user));
  if (!statusOf(ctx).connected) {
    await interaction.update(closed(createdEmbed(rec)));
    ctx.state.codeReplies.set(cmd.id, { interaction, at: Date.now() });
    return undefined;
  }
  await interaction.update(closed(createdEmbed(rec, { phase: "sending" })));
  const result = await ctx.results.wait(cmd.id, ctx.resultWaitMs);
  if (!result) ctx.state.codeReplies.set(cmd.id, { interaction, at: Date.now() });
  // The bridge already saved the result; this only matters for a bridge that doesn't (tests, older cores).
  if (result && ctx.store.redeem.get(rec.code)?.status === "pending") {
    ctx.store.redeem.setCreateResult(rec.code, result.ok !== false && result.status !== "failed", result.detail);
  }
  await interaction.editReply(closed(createdEmbed(ctx.store.redeem.get(rec.code) ?? rec)));
  return undefined;
}

/** Linked players matched by Discord name too, so staff can find a buyer by their Discord tag. */
function forChoices(ctx, typed) {
  const choices = nameChoices(ctx, typed);
  const q = String(typed ?? "").replace(/^@/, "").toLowerCase();
  if (!q) return choices;
  for (const l of ctx.store.links.all?.() ?? []) {
    if (choices.length >= 25) break;
    if (!l.discordTag?.toLowerCase().includes(q) || choices.some((c) => c.value === l.name)) continue;
    choices.push({ name: `${l.name} (Discord @${l.discordTag})`.slice(0, 100), value: l.name });
  }
  return choices.slice(0, 25);
}

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  const focused = interaction.options.getFocused(true);
  if (focused.name === "prompt") {
    refreshPackages(ctx);
    return interaction.respond(promptChoices(focused.value, { packages: getPackages(ctx).list, items: COMMON_ITEMS }));
  }
  if (focused.name === "for") return interaction.respond(forChoices(ctx, focused.value));
  return interaction.respond([]);
}
