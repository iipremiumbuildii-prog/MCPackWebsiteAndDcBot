// CHANNELS part: find the referenced channels, add the missing categories/channels with the same visibility
// as their category, and add the blueprint's grants (allow-only, for roles this script made).
import { ChannelType } from 'discord.js';
import { findByNames } from './names.js';
import { MEMBER, P, ROLE, SEND_BITS, bits, canView, has, isAdmin, templateFor } from './perms.js';
import { channelText, groupRefs, refsText, roleText, roleUsable } from './plan-ctx.js';

const STAFF_ALLOW = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.EmbedLinks | P.AttachFiles | P.AddReactions | P.Connect | P.Speak;
const BOT_ALLOW = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.EmbedLinks | P.AttachFiles;
const TYPE = { text: ChannelType.GuildText, announcement: ChannelType.GuildAnnouncement, voice: ChannelType.GuildVoice };

const kindOfSpec = (spec) => (spec.type === 'voice' ? 'voice' : 'text');
const sameTarget = (a, b) => (a.id && a.id === b.id) || (a.role && a.role === b.role) || (a.me && b.me);

function bind(map, key, ch, extra = {}) {
  map.set(key, { key, ...extra, name: ch?.name ?? extra.name ?? key, id: ch?.id ?? null, kind: ch?.kind ?? extra.kind, status: ch ? 'exists' : 'missing' });
}

/** Overwrites for a category/channel by access level. Role targets stay symbolic until --apply. */
export function accessOverwrites(ctx, access) {
  const { snap } = ctx;
  const everyone = { target: { id: snap.everyone.id }, type: ROLE, allow: 0n, deny: P.ViewChannel };
  if (access === 'public') return [];
  if (access === 'members') {
    return ctx.gate ? [everyone, { target: { id: ctx.gate.role.id }, type: ROLE, allow: P.ViewChannel, deny: 0n }] : [];
  }
  const refs = groupRefs(ctx, access === 'admins' ? 'admins' : 'staff');
  const out = [everyone, ...refs.map((target) => ({ target, type: ROLE, allow: STAFF_ALLOW, deny: 0n }))];
  if (snap.me.id) out.push({ target: { id: snap.me.id }, type: MEMBER, allow: BOT_ALLOW, deny: 0n });
  return out;
}

/** read: members read + react but can't type (admins can); chat: members can type. */
export function applyMode(ctx, list, mode) {
  if (!mode) return list;
  const out = list.map((o) => ({ ...o, target: { ...o.target } }));
  const who = { id: ctx.gate?.role.id ?? ctx.snap.everyone.id };
  let ow = out.find((o) => sameTarget(o.target, who));
  if (!ow) {
    ow = { target: who, type: ROLE, allow: 0n, deny: 0n };
    out.push(ow);
  }
  if (mode === 'read') {
    ow.deny |= SEND_BITS;
    ow.allow &= ~SEND_BITS;
    for (const target of groupRefs(ctx, 'admins')) {
      const r = target.id ? ctx.snap.roleById.get(target.id) : null;
      if (r && isAdmin(r.permissions)) continue;
      const spec = target.role ? ctx.roles.get(target.role)?.spec : null;
      if (spec?.perms?.includes('Administrator')) continue;
      const existing = out.find((o) => sameTarget(o.target, target));
      if (existing) existing.allow |= P.SendMessages;
      else out.push({ target, type: ROLE, allow: P.SendMessages, deny: 0n });
    }
  } else if (mode === 'chat') {
    ow.allow |= P.SendMessages;
    ow.deny &= ~P.SendMessages;
  }
  return out;
}

function nextPositions(snap) {
  const max = (kind) => snap.channels.filter((c) => c.kind === kind).reduce((m, c) => Math.max(m, c.position), 0);
  const pos = { text: max('text') + 1, voice: max('voice') + 1, category: max('category') + 1 };
  return (kind) => pos[kind]++;
}

export function planChannels(ctx) {
  const { snap, bp, state } = ctx;
  const sec = ctx.section('CHANNELS');
  const creating = ctx.parts.has('channels');
  const taken = new Set();
  const nextPos = nextPositions(snap);
  const textLike = (kind) => (c) => c.kind === kind && !taken.has(c.id);

  // Channels that exist already and are only referenced (welcome, rules, AFK...).
  const found = [];
  for (const [key, ref] of Object.entries(bp.existing ?? {})) {
    const ch = findByNames(snap.channels, ref.names, textLike(ref.kind ?? 'text'));
    bind(ctx.channels, key, ch, { kind: ref.kind ?? 'text', name: ref.names[0], existingRef: true });
    if (ch) {
      found.push(channelText(ctx, key));
      taken.add(ch.id);
    } else sec.add('!', `no ${ref.kind === 'voice' ? 'voice channel' : 'channel'} named like "${ref.names[0]}" - steps that use it are skipped`);
  }
  if (found.length) sec.add('=', `found: ${found.join(', ')}`);

  for (const spec of bp.categories) {
    const sid = state.categories?.[spec.key];
    let ch = sid ? snap.channelById.get(sid) : null;
    ch ??= findByNames(snap.channels, [spec.name, ...(spec.aliases ?? [])], textLike('category'));
    if (ch) {
      taken.add(ch.id);
      bind(ctx.categories, spec.key, ch);
      continue;
    }
    bind(ctx.categories, spec.key, null, { kind: 'category', name: spec.name });
    if (sid) {
      ctx.categories.get(spec.key).status = 'gone';
      sec.add('-', `category ${spec.name} was made by an earlier run and deleted since - not re-made`);
      continue;
    }
    if (!creating) continue;
    const overwrites = accessOverwrites(ctx, spec.access);
    ctx.categories.get(spec.key).status = 'create';
    ctx.categories.get(spec.key).overwrites = overwrites;
    ctx.act('channels', 'channel.create', `create category ${spec.name}`, {
      key: spec.key, category: true, channel: { name: spec.name, type: ChannelType.GuildCategory, position: nextPos('category'), overwrites },
    });
    sec.add('+', `create category ${spec.name} (${spec.access === 'staff' ? `private: ${refsText(ctx, groupRefs(ctx, 'staff'))} + the bot` : spec.access})`);
  }

  const isCommunity = snap.guild.features.includes('COMMUNITY');
  for (const spec of bp.channels) {
    const kind = kindOfSpec(spec);
    const sid = state.channels?.[spec.key];
    let ch = sid ? snap.channelById.get(sid) : null;
    ch ??= findByNames(snap.channels, [spec.name, ...(spec.aliases ?? [])], textLike(kind));
    if (ch) {
      taken.add(ch.id);
      bind(ctx.channels, spec.key, ch);
      const where = ch.parentId ? snap.channelById.get(ch.parentId)?.name : null;
      const cat = ctx.categories.get(spec.category);
      const moved = cat?.id && ch.parentId !== cat.id ? ` (in ${where ?? 'no category'} - left where it is)` : '';
      sec.add('=', `${channelText(ctx, spec.key)} already exists${ch.name !== spec.name ? ` (wanted ${spec.name})` : ''}${moved}`);
      continue;
    }
    bind(ctx.channels, spec.key, null, { kind, name: spec.name });
    if (sid) {
      ctx.channels.get(spec.key).status = 'gone';
      sec.add('-', `${spec.name} was made by an earlier run and deleted since - not re-made`);
      continue;
    }
    if (!creating) continue;
    const parent = ctx.categories.get(spec.category);
    if (!parent || (!parent.id && parent.status !== 'create')) {
      sec.add('-', `${spec.name}: its category ${spec.category} is missing - skipped`);
      continue;
    }
    let overwrites;
    let how;
    if (spec.access) {
      overwrites = accessOverwrites(ctx, spec.access);
      how = spec.access === 'admins' ? `admins only: ${refsText(ctx, groupRefs(ctx, 'admins'))}` : 'staff only';
    } else if (parent.id) {
      const t = templateFor(snap, snap.channelById.get(parent.id), kind);
      overwrites = t.overwrites.map((o) => ({ target: { id: o.id }, type: o.type, allow: o.allow, deny: o.deny }));
      how = t.synced ? `same access as ${parent.name}` : `same access as #${t.from.name}`;
    } else {
      overwrites = parent.overwrites ?? [];
      how = `same access as ${parent.name}`;
    }
    overwrites = applyMode(ctx, overwrites, spec.mode);
    if (spec.mode) how += spec.mode === 'read' ? ', read-only for members' : ', members can chat';
    let type = TYPE[spec.type ?? 'text'] ?? ChannelType.GuildText;
    let note = '';
    if (type === ChannelType.GuildAnnouncement && !isCommunity) {
      type = ChannelType.GuildText;
      note = ' - a text channel for now (Announcement channels need Community)';
    }
    if (spec.slowmode) how += `, ${spec.slowmode}s slowmode`;
    ctx.channels.get(spec.key).status = 'create';
    ctx.act('channels', 'channel.create', `create ${kind === 'voice' ? 'voice channel' : 'channel'} ${spec.name}`, {
      key: spec.key,
      parent: parent.id ? { id: parent.id } : { key: spec.category },
      channel: { name: spec.name, type, topic: spec.topic ?? null, rateLimitPerUser: spec.slowmode ?? 0, position: nextPos(kind), overwrites },
    });
    sec.add('+', `create ${kind === 'voice' ? `🔊 ${spec.name}` : spec.name} in ${parent.name} (${how})${note}`);
  }
  sec.add('i', 'new channels go at the end of their category - drag them where you like; #🎮・realm-chat stays the Minecraft chat bridge and #🎮・realm-playerlist the live player list');
  planGrants(ctx, sec);
}

function planGrants(ctx, sec) {
  for (const g of ctx.bp.grants ?? []) {
    const allow = bits(g.allow);
    for (const chKey of g.channels) {
      const chb = ctx.channels.get(chKey);
      if (!chb?.id) continue;
      const ch = ctx.snap.channelById.get(chb.id);
      const who = [];
      for (const key of ctx.bp.groups?.[g.group]?.roles ?? []) {
        const b = ctx.roles.get(key);
        if (!b || !roleUsable(ctx, key)) continue;
        const ours = b.status === 'create' || b.via === 'state';
        if (!ours || b.spec?.perms?.includes('Administrator')) continue;
        if (b.id && (canView(ctx.snap, ch, [b.id]) || ch.overwrites.some((o) => o.id === b.id && has(o.allow, P.ViewChannel)))) continue;
        if (ctx.state.grants?.[`${chKey}:${key}`]) continue;
        who.push(key);
        ctx.act('channels', 'overwrite.add', `let ${roleText(ctx, key)} into ${channelText(ctx, chKey)}`, { channel: chKey, channelId: chb.id, target: { role: key }, allow, grantKey: `${chKey}:${key}` });
      }
      if (who.length) sec.add('+', `${channelText(ctx, chKey)}: add View/Send/History allows for ${who.map((k) => roleText(ctx, k)).join(', ')} (its other overwrites stay untouched)`);
    }
  }
}
