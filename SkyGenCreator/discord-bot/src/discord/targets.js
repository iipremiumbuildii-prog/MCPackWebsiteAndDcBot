// Target selection shared by /give, /mcban, /mcunban, /mckick, /whois: a Discord member (through their
// link) OR a typed Minecraft name. Produces the contract's target object { playerId?, name }.

import { cleanMcName, esc } from "./format.js";
import { statusOf } from "./context.js";

export const MEMBER_OPT = "member";
export const NAME_OPT = "mcname";

/** Adds the two optional target options to a slash command or subcommand builder. */
export function addTargetOptions(builder, verb = "target") {
  return builder
    .addUserOption((o) => o.setName(MEMBER_OPT).setDescription(`Discord member to ${verb} (must be linked)`))
    .addStringOption((o) =>
      o.setName(NAME_OPT).setDescription(`...or their Minecraft name`).setMinLength(1).setMaxLength(32).setAutocomplete(true),
    );
}

/**
 * Reads the member/mcname options. Returns
 * { ok: true, target: { playerId?, name }, link, label, user } or { ok: false, error }.
 * required=false allows neither (the caller then uses the interaction user).
 */
export async function resolveTarget(interaction, ctx, { required = true } = {}) {
  const user = interaction.options.getUser(MEMBER_OPT);
  const rawName = interaction.options.getString(NAME_OPT);
  if (user && rawName) return { ok: false, error: "Pick a member **or** a Minecraft name, not both." };
  if (!user && !rawName) {
    if (!required) return { ok: true, none: true };
    return { ok: false, error: "Who? Pick a `member` (linked) or type an `mcname`." };
  }
  if (user) {
    if (user.bot) return { ok: false, error: "Bots don't have Minecraft accounts." };
    const link = await ctx.store.links.byDiscord(user.id);
    if (!link) {
      return {
        ok: false,
        error: `<@${user.id}> hasn't linked a Minecraft account yet. They can use **/connect**, or you can type their name in \`mcname\` instead.`,
      };
    }
    return { ok: true, user, link, target: { playerId: link.playerId, name: link.name }, label: `${esc(link.name)} (<@${user.id}>)` };
  }
  const name = cleanMcName(rawName);
  if (!name) return { ok: false, error: "That doesn't look like a Minecraft name (letters, numbers, spaces, _ - # . up to 32)." };
  const link = await ctx.store.links.byName(name);
  if (link) {
    return {
      ok: true,
      link,
      target: { playerId: link.playerId, name: link.name },
      label: link.discordId ? `${esc(link.name)} (<@${link.discordId}>)` : esc(link.name),
    };
  }
  return { ok: true, link: null, target: { name }, label: esc(name) };
}

function linkedNames(ctx) {
  try {
    const all = typeof ctx.store?.links?.all === "function" ? ctx.store.links.all() : [];
    return Array.isArray(all) ? all.map((l) => l?.name).filter((n) => typeof n === "string" && n) : [];
  } catch {
    return [];
  }
}

/**
 * Autocomplete for the mcname option: online players first, then linked players (so an offline player's
 * exact name can be picked instead of typed - a typo would park a delivery for a player who never comes),
 * then the typed text itself.
 */
export function nameChoices(ctx, typed) {
  const q = String(typed ?? "").toLowerCase();
  const byName = (a, b) => a.localeCompare(b);
  const seen = new Set();
  const choices = [];
  const add = (n, tag) => {
    const key = n.toLowerCase();
    if (seen.has(key) || !key.includes(q) || choices.length >= 24) return;
    seen.add(key);
    choices.push({ name: tag ? `${n} (${tag})`.slice(0, 100) : n, value: n });
  };
  for (const n of [...(statusOf(ctx).names ?? [])].sort(byName)) add(n, "online");
  for (const n of linkedNames(ctx).sort(byName)) add(n, "linked");
  const clean = cleanMcName(typed);
  if (clean && !seen.has(clean.toLowerCase())) choices.push({ name: clean, value: clean });
  return choices.slice(0, 25);
}
