// The ticket panel: one embed with the four ticket buttons, kept in the report channel and the tickets channel.
// The report channel is also a chat, so the panel is kept easy to find: it is posted again at the bottom (the old
// one deleted) when `buryAfter` messages are below it, or when the channel has gone quiet with the panel not at
// the bottom. A deleted panel comes back. Every check is one "latest 50 messages" read per channel, re-posts are
// rate limited per channel, and there is never more than one of our panels in a channel (extras are deleted).
// The message ids are saved, so a restart reuses the same panels.

import { ActionRowBuilder, ButtonBuilder, EmbedBuilder, PermissionFlagsBits as P } from "discord.js";
import { NO_MENTIONS } from "../discord/embeds.js";
import { PREFIX, TICKET_TYPES, TYPE_KEYS, getState, missingPerms, mutateState } from "./config.js";

export const OPEN_ID = `${PREFIX}open`; // sgtk:open:<type>
export const HISTORY = 50; // messages read per check
export const QUIET_MS = 15 * 60_000; // channel quiet this long and the panel isn't last -> move it down
export const BURY_GAP_MS = 5 * 60_000; // at most one "buried" re-post per channel per 5 minutes
export const MISSING_GAP_MS = 60_000; // a deleted panel comes back at most once a minute
export const FAIL_GAP_MS = 5 * 60_000; // after a failed post, wait before trying again
export const UNSURE_MAX_MS = 30 * 60_000; // Discord can't say whether the saved panel exists: post anyway after this

/** The panel message. */
export function panelPayload(serverName = "PREMIUM SKYGEN") {
  const lines = TYPE_KEYS.map((k) => {
    const t = TICKET_TYPES[k];
    return `${t.emoji} **${t.label}** - ${t.about}`;
  });
  const embed = new EmbedBuilder()
    .setColor(0xf5a623)
    .setTitle(`🎫 ${serverName} Tickets`)
    .setDescription(
      [
        "Need staff? Press a button below and fill in the short form.",
        "A **private thread** opens that only you and staff can see.",
        "",
        ...lines,
        "",
        "Please don't post reports in chat - use a ticket so staff see it.",
      ].join("\n"),
    )
    .setFooter({ text: "One open ticket per type. Fake or troll tickets are punished." });
  const row = new ActionRowBuilder().addComponents(
    TYPE_KEYS.map((k) => {
      const t = TICKET_TYPES[k];
      return new ButtonBuilder().setCustomId(`${OPEN_ID}:${k}`).setLabel(t.label).setEmoji(t.emoji).setStyle(t.style);
    }),
  );
  return { embeds: [embed], components: [row], allowedMentions: NO_MENTIONS };
}

function customIds(message) {
  const out = [];
  for (const row of message?.components ?? []) {
    const json = typeof row?.toJSON === "function" ? row.toJSON() : row;
    for (const c of json?.components ?? []) out.push(c?.custom_id ?? c?.customId ?? "");
  }
  return out;
}

/** True for a ticket panel posted by the bot (`botId`). */
export function isOurPanel(message, botId) {
  return Boolean(botId) && message?.author?.id === botId && customIds(message).some((id) => id.startsWith(`${OPEN_ID}:`));
}

const newestFirst = (a, b) => {
  const x = BigInt(a.id);
  const y = BigInt(b.id);
  return x === y ? 0 : x < y ? 1 : -1;
};

async function latest(channel) {
  const got = await channel.messages.fetch({ limit: HISTORY });
  const list = [...(typeof got?.values === "function" ? got.values() : got ?? [])].filter((m) => m?.id);
  return list.sort(newestFirst);
}

/** Our saved panel by id -> { message } | { gone: true } (deleted) | { unsure: true } (can't tell right now). */
async function lookup(channel, id) {
  if (!id) return { gone: true };
  try {
    const message = await channel.messages.fetch({ message: id, force: true });
    return message ? { message } : { gone: true };
  } catch (err) {
    return err?.code === 10008 || /unknown message/i.test(String(err?.message)) ? { gone: true } : { unsure: true };
  }
}

const byId = async (channel, id) => (await lookup(channel, id)).message ?? null;

/** Discord answers a history read WITHOUT Read Message History with an empty list (no error), so check first. */
const historyBlocked = (channel) =>
  missingPerms(channel, channel?.guild?.members?.me, [[P.ViewChannel, "View Channel"], [P.ReadMessageHistory, "Read Message History"]]).length > 0;

async function remove(message) {
  try {
    await message.delete();
    return true;
  } catch {
    return false; // already gone, or not ours
  }
}

/**
 * Keeps panels right. deps: { ctx, now, warnOnce(key, text), botId(), serverName() }.
 * -> { ensure(channel, { force }) -> "ok" | "posted" | "reposted" | "waiting" | "failed", removeExcept(ids), forget(channelId) }
 */
export function createPanels(deps) {
  const { ctx, now } = deps;
  const lastPost = new Map(); // channelId -> time of our last post (rate limit)
  const failedAt = new Map();
  const unsureSince = new Map(); // channelId -> since when Discord couldn't say whether our saved panel exists

  const saveRef = (channelId, messageId) =>
    mutateState(ctx.store, (s) => {
      s.panels[channelId] = { messageId, at: now() };
    });

  async function post(channel, old, reason) {
    let message;
    try {
      message = await channel.send(panelPayload(deps.serverName()));
    } catch (err) {
      failedAt.set(channel.id, now());
      deps.warnOnce(`panel-send:${channel.id}`, `[tickets] can't post the ticket panel in #${channel.name ?? channel.id}: ${err?.message ?? err} - the bot needs View Channel, Send Messages and Embed Links there (the owner grants them)`);
      return "failed";
    }
    lastPost.set(channel.id, now());
    failedAt.delete(channel.id);
    saveRef(channel.id, message.id);
    if (old && old.id !== message.id) await remove(old); // new one first, so the channel is never without a panel
    ctx.log.debug?.(`[tickets] ticket panel ${reason} in #${channel.name ?? channel.id}`);
    return old ? "reposted" : "posted";
  }

  const since = (map, id) => now() - (map.get(id) ?? -Infinity);

  async function ensure(channel, { force = false, buryAfter = 8 } = {}) {
    if (!channel?.messages || typeof channel.send !== "function") return "failed";
    if (since(failedAt, channel.id) < FAIL_GAP_MS && !force) return "waiting";
    const me = deps.botId();
    if (!me) return "waiting"; // can't tell our panels from others yet
    const saved = getState(ctx.store).panels[channel.id]?.messageId ?? null;
    let list = null;
    const readWarn = (why) => deps.warnOnce(`panel-read:${channel.id}`, `[tickets] can't read #${channel.name ?? channel.id} (${why}) - the bot needs Read Message History there to keep the ticket panel at the bottom (the owner grants it)`);
    if (historyBlocked(channel)) readWarn("no Read Message History");
    else {
      try {
        list = await latest(channel);
      } catch (err) {
        readWarn(err?.message ?? err);
      }
    }

    if (!list) {
      // Can't read the channel (no Read Message History), so we can't tell whether our panel is still there:
      // keep the one we posted rather than posting a new one every minute.
      if (saved) return "ok";
      if (since(lastPost, channel.id) < MISSING_GAP_MS) return "waiting";
      return post(channel, null, "posted (history unreadable)");
    }

    const own = list.filter((m) => isOurPanel(m, me));
    const keep = (saved && own.find((m) => m.id === saved)) ?? own[0] ?? null;
    for (const m of own) if (m !== keep) await remove(m); // never two of our panels in one channel

    if (!keep) {
      // Deleted, or buried deeper than we read: post a fresh one (and drop the old one if it still exists).
      if (since(lastPost, channel.id) < MISSING_GAP_MS && !force) return "waiting";
      const found = await lookup(channel, saved);
      if (found.unsure) {
        // Can't tell whether the saved one still exists: don't risk a second panel - but not forever.
        if (!unsureSince.has(channel.id)) unsureSince.set(channel.id, now());
        if (since(unsureSince, channel.id) < UNSURE_MAX_MS) return "waiting";
      }
      unsureSince.delete(channel.id);
      return post(channel, found.message ?? null, found.message ? "moved down (deeply buried)" : "posted");
    }
    unsureSince.delete(channel.id);
    if (keep.id !== saved) saveRef(channel.id, keep.id); // found again after a lost id

    const below = list.indexOf(keep); // messages newer than the panel
    const newest = list[0];
    const quietFor = now() - Number(newest?.createdTimestamp ?? now());
    const buried = below >= buryAfter;
    const quiet = below > 0 && quietFor >= QUIET_MS;
    if (!force && !buried && !quiet) return "ok";
    if (!force && since(lastPost, channel.id) < (buried ? BURY_GAP_MS : QUIET_MS)) return "waiting";
    return post(channel, keep, force ? "re-posted (asked)" : buried ? `moved down (${below} messages below it)` : "moved down (channel quiet)");
  }

  /** Deletes our panels in channels that no longer get one (channel changed or tickets turned off). */
  async function removeExcept(keepChannelIds, guild) {
    const { panels } = getState(ctx.store);
    let removed = 0;
    for (const [channelId, ref] of Object.entries(panels)) {
      if (keepChannelIds.includes(channelId)) continue;
      const ch = guild?.channels?.cache?.get(channelId) ?? (await guild?.channels?.fetch(channelId).catch(() => null));
      const msg = ch?.messages ? await byId(ch, ref?.messageId) : null;
      if (msg && (await remove(msg))) removed++;
      mutateState(ctx.store, (s) => {
        delete s.panels[channelId];
      });
      lastPost.delete(channelId);
    }
    return removed;
  }

  return { ensure, removeExcept };
}
