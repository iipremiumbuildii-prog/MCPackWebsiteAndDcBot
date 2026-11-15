// Button reaction roles: "toggle" panels are buttons (click = add, click again = remove); "exclusive" panels are
// a select menu where picking one removes the others (platform, region, name colour); "multi" is a select of any
// number that sets exactly the picked roles (staff-built panels only: the defaults use buttons for "pick any").
// The live bot keeps the panels posted with rolesync.js.
// Custom ids carry the role (buttons: sgc:rr:t:<roleId>) or the panel (selects: option values are role ids),
// so posted panels keep working after restarts. Every role is checked by roleProblem before it is touched.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from "discord.js";
import { getConfig, isId, normalizeName } from "./config.js";
import { NO_PINGS, deferPrivate, embed, memberById, memberHas, powerPerms, privateReply, roleById, roleProblem } from "./util.js";
import { DEFAULT_PANELS } from "./roles-defaults.js";

export const TOGGLE_ID = "sgc:rr:t";
export const SELECT_ID = "sgc:rr:s";
export const NONE_VALUE = "none";
const MAX_ROLES = 24;

/** The standard panels (data in roles-defaults.js). `name`/`aliases` are role names; resolvePanels() maps them to ids. */
export { DEFAULT_PANELS };

const MODES = new Set(["toggle", "exclusive", "multi"]);
const PANEL_ID = /^[a-z0-9-]{1,20}$/;
const CUSTOM_EMOJI = /^<a?:\w{2,32}:\d{15,25}>$/;
const UNICODE_EMOJI = /^(?=.*[\p{Extended_Pictographic}\p{Regional_Indicator}⃣])[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Component}‍️⃣]{1,16}$/u;

/** A Discord-usable emoji (unicode or <:name:id>), or null - a bad emoji would make Discord reject the panel. */
export function cleanEmoji(e) {
  const s = typeof e === "string" ? e.trim() : "";
  return s && (CUSTOM_EMOJI.test(s) || UNICODE_EMOJI.test(s)) ? s : null;
}

/** Keeps only well-formed panels/roles (config data is validated before use). */
export function cleanPanels(panels) {
  if (!Array.isArray(panels)) return [];
  const out = [];
  for (const p of panels.slice(0, 10)) {
    if (!p || !PANEL_ID.test(String(p.id)) || !MODES.has(p.mode)) continue;
    const seen = new Set();
    const roles = [];
    for (const r of Array.isArray(p.roles) ? p.roles : []) {
      if (!r || !isId(r.roleId) || seen.has(r.roleId)) continue;
      seen.add(r.roleId);
      roles.push({
        roleId: r.roleId,
        name: String(r.name ?? r.label ?? "").slice(0, 100),
        label: String(r.label ?? r.name ?? "Role").slice(0, 80) || "Role",
        emoji: cleanEmoji(r.emoji),
        about: typeof r.about === "string" ? r.about.slice(0, 100) : "",
      });
      if (roles.length >= MAX_ROLES) break;
    }
    out.push({ id: p.id, mode: p.mode, title: String(p.title ?? p.id).slice(0, 200), description: String(p.description ?? "").slice(0, 1000), roles });
  }
  return out;
}

function guildRoles(guild) {
  const cache = guild?.roles?.cache;
  return cache && typeof cache.values === "function" ? [...cache.values()] : [];
}

/**
 * The guild role a panel entry stands for: its name or one of its aliases, exact first, then without
 * emoji/"・"/case ("🆙・Realm Update Ping" = "Realm Update Ping"). Bot-managed roles and @everyone never count.
 */
export function findPanelRole(roles, entry, guild = null) {
  const pool = (roles ?? []).filter((x) => x && !x.managed && x.id !== guild?.id && x.name !== "@everyone");
  const names = [entry?.name, ...(Array.isArray(entry?.aliases) ? entry.aliases : [])].filter((n) => typeof n === "string" && n.trim());
  for (const n of names) {
    const hit = pool.find((x) => x.name === n);
    if (hit) return hit;
  }
  for (const n of names) {
    const k = normalizeName(n);
    const hit = k ? pool.find((x) => normalizeName(x.name) === k) : null;
    if (hit) return hit;
  }
  return null;
}

/**
 * Maps role names to ids using the guild's roles (findPanelRole: name or alias, exact first).
 * -> { panels (only found roles), missing: [{ panel, name }] }. A role that already has a valid roleId is kept.
 */
export function resolvePanels(panels, guild) {
  const all = guildRoles(guild);
  const missing = [];
  const resolved = (panels ?? []).map((p) => {
    const roles = [];
    for (const r of p.roles ?? []) {
      let role = isId(r.roleId) ? all.find((x) => x.id === r.roleId) : null;
      role ??= findPanelRole(all, r, guild);
      if (role) roles.push({ ...r, roleId: role.id });
      else missing.push({ panel: p.id, name: r.name ?? r.label });
    }
    return { ...p, roles };
  });
  return { panels: cleanPanels(resolved), missing };
}

function roleLine(r) {
  return `${r.emoji ? `${r.emoji} ` : ""}**${r.label}**${r.about ? ` - ${r.about}` : ""}`;
}

/** One message payload per panel ({ embeds, components }). Panels without roles are skipped. */
export function buildRolePanels(panels, { serverName = "PREMIUM SKYGEN" } = {}) {
  const out = [];
  for (const p of cleanPanels(panels)) {
    if (!p.roles.length) continue;
    const e = embed("brand", {
      title: p.title,
      description: [p.description, "", ...p.roles.map(roleLine)].join("\n").trim(),
      footer: `${serverName} • you can change these any time`,
      timestamp: false,
    });
    const rows = [];
    if (p.mode === "toggle") {
      for (let i = 0; i < p.roles.length && rows.length < 5; i += 5) {
        const row = new ActionRowBuilder();
        for (const r of p.roles.slice(i, i + 5)) {
          const b = new ButtonBuilder().setCustomId(`${TOGGLE_ID}:${r.roleId}`).setLabel(r.label.slice(0, 80)).setStyle(ButtonStyle.Secondary);
          if (r.emoji) b.setEmoji(r.emoji);
          row.addComponents(b);
        }
        rows.push(row);
      }
    } else {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`${SELECT_ID}:${p.id}`)
        .setPlaceholder(p.mode === "exclusive" ? "Pick one..." : "Pick any...")
        .setMinValues(0);
      const options = p.roles.map((r) => {
        const o = { label: r.label.slice(0, 100), value: r.roleId };
        if (r.about) o.description = r.about.slice(0, 100);
        if (r.emoji) o.emoji = r.emoji;
        return o;
      });
      if (p.mode === "exclusive") options.push({ label: "Remove my choice", value: NONE_VALUE, emoji: "❌" });
      menu.addOptions(options).setMaxValues(p.mode === "exclusive" ? 1 : p.roles.length);
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
    out.push({ embeds: [e], components: rows, allowedMentions: NO_PINGS, panelId: p.id });
  }
  return out;
}

/** Strips the helper field so the payload can go straight to channel.send / message.edit. */
export function sendable(payload) {
  const { panelId, ...rest } = payload;
  return rest;
}

/** Roles this member may get from a button: safe by roleProblem and not the staff/admin/verify roles. */
async function checkRole(rt, guild, roleId) {
  if (!isId(roleId)) return { problem: "Unknown role." };
  if (rt.protectedRoleIds(guild).has(roleId)) return { problem: "That role can't be self-assigned." };
  const role = await roleById(guild, roleId);
  return { role, problem: roleProblem(role, guild) };
}

async function memberOf(guild, interaction) {
  return (await memberById(guild, interaction.user.id)) ?? interaction.member;
}

/** Toggle button click: add the role or remove it. */
export async function handleToggle(rt, interaction, roleId) {
  if (!rt.cooldown(`rr:${interaction.user.id}`, 1200)) {
    await privateReply(interaction, "muted", "Slow down", "One click at a time, please.");
    return;
  }
  await deferPrivate(interaction);
  const guild = interaction.guild;
  const { role, problem } = await checkRole(rt, guild, roleId);
  if (problem) {
    await privateReply(interaction, "error", "Can't give that role", "This button isn't working right now. Staff have been told.");
    if (rt.cooldown(`rr-broken:${roleId}`, 10 * 60_000)) await rt.alertStaff(embed("error", { title: "A role button is broken", description: `Role \`${roleId}\`: ${problem}` }));
    return;
  }
  const member = await memberOf(guild, interaction);
  try {
    if (memberHas(member, role.id)) {
      await member.roles.remove(role, "Role button");
      await privateReply(interaction, "muted", "Role removed", `You no longer have **${role.name}**. Click again to get it back.`);
    } else {
      await member.roles.add(role, "Role button");
      await privateReply(interaction, "ok", "Role added", `You now have **${role.name}**. Click again to remove it.`);
    }
  } catch (err) {
    rt.log.warn(`[community] role button ${role.id} for ${interaction.user.id} failed: ${err?.message ?? err}`);
    await privateReply(interaction, "error", "That didn't work", "Discord refused the role change. Staff have been told.");
  }
}

/** Select menu: the member ends up with exactly the chosen roles out of this menu's options. */
export async function handleSelect(rt, interaction) {
  await deferPrivate(interaction);
  const guild = interaction.guild;
  const optionIds = (interaction.component?.options ?? []).map((o) => o.value).filter(isId);
  const chosen = new Set((interaction.values ?? []).filter((v) => isId(v) && optionIds.includes(v)));
  const member = await memberOf(guild, interaction);
  const added = [];
  const removed = [];
  const failed = [];
  for (const id of optionIds) {
    const want = chosen.has(id);
    const has = memberHas(member, id);
    if (want === has) continue;
    const { role, problem } = await checkRole(rt, guild, id);
    if (problem) {
      failed.push(role?.name ?? id);
      continue;
    }
    try {
      if (want) await member.roles.add(role, "Role menu");
      else await member.roles.remove(role, "Role menu");
      (want ? added : removed).push(role.name);
    } catch (err) {
      rt.log.warn(`[community] role menu ${id} for ${interaction.user.id} failed: ${err?.message ?? err}`);
      failed.push(role.name);
    }
  }
  const lines = [];
  if (added.length) lines.push(`✅ Added: **${added.join("**, **")}**`);
  if (removed.length) lines.push(`➖ Removed: **${removed.join("**, **")}**`);
  if (failed.length) lines.push(`⚠️ Couldn't change: ${failed.join(", ")} (staff have been told)`);
  if (failed.length && rt.cooldown(`rr-menu-broken:${interaction.customId}`, 10 * 60_000)) {
    await rt.alertStaff(embed("error", { title: "A role menu has a broken role", description: `Roles: ${failed.join(", ")}. Check the role order and permissions.` }));
  }
  await privateReply(interaction, failed.length ? "warn" : lines.length ? "ok" : "muted", lines.length ? "Roles updated" : "Nothing changed", lines.join("\n") || "You already have exactly those roles.");
}

/** "🎉・Giveaway Ping": the server's own "emoji・Name" style for roles the bot makes (plain name for custom emoji). */
export function styledRoleName(entry) {
  const e = cleanEmoji(entry?.emoji);
  const name = String(entry?.name ?? "").trim();
  return (e && !e.startsWith("<") ? `${e}・${name}` : name).slice(0, 100);
}

/**
 * Creates the default roles that don't exist yet (by name or alias): NO permissions, not hoisted, ping roles
 * mentionable unless pingable is false, colour roles with their colour. Discord puts new roles at the bottom,
 * below the bot's role. Entries that carry a roleId (staff-made panels) are never re-created. -> created names.
 * opts: styled (server-style "emoji・Name"), pingable (false = no role is mentionable: the live bot, so members
 * can't mass-ping a ping role), skip(entry, panel) to leave one out, onCreate(entry, role, panel).
 */
export async function createDefaultRoles(guild, panels = DEFAULT_PANELS, { styled = false, pingable = true, skip = () => false, onCreate = () => {} } = {}) {
  const created = [];
  const all = guildRoles(guild);
  for (const p of panels) {
    for (const r of p.roles ?? []) {
      if (!r?.name || isId(r.roleId) || findPanelRole(all, r, guild) || skip(r, p)) continue;
      const opts = { name: styled ? styledRoleName(r) : r.name, permissions: [], hoist: false, mentionable: pingable && p.id === "pings", reason: "Community role panels" };
      if (Number.isInteger(r.color) && r.color > 0 && r.color <= 0xffffff) opts.colors = { primaryColor: r.color };
      const role = await guild.roles.create(opts);
      all.push(role);
      created.push(r.name);
      await onCreate(r, role, p);
    }
  }
  return created;
}

const colourOf = (role) => Number(role?.colors?.primaryColor ?? role?.color ?? 0) || 0;

/**
 * A name shows the colour of the member's HIGHEST coloured role, so a coloured role above the name-colour roles
 * (e.g. ⛏・VERIFIED, which every member has) hides them. -> those roles, highest first. Moderation roles are left
 * out (staff showing their staff colour is expected). Advice only: the bot can't move roles above its own.
 */
export function colourBlockers(guild, colourRoleIds = []) {
  const all = guildRoles(guild);
  const mine = all.filter((r) => colourRoleIds.includes(r.id));
  if (!mine.length) return [];
  const low = Math.min(...mine.map((r) => Number(r.position) || 0));
  const hides = (r) => !colourRoleIds.includes(r.id) && !r.managed && r.id !== guild?.id && colourOf(r) > 0 && Number(r.position) > low;
  return all.filter((r) => hides(r) && !powerPerms(r).length).sort((a, b) => b.position - a.position);
}

export function panelsFromConfig(rt, guild) {
  const cfg = getConfig(rt.store);
  if (cfg.panels?.length) return cleanPanels(cfg.panels);
  return resolvePanels(DEFAULT_PANELS, guild).panels;
}
