// The live player count in the player list's section (the category that holds the player list channel): a voice
// channel at the top of that category named "🟢 Online: 3", or "🔴 Server offline" when the game hasn't talked to
// the bot for 2 minutes, so the count shows in the channel list without opening anything. Nobody can join it or
// type in its chat; who can SEE it is copied from the category. The bot makes it when the player list is set up
// and on start, saves its id (a lost id: its channel is found again by name) and makes it again when it was
// deleted. Discord allows 2 renames per channel per 10 minutes: a change renames at once while that allows,
// otherwise ONE timer renames to the latest count as soon as the window opens - nothing queues up. A 429 waits
// for Discord's retry time (client.js makes channel edits fail fast instead of waiting inside discord.js).
// Without Manage Channels in the category: one clear console line naming it, and the player list keeps working.

import { ChannelType, OverwriteType, PermissionFlagsBits } from "discord.js";
import { getSetting, setSetting } from "./settings.js";
import { clip, esc } from "./format.js";
import { OFFLINE_AFTER_MS } from "../community/status.js";

export const COUNTER_KEY = "discord.playercountChannel"; // { channelId, renames: [ms of its last renames] }
export const RENAME_LIMIT = 2;
export const RENAME_WINDOW_MS = 10 * 60_000;
/** Discord's window starts when a rename reaches it, so renames wait this much longer than the window. */
export const RENAME_MARGIN_MS = 2000;
/** The next try after a failed create, or after a rename that failed for another reason than a 429. */
export const RETRY_MS = 10 * 60_000;
export const COUNTER_RE = /^(🟢 Online: \d+|🔴 Server offline)$/u;
const REASON = "Live player count for the player list (/setup playerlist-channel)";
const UNKNOWN_CHANNEL = 10003;
const MISSING_ACCESS = 50001;
const MISSING_PERMISSIONS = 50013;
const NEED = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.ManageChannels, "Manage Channels"],
  [PermissionFlagsBits.Connect, "Connect"], // Discord wants it to edit a voice channel
];
/** Taken from everyone in the counter: joining it and typing in its chat. */
const LOCKED = PermissionFlagsBits.Connect | PermissionFlagsBits.SendMessages;
/** The bot's own override: it denied Connect to everyone, and editing a voice channel needs Connect. */
const BOT_ALLOW = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.Connect | PermissionFlagsBits.ManageChannels;

export const counterName = (snap) => (snap?.online ? `🟢 Online: ${Number(snap.count) || 0}` : "🔴 Server offline");
const isVoice = (c) => c?.type === ChannelType.GuildVoice;
const listText = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : (a[0] ?? ""));
const isPermError = (err) => err?.code === MISSING_PERMISSIONS || err?.code === MISSING_ACCESS;

function bits(v) {
  try {
    return BigInt(v?.bitfield ?? v ?? 0);
  } catch {
    return 0n;
  }
}

/** ms to wait when `err` is a rate limit (discord.js RateLimitError or an HTTP 429), else null. */
export function rateLimitWait(err) {
  if (err?.status !== 429 && !/^RateLimitError/.test(String(err?.name ?? ""))) return null;
  const waits = [err.retryAfter, err.sublimitTimeout, err.timeToReset, Number(err.rawError?.retry_after) * 1000]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  return Math.min(waits.length ? Math.max(...waits) : 60_000, 2 * RENAME_WINDOW_MS);
}

/**
 * At most `limit` renames per `windowMs`. request(name) renames at once when allowed, otherwise ONE timer renames to
 * the latest requested name when the window opens. One rename in flight at a time, nothing is queued.
 * apply(name) renames, current() is the channel's name now, history = when its last renames went out (onHistory
 * gets every change, to keep it across restarts), onError(err) = a failure that isn't a 429.
 */
export function createRenameThrottle({
  apply,
  current,
  history = [],
  onHistory = () => {},
  onError = () => {},
  now = Date.now,
  limit = RENAME_LIMIT,
  windowMs = RENAME_WINDOW_MS,
  marginMs = RENAME_MARGIN_MS,
  retryMs = RETRY_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let times = (Array.isArray(history) ? history : []).filter(Number.isFinite).slice(-limit);
  let wanted = null;
  let timer = null;
  let busy = false;
  let blockedUntil = 0;
  let stopped = false;

  /** When the next rename may go out. */
  function openAt(t) {
    times = times.filter((x) => t - x < windowMs + marginMs);
    const full = times.length >= limit ? times[times.length - limit] + windowMs + marginMs : 0;
    return Math.max(full, blockedUntil);
  }

  function later(ms) {
    if (timer || stopped) return; // already waiting: it renames to whatever is the latest then
    timer = setTimer(() => {
      timer = null;
      void pump();
    }, Math.max(0, ms));
    timer?.unref?.();
  }

  async function pump() {
    if (busy || stopped || wanted === null || current() === wanted) return;
    const t = now();
    const at = openAt(t);
    if (t < at) return later(at - t);
    busy = true;
    const name = wanted;
    times.push(t);
    onHistory([...times]);
    try {
      await apply(name);
      times[times.length - 1] = Math.max(t, now()); // Discord counted it when it arrived, not when it was sent
      onHistory([...times]);
    } catch (err) {
      const wait = rateLimitWait(err);
      blockedUntil = now() + (wait ?? retryMs); // a 429: Discord says when; anything else: no retry storm
      if (wait === null) onError(err);
    } finally {
      busy = false;
    }
    void pump(); // the count changed while renaming: rename again now, or arm the one timer
  }

  return {
    request(name) {
      wanted = name;
      void pump();
    },
    /** True while a rename is in flight or the trailing timer is armed. */
    get waiting() {
      return busy || Boolean(timer);
    },
    history: () => [...times],
    stop() {
      stopped = true;
      if (timer) clearTimer(timer);
      timer = null;
    },
  };
}

/**
 * The counter's overrides: the category's (so the same people can see it), minus Connect and Send Messages for
 * everyone, plus the bot's own allow. `may` keeps only the permissions the bot may put in an override.
 */
export function counterOverwrites(category, everyoneId, botId, may = -1n) {
  const out = new Map();
  for (const o of category?.permissionOverwrites?.cache?.values?.() ?? []) {
    out.set(o.id, { id: o.id, type: o.type, allow: bits(o.allow) & may & ~LOCKED, deny: bits(o.deny) & may });
  }
  const everyone = out.get(everyoneId) ?? { id: everyoneId, type: OverwriteType.Role, allow: 0n, deny: 0n };
  out.set(everyoneId, { ...everyone, deny: everyone.deny | (LOCKED & may) | PermissionFlagsBits.Connect });
  if (botId) {
    const bot = out.get(botId) ?? { id: botId, type: OverwriteType.Member, allow: 0n, deny: 0n };
    out.set(botId, { ...bot, allow: (bot.allow | BOT_ALLOW) & may, deny: bot.deny & ~BOT_ALLOW });
  }
  return [...out.values()];
}

/** Permissions the bot may put in an override (it has them in the server and the category); null = unknown. */
function settable(category, me) {
  const inServer = me?.permissions?.bitfield;
  const inCategory = category?.permissionsFor?.(me)?.bitfield;
  if (typeof inServer !== "bigint" || typeof inCategory !== "bigint") return null;
  if (me.permissions.has?.(PermissionFlagsBits.Administrator)) return null; // nothing to leave out
  return inServer & inCategory & ~PermissionFlagsBits.ManageRoles; // only Administrators may set that one
}

/** The permission names the bot lacks in the category, or null when it can't be told (then just try). */
function missingIn(category, me) {
  const perms = me && typeof category.permissionsFor === "function" ? category.permissionsFor(me) : null;
  if (!perms || typeof perms.has !== "function") return null;
  return NEED.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/**
 * The counter for the player list channel's category. sync(listChannel, snap) after every player list update
 * (never throws); describe() for /setup; reset() when the channel changed; stop() on shutdown.
 * opts: now, and limit / windowMs / marginMs / retryMs / setTimer / clearTimer for the rename throttle (tests).
 */
export function createPlayercount(ctx, opts = {}) {
  const { now = Date.now, retryMs = RETRY_MS } = opts;
  const timing = { now, retryMs, limit: opts.limit, windowMs: opts.windowMs, marginMs: opts.marginMs, setTimer: opts.setTimer, clearTimer: opts.clearTimer };
  for (const k of Object.keys(timing)) if (timing[k] === undefined) delete timing[k];
  const startedAt = now();
  let channel = null;
  let throttle = null;
  let nextTry = 0; // a failed create waits until then
  let status = { state: "off" };
  const said = new Set();

  const saved = () => {
    const v = getSetting(ctx.store, COUNTER_KEY, null);
    return v && typeof v === "object" ? v : {};
  };
  const save = (value) => setSetting(ctx.store, COUNTER_KEY, value).catch((err) => ctx.log.debug(`[discord] couldn't save the player count channel: ${err?.message ?? err}`));

  /** Each problem is logged once (until reset), so a 30 s tick never floods the console. */
  function once(key, level, text) {
    if (said.has(key)) return;
    said.add(key);
    ctx.log[level](text);
  }

  function forget() {
    throttle?.stop();
    throttle = null;
    channel = null;
  }

  function use(ch, renames = []) {
    forget();
    channel = ch;
    throttle = createRenameThrottle({
      ...timing,
      history: renames,
      current: () => ch.name,
      apply: (name) => ch.setName(name, REASON),
      onHistory: (list) => {
        if (saved().channelId === ch.id) void save({ channelId: ch.id, renames: list });
      },
      onError: (err) => renameFailed(ch, err),
    });
    return ch;
  }

  function renameFailed(ch, err) {
    if (err?.code === UNKNOWN_CHANNEL) {
      if (channel === ch) forget(); // deleted: the next update makes a new one
      return;
    }
    const why = isPermError(err)
      ? `the bot needs Manage Channels and Connect there (check the "${ch.parent?.name ?? "category"}" category's permissions for the bot's role)`
      : String(err?.message ?? err);
    once(`rename:${ch.id}:${err?.code ?? err?.message}`, "warn", `[discord] can't rename the live player count channel "${ch.name}": ${why}. It tries again in 10 minutes.`);
  }

  /** The saved counter in this category, else a counter-named voice channel there (the id was lost). */
  function adopt(guild, category) {
    const keep = saved();
    const byId = keep.channelId ? guild.channels.cache.get(keep.channelId) : null;
    if (isVoice(byId) && byId.parentId === category.id) return use(byId, keep.renames);
    const found = [...guild.channels.cache.values()].find((c) => isVoice(c) && c.parentId === category.id && COUNTER_RE.test(c.name ?? ""));
    if (isVoice(byId)) {
      once(`moved:${byId.id}`, "info", `[discord] the player list is in another category now: the old live count channel "${byId.name}" isn't updated any more - you can delete it`);
    }
    if (!found) return null;
    void save({ channelId: found.id, renames: [] });
    return use(found);
  }

  async function create(guild, category, name, me) {
    const botId = me?.id ?? ctx.client?.user?.id ?? null;
    const base = { name, type: ChannelType.GuildVoice, parent: category.id, position: 0, reason: REASON };
    try {
      return await guild.channels.create({ ...base, permissionOverwrites: counterOverwrites(category, guild.id, botId) });
    } catch (err) {
      const may = err?.code === MISSING_PERMISSIONS ? settable(category, me) : null;
      if (may === null) throw err;
      // the category's overrides use permissions the bot lacks, and Discord lets it copy only its own
      return guild.channels.create({ ...base, permissionOverwrites: counterOverwrites(category, guild.id, botId, may) });
    }
  }

  async function step(listChannel, snap) {
    const guild = listChannel?.guild;
    if (!guild?.channels?.cache) return { state: "off" };
    const category = listChannel.parent ?? guild.channels.cache.get(listChannel.parentId) ?? null;
    if (!category) {
      once(`nocat:${listChannel.id}`, "info", `[discord] #${listChannel.name} isn't in a category, so there's no section for the live player count channel - drag it into a category to get one`);
      return { state: "no-category" };
    }
    if (channel && (channel.parentId !== category.id || !guild.channels.cache.has(channel.id))) forget();
    const name = counterName(snap);
    if (!channel && !adopt(guild, category)) {
      if (now() < nextTry) return status;
      const me = guild.members?.me ?? null;
      const missing = missingIn(category, me);
      if (missing?.length) {
        const role = me?.roles?.botRole?.name ? ` "${me.roles.botRole.name}"` : "";
        once(`perm:${category.id}:${missing.join()}`, "warn", `[discord] live player count: the bot needs the ${listText(missing)} permission in the "${category.name}" category to make its "🟢 Online: N" channel there. Give it to the bot's role${role} (Edit Category > Permissions, or Server Settings > Roles); the channel then appears by itself within a minute. The player list itself keeps working.`);
        return { state: "no-permission", missing, category: category.name };
      }
      let ch;
      try {
        ch = await create(guild, category, name, me);
      } catch (err) {
        nextTry = now() + retryMs;
        const fix = isPermError(err) ? `give the bot's role Manage Channels in Server Settings > Roles` : "see the error";
        once(`create:${category.id}:${err?.code ?? err?.message}`, "warn", `[discord] couldn't make the live player count channel in "${category.name}": ${err?.message ?? err} - ${fix}. It tries again in 10 minutes.`);
        return { state: "failed", reason: String(err?.message ?? err) };
      }
      use(ch);
      nextTry = 0;
      await save({ channelId: ch.id, renames: [] });
      ctx.log.info(`[discord] made the live player count channel "${name}" in ${category.name}`);
      return { state: "ok", channelId: ch.id };
    }
    // Not heard from the game since the bot started: keep the name until the game has had 2 minutes to talk,
    // so a restart doesn't spend both renames on "offline" and back.
    const fresh = !snap?.online && !snap?.lastHeard && now() - startedAt < OFFLINE_AFTER_MS;
    if (!fresh) throttle.request(name);
    return { state: "ok", channelId: channel.id };
  }

  return {
    async sync(listChannel, snap) {
      try {
        status = await step(listChannel, snap);
      } catch (err) {
        ctx.log.warn(`[discord] live player count update failed: ${err?.stack ?? err}`);
        status = { state: "failed", reason: String(err?.message ?? err) };
      }
      return status;
    },
    state: () => ({ ...status }),
    /** For /setup: { problem, text } about the count channel, or null when there's nothing to say. */
    describe() {
      const s = status;
      if (s.state === "ok") {
        return { problem: false, text: `<#${s.channelId}> shows the count in the channel list ("🟢 Online: 3" or "🔴 Server offline") and nobody can join it. Discord allows only 2 renames per 10 minutes, so it can trail the list by a few minutes.` };
      }
      if (s.state === "no-permission") {
        return { problem: true, text: `For a live count in the channel list, give the bot **${listText(s.missing)}** in the **${esc(s.category)}** category (Edit Category > Permissions, or the bot's role in Server Settings > Roles). The count channel then appears by itself within a minute.` };
      }
      if (s.state === "failed") return { problem: true, text: `The live count channel couldn't be made: ${esc(clip(s.reason, 200))}. The bot tries again in 10 minutes.` };
      if (s.state === "no-category") return { problem: false, text: "Put the player list channel in a category to also get a live count in the channel list." };
      return null;
    },
    /** The list channel changed or was turned off: find (or make) the counter again on the next update. */
    reset() {
      forget();
      nextTry = 0;
      said.clear();
      status = { state: "off" };
    },
    stop() {
      throttle?.stop();
    },
  };
}
