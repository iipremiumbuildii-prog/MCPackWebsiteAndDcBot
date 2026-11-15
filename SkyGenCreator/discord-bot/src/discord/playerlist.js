// The live player list: one bot message in the channel chosen with /setup playerlist-channel (e.g. "world
// players") that always shows who is online on the Minecraft server. The bot only ever EDITS that message:
// its id is saved (a restart edits the same one), a lost id is found again by scanning the channel for the
// bot's own list, and a deleted message is posted again. Updates come from the bridge's "status" events
// (every 30 s) and join/leave events right away, at most one edit per 5 s (changes in between are merged into
// the next edit). A 30 s tick turns the list into "Server offline" when the bridge has been silent > 2 min.
// The online/offline rule, the name sorting and the name list are shared with the community status board.
// Every update also feeds the live count channel in the same category (discord/playercount.js).

import { makeEmbed, field, NO_MENTIONS } from "./embeds.js";
import { SETTING, getId, getSetting, setSetting } from "./settings.js";
import { snapshot, nameList } from "../community/status.js";
import { ts } from "./format.js";
import { createPlayercount } from "./playercount.js";

export const EDIT_GAP_MS = 5000;
export const TICK_MS = 30_000;
/** An unchanged list is still re-edited this often, so "Updated" never looks stale. */
export const REFRESH_MS = 10 * 60_000;
export const MESSAGE_KEY = "discord.playerlistMessage"; // { channelId, messageId }
const TITLE_RE = /^(🟢 Online now|🔴 Server offline)/;

/** The message content for a snapshot (see community/status.js snapshot()). */
export function playerlistEmbed(snap, now = Date.now()) {
  if (!snap.online) {
    return makeEmbed("error", "🔴 Server offline", "The Minecraft server hasn't talked to the bot for over 2 minutes. This list comes back by itself when it does.", [
      field("Last seen", snap.lastHeard ? ts(snap.lastHeard) : "never"),
      field("Updated", ts(now)),
    ]);
  }
  const names = snap.names.length ? nameList(snap.names, 3900) : "Nobody is online right now. Hop on and be the first!";
  return makeEmbed("ok", `🟢 Online now: ${snap.count}`, names, [field("Updated", ts(snap.lastHeard || now))]);
}

/** opts: now, gapMs, counter (options for the live count channel, see createPlayercount). */
export function createPlayerlist(ctx, { now = Date.now, gapMs = EDIT_GAP_MS, counter: counterOpts = {} } = {}) {
  const counter = createPlayercount(ctx, { now, ...counterOpts });
  let current = null; // { online: [names], max, tps, at } - the last status event, kept current by join/leave
  let message = null;
  let lastSig = null;
  let lastEditAt = 0;
  let timer = null;
  let busy = false;
  let dirty = false;

  const view = () => snapshot({ bridge: ctx.bridge, lastStatus: current, now });

  async function findOwn(channel) {
    const saved = getSetting(ctx.store, MESSAGE_KEY, null);
    if (saved?.channelId === channel.id && saved.messageId && channel.messages) {
      const hit = channel.messages.cache?.get?.(saved.messageId) ?? (await channel.messages.fetch(saved.messageId).catch(() => null));
      if (hit) return hit;
    }
    // The id was lost (new data folder): reuse the bot's own list from the last messages instead of posting another.
    const me = ctx.client?.user?.id;
    if (!me || typeof channel.messages?.fetch !== "function") return null;
    const recent = await channel.messages.fetch({ limit: 25 }).catch(() => null);
    const list = recent ? [...(recent.values?.() ?? recent)] : [];
    return list.find((m) => m?.author?.id === me && TITLE_RE.test(m.embeds?.[0]?.title ?? m.embeds?.[0]?.data?.title ?? "")) ?? null;
  }

  /** One update now (no rate limit). -> "edited" | "posted" | "unchanged" | "off" | "failed" */
  async function flush() {
    if (!getId(ctx.store, SETTING.playerlistChannel) || !ctx.client) return "off";
    const channel = await ctx.audit.channelFor(SETTING.playerlistChannel);
    if (!channel) return "failed";
    const t = now();
    const snap = view();
    const result = await updateMessage(channel, snap, t);
    await counter.sync(channel, snap); // the count in the section's channel list (renames are throttled, never throws)
    return result;
  }

  async function updateMessage(channel, snap, t) {
    const sig = JSON.stringify([snap.online, snap.names]);
    if (message && message.channelId !== channel.id) message = null;
    if (sig === lastSig && message && t - lastEditAt < REFRESH_MS) return "unchanged";
    const payload = { embeds: [playerlistEmbed(snap, t)], allowedMentions: NO_MENTIONS };
    message ??= await findOwn(channel);
    if (message) {
      try {
        await message.edit(payload);
        lastSig = sig;
        lastEditAt = t;
        if (getSetting(ctx.store, MESSAGE_KEY, null)?.messageId !== message.id) await setSetting(ctx.store, MESSAGE_KEY, { channelId: channel.id, messageId: message.id });
        return "edited";
      } catch (err) {
        ctx.log.debug(`[discord] player list edit failed (${err?.message ?? err}); posting it again`);
        message = null; // deleted by someone: post a new one below
      }
    }
    try {
      message = await channel.send(payload);
    } catch (err) {
      ctx.log.warn(`[discord] can't post the player list in #${channel.name ?? channel.id}: ${err?.message ?? err} - the bot needs View Channel, Send Messages, Embed Links and Read Message History there`);
      return "failed";
    }
    lastSig = sig;
    lastEditAt = t;
    await setSetting(ctx.store, MESSAGE_KEY, { channelId: channel.id, messageId: message.id });
    return "posted";
  }

  async function run() {
    timer = null;
    if (busy) return;
    busy = true;
    dirty = false;
    try {
      await flush();
    } catch (err) {
      ctx.log.warn(`[discord] player list update failed: ${err?.stack ?? err}`);
    } finally {
      busy = false;
      if (dirty) schedule();
    }
  }

  /** Ask for an update: at most one edit per gapMs, everything asked for in between goes into it. */
  function schedule() {
    dirty = true;
    if (timer || busy) return;
    timer = setTimeout(run, Math.max(0, lastEditAt + gapMs - now()));
    timer.unref?.();
  }

  /** Who is online now: the last status event (kept current), else what the bridge itself last heard. */
  function names() {
    if (Array.isArray(current?.online)) return current.online;
    try {
      const s = ctx.bridge.status?.();
      return Array.isArray(s?.online) ? s.online.filter((n) => typeof n === "string") : [];
    } catch {
      return [];
    }
  }

  return {
    flush,
    schedule,
    counter,
    /** Bridge "status" event { online, max?, tps? } (every 30 s). */
    onStatus(ev) {
      current = { online: Array.isArray(ev?.online) ? ev.online.filter((n) => typeof n === "string").slice(0, 500) : [], max: ev?.max, tps: ev?.tps, at: now() };
      schedule();
    },
    /** A player joined / left: change the list right away instead of waiting for the next status. */
    onJoin(ev) {
      if (typeof ev?.name !== "string" || !ev.name) return;
      if (!names().some((n) => n.toLowerCase() === ev.name.toLowerCase())) current = { ...current, online: [...names(), ev.name], at: now() };
      schedule();
    },
    onLeave(ev) {
      if (typeof ev?.name !== "string") return;
      current = { ...current, online: names().filter((n) => n.toLowerCase() !== ev.name.toLowerCase()), at: now() };
      schedule();
    },
    /** The channel changed (or was turned off): forget the cached message so the next update finds/posts one. */
    reset() {
      message = null;
      lastSig = null;
      counter.reset();
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      counter.stop();
    },
  };
}

/** Attaches the player list to the bridge + a 30 s tick (offline detection). Returns a detach function. */
export function wirePlayerlist(ctx, opts = {}) {
  const list = createPlayerlist(ctx, opts);
  ctx.playerlist = list;
  const b = ctx.bridge;
  const on = { status: (e) => list.onStatus(e), join: (e) => list.onJoin(e), leave: (e) => list.onLeave(e), connected: () => list.schedule(), disconnected: () => list.schedule() };
  for (const [name, fn] of Object.entries(on)) b.on(name, fn);
  const tick = setInterval(() => list.schedule(), opts.tickMs ?? TICK_MS);
  tick.unref?.();
  return () => {
    clearInterval(tick);
    list.stop();
    for (const [name, fn] of Object.entries(on)) (typeof b.off === "function" ? b.off : b.removeListener).call(b, name, fn);
    if (ctx.playerlist === list) ctx.playerlist = null;
  };
}
