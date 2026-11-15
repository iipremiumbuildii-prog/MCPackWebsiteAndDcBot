// Community features for the PREMIUM SKYGEN bot: verify gate, button role panels, welcome/goodbye, live server
// status, suggestions, counting and Question of the Day.
//
//   import { initCommunity, communityCommands } from "./community/index.js";
//   const community = initCommunity(discord.client, discord.ctx);   // after login; community.stop() on shutdown
//   communityCommands -> [{ data, execute(interaction, ctx) }] for the normal slash command list
//
// Needs intents Guilds, GuildMembers (welcome/goodbye), GuildMessages + MessageContent (counting).

import { Events, GatewayIntentBits } from "discord.js";
import { createRuntime, runtimeOf } from "./runtime.js";
import { createComponentRouter } from "./interactions.js";
import { communityData, runCommunity } from "./command.js";
import { runSuggest, runSuggestion, suggestData, suggestionData } from "./suggestions.js";
import { getConfig, resolveChannel } from "./config.js";

export { buildVerifyPanel, discoverGateRole } from "./verify.js";
export { buildRolePanels, resolvePanels, createDefaultRoles, sendable, DEFAULT_PANELS } from "./roles.js";
export { postVerifyPanel, postRolePanels } from "./panels.js";
export { KEYS, CHANNEL_NAMES, normalizeName } from "./config.js";
export { parseCustomId } from "./interactions.js";
export { runtimeOf } from "./runtime.js";

export const COMMUNITY_INTENTS = Object.freeze([
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.MessageContent,
]);

/** True unless staff turned counting off: the client should then ask for GuildMessages + MessageContent. */
export function communityWantsMessages(store) {
  return getConfig(store).counting.channelId !== false;
}

export const communityCommands = Object.freeze([
  { data: communityData, execute: (interaction, ctx) => runCommunity(runtimeOf(ctx), interaction) },
  { data: suggestData, execute: (interaction, ctx) => runSuggest(runtimeOf(ctx), interaction) },
  { data: suggestionData, execute: (interaction, ctx) => runSuggestion(runtimeOf(ctx), interaction) },
]);

function intentsOf(client) {
  const bits = client?.options?.intents;
  if (!bits || typeof bits.has !== "function") return null;
  const has = (flag) => {
    try {
      return Boolean(bits.has(flag));
    } catch {
      return false;
    }
  };
  return { members: has(GatewayIntentBits.GuildMembers), messages: has(GatewayIntentBits.GuildMessages) && has(GatewayIntentBits.MessageContent) };
}

async function startupReport(rt) {
  const guild = await rt.guild();
  if (!guild) return;
  const cfg = getConfig(rt.store);
  const found = [];
  for (const [label, value, feature] of [
    ["welcome", cfg.welcome.channelId, "welcome"],
    ["status", cfg.status.channelId, "status"],
    ["player list", cfg.status.playerlistChannelId, "playerlist"],
    ["suggestions", cfg.suggestions.channelId, "suggestions"],
    ["counting", cfg.counting.channelId, "counting"],
    ["qotd", cfg.qotd.channelId, "qotd"],
  ]) {
    const ch = await resolveChannel(guild, value, feature);
    found.push(`${label}: ${ch ? `#${ch.name}` : "-"}`);
  }
  const gate = rt.gateRoleId(guild);
  rt.log.info(`[community] ready - verify role ${gate ?? "not found"}; ${found.join(", ")}`);
  if (rt.intents && !rt.intents.members) rt.log.warn("[community] Server Members Intent is off: welcome/goodbye won't fire. Turn it on in the Developer Portal (Bot tab) and restart.");
  if (rt.intents && !rt.intents.messages && cfg.counting.channelId !== false) {
    rt.log.warn("[community] the client has no GuildMessages + MessageContent intents: the counting game can't read messages.");
  }
}

/**
 * Attaches the community listeners to a logged-in (or logging-in) client and starts the timers.
 * opts: { now, random, statusEveryMs = 60000, qotdEveryMs = 60000 } (tests). -> { runtime, stop() }
 */
export function initCommunity(client, ctx, opts = {}) {
  if (!client || typeof client.on !== "function") throw new Error("initCommunity needs the Discord client");
  const { now, random, statusEveryMs = 60_000, qotdEveryMs = 60_000 } = opts;
  ctx.community = createRuntime(ctx, { client, now, random }); // fresh: replaces one a command made early
  const rt = ctx.community;
  rt.intents = intentsOf(client);
  const guildId = ctx.config.guildId;
  const ours = (x) => (x?.guild?.id ?? x?.guildId) === guildId;
  const guard = (name, fn) => (...args) => {
    Promise.resolve()
      .then(() => fn(...args))
      .catch((err) => rt.log.error(`[community] ${name} failed: ${err?.stack ?? err}`));
  };
  const route = createComponentRouter(rt);

  const listeners = [
    [Events.InteractionCreate, guard("button", (i) => route(i))],
    [Events.GuildMemberAdd, guard("welcome", (m) => ours(m) && rt.welcome.onJoin(m))],
    [Events.GuildMemberRemove, guard("goodbye", (m) => ours(m) && rt.welcome.onLeave(m))],
    [Events.GuildMemberUpdate, guard("verify welcome", (o, n) => ours(n) && rt.welcome.onMemberUpdate(o, n))],
    [Events.MessageCreate, guard("counting", (m) => ours(m) && rt.counting.onMessage(m))],
    [Events.MessageDelete, guard("counting delete", (m) => ours(m) && rt.counting.onDelete(m))],
  ];
  for (const [event, fn] of listeners) client.on(event, fn);

  let soonTimer = null;
  const soon = () => {
    if (soonTimer) return;
    soonTimer = setTimeout(() => {
      soonTimer = null;
      void rt.status.tick();
    }, 2000);
    soonTimer.unref?.();
  };
  const bridge = ctx.bridge;
  const bridgeHandlers = {
    status: (e) => rt.status.onStatus(e),
    connected: soon,
    disconnected: soon,
  };
  const canListen = bridge && typeof bridge.on === "function";
  if (canListen) for (const [name, fn] of Object.entries(bridgeHandlers)) bridge.on(name, fn);

  const timers = [];
  let stopped = false;
  const start = () => {
    if (stopped || timers.length) return;
    void startupReport(rt).catch(() => {});
    void rt.status.tick();
    void rt.qotd.check();
    timers.push(setInterval(() => void rt.status.tick(), statusEveryMs), setInterval(() => void rt.qotd.check(), qotdEveryMs));
    for (const t of timers) t.unref?.();
  };
  const onReady = () => start();
  if (typeof client.isReady === "function" && client.isReady()) start();
  else client.once(Events.ClientReady, onReady);

  return {
    runtime: rt,
    stop() {
      stopped = true;
      for (const t of timers) clearInterval(t);
      timers.length = 0;
      if (soonTimer) clearTimeout(soonTimer);
      for (const [event, fn] of listeners) client.off?.(event, fn);
      client.off?.(Events.ClientReady, onReady);
      if (canListen) {
        const off = typeof bridge.off === "function" ? bridge.off : bridge.removeListener;
        for (const [name, fn] of Object.entries(bridgeHandlers)) off?.call(bridge, name, fn);
      }
    },
  };
}
