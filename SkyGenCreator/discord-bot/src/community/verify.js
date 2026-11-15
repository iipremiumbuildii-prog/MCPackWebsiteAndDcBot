// Verify gate: a "✅ Verify" button that gives the gate role (the role that unlocks the server). The button's
// custom id carries the role id, so a panel keeps working after restarts even before /community setup.
// Accounts younger than minAgeDays raise a staff alert; in strict mode they wait for a staff "Let in" click.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, SnowflakeUtil } from "discord.js";
import { CHANNEL_NAMES, getConfig, isId, normalizeName, resolveChannel } from "./config.js";
import { DAY_MS, NO_PINGS, deferPrivate, embed, esc, memberById, memberHas, powerPerms, privateReply, roleById, roleProblem, ts, avatarOf } from "./util.js";

export const VERIFY_ID = "sgc:v";
export const LETIN_ID = "sgc:va";
const ROLE_OVERWRITE = 0;

/** The verify panel message ({ embeds, components }). roleId is baked into the button. */
export function buildVerifyPanel({ roleId = null, serverName = "PREMIUM SKYGEN", rulesChannelId = null, minAgeDays = 3 } = {}) {
  const rules = isId(rulesChannelId) ? ` in <#${rulesChannelId}>` : "";
  const lines = [
    "Welcome! 👋 This server is protected against bots and raiders.",
    "",
    "**Click ✅ Verify below** to unlock every channel:",
    "🎮 Realm chat, updates and the live player list",
    "🎉 Giveaways, events and sneak peeks",
    "🤝 LFG, memes, suggestions and the counting game",
    "",
    `By verifying you agree to follow the rules${rules}.`,
  ];
  const e = embed("brand", {
    title: `✅ Verify to enter ${serverName}`,
    description: lines.join("\n"),
    footer: minAgeDays > 0 ? `${serverName} • brand-new accounts may be checked by staff` : serverName,
    timestamp: false,
  });
  const button = new ButtonBuilder()
    .setCustomId(isId(roleId) ? `${VERIFY_ID}:${roleId}` : VERIFY_ID)
    .setLabel("Verify")
    .setEmoji("✅")
    .setStyle(ButtonStyle.Success);
  return { embeds: [e], components: [new ActionRowBuilder().addComponents(button)], allowedMentions: NO_PINGS };
}

function overwritesOf(channel, guild) {
  const own = channel?.permissionOverwrites?.cache;
  const list = own && typeof own.values === "function" ? [...own.values()] : [];
  if (list.length || !channel?.parentId) return list;
  const parent = guild.channels?.cache?.get(channel.parentId);
  const p = parent?.permissionOverwrites?.cache;
  return p && typeof p.values === "function" ? [...p.values()] : [];
}

function bitHas(bits, flag) {
  if (!bits) return false;
  if (typeof bits.has === "function") {
    try {
      return bits.has(flag, false);
    } catch {
      return false;
    }
  }
  try {
    return (BigInt(bits) & flag) === flag;
  } catch {
    return false;
  }
}

/**
 * Finds the gate role from the channel permission overwrites: channels where @everyone is denied View Channel
 * are "locked"; the role allowed into the most locked channels wins (a role hidden from #verify gets a bonus,
 * ties go to the lowest role). Roles with moderation power, bot roles and @everyone never qualify.
 * -> { role, roleId, lockedChannels, totalLocked, hidesVerify } or null.
 */
export function discoverGateRole(guild) {
  if (!guild?.channels?.cache) return null;
  const everyoneId = guild.roles?.everyone?.id ?? guild.id;
  const VIEW = PermissionFlagsBits.ViewChannel;
  const score = new Map();
  const hidesVerify = new Set();
  let totalLocked = 0;
  for (const ch of guild.channels.cache.values()) {
    const ows = overwritesOf(ch, guild);
    if (!ows.length) continue;
    const everyone = ows.find((o) => o.id === everyoneId);
    if (everyone && bitHas(everyone.deny, VIEW)) {
      totalLocked++;
      for (const o of ows) {
        if (o.id === everyoneId || (o.type ?? ROLE_OVERWRITE) !== ROLE_OVERWRITE) continue;
        if (bitHas(o.allow, VIEW)) score.set(o.id, (score.get(o.id) ?? 0) + 1);
      }
    } else if (CHANNEL_NAMES.verify.includes(normalizeName(ch.name))) {
      for (const o of ows) if ((o.type ?? ROLE_OVERWRITE) === ROLE_OVERWRITE && bitHas(o.deny, VIEW)) hidesVerify.add(o.id);
    }
  }
  const candidates = [];
  for (const [id, n] of score) {
    const role = guild.roles?.cache?.get(id);
    if (!role || role.managed || id === everyoneId || n < 2 || powerPerms(role).length) continue;
    candidates.push({ role, n, points: n + (hidesVerify.has(id) ? 3 : 0) });
  }
  candidates.sort((a, b) => b.points - a.points || Number(a.role.position) - Number(b.role.position));
  const best = candidates[0];
  if (!best) return null;
  return { role: best.role, roleId: best.role.id, lockedChannels: best.n, totalLocked, hidesVerify: hidesVerify.has(best.role.id) };
}

/** The role the verify button gives: configured > baked into the button > discovered. */
export async function gateRole(guild, cfg, encodedId = null) {
  for (const id of [cfg.verify.roleId, encodedId]) {
    if (!isId(id)) continue;
    const role = await roleById(guild, id);
    if (role) return { role, problem: roleProblem(role, guild) };
  }
  const found = discoverGateRole(guild);
  if (found) return { role: found.role, problem: roleProblem(found.role, guild) };
  return { role: null, problem: "No verify role is set and none could be found from the channel permissions. Run **/community setup verify role:@Role**." };
}

function createdAt(user) {
  const t = Number(user?.createdTimestamp);
  if (Number.isFinite(t) && t > 0) return t;
  try {
    return Number(SnowflakeUtil.timestampFrom(user.id));
  } catch {
    return 0;
  }
}

function letInRow(userId) {
  const b = new ButtonBuilder().setCustomId(`${LETIN_ID}:${userId}`).setLabel("Let them in").setEmoji("✅").setStyle(ButtonStyle.Success);
  return new ActionRowBuilder().addComponents(b);
}

function newAccountAlert(user, created, { held }) {
  return embed(held ? "warn" : "info", {
    title: held ? "New account waiting to verify" : "New account verified",
    description: held
      ? `<@${user.id}> (**${esc(user.username, 40)}**) tried to verify, but the account is very new. Strict mode is on, so they wait for staff.`
      : `<@${user.id}> (**${esc(user.username, 40)}**) verified with a very new account. Keep an eye out for alts and raiders.`,
    fields: [["Account created", `${ts(created, "f")} (${ts(created)})`, true], ["User id", `\`${user.id}\``, true]],
    thumbnail: avatarOf(user),
  });
}

async function quickLinks(guild, cfg) {
  const parts = [];
  for (const [feature, label] of [["roles", "🎭 Pick your roles"], ["general", "💬 Say hi"], ["rules", "📜 Read the rules"]]) {
    const ch = await resolveChannel(guild, null, feature);
    if (ch) parts.push(`${label}: <#${ch.id}>`);
  }
  if (cfg.status.joinInfo) parts.push(`🎮 Join the server: \`${esc(cfg.status.joinInfo, 80)}\``);
  return parts.join("\n");
}

/** Gives the gate role and runs the "verified" hooks (welcome). Returns null or a problem text. */
export async function verifyMember(rt, member, role, reason) {
  try {
    await member.roles.add(role, reason);
  } catch (err) {
    rt.log.warn(`[community] couldn't give the verify role to ${member.id}: ${err?.message ?? err}`);
    return "Discord refused to give the role (check Manage Roles and the role order).";
  }
  rt.onVerified(member);
  return null;
}

/** "✅ Verify" click. */
export async function handleVerify(rt, interaction, encodedId) {
  await deferPrivate(interaction);
  const guild = interaction.guild;
  const cfg = getConfig(rt.store);
  const { role, problem } = await gateRole(guild, cfg, encodedId);
  if (!role || problem) {
    await privateReply(interaction, "error", "Verification is down", "Sorry, the verify button isn't set up right. Staff have been told - please try again a bit later.");
    if (rt.cooldown("verify-broken", 10 * 60_000)) {
      await rt.alertStaff(embed("error", { title: "The verify button is broken", description: `${problem}\nMembers can't get in until this is fixed.` }));
    }
    return;
  }
  const member = (await memberById(guild, interaction.user.id)) ?? interaction.member;
  if (memberHas(member, role.id)) {
    await privateReply(interaction, "info", "You're already verified", (await quickLinks(guild, cfg)) || "Enjoy the server!");
    return;
  }
  const created = createdAt(interaction.user);
  const minDays = Math.max(0, Number(cfg.verify.minAgeDays) || 0);
  const young = minDays > 0 && created > 0 && rt.now() - created < minDays * DAY_MS;
  if (young && cfg.verify.strict) {
    if (rt.cooldown(`held:${interaction.user.id}`, 60 * 60_000)) {
      await rt.alertStaff(newAccountAlert(interaction.user, created, { held: true }), [letInRow(interaction.user.id)]);
    }
    await privateReply(interaction, "warn", "Almost there!", "Your Discord account is very new, so a staff member will let you in shortly. Thanks for your patience! 💛");
    return;
  }
  const failed = await verifyMember(rt, member, role, "Verified with the ✅ Verify button");
  if (failed) {
    await privateReply(interaction, "error", "Verification failed", "Something went wrong giving you access. Staff have been told.");
    await rt.alertStaff(embed("error", { title: "Verify failed", description: `<@${interaction.user.id}>: ${failed}` }));
    return;
  }
  if (young) await rt.alertStaff(newAccountAlert(interaction.user, created, { held: false }));
  const links = await quickLinks(guild, cfg);
  await privateReply(interaction, "ok", `You're in! Welcome to ${cfg.serverName} 🎉`, `Every channel is unlocked now.${links ? `\n\n${links}` : ""}`);
}

/** Staff "Let them in" click on a held new-account alert. */
export async function handleLetIn(rt, interaction, userId) {
  if (!rt.isStaff(interaction)) {
    await privateReply(interaction, "error", "Staff only", "Only staff can let members in.");
    return;
  }
  const guild = interaction.guild;
  const cfg = getConfig(rt.store);
  const { role, problem } = await gateRole(guild, cfg);
  if (!role || problem) {
    await privateReply(interaction, "error", "Can't verify", problem ?? "No verify role.");
    return;
  }
  const member = await memberById(guild, userId);
  const old = interaction.message?.embeds?.[0];
  let note;
  if (!member) note = `They already left the server (checked by <@${interaction.user.id}>).`;
  else if (memberHas(member, role.id)) note = `Already verified (checked by <@${interaction.user.id}>).`;
  else note = (await verifyMember(rt, member, role, `Let in by staff ${interaction.user.id}`)) ?? `✅ Let in by <@${interaction.user.id}> ${ts(rt.now())}.`;
  const updated = embed(member ? "ok" : "muted", {
    title: old?.title ?? "New account",
    description: `${old?.description ?? `<@${userId}>`}\n\n${note}`,
  });
  try {
    await interaction.update({ embeds: [updated], components: [], allowedMentions: NO_PINGS });
  } catch {
    await privateReply(interaction, "ok", "Done", note);
  }
}
