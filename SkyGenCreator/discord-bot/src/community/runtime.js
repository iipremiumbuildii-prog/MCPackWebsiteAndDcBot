// The community runtime: shared services for every feature (guild lookup, cooldowns, warn-once logging,
// staff alerts, staff check, protected roles) plus the feature objects. One per bot ctx (ctx.community).

import { KEYS, getConfig, isId, readSetting, resolveChannel } from "./config.js";
import { NO_PINGS, safeSend } from "./util.js";
import { discoverGateRole } from "./verify.js";
import { createWelcome } from "./welcome.js";
import { createStatus } from "./status.js";
import { createCounting } from "./counting.js";
import { createQotd } from "./qotd.js";
import { isStaff, roleIdFor } from "../discord/permissions.js";
import { staffRoleIds as ticketStaffRoleIds } from "../tickets/config.js";

const WARN_EVERY_MS = 10 * 60_000;
const LOG_CHANNEL_KEY = "discord.logChannelId"; // bot log channel set with /setup log-channel
const LINKED_ROLE_KEY = "discord.linkedRoleId";

function normalizeLog(log) {
  const base = log ?? console;
  const pick = (name, fallback) => (typeof base[name] === "function" ? base[name].bind(base) : fallback);
  const error = pick("error", console.error.bind(console));
  const warn = pick("warn", error);
  return { error, warn, info: pick("info", warn), debug: pick("debug", () => {}) };
}

export function createRuntime(ctx, { client = null, now = Date.now, random = Math.random } = {}) {
  if (!ctx?.store || !ctx?.config) throw new Error("the community features need ctx.store and ctx.config");
  const warned = new Map();
  const marks = new Map();
  let gateCache = { at: 0, id: null };

  const rt = {
    ctx,
    store: ctx.store,
    bridge: ctx.bridge,
    config: ctx.config,
    log: normalizeLog(ctx.log),
    now,
    random,
    lastStatus: null,
    getClient: () => ctx.client ?? client,

    async guild() {
      const c = rt.getClient();
      const id = ctx.config.guildId;
      if (!c || !id) return null;
      const hit = c.guilds?.cache?.get(id);
      if (hit) return hit;
      try {
        return (await c.guilds.fetch(id)) ?? null;
      } catch {
        return null;
      }
    },

    warnOnce(key, message) {
      const t = now();
      if (t - (warned.get(key) ?? -Infinity) < WARN_EVERY_MS) return;
      warned.set(key, t);
      rt.log.warn(message);
    },

    /** ms until `key` may run again (0 = now). */
    waitLeft(key, ms) {
      const at = marks.get(key);
      return at === undefined ? 0 : Math.max(0, at + ms - now());
    },
    mark(key) {
      const t = now();
      marks.set(key, t);
      if (marks.size > 5000) for (const [k, at] of marks) if (t - at > 3_600_000) marks.delete(k);
    },
    /** true (and starts the cooldown) when `key` is free; false while it is cooling down. */
    cooldown(key, ms) {
      if (rt.waitLeft(key, ms) > 0) return false;
      rt.mark(key);
      return true;
    },

    isStaff: (interaction) => isStaff(interaction, ctx),

    /** Gate role id: configured, else discovered from the channel permissions (cached 5 minutes). */
    gateRoleId(guild) {
      const cfg = getConfig(rt.store);
      if (isId(cfg.verify.roleId)) return cfg.verify.roleId;
      if (!guild || now() - gateCache.at < 5 * 60_000) return gateCache.id;
      gateCache = { at: now(), id: discoverGateRole(guild)?.roleId ?? null };
      return gateCache.id;
    },

    /** Roles a role button must never hand out: staff, admin, linked, the verify gate role and the ticket staff roles. */
    protectedRoleIds(guild = null) {
      const ids = [roleIdFor(ctx, "staff"), roleIdFor(ctx, "admin"), readSetting(rt.store, LINKED_ROLE_KEY, null), getConfig(rt.store).verify.roleId, guild ? rt.gateRoleId(guild) : gateCache.id];
      try {
        ids.push(...ticketStaffRoleIds(ctx, guild)); // they see every ticket and can Claim / Close (tickets/config.js)
      } catch {
        // no ticket settings readable: the other roles still count
      }
      return new Set(ids.filter(isId));
    },

    /** Staff alert: the verify alert channel, else the bot's log channel. Returns the message or null. */
    async alertStaff(embed, components = []) {
      const guild = await rt.guild();
      if (!guild) return null;
      const cfg = getConfig(rt.store);
      let ch = isId(cfg.verify.alertChannelId) ? await resolveChannel(guild, cfg.verify.alertChannelId, "none") : null;
      ch ??= await resolveChannel(guild, readSetting(rt.store, LOG_CHANNEL_KEY, null) ?? false, "none");
      if (!ch) {
        rt.warnOnce("alerts", `[community] staff alert with nowhere to go (set /setup log-channel or /community setup verify alerts:): ${embed?.data?.title ?? ""}`);
        return null;
      }
      return safeSend(rt, ch, { embeds: [embed], components, allowedMentions: NO_PINGS });
    },

    onVerified(member) {
      Promise.resolve(rt.welcome.onVerified(member)).catch((err) => rt.log.warn(`[community] welcome failed: ${err?.message ?? err}`));
    },
  };

  rt.welcome = createWelcome(rt);
  rt.status = createStatus(rt);
  rt.counting = createCounting(rt);
  rt.qotd = createQotd(rt);
  return rt;
}

/** The runtime for this ctx (made on first use, so commands work even before initCommunity). */
export function runtimeOf(ctx) {
  ctx.community ??= createRuntime(ctx);
  return ctx.community;
}

export { KEYS };
