// A read-only, plain-data picture of the server (roles, channels, overwrites, settings, AutoMod, bots) taken
// from a discord.js Guild. Planning works only on this, so it is easy to test with a fake guild.
import { isAdmin, kindOf } from './perms.js';

const big = (v) => {
  if (typeof v === 'bigint') return v;
  try {
    if (v && typeof v === 'object' && 'bitfield' in v) return BigInt(v.bitfield); // PermissionsBitField / SystemChannelFlagsBitField
    return BigInt(v ?? 0);
  } catch {
    return 0n;
  }
};
const values = (coll) => (coll && typeof coll.values === 'function' ? [...coll.values()] : []);

export function roleInfo(r) {
  return {
    id: r.id,
    name: String(r.name ?? ''),
    position: Number(r.rawPosition ?? r.position ?? 0),
    color: Number(r.colors?.primaryColor ?? r.color ?? 0),
    hoist: Boolean(r.hoist),
    mentionable: Boolean(r.mentionable),
    managed: Boolean(r.managed),
    botId: r.tags?.botId ?? null,
    booster: Boolean(r.tags?.premiumSubscriberRole),
    permissions: big(r.permissions),
  };
}

/** Roles top to bottom, the way Discord lists them (higher position first; on a tie the older role first). */
export function sortRoles(list) {
  return [...list].sort((a, b) => b.position - a.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

function channelInfo(c) {
  return {
    id: c.id,
    name: String(c.name ?? ''),
    type: c.type,
    kind: kindOf(c.type),
    parentId: c.parentId ?? null,
    position: Number(c.rawPosition ?? c.position ?? 0),
    topic: c.topic ?? null,
    locked: c.permissionsLocked ?? null,
    overwrites: values(c.permissionOverwrites?.cache).map((o) => ({
      id: o.id,
      type: Number(o.type ?? 0),
      allow: big(o.allow),
      deny: big(o.deny),
    })),
  };
}

const byPos = (a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
const KIND_ORDER = { text: 0, other: 1, voice: 2 };

/** Channels in sidebar order: channels without a category first, then each category followed by its channels. */
export function sortChannels(list) {
  const kids = (parentId) =>
    list
      .filter((c) => c.kind !== 'category' && (c.parentId ?? null) === parentId)
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 1) - (KIND_ORDER[b.kind] ?? 1) || byPos(a, b));
  const out = [...kids(null)];
  for (const cat of list.filter((c) => c.kind === 'category').sort(byPos)) out.push(cat, ...kids(cat.id));
  const seen = new Set(out.map((c) => c.id));
  return out.concat(list.filter((c) => !seen.has(c.id))); // children of a missing category
}

/** Adds the lookup maps planning uses (kept off JSON output). */
export function indexSnapshot(snap) {
  Object.defineProperty(snap, 'roleById', { value: new Map(snap.roles.map((r) => [r.id, r])), enumerable: false, configurable: true });
  Object.defineProperty(snap, 'channelById', { value: new Map(snap.channels.map((c) => [c.id, c])), enumerable: false, configurable: true });
  return snap;
}

/** Synchronous snapshot from a guild whose roles/channels caches are filled. */
export function buildSnapshot(guild, me, extra = {}) {
  const everyoneRole = guild.roles.everyone ?? guild.roles.cache.get(guild.id);
  const roles = sortRoles(values(guild.roles.cache).filter((r) => r.id !== guild.id).map(roleInfo));
  const myRoleIds = values(me?.roles?.cache).map((r) => r.id).filter((id) => id !== guild.id);
  const everyonePerms = big(everyoneRole?.permissions);
  const myPerms = myRoleIds.reduce((acc, id) => acc | (roles.find((r) => r.id === id)?.permissions ?? 0n), everyonePerms);
  const myTop = roles.find((r) => myRoleIds.includes(r.id)) ?? null;
  const ownBotRole = roles.find((r) => r.botId && r.botId === me?.id) ?? null;
  const snap = {
    guild: {
      id: guild.id,
      name: String(guild.name ?? ''),
      ownerId: guild.ownerId ?? null,
      features: [...(guild.features ?? [])],
      verificationLevel: Number(guild.verificationLevel ?? 0),
      defaultMessageNotifications: Number(guild.defaultMessageNotifications ?? 0),
      explicitContentFilter: Number(guild.explicitContentFilter ?? 0),
      systemChannelId: guild.systemChannelId ?? null,
      systemChannelFlags: Number(big(guild.systemChannelFlags)),
      afkChannelId: guild.afkChannelId ?? null,
      afkTimeout: Number(guild.afkTimeout ?? 300),
      rulesChannelId: guild.rulesChannelId ?? null,
      publicUpdatesChannelId: guild.publicUpdatesChannelId ?? null,
      memberCount: guild.memberCount ?? null,
    },
    everyone: { id: guild.id, permissions: everyonePerms },
    me: {
      id: me?.id ?? null,
      name: me?.user?.username ?? me?.displayName ?? 'bot',
      roleIds: myRoleIds,
      permissions: myPerms,
      isAdmin: isAdmin(myPerms) || guild.ownerId === me?.id,
      topRoleId: myTop?.id ?? null,
      ownRoleId: ownBotRole?.id ?? null,
    },
    roles,
    channels: sortChannels(values(guild.channels.cache).map(channelInfo)),
    bots: roles.filter((r) => r.botId).map((r) => ({ id: r.botId, roleId: r.id, name: r.name })),
    automod: extra.automod ?? null,
    automodError: extra.automodError ?? null,
    onboarding: extra.onboarding ?? null,
  };
  return indexSnapshot(snap);
}

/** Fetches everything a plan needs (read-only) and returns the snapshot. Never throws for optional parts. */
export async function fetchSnapshot(guild) {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const me = guild.members.me ?? (await guild.members.fetchMe());
  let automod = null;
  let automodError = null;
  try {
    const rules = await guild.autoModerationRules.fetch();
    automod = values(rules).map((r) => ({ id: r.id, name: r.name, triggerType: r.triggerType, enabled: r.enabled }));
  } catch (err) {
    automodError = err?.message ?? String(err);
  }
  let onboarding = null;
  try {
    const ob = await guild.fetchOnboarding();
    onboarding = { enabled: Boolean(ob.enabled), prompts: ob.prompts?.size ?? 0, defaultChannelIds: [...(ob.defaultChannels?.keys?.() ?? [])] };
  } catch {
    /* no Community yet, or no access: onboarding stays unknown */
  }
  return buildSnapshot(guild, me, { automod, automodError, onboarding });
}
