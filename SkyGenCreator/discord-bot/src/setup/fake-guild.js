// An in-memory stand-in for a discord.js Guild: just the parts the setup script reads and calls. Used by the
// tests and by `--demo` (plan/apply against a copy of the server as described, no Discord connection).
// Every mutating call is recorded in guild.calls; guild.failNext(method, error) makes the next call throw.
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { bits } from './perms.js';

class Coll extends Map {
  filter(fn) {
    return new Coll([...this].filter(([, v]) => fn(v)));
  }
}

const TYPE = { text: ChannelType.GuildText, announcement: ChannelType.GuildAnnouncement, voice: ChannelType.GuildVoice, category: ChannelType.GuildCategory, stage: ChannelType.GuildStageVoice };
const toBits = (v) => (typeof v === 'bigint' ? v : Array.isArray(v) ? bits(v) : BigInt(v ?? 0));

export const DEFAULT_EVERYONE = [
  'ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions', 'EmbedLinks', 'AttachFiles', 'UseExternalEmojis',
  'UseApplicationCommands', 'Connect', 'Speak', 'Stream', 'UseVAD', 'CreateInstantInvite', 'ChangeNickname',
  'SendMessagesInThreads', 'CreatePublicThreads',
];

/**
 * createFakeGuild(desc): desc = { id, name, ownerId, features, settings: {...}, bot: { id, name },
 *   roles: [{ name, permissions: [names], color, hoist, managed, botId, booster }]   (top to bottom, no @everyone)
 *   channels: [{ name, type, parent, overwrites: [{ role | member, allow: [names], deny: [names] }] }]   (sidebar order)
 *   automod: [{ name, triggerType }], everyonePermissions: [names] }
 */
export function createFakeGuild(desc) {
  let seq = 0n;
  const base = BigInt(desc.idBase ?? '1556100000000000000');
  const nextId = () => String(base + ++seq);
  const calls = [];
  const failures = new Map();
  const maybeFail = (method) => {
    const queue = failures.get(method);
    if (queue?.length) throw queue.shift();
  };

  const guild = {
    id: desc.id,
    name: desc.name,
    ownerId: desc.ownerId ?? '1000000000000000001',
    features: [...(desc.features ?? [])],
    memberCount: desc.memberCount ?? null,
    verificationLevel: 0,
    defaultMessageNotifications: 0,
    explicitContentFilter: 0,
    systemChannelId: null,
    systemChannelFlags: 0,
    afkChannelId: null,
    afkTimeout: 300,
    rulesChannelId: null,
    publicUpdatesChannelId: null,
    calls,
    onboarding: { enabled: false, prompts: [], defaultChannels: [] },
    failNext(method, err) {
      if (!failures.has(method)) failures.set(method, []);
      failures.get(method).push(err);
    },
  };

  const makeRole = (r, position) => ({
    id: r.id ?? nextId(),
    name: r.name,
    rawPosition: position,
    get position() {
      return this.rawPosition;
    },
    color: r.color ?? 0,
    colors: { primaryColor: r.color ?? 0 },
    hoist: Boolean(r.hoist),
    mentionable: Boolean(r.mentionable),
    managed: Boolean(r.managed || r.botId || r.booster),
    tags: r.botId || r.booster ? { botId: r.botId ?? null, premiumSubscriberRole: Boolean(r.booster) } : null,
    permissions: { bitfield: toBits(r.permissions) },
  });

  const roleCache = new Coll();
  const everyone = makeRole({ id: desc.id, name: '@everyone', permissions: desc.everyonePermissions ?? DEFAULT_EVERYONE }, 0);
  roleCache.set(everyone.id, everyone);
  const roleSpecs = desc.roles ?? [];
  roleSpecs.forEach((r, i) => {
    const role = makeRole(r, roleSpecs.length - i);
    roleCache.set(role.id, role);
  });
  const roleByName = (name) => [...roleCache.values()].find((r) => r.name === name);

  guild.roles = {
    cache: roleCache,
    everyone,
    async fetch() {
      return roleCache;
    },
    async create(opts) {
      maybeFail('roles.create');
      for (const r of roleCache.values()) if (r.id !== guild.id) r.rawPosition += 1; // new roles land at the bottom
      const role = makeRole({ name: opts.name, color: opts.colors?.primaryColor ?? 0, hoist: opts.hoist, mentionable: opts.mentionable, permissions: opts.permissions ?? 0n }, 1);
      roleCache.set(role.id, role);
      calls.push({ method: 'roles.create', name: opts.name, opts });
      return role;
    },
    async setPositions(list) {
      maybeFail('roles.setPositions');
      for (const { role, position } of list) {
        const r = roleCache.get(typeof role === 'string' ? role : role.id);
        if (r) r.rawPosition = position;
      }
      calls.push({ method: 'roles.setPositions', list });
      return guild;
    },
  };

  const botRole = roleSpecs.find((r) => r.botId === desc.bot?.id);
  const me = {
    id: desc.bot?.id ?? '1000000000000000002',
    user: { username: desc.bot?.name ?? 'bot' },
    roles: { cache: new Coll(botRole ? [[roleByName(botRole.name).id, roleByName(botRole.name)]] : []) },
  };
  guild.members = { me, async fetchMe() { return me; } };
  guild.client = { user: { id: me.id } };

  const resolveTarget = (o) => {
    if (o.member) return { id: o.member === 'bot' ? me.id : o.member, type: 1 };
    const role = o.role === '@everyone' ? everyone : roleByName(o.role);
    if (!role) throw new Error(`fake guild: no role "${o.role}"`);
    return { id: role.id, type: 0 };
  };
  const overwriteColl = (list) => new Coll(list.map((o) => [o.id, { id: o.id, type: o.type, allow: { bitfield: o.allow }, deny: { bitfield: o.deny } }]));

  const chanCache = new Coll();
  const makeChannel = ({ name, type, parentId, position, overwrites, topic, rateLimitPerUser }) => {
    const messages = new Coll();
    const ch = {
      id: nextId(),
      name,
      type,
      parentId: parentId ?? null,
      rawPosition: position,
      topic: topic ?? null,
      rateLimitPerUser: rateLimitPerUser ?? 0,
      permissionOverwrites: {
        cache: overwriteColl(overwrites),
        async edit(id, flags, opts = {}) {
          maybeFail('overwrites.edit');
          const cur = this.cache.get(id) ?? { id, type: opts.type ?? 0, allow: { bitfield: 0n }, deny: { bitfield: 0n } };
          let allow = cur.allow.bitfield;
          let deny = cur.deny.bitfield;
          for (const [flag, v] of Object.entries(flags)) {
            if (v === true) { allow |= P[flag]; deny &= ~P[flag]; }
            else if (v === false) { deny |= P[flag]; allow &= ~P[flag]; }
            else if (v === null) { allow &= ~P[flag]; deny &= ~P[flag]; }
          }
          this.cache.set(id, { id, type: cur.type, allow: { bitfield: allow }, deny: { bitfield: deny } });
          calls.push({ method: 'overwrites.edit', channel: name, id, flags });
        },
      },
      messages: {
        async fetch(arg) {
          if (typeof arg === 'string') return messages.get(arg);
          return new Coll([...messages].slice(-(arg?.limit ?? 50)));
        },
      },
      async send(payload) {
        maybeFail('send');
        const msg = { id: nextId(), author: { id: me.id }, payload, pinned: false, async pin() { maybeFail('pin'); msg.pinned = true; calls.push({ method: 'pin', channel: name }); } };
        messages.set(msg.id, msg);
        calls.push({ method: 'send', channel: name, payload });
        return msg;
      },
      sentMessages: messages,
    };
    chanCache.set(ch.id, ch);
    return ch;
  };

  let parent = null;
  (desc.channels ?? []).forEach((c, i) => {
    const type = TYPE[c.type ?? 'text'];
    if (type === ChannelType.GuildCategory) parent = null;
    const parentId = c.parent === null ? null : c.parent ? [...chanCache.values()].find((x) => x.name === c.parent && x.type === ChannelType.GuildCategory)?.id : parent?.id;
    let ows = (c.overwrites ?? []).map((o) => ({ ...resolveTarget(o), allow: toBits(o.allow), deny: toBits(o.deny) }));
    if (c.sync && parentId) ows = [...chanCache.get(parentId).permissionOverwrites.cache.values()].map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));
    const ch = makeChannel({ name: c.name, type, parentId, position: i, overwrites: ows, topic: c.topic });
    if (type === ChannelType.GuildCategory) parent = ch;
    for (const m of c.messages ?? []) {
      const id = nextId();
      ch.sentMessages.set(id, { id, author: { id: m.author === 'bot' ? me.id : '1000000000000000099' } });
    }
  });

  guild.channels = {
    cache: chanCache,
    async fetch(id) {
      return id ? chanCache.get(id) ?? null : chanCache;
    },
    async create(opts) {
      maybeFail('channels.create');
      const max = Math.max(0, ...[...chanCache.values()].map((c) => c.rawPosition));
      const ows = (opts.permissionOverwrites ?? []).map((o) => ({ id: o.id, type: o.type ?? 0, allow: toBits(o.allow), deny: toBits(o.deny) }));
      const ch = makeChannel({ name: opts.name, type: opts.type ?? ChannelType.GuildText, parentId: opts.parent ?? null, position: opts.position ?? max + 1, overwrites: ows, topic: opts.topic, rateLimitPerUser: opts.rateLimitPerUser });
      calls.push({ method: 'channels.create', name: opts.name, opts });
      return ch;
    },
  };

  const SET = { systemChannel: 'systemChannelId', afkChannel: 'afkChannelId', rulesChannel: 'rulesChannelId', publicUpdatesChannel: 'publicUpdatesChannelId' };
  guild.edit = async (patch) => {
    maybeFail('edit');
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'reason') continue;
      if (SET[k]) guild[SET[k]] = v;
      else guild[k] = Array.isArray(v) ? [...v] : v;
    }
    calls.push({ method: 'edit', patch });
    return guild;
  };
  Object.assign(guild, desc.settings ?? {});
  for (const k of ['systemChannel', 'afkChannel', 'rulesChannel', 'publicUpdatesChannel']) {
    if (typeof guild[k] === 'string') {
      guild[SET[k]] = [...chanCache.values()].find((c) => c.name === guild[k])?.id ?? null;
      delete guild[k];
    }
  }

  const rules = new Coll((desc.automod ?? []).map((r) => {
    const id = nextId();
    return [id, { id, name: r.name, triggerType: r.triggerType, enabled: true }];
  }));
  guild.autoModerationRules = {
    async fetch() {
      return rules;
    },
    async create(rule) {
      maybeFail('automod.create');
      const id = nextId();
      rules.set(id, { id, name: rule.name, triggerType: rule.triggerType, enabled: true, rule });
      calls.push({ method: 'automod.create', name: rule.name, rule });
      return { id };
    },
  };
  guild.fetchOnboarding = async () => ({ enabled: guild.onboarding.enabled, prompts: new Coll(guild.onboarding.prompts.map((p, i) => [String(i), p])), defaultChannels: new Coll() });
  guild.editOnboarding = async (data) => {
    maybeFail('editOnboarding');
    guild.onboarding = { enabled: Boolean(data.enabled), prompts: data.prompts ?? [], defaultChannels: data.defaultChannels ?? [] };
    calls.push({ method: 'editOnboarding', data });
    return guild.onboarding;
  };
  guild.roleByName = roleByName;
  guild.channelByName = (name) => [...chanCache.values()].find((c) => c.name === name);
  return guild;
}
