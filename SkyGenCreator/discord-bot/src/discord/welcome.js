// Welcome card: when someone joins the Discord server, the bot posts "Welcome to PREMIUM SKYGEN, @member!" with a
// picture (discord/welcome-card.js) in the welcome channel - the one set with /setup welcome-channel, else the
// channel named like "👋・welcome". On by default; /setup welcome turns it off and moves the avatar circle for a
// custom template. Needs the Server Members Intent (member joins are only sent with it).

import { resolveChannel } from "../community/config.js";
import { renderWelcomeCard, fetchAvatar, DEFAULT_CIRCLE, DEFAULT_NAME_SPOT } from "./welcome-card.js";
import { getSetting } from "./settings.js";

export const WELCOME_KEY = "discord.welcome"; // { enabled, channelId, circle: { x, y, r }, serverName }
export const SERVER_NAME = "PREMIUM SKYGEN";
const DEDUPE_MS = 10 * 60_000;

/** The welcome settings with defaults filled in. */
export function welcomeSettings(store) {
  const s = getSetting(store, WELCOME_KEY, null) ?? {};
  const c = s.circle ?? {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    enabled: s.enabled !== false,
    channelId: typeof s.channelId === "string" && /^\d{15,25}$/.test(s.channelId) ? s.channelId : null,
    circle: { x: num(c.x, DEFAULT_CIRCLE.x), y: num(c.y, DEFAULT_CIRCLE.y), r: num(c.r, DEFAULT_CIRCLE.r) },
    nameSpot: { ...DEFAULT_NAME_SPOT },
    serverName: typeof s.serverName === "string" && s.serverName.trim() ? s.serverName.trim().slice(0, 40) : SERVER_NAME,
  };
}

/** The welcome channel: the configured one, else the first text channel named like "welcome". */
export async function welcomeChannel(ctx, guild, cfg = welcomeSettings(ctx.store)) {
  if (cfg.channelId) {
    const c = ctx.client;
    const ch = guild?.channels?.cache?.get?.(cfg.channelId) ?? c?.channels?.cache?.get?.(cfg.channelId) ?? (await c?.channels?.fetch?.(cfg.channelId).catch(() => null));
    return ch && typeof ch.send === "function" ? ch : null;
  }
  return resolveChannel(guild, null, "welcome");
}

/** The message: a line mentioning only that member + the card (no card if drawing failed). */
export async function welcomePayload(ctx, member, cfg = welcomeSettings(ctx.store), opts = {}) {
  const n = Number(member.guild?.memberCount) || 0;
  const name = member.displayName ?? member.user?.globalName ?? member.user?.username ?? "New member";
  let card = null;
  try {
    const avatar = await fetchAvatar(member, opts);
    card = await renderWelcomeCard({ name, memberNumber: n, avatar, circle: cfg.circle, nameSpot: cfg.nameSpot, serverName: cfg.serverName, ...(opts.background === undefined ? {} : { background: opts.background }) });
  } catch (err) {
    ctx.log.warn(`[discord] couldn't draw the welcome card: ${err?.stack ?? err}`);
  }
  return {
    content: `Welcome to ${cfg.serverName}, <@${member.id}>!${n ? ` You're member #${n}.` : ""}`,
    allowedMentions: { users: [member.id] },
    files: card ? [{ attachment: card.png, name: "welcome.png" }] : [],
    card,
  };
}

/** Discord "member joined" -> the welcome post. Returns the payload sent, or null (off, bot, no channel...). */
export async function onMemberJoin(ctx, member, opts = {}) {
  if (!member || member.user?.bot || member.guild?.id !== ctx.config.guildId) return null;
  const cfg = welcomeSettings(ctx.store);
  if (!cfg.enabled) return null;
  const seen = (ctx.state.welcomed ??= new Map());
  const now = Date.now();
  if (now - (seen.get(member.id) ?? 0) < DEDUPE_MS) return null; // join, leave, join again: one card
  const ch = await welcomeChannel(ctx, member.guild, cfg);
  if (!ch) {
    ctx.log.debug("[discord] no welcome channel (set one with /setup welcome-channel)");
    return null;
  }
  seen.set(member.id, now);
  if (seen.size > 2000) for (const [id, at] of seen) if (now - at > DEDUPE_MS) seen.delete(id);
  const { card, ...payload } = await welcomePayload(ctx, member, cfg, opts);
  try {
    await ch.send(payload);
  } catch (err) {
    ctx.log.warn(`[discord] can't post the welcome card in #${ch.name ?? ch.id}: ${err?.message ?? err} - the bot needs View Channel, Send Messages and Attach Files there`);
    return null;
  }
  return { ...payload, card };
}
