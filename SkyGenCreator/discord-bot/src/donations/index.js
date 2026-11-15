// The donation items in the donation items channel (the one set with /setup donations-channel, else the channel
// named like "💲・donation-items"): a how-to-buy post plus one post per item of <DATA_DIR>/donations.json.
// The bot only ever posts, edits and removes its OWN messages there:
//  - the message ids are saved (setting donations.posts), so a restart edits the same posts; lost ids are found
//    again in the channel's last 50 messages by the footer marker, so nothing is ever posted twice;
//  - an unchanged post is not touched (signature), a changed one is edited in place;
//  - the order is kept: posts already in the right order stay, everything after the first gap (a deleted post,
//    a new item in the middle) is removed and posted again; an item taken out of the file loses its post;
//  - a broken file is reported (log + /setup donations-refresh) and the posts stay as they are;
//  - a file that is still exactly an older built-in list is replaced by the new one (logged), so its posts are
//    edited in place and new items are posted at the end; an edited file is never overwritten: the log and
//    /setup donations-refresh name the new built-in items and the built-in items it still has in an older,
//    unedited version, and add-defaults:True appends the new ones and updates those (keeping their price);
//  - only "Unknown Message / Unknown Channel" means a post is gone: any other error while reading, editing or
//    removing (an outage, a timed-out request) stops the run before anything is posted, keeps the saved ids
//    and tries again 5 minutes later, so a hiccup never doubles or reshuffles the posts.
// It syncs a few seconds after login, when the file changes (checked every minute), every 30 minutes (posts
// what someone deleted again), every 5 minutes while something is wrong (a failed post, missing permissions,
// no channel) and on /setup donations-refresh / donations-channel.
//
//   const detach = wireDonations(ctx);   // before login; ctx.donations.start() once logged in

import { PermissionFlagsBits } from "discord.js";
import { channelById, findChannelByName, getConfig, isId } from "../community/config.js";
import { getPackages, getSetting, setSetting } from "../discord/settings.js";
import { PRESETS_MENU } from "../discord/redeem-products.js";
import { addDefaultItems, catalogPath, fileStamp, loadCatalog, seedCatalog } from "./catalog.js";
import { buildPosts, markerKey } from "./posts.js";

export const CHANNEL_KEY = "donations.channelId"; // channel id = chosen with /setup; null = found by name; false = off
export const POSTS_KEY = "donations.posts"; // { channelId, posts: [{ key, messageId, sig }] } in channel order
export const CHANNEL_NAMES = Object.freeze(["donation-items", "donations", "donation"]);
export const CHECK_MS = 60_000;
export const VERIFY_MS = 30 * 60_000;
export const START_DELAY_MS = 3000;
export const RETRY_MS = 5 * 60_000; // a failed post, missing permissions or no channel: try again this often
const RETRY_STATES = new Set(["failed", "no-permission", "no-channel", "no-guild"]);
const HISTORY = 50;
const GONE = new Set([10003, 10008]); // Unknown Channel / Unknown Message: really deleted (as community/rolesync.js)
const NO_ACCESS = new Set([50001, 50013]); // Missing Access / Missing Permissions
const errText = (err) => String(err?.message ?? err).slice(0, 300);
const NEED = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.SendMessages, "Send Messages"],
  [PermissionFlagsBits.EmbedLinks, "Embed Links"],
  [PermissionFlagsBits.ReadMessageHistory, "Read Message History"], // finds its own posts again
];

export const STATE_TEXT = Object.freeze({
  ok: "up to date",
  off: "turned off",
  "no-client": "Discord isn't connected yet",
  "no-guild": "the bot can't see the server",
  "no-channel": "no donation items channel",
  "no-permission": "missing permissions",
  "bad-file": "the catalog file has a mistake",
  failed: "a post failed",
});

/** Permission names the bot is missing in `channel` to keep its posts there ([] when fine or unknown). */
export function missingPerms(channel, me) {
  const perms = me ? channel?.permissionsFor?.(me) : null;
  if (!perms || typeof perms.has !== "function") return [];
  return NEED.filter(([flag]) => !perms.has(flag)).map(([, name]) => name);
}

/** A warning naming the sold packages the game doesn't list (yet): staff can't deliver them. [] when the list is unknown. */
export function missingPackages(ctx, items) {
  const known = getPackages(ctx).list;
  if (!known.length) return [];
  const ids = new Set(known.map((p) => p.id.toLowerCase()));
  const missing = [...new Set(items.filter((it) => it.package && !ids.has(it.package)).map((it) => it.package))];
  if (!missing.length) return [];
  const it = missing.length === 1 ? "it" : "them";
  // an admin may have deleted a preset in game: it stays deleted until Add Donation Presets brings it back
  return [`the game doesn't have the package${missing.length === 1 ? "" : "s"} ${missing.join(", ")} yet - add ${it} in game (${PRESETS_MENU}) or update the SkyGen add-on on the server, or /give package can't deliver ${it}`];
}

/** Snowflakes are decimal strings without leading zeros: longer = newer. */
const cmpId = (a, b) => String(a).length - String(b).length || (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
const listOf = (c) => (!c ? [] : Array.isArray(c) ? c : typeof c.values === "function" ? [...c.values()] : []);
const idName = ({ id, name }) => ({ id, name });

/** opts: file (null = the built-in list, no file), now, checkMs, verifyMs, startDelayMs (tests). */
export function createDonations(ctx, opts = {}) {
  const file = opts.file !== undefined ? opts.file : catalogPath(ctx);
  const now = opts.now ?? Date.now;
  const checkMs = opts.checkMs ?? CHECK_MS;
  const verifyMs = opts.verifyMs ?? VERIFY_MS;
  const startDelayMs = opts.startDelayMs ?? START_DELAY_MS;
  const noted = new Map();
  let chain = Promise.resolve();
  let queued = 0; // syncs waiting or running
  let stamp; // the file's stamp at the last sync (undefined = never synced)
  let syncedAt = 0;
  let timers = [];
  let stopped = false;

  /** A log line at most once per `everyMs` (default 30 minutes) per text. */
  const note = (level, msg, everyMs = VERIFY_MS) => {
    const t = now();
    if (t - (noted.get(msg) ?? -Infinity) < everyMs) return;
    noted.set(msg, t);
    ctx.log[level](msg);
  };
  const me = () => ctx.client?.user?.id ?? null;
  /** Ours: written by this bot. A saved id is trusted when the bot's own id isn't known (it always is after login). */
  const mine = (m, trusted) => Boolean(m) && (me() ? m.author?.id === me() : trusted);

  async function guildOf() {
    const c = ctx.client;
    const id = ctx.config?.guildId;
    if (!c || !id) return null;
    return c.guilds?.cache?.get?.(id) ?? (await Promise.resolve(c.guilds?.fetch?.(id)).catch(() => null)) ?? null;
  }

  async function openChannel(guild, id) {
    if (!isId(id)) return null;
    const c = ctx.client;
    const ch = (await channelById(guild, id)) ?? c?.channels?.cache?.get?.(id) ?? (await Promise.resolve(c?.channels?.fetch?.(id)).catch(() => null));
    return ch && typeof ch.send === "function" ? ch : null;
  }

  function findByName(guild) {
    for (const n of CHANNEL_NAMES) {
      const ch = findChannelByName(guild, n);
      if (ch) return ch;
    }
    return null;
  }

  /** The message, or null when Discord says it (or its channel) is gone. Any other error is thrown: not "gone". */
  async function fetchMessage(channel, id) {
    if (!isId(id) || typeof channel?.messages?.fetch !== "function") return null;
    try {
      return (await channel.messages.fetch({ message: id, force: true })) ?? null; // force: the cache doesn't see deletes
    } catch (err) {
      if (GONE.has(err?.code)) return null;
      throw err;
    }
  }

  /** The bot's donation posts in `channel`, oldest first: the saved ids plus marked posts in the last 50 messages. */
  async function ownPosts(channel, saved) {
    const found = new Map();
    for (const p of Array.isArray(saved) ? saved : []) {
      const m = await fetchMessage(channel, p?.messageId);
      if (m && mine(m, true) && !found.has(m.id)) found.set(m.id, { message: m, key: markerKey(m) ?? p.key, sig: p.sig ?? null });
    }
    if (me() && typeof channel.messages?.fetch === "function") {
      const recent = await channel.messages.fetch({ limit: HISTORY }); // an error stops the run: posting blind could double
      for (const m of listOf(recent)) {
        const key = markerKey(m);
        if (key && mine(m, false) && !found.has(m.id)) found.set(m.id, { message: m, key, sig: null });
      }
    }
    return [...found.values()].sort((a, b) => cmpId(a.message.id, b.message.id));
  }

  /** -> true when removed, false when it was gone already; any other error is thrown (the run stops). */
  async function del(message) {
    try {
      await message.delete();
      return true;
    } catch (err) {
      if (GONE.has(err?.code)) return false;
      throw err;
    }
  }

  /** Removes the bot's posts in a channel it leaves. No access there any more: they stay (logged), the rest goes on. */
  async function removeAll(channel, saved, report) {
    try {
      for (const e of await ownPosts(channel, saved)) if (await del(e.message)) report.removed++;
    } catch (err) {
      if (!NO_ACCESS.has(err?.code) && !GONE.has(err?.code)) throw err;
      note("warn", `[donations] couldn't remove the old donation posts in #${channel.name ?? channel.id} (${errText(err)}) - delete them by hand`);
    }
  }

  const rec = (message, want) => ({ key: want.key, messageId: message.id, sig: want.sig });

  /**
   * One sync. A thrown error (an outage while reading or removing) -> "failed"; the saved ids stay for the retry.
   * o.addDefaults: first append the new built-in items to the file (report.added, or report.addError).
   */
  async function run(o = {}) {
    const report = {
      state: "ok", channel: null, posted: 0, edited: 0, unchanged: 0, removed: 0, failed: 0, skipped: [], off: [], warnings: [], items: [], file,
      pricesConfirmed: true, upgraded: null, newDefaults: [], staleDefaults: [], added: [], updated: [], addError: null,
    };
    if (!ctx.client) return { ...report, state: "no-client" };
    if (o.addDefaults) {
      const add = addDefaultItems(file);
      if (add.ok) Object.assign(report, { added: add.added.map(idName), updated: add.updated.map(idName) });
      else report.addError = add.error;
    }
    try {
      return await update(report, o);
    } catch (err) {
      return Object.assign(report, { state: "failed", error: errText(err) });
    }
  }

  async function update(report, { rebuild = false }) {
    const guild = await guildOf();
    const setting = getSetting(ctx.store, CHANNEL_KEY, null);
    const saved = getSetting(ctx.store, POSTS_KEY, null);
    const savedChannel = isId(saved?.channelId) ? saved.channelId : null;
    if (setting === false) {
      const old = savedChannel ? await openChannel(guild, savedChannel) : null;
      if (old) await removeAll(old, saved.posts, report);
      if (saved) await setSetting(ctx.store, POSTS_KEY, null);
      return Object.assign(report, { state: "off" });
    }
    if (!guild) return Object.assign(report, { state: "no-guild" });
    const channel = isId(setting) ? await openChannel(guild, setting) : findByName(guild);
    if (!channel) return Object.assign(report, { state: "no-channel", configured: isId(setting) ? setting : null });
    report.channel = channel;
    const missing = missingPerms(channel, guild.members?.me);
    if (missing.length) return Object.assign(report, { state: "no-permission", missing });
    const catalog = loadCatalog(file);
    if (!catalog.ok) return Object.assign(report, { state: "bad-file", error: catalog.error });
    const built = buildPosts(catalog, { guild, guildId: ctx.config.guildId, serverName: getConfig(ctx.store).serverName, ctx });
    const posted = new Set(built.posts.map((p) => p.key));
    const items = catalog.items.filter((it) => posted.has(it.id));
    Object.assign(report, {
      skipped: [...catalog.skipped, ...built.skipped],
      off: catalog.off,
      warnings: [...catalog.warnings, ...built.warnings, ...missingPackages(ctx, items)],
      items,
      pricesConfirmed: catalog.pricesConfirmed,
      seeded: catalog.seeded,
      upgraded: catalog.upgraded,
      newDefaults: catalog.newDefaults.map(idName),
      staleDefaults: catalog.staleDefaults.map(idName),
    });
    if (savedChannel && savedChannel !== channel.id) {
      const old = await openChannel(guild, savedChannel); // moved with /setup: the old channel's posts go
      if (old) await removeAll(old, saved.posts, report);
    }
    const want = built.posts;
    const wanted = new Set(want.map((p) => p.key));
    const existing = [];
    for (const e of await ownPosts(channel, savedChannel === channel.id ? saved.posts : [])) {
      if (wanted.has(e.key)) existing.push(e);
      else if (await del(e.message)) report.removed++; // an item taken out of the file (or turned off)
    }
    let keep = 0;
    if (!rebuild) while (keep < existing.length && keep < want.length && existing[keep].key === want[keep].key) keep++;
    for (const e of existing.slice(keep)) if (await del(e.message)) report.removed++;
    const out = [];
    let i = 0;
    for (; i < keep; i++) {
      const [e, w] = [existing[i], want[i]];
      if (e.sig === w.sig) {
        out.push(rec(e.message, w));
        report.unchanged++;
        continue;
      }
      try {
        await e.message.edit(w.payload);
        out.push(rec(e.message, w));
        report.edited++;
      } catch (err) {
        if (!GONE.has(err?.code)) {
          // not "deleted": keep this post and the ones after it exactly as they are (old signature) and try later
          for (const x of existing.slice(i, keep)) out.push({ key: x.key, messageId: x.message.id, sig: x.sig });
          await setSetting(ctx.store, POSTS_KEY, { channelId: channel.id, posts: out });
          return Object.assign(report, { state: "failed", failed: want.length - i, error: errText(err) });
        }
        ctx.log.debug(`[donations] the ${w.key} post was deleted meanwhile; posting from there again`);
        break;
      }
    }
    if (i < keep) for (const e of existing.slice(i, keep)) if (await del(e.message)) report.removed++; // keeps the order
    for (let j = i; j < want.length; j++) {
      try {
        out.push(rec(await channel.send(want[j].payload), want[j]));
        report.posted++;
      } catch (err) {
        Object.assign(report, { state: "failed", failed: want.length - j, error: errText(err) });
        break; // the rest would land out of order; the next sync tries again
      }
    }
    await setSetting(ctx.store, POSTS_KEY, { channelId: channel.id, posts: out });
    return report;
  }

  function logReport(r) {
    const where = r.channel ? `#${r.channel.name ?? r.channel.id}` : "";
    if (r.posted + r.edited + r.removed > 0) {
      ctx.log.info(`[donations] ${where}: ${r.posted} posted, ${r.edited} edited, ${r.removed} removed, ${r.unchanged} unchanged`);
    }
    if (r.upgraded) {
      ctx.log.info(
        `[donations] ${r.file} was still the built-in list version ${r.upgraded.from} (never edited): replaced it with the new built-in list (version ${r.upgraded.to}) - the old file is kept as ${r.file}.bak and the posts are edited in place`,
      );
    }
    if (r.added?.length) ctx.log.info(`[donations] added ${r.added.length} new built-in item(s) to the end of ${r.file}: ${r.added.map((a) => a.id).join(", ")}`);
    if (r.updated?.length) ctx.log.info(`[donations] updated ${r.updated.length} unedited built-in item(s) in ${r.file} to the new built-in list (prices kept): ${r.updated.map((a) => a.id).join(", ")}`);
    if (r.addError) note("warn", `[donations] couldn't add the new built-in items: ${r.addError}`);
    if (r.state === "ok" && r.newDefaults?.length) {
      const ids = r.newDefaults.map((a) => a.id).join(", ");
      note("info", `[donations] new built-in donation items that ${r.file} doesn't have: ${ids} - /setup donations-refresh add-defaults:True adds them at the end (your own items stay as they are)`, Infinity);
    }
    if (r.state === "ok" && r.staleDefaults?.length) {
      const ids = r.staleDefaults.map((a) => a.id).join(", ");
      note("info", `[donations] ${r.file} still has the older built-in version of ${ids} (you haven't edited them) - /setup donations-refresh add-defaults:True updates them and keeps their price`, Infinity);
    }
    for (const s of r.skipped) note("warn", `[donations] item "${s.id}" left out: ${s.reason}`);
    for (const w of r.warnings) note("warn", `[donations] ${w}`);
    if (r.state === "ok" && !r.pricesConfirmed) {
      note("info", `[donations] the prices in ${r.file ?? "the catalog"} are still the suggested placeholders (posts say "not final"); set "pricesConfirmed": true when they're yours`, Infinity);
    }
    if (r.state === "bad-file") note("warn", `[donations] ${r.file}: ${r.error} - the posts were left as they are`);
    if (r.state === "no-channel") note("info", "[donations] no donation items channel: name one like #donation-items or use /setup donations-channel", Infinity);
    if (r.state === "no-permission") note("warn", `[donations] the bot is missing ${r.missing.join(", ")} in ${where} - the donation items can't be posted`);
    if (r.state === "failed") note("warn", `[donations] updating the donation items${where ? ` in ${where}` : ""} failed (${r.error}); trying again in 5 minutes`);
  }

  /** Brings the posts up to date now (one sync at a time). opts.rebuild: remove and post everything again. */
  function sync(o = {}) {
    queued++;
    const p = chain.then(async () => {
      if (stopped) return { state: "stopped" };
      const before = fileStamp(file);
      const res = await run(o);
      if (res.state !== "no-client") {
        stamp = res.upgraded || res.added?.length || res.updated?.length ? fileStamp(file) : (before ?? fileStamp(file)); // the bot's own write isn't "the owner saved it"
        syncedAt = now();
      }
      api.last = res;
      logReport(res);
      return res;
    }).finally(() => {
      queued--;
    });
    chain = p.catch(() => {});
    return p;
  }

  /** Every minute: sync when the file changed, it never synced, 30 minutes passed (re-posts deleted posts) or 5 after a problem. */
  async function tick() {
    if (stopped || !ctx.client || queued > 0) return null; // a slow sync (rate limits) is not queued twice
    const waited = now() - syncedAt;
    const retry = RETRY_STATES.has(api.last?.state) && waited >= RETRY_MS; // fixed permissions, a new channel...
    const due = stamp === undefined || fileStamp(file) !== stamp || waited >= verifyMs || retry;
    return due ? sync() : null;
  }

  const guarded = () => void tick().catch((err) => ctx.log.warn(`[donations] update failed: ${err?.stack ?? err}`));

  const api = {
    file,
    last: null,
    sync,
    tick,
    /** Logged in: write the catalog file if it's missing, sync soon, then check every minute. */
    start() {
      if (stopped || timers.length) return;
      try {
        if (seedCatalog(file)) ctx.log.info(`[donations] wrote the donation catalog ${file} - edit it, then run /setup donations-refresh`);
      } catch (err) {
        note("warn", `[donations] couldn't write ${file} (${err?.message ?? err}); using the built-in list`);
      }
      timers = [setTimeout(guarded, startDelayMs), setInterval(guarded, checkMs)];
      for (const t of timers) t.unref?.();
    },
    stop() {
      stopped = true;
      for (const t of timers) clearTimeout(t);
      timers = [];
    },
    /** One line for /setup view (no Discord calls). */
    describe() {
      const setting = getSetting(ctx.store, CHANNEL_KEY, null);
      if (setting === false) return "Off";
      const saved = getSetting(ctx.store, POSTS_KEY, null);
      const n = Array.isArray(saved?.posts) ? saved.posts.length : 0;
      const where = isId(saved?.channelId) ? `<#${saved.channelId}>` : isId(setting) ? `<#${setting}>` : "the channel named like #donation-items";
      const st = api.last?.state;
      return `${where}${isId(setting) ? "" : " (found by name)"} - ${n} post${n === 1 ? "" : "s"}${st && st !== "ok" ? ` - last update: ${STATE_TEXT[st] ?? st}` : ""}`;
    },
  };
  return api;
}

/** The donation items of this ctx (made on first use, so /setup works before wireDonations). */
export function donationsOf(ctx) {
  ctx.donations ??= createDonations(ctx);
  return ctx.donations;
}

/** Creates ctx.donations (call start() after login). Returns a detach function that stops its timers. */
export function wireDonations(ctx, opts = {}) {
  const d = createDonations(ctx, opts);
  ctx.donations = d;
  return () => {
    d.stop();
    if (ctx.donations === d) ctx.donations = null;
  };
}
