// Welcome / goodbye embeds in #welcome. Mode "join" greets on join; "verify" greets when the member gets the
// gate role (so the greeting lands when they can actually see the server); "auto" = verify when a gate role
// is known, else join. A member is greeted at most once per 10 minutes, whichever path fires first.

import { getConfig, resolveChannel, isId } from "./config.js";
import { avatarOf, embed, esc, nameOf, ordinal, safeSend } from "./util.js";

const GREET_DEDUPE_MS = 10 * 60_000;

/** "join" | "verify" for the current config; gateRoleId = the known gate role (or null). */
export function welcomeMode(cfg, gateRoleId) {
  const m = cfg.welcome.mode;
  if (m === "join" || m === "verify") return m;
  return isId(gateRoleId) ? "verify" : "join";
}

async function links(guild, cfg) {
  const out = [];
  for (const [feature, label] of [
    ["rules", "📜 Rules"],
    ["roles", "🎭 Pick your roles"],
    ["general", "💬 Say hi"],
    ["updates", "🎮 Realm updates"],
    ["suggestions", "💡 Suggestions"],
  ]) {
    const ch = await resolveChannel(guild, null, feature);
    if (ch) out.push(`${label}: <#${ch.id}>`);
  }
  if (cfg.status.joinInfo) out.push(`🎮 Play: \`${esc(cfg.status.joinInfo, 80)}\``);
  return out;
}

export async function welcomePayload(member, cfg) {
  const guild = member.guild;
  const count = Number(guild?.memberCount) || 0;
  const name = esc(nameOf(member), 64);
  const quick = await links(guild, cfg);
  const e = embed("brand", {
    title: `👋 Welcome to ${cfg.serverName}!`,
    description: [
      `Hey **${name}**, we're happy you're here!${count ? ` You're our **${ordinal(count)}** member. 🎉` : ""}`,
      "",
      "Grab your roles, say hi and jump on the server - see you in game!",
    ].join("\n"),
    fields: quick.length ? [["Get started", quick.join("\n")]] : [],
    thumbnail: avatarOf(member.user),
    footer: count ? `${cfg.serverName} • ${count} members` : cfg.serverName,
  });
  return { content: `Welcome <@${member.id}>! 👋`, embeds: [e], allowedMentions: { users: [member.id] } };
}

export function goodbyePayload(member, cfg) {
  const count = Number(member.guild?.memberCount) || 0;
  const name = esc(nameOf(member), 64);
  const e = embed("muted", {
    description: `👋 **${name}** left the server.${count ? ` We're now **${count}** members.` : ""}`,
    footer: cfg.serverName,
  });
  return { embeds: [e] };
}

export function createWelcome(rt) {
  const greeted = new Map();

  async function channel(guild, cfg) {
    return resolveChannel(guild, cfg.welcome.channelId, "welcome");
  }

  /** Greets once; `why` is "join" or "verify". Returns true when a message was sent. */
  async function greet(member, why) {
    if (!member || member.user?.bot) return false;
    const guild = member.guild;
    const cfg = getConfig(rt.store);
    if (welcomeMode(cfg, rt.gateRoleId(guild)) !== why) return false;
    const now = rt.now();
    if (now - (greeted.get(member.id) ?? 0) < GREET_DEDUPE_MS) return false;
    const ch = await channel(guild, cfg);
    if (!ch) return false;
    greeted.set(member.id, now);
    if (greeted.size > 2000) for (const [id, at] of greeted) if (now - at > GREET_DEDUPE_MS) greeted.delete(id);
    return Boolean(await safeSend(rt, ch, await welcomePayload(member, cfg)));
  }

  return {
    onJoin: (member) => greet(member, "join"),
    onVerified: (member) => greet(member, "verify"),
    /** Gate role added by anyone (our button, another bot, staff by hand) -> verify greeting. */
    async onMemberUpdate(oldMember, newMember) {
      const roleId = rt.gateRoleId(newMember?.guild);
      if (!roleId || !oldMember?.roles?.cache || oldMember.roles.cache.has(roleId) || !newMember.roles?.cache?.has(roleId)) return false;
      return greet(newMember, "verify");
    },
    async onLeave(member) {
      if (!member || member.user?.bot) return false;
      const cfg = getConfig(rt.store);
      if (cfg.welcome.goodbye === false) return false;
      // In verify mode, people who never got in were never greeted - no goodbye for them either.
      const gate = rt.gateRoleId(member.guild);
      if (welcomeMode(cfg, gate) === "verify" && member.roles?.cache && !member.roles.cache.has(gate)) return false;
      const ch = await channel(member.guild, cfg);
      if (!ch) return false;
      return Boolean(await safeSend(rt, ch, goodbyePayload(member, cfg)));
    },
  };
}
