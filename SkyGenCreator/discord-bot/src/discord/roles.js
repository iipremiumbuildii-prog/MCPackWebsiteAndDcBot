// The "linked" role: given when an account links, removed on unlink, back-filled when the role is set.
// Every function here is best-effort: problems are logged, never thrown.

import { SETTING, getId } from "./settings.js";
import { linkedRoleProblem } from "./permissions.js";

const UNKNOWN_MEMBER = 10007;
const UNSAFE_WARN_EVERY_MS = 10 * 60 * 1000;
let unsafeWarnedAt = 0;

export async function ourGuild(ctx) {
  const client = ctx.client;
  if (!client) return null;
  try {
    return client.guilds.cache.get(ctx.config.guildId) ?? (await client.guilds.fetch(ctx.config.guildId));
  } catch (err) {
    ctx.log.warn(`[discord] can't open the server ${ctx.config.guildId}: ${err?.message ?? err} - is the bot invited and GUILD_ID right?`);
    return null;
  }
}

async function memberOf(guild, discordId) {
  try {
    return await guild.members.fetch(discordId);
  } catch (err) {
    if (err?.code === UNKNOWN_MEMBER) return null;
    throw err;
  }
}

/**
 * Gives the linked role (if one is set). Returns "added" | "none" | "absent" | "failed" | "unsafe".
 * "unsafe": the role was edited after /setup and now has moderator permissions or became the staff/admin
 * role - handing it to everyone who links would hand out that power, so it is not given.
 */
export async function addLinkedRole(ctx, discordId, guild = null) {
  const roleId = getId(ctx.store, SETTING.linkedRole);
  if (!roleId) return "none";
  const g = guild ?? (await ourGuild(ctx));
  if (!g) return "failed";
  const problem = linkedRoleProblem(ctx, g.roles?.cache?.get(roleId) ?? { id: roleId });
  if (problem) {
    if (Date.now() - unsafeWarnedAt > UNSAFE_WARN_EVERY_MS) {
      unsafeWarnedAt = Date.now();
      ctx.log.warn(`[discord] not giving the linked role ${roleId}: ${problem.replace(/\*/g, "")} Fix it with /setup linked-role.`);
    }
    return "unsafe";
  }
  try {
    const member = await memberOf(g, discordId);
    if (!member) return "absent";
    if (!member.roles.cache.has(roleId)) await member.roles.add(roleId, "Linked Minecraft account");
    return "added";
  } catch (err) {
    ctx.log.warn(`[discord] couldn't give the linked role to ${discordId}: ${err?.message ?? err} - the bot needs Manage Roles and its role must be above the linked role`);
    return "failed";
  }
}

/** Removes the linked role. Returns true when removed or there was nothing to do. */
export async function removeLinkedRole(ctx, discordId, guild = null) {
  const roleId = getId(ctx.store, SETTING.linkedRole);
  if (!roleId) return true;
  const g = guild ?? (await ourGuild(ctx));
  if (!g) return false;
  try {
    const member = await memberOf(g, discordId);
    if (member?.roles.cache.has(roleId)) await member.roles.remove(roleId, "Unlinked Minecraft account");
    return true;
  } catch (err) {
    ctx.log.warn(`[discord] couldn't remove the linked role from ${discordId}: ${err?.message ?? err}`);
    return false;
  }
}

/** Gives the role to every already-linked member in the background. Returns how many links it will try. */
export function syncLinkedRoles(ctx, guild, roleId) {
  const links = typeof ctx.store.links.all === "function" ? ctx.store.links.all() : [];
  if (!roleId || !links.length) return 0;
  const run = async () => {
    let added = 0;
    for (const link of links.slice(0, 5000)) {
      if ((await addLinkedRole(ctx, link.discordId, guild)) === "added") added++;
    }
    ctx.log.info(`[discord] linked role back-fill done: ${added}/${links.length}`);
  };
  run().catch((err) => ctx.log.warn(`[discord] linked role back-fill stopped: ${err?.message ?? err}`));
  return links.length;
}
