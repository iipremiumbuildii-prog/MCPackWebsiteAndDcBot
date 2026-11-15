// The /community view summary and the per-channel permission check used by /community setup.

import { PermissionFlagsBits as P } from "discord.js";
import { KEYS, VOICE_TYPES, getConfig, isId, readSetting, resolveChannel } from "./config.js";
import { loadCount } from "./counting.js";
import { loadQotd } from "./qotd.js";
import { panelsFromConfig } from "./roles.js";
import { snapshot } from "./status.js";
import { discoverGateRole } from "./verify.js";
import { welcomeMode } from "./welcome.js";
import { esc } from "./util.js";

const VIEW = ["View Channel", P.ViewChannel];
const SEND = ["Send Messages", P.SendMessages];
const EMBED = ["Embed Links", P.EmbedLinks];
const HISTORY = ["Read Message History", P.ReadMessageHistory];
const REACT = ["Add Reactions", P.AddReactions];

export const NEEDS = Object.freeze({
  text: [VIEW, SEND, EMBED],
  board: [VIEW, SEND, EMBED, HISTORY],
  stat: [VIEW, ["Manage Channels", P.ManageChannels]],
  suggestions: [VIEW, SEND, EMBED, REACT, HISTORY, ["Create Public Threads", P.CreatePublicThreads], ["Send Messages in Threads", P.SendMessagesInThreads]],
  counting: [VIEW, SEND, REACT, HISTORY],
  qotd: [VIEW, SEND, EMBED, ["Create Public Threads", P.CreatePublicThreads]],
});

/** ["The bot is missing X, Y in #channel."] or [] when it has everything (or permissions can't be read). */
export function channelProblems(channel, guild, needs) {
  const me = guild?.members?.me;
  let perms = null;
  try {
    perms = me && typeof channel?.permissionsFor === "function" ? channel.permissionsFor(me) : null;
  } catch {
    perms = null;
  }
  if (!perms || typeof perms.has !== "function") return [];
  const missing = needs.filter(([, flag]) => !perms.has(flag)).map(([name]) => name);
  return missing.length ? [`The bot is missing **${missing.join(", ")}** in <#${channel.id}>.`] : [];
}

async function chan(guild, configured, feature, types) {
  if (configured === false) return "off";
  const ch = await resolveChannel(guild, configured, feature, types);
  if (isId(configured)) return ch ? `<#${ch.id}>` : "set, but the channel is gone";
  return ch ? `<#${ch.id}> *(found by name)*` : "not found - set one";
}

const onOff = (v) => (v ? "on" : "off");

export async function viewFields(rt, guild, only = null) {
  const cfg = getConfig(rt.store);
  const out = [];
  const want = (name) => !only || only === name;

  if (want("verify")) {
    const found = isId(cfg.verify.roleId) ? null : discoverGateRole(guild);
    const role = isId(cfg.verify.roleId) ? `<@&${cfg.verify.roleId}>` : found ? `<@&${found.roleId}> *(found from channel permissions)*` : "not found - set one";
    const alerts = isId(cfg.verify.alertChannelId) ? `<#${cfg.verify.alertChannelId}>` : "bot log channel";
    out.push(["✅ Verify", `Role: ${role}\nNew-account check: ${cfg.verify.minAgeDays > 0 ? `under ${cfg.verify.minAgeDays} days` : "off"} • strict ${onOff(cfg.verify.strict)}\nAlerts: ${alerts}`]);
  }
  if (want("welcome")) {
    out.push(["👋 Welcome", `Channel: ${await chan(guild, cfg.welcome.channelId, "welcome")}\nGreets when they ${welcomeMode(cfg, rt.gateRoleId(guild))} • goodbye ${onOff(cfg.welcome.goodbye !== false)}`]);
  }
  if (want("status")) {
    const snap = snapshot(rt);
    out.push([
      "📊 Live status",
      [
        `Board: ${await chan(guild, cfg.status.channelId, "status")}`,
        `Player list: ${await chan(guild, cfg.status.playerlistChannelId, "playerlist")}`,
        `Online counter: ${await chan(guild, cfg.status.statChannelId, "stat", VOICE_TYPES)}`,
        cfg.status.joinInfo ? `Join info: \`${esc(cfg.status.joinInfo, 80)}\`` : "Join info: not set",
        `Right now: ${snap.online ? `online, ${snap.count} player(s)` : "offline / no data"}`,
      ].join("\n"),
    ]);
  }
  if (want("suggestions")) {
    const s = readSetting(rt.store, KEYS.suggestions, null);
    out.push(["💡 Suggestions", `Channel: ${await chan(guild, cfg.suggestions.channelId, "suggestions")}\nPosted so far: ${Math.max(0, (Number(s?.next) || 1) - 1)}`]);
  }
  if (want("counting")) {
    const c = loadCount(rt.store);
    const intent = rt.intents && !rt.intents.messages ? "\n⚠️ Message Content Intent is off - counting can't read messages" : "";
    out.push(["🔢 Counting", `Channel: ${await chan(guild, cfg.counting.channelId, "counting")}\nCount: ${c.count} • best: ${c.best}${intent}`]);
  }
  if (want("qotd")) {
    const q = loadQotd(rt.store);
    const ping = isId(cfg.qotd.roleId) ? `<@&${cfg.qotd.roleId}>` : "no ping";
    out.push(["❓ Question of the Day", `Channel: ${await chan(guild, cfg.qotd.channelId, "qotd")}\nPosts at ${String(cfg.qotd.hour).padStart(2, "0")}:00 ${cfg.qotd.timezone} • ${ping}\nAsked: ${q.number} • your questions: ${q.custom.length}`]);
  }
  if (!only) {
    const panels = panelsFromConfig(rt, guild);
    const text = panels.length ? panels.map((p) => `${p.title}: ${p.roles.length} role(s)`).join("\n") : "none yet - /community roles defaults";
    out.push(["🎭 Role panels", `${text}${cfg.panels?.length ? "" : panels.length ? "\n*(standard panels, roles found by name)*" : ""}`]);
  }
  return out;
}
