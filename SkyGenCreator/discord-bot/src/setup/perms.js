// Permission maths on a snapshot (see snapshot.js): who can see a channel, which role is the verify gate,
// and which overwrites a new channel should copy to look like its category. Permissions are BigInt.
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { normName } from './names.js';

export { P };
export const ALL = Object.values(P).reduce((a, b) => a | b, 0n);
export const SEND_BITS = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads;
export const ROLE = 0;
export const MEMBER = 1;

const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia]);
const VOICE_TYPES = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

/** 'category' | 'text' | 'voice' | 'other' for a discord.js ChannelType number. */
export function kindOf(type) {
  if (type === ChannelType.GuildCategory) return 'category';
  if (TEXT_TYPES.has(type)) return 'text';
  if (VOICE_TYPES.has(type)) return 'voice';
  return 'other';
}

/** ['ViewChannel', 'SendMessages'] -> bits. Unknown names throw (a typo in the blueprint must not pass). */
export function bits(names = []) {
  let b = 0n;
  for (const n of names) {
    const v = P[n];
    if (typeof v !== 'bigint') throw new Error(`unknown permission "${n}" in the setup blueprint`);
    b |= v;
  }
  return b;
}

export function flagNames(b) {
  return Object.entries(P)
    .filter(([, v]) => v && (b & v) === v)
    .map(([k]) => k);
}

export const has = (b, flag) => (BigInt(b ?? 0n) & flag) === flag;
export const isAdmin = (b) => has(b, P.Administrator);

/** Effective permissions in `channel` for a member holding `roleIds` (plus @everyone). Member overwrites ignored. */
export function permsIn(snap, channel, roleIds = []) {
  let base = snap.everyone.permissions;
  for (const id of roleIds) base |= snap.roleById.get(id)?.permissions ?? 0n;
  if (isAdmin(base)) return ALL;
  let p = base;
  const ows = channel?.overwrites ?? [];
  const ev = ows.find((o) => o.id === snap.everyone.id);
  if (ev) p = (p & ~ev.deny) | ev.allow;
  let allow = 0n;
  let deny = 0n;
  for (const o of ows) {
    if (o.type !== ROLE || o.id === snap.everyone.id || !roleIds.includes(o.id)) continue;
    allow |= o.allow;
    deny |= o.deny;
  }
  return (p & ~deny) | allow;
}

export const canView = (snap, ch, roleIds = []) => has(permsIn(snap, ch, roleIds), P.ViewChannel);
export const canSend = (snap, ch, roleIds = []) =>
  has(permsIn(snap, ch, roleIds), P.ViewChannel | (ch.kind === 'voice' ? P.Connect : P.SendMessages));

/** Who can see a channel: { everyone, roles: [non-admin roles that unlock it on their own] }. */
export function audience(snap, ch) {
  if (canView(snap, ch, [])) return { everyone: true, roles: [] };
  const roles = snap.roles.filter((r) => !r.managed && !isAdmin(r.permissions) && canView(snap, ch, [r.id]));
  return { everyone: false, roles };
}

/** A string that is equal for two channels with the same visibility (who can view). */
export function visibilityKey(snap, ch) {
  const a = audience(snap, ch);
  return a.everyone ? 'everyone' : a.roles.map((r) => r.id).sort().join(',') || 'admins';
}

/**
 * The verify-gate role: @everyone can't see most channels and one ordinary role unlocks them. Scored by locked
 * channels unlocked, then explicit View allows, +3 when the role is hidden from #verify, then the lowest role
 * (same rules as the community module's discoverGateRole). -> { role, unlocked, locked, hidesVerify } | null
 */
export function findGateRole(snap) {
  const locked = snap.channels.filter((c) => c.kind !== 'category' && !canView(snap, c, []));
  if (!locked.length) return null;
  const verify = snap.channels.filter((c) => c.kind === 'text' && ['verify', 'verification'].includes(normName(c.name)));
  const cands = [];
  for (const r of snap.roles) {
    if (r.managed || isAdmin(r.permissions)) continue;
    const unlocked = locked.filter((c) => canView(snap, c, [r.id])).length;
    if (unlocked < 2) continue;
    const explicit = snap.channels.filter((c) => c.overwrites.some((o) => o.id === r.id && has(o.allow, P.ViewChannel))).length;
    const hidesVerify = verify.some((c) => c.overwrites.some((o) => o.id === r.id && has(o.deny, P.ViewChannel)));
    cands.push({ role: r, unlocked, explicit, hidesVerify, points: unlocked + (hidesVerify ? 3 : 0) });
  }
  cands.sort((a, b) => b.points - a.points || b.explicit - a.explicit || a.role.position - b.role.position);
  const best = cands[0];
  if (!best || best.unlocked < Math.ceil(locked.length * 0.4)) return null;
  return { role: best.role, unlocked: best.unlocked, locked: locked.length, hidesVerify: best.hidesVerify };
}

/** Role overwrites, plus our bot's own member overwrite; other members' overwrites never spread to new channels. */
export function copyableOverwrites(list, botId) {
  return (list ?? []).filter((o) => o.type === ROLE || o.id === botId).map((o) => ({ ...o }));
}

/**
 * Overwrites a new `kind` channel in `category` should start from: the category's own when they give the same
 * visibility as most of its channels (the new channel is then synced), else those of the first channel with
 * the majority visibility. -> { overwrites, from, synced }
 */
export function templateFor(snap, category, kind) {
  const kids = snap.channels.filter((c) => c.parentId === category.id && c.kind === kind);
  const own = { overwrites: copyableOverwrites(category.overwrites, snap.me.id), from: category, synced: true };
  if (!kids.length) return own;
  const groups = new Map();
  for (const c of kids) {
    const k = visibilityKey(snap, c);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const [key, members] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (visibilityKey(snap, category) === key) return own;
  return { overwrites: copyableOverwrites(members[0].overwrites, snap.me.id), from: members[0], synced: false };
}

/** Short overwrite summary for printing: "@everyone -View | Verified +View -Send". */
export function overwriteSummary(snap, list) {
  const SHOW = [
    ['ViewChannel', 'View'], ['SendMessages', 'Send'], ['Connect', 'Connect'], ['ReadMessageHistory', 'History'],
    ['AddReactions', 'React'], ['ManageMessages', 'ManageMsgs'], ['ManageChannels', 'ManageCh'], ['MentionEveryone', 'Mention@'],
  ];
  const parts = [];
  for (const o of list ?? []) {
    const who = o.id === snap.everyone.id ? '@everyone'
      : o.type === MEMBER ? (o.id === snap.me.id ? 'bot' : `user ${o.id}`)
      : snap.roleById.get(o.id)?.name ?? `role ${o.id}`;
    const flags = [];
    let shown = 0n;
    for (const [flag, label] of SHOW) {
      shown |= P[flag];
      if (has(o.allow, P[flag])) flags.push(`+${label}`);
      if (has(o.deny, P[flag])) flags.push(`-${label}`);
    }
    let rest = (o.allow | o.deny) & ~shown;
    let other = 0;
    for (; rest; rest &= rest - 1n) other++;
    if (other) flags.push(`(${other} more)`);
    parts.push(`${who} ${flags.join(' ') || '(none)'}`);
  }
  return parts.join(' | ') || 'no overwrites';
}
