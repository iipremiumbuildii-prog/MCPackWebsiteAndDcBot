// Who may do what. Staff = the staff role, the admin role, Manage Server or Administrator.
// Admin (for /console) = the admin role or Administrator. Setup = Manage Server or Administrator, except the
// staff and admin roles themselves: only the server owner or Administrator may choose those, so a Manage
// Server member can't hand themselves /console.
// Roles come from /setup first, then from STAFF_ROLE_ID / ADMIN_ROLE_ID in .env. A role id equal to the
// server id is @everyone (every member "has" it), so it is never accepted as a staff or admin role.

import { PermissionFlagsBits } from "discord.js";
import { error, replyOf, editOf } from "./embeds.js";
import { SETTING, getId } from "./settings.js";

export function memberHasRole(member, roleId) {
  if (!roleId || !member) return false;
  const roles = member.roles;
  if (!roles) return false;
  if (Array.isArray(roles)) return roles.includes(roleId);
  if (roles.cache && typeof roles.cache.has === "function") return roles.cache.has(roleId);
  return false;
}

function hasPermission(interaction, flag) {
  const perms = interaction?.memberPermissions ?? interaction?.member?.permissions;
  try {
    return Boolean(perms && typeof perms.has === "function" && perms.has(flag));
  } catch {
    return false;
  }
}

/** True when roleId is the server's @everyone role (same id as the server). */
export function isEveryoneRole(ctx, roleId) {
  return Boolean(roleId) && roleId === ctx?.config?.guildId;
}

/** The .env role id for "staff" / "admin" (STAFF_ROLE_ID / ADMIN_ROLE_ID), unchecked. */
export function envRoleId(ctx, which) {
  const v = which === "admin" ? ctx?.config?.adminRoleId : ctx?.config?.staffRoleId;
  return typeof v === "string" && v ? v : null;
}

/** The configured role id for "staff" / "admin": /setup value, else the .env value, else null. Never @everyone. */
export function roleIdFor(ctx, which) {
  const key = which === "admin" ? SETTING.adminRole : SETTING.staffRole;
  for (const id of [getId(ctx?.store, key), envRoleId(ctx, which)]) {
    if (id && !isEveryoneRole(ctx, id)) return id;
  }
  return null;
}

/** Everyone who links gets the linked role automatically, so it must never carry any of these. */
export const LINKED_ROLE_FORBIDDEN = Object.freeze([
  [PermissionFlagsBits.Administrator, "Administrator"],
  [PermissionFlagsBits.ManageGuild, "Manage Server"],
  [PermissionFlagsBits.ManageRoles, "Manage Roles"],
  [PermissionFlagsBits.ManageChannels, "Manage Channels"],
  [PermissionFlagsBits.ManageWebhooks, "Manage Webhooks"],
  [PermissionFlagsBits.ManageMessages, "Manage Messages"],
  [PermissionFlagsBits.BanMembers, "Ban Members"],
  [PermissionFlagsBits.KickMembers, "Kick Members"],
  [PermissionFlagsBits.ModerateMembers, "Timeout Members"],
  [PermissionFlagsBits.MentionEveryone, "Mention @everyone"],
]);

/** Names of the forbidden permissions a role has (Administrator alone when it has that). */
export function forbiddenRolePerms(role) {
  const perms = role?.permissions;
  if (!perms || typeof perms.has !== "function") return [];
  if (perms.has(PermissionFlagsBits.Administrator)) return ["Administrator"];
  return LINKED_ROLE_FORBIDDEN.filter(([flag]) => perms.has(flag)).map(([, name]) => name);
}

/** Why `role` must not be the linked role (it is the staff/admin role, or has moderator permissions), else null. */
export function linkedRoleProblem(ctx, role) {
  if (!role) return null;
  const staffId = roleIdFor(ctx, "staff");
  const adminId = roleIdFor(ctx, "admin");
  if (role.id === staffId || role.id === adminId) {
    const which = role.id === adminId ? "admin" : "staff";
    return `That's the ${which} role - every member who links would become ${which}. Make a separate plain role called Linked.`;
  }
  const bad = forbiddenRolePerms(role);
  if (bad.length) {
    return `Everyone who links gets this role automatically, so it can't have moderator permissions (it has: **${bad.join(", ")}**). Use a plain role with no extra permissions.`;
  }
  return null;
}

export function isManager(interaction) {
  return hasPermission(interaction, PermissionFlagsBits.ManageGuild) || hasPermission(interaction, PermissionFlagsBits.Administrator);
}

/** The server owner or a member with Administrator. Fails closed when the owner can't be read. */
export function isOwnerOrAdministrator(interaction) {
  if (hasPermission(interaction, PermissionFlagsBits.Administrator)) return true;
  const ownerId = interaction?.guild?.ownerId;
  return Boolean(ownerId) && ownerId === interaction?.user?.id;
}

export function isAdmin(interaction, ctx) {
  return memberHasRole(interaction?.member, roleIdFor(ctx, "admin")) || hasPermission(interaction, PermissionFlagsBits.Administrator);
}

export function isStaff(interaction, ctx) {
  return isManager(interaction) || isAdmin(interaction, ctx) || memberHasRole(interaction?.member, roleIdFor(ctx, "staff"));
}

const LEVELS = {
  staff: { check: isStaff, text: "Only staff can use this. Staff = the staff role (see /setup) or Manage Server." },
  admin: { check: isAdmin, text: "Only admins can use this. Admin = the admin role (see /setup) or Administrator." },
  manager: { check: (i) => isManager(i), text: "Only members with Manage Server can use this." },
  owner: {
    check: (i) => isOwnerOrAdministrator(i),
    text: "Only the server owner or a member with **Administrator** can choose the staff and admin roles (they control /give and /console).",
  },
};

/** Replies with a clear private error and returns false when the member lacks the level. */
export async function requireLevel(interaction, ctx, level) {
  const rule = LEVELS[level];
  if (!rule) throw new Error(`unknown permission level ${level}`);
  if (rule.check(interaction, ctx)) return true;
  const embed = error("Not allowed", rule.text);
  if (interaction.deferred || interaction.replied) await interaction.editReply(editOf(embed));
  else await interaction.reply(replyOf(embed));
  return false;
}
