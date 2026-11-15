// Test doubles for the community features: a PREMIUM SKYGEN-shaped guild (roles, channels, permission
// overwrites), members, messages, button/select/slash interactions, a client and a bridge. No network.
// (Not a test file itself; node --test runs it as an empty file.)

import { EventEmitter } from "node:events";
import { ChannelType, Collection, IntentsBitField, MessageFlags, PermissionFlagsBits as P, PermissionsBitField } from "discord.js";
import { createRuntime } from "../src/community/runtime.js";

export const GUILD = "500000000000000001";
export const BOT = "500000000000000002";
export const CONFIG = Object.freeze({ guildId: GUILD, clientId: "500000000000000003", staffRoleId: null, adminRoleId: null, serverId: "main" });
export const DAY = 86_400_000;
export const silentLog = { debug() {}, info() {}, warn() {}, error() {} };

let seq = 1000n;
export const nextId = () => String(600000000000000000n + seq++);

export function fakeStore() {
  const map = new Map();
  return {
    map,
    settings: {
      get: (k, fallback) => (map.has(k) ? structuredClone(map.get(k)) : fallback),
      set(k, v) {
        if (v === undefined || v === null) map.delete(k);
        else map.set(k, JSON.parse(JSON.stringify(v)));
        return v ?? undefined;
      },
    },
    links: { all: () => [] },
  };
}

export function fakeBridge({ online = [], tps = 19.9, max = 20, lastSyncMs = null } = {}) {
  const b = new EventEmitter();
  b.state = { connected: lastSyncMs != null, lastSyncMs, online, tps, max };
  b.status = () => ({ ...b.state, online: [...b.state.online] });
  return b;
}

export function fakeRole(id, name, { position = 1, perms = [], managed = false, mentionable = false } = {}) {
  return { id, name, position, managed, mentionable, permissions: new PermissionsBitField(perms), toString: () => `<@&${id}>` };
}

export function overwrite(id, { allow = [], deny = [], type = 0 } = {}) {
  return { id, type, allow: new PermissionsBitField(allow), deny: new PermissionsBitField(deny) };
}

export function fakeMessage(channel, payload = {}, { author = null, member = null, content } = {}) {
  const m = {
    id: nextId(),
    channelId: channel.id,
    channel,
    guild: channel.guild,
    guildId: channel.guild?.id ?? null,
    content: content ?? payload.content ?? "",
    embeds: payload.embeds ?? [],
    components: payload.components ?? [],
    payload,
    author,
    member,
    reacts: [],
    edits: [],
    deleted: false,
    url: `https://discord.com/channels/${channel.guild?.id}/${channel.id}/x`,
    reactions: { cache: new Collection() },
    async react(e) {
      m.reacts.push(e);
      const r = m.reactions.cache.get(e) ?? { count: 0, me: false };
      r.count++;
      r.me = true;
      m.reactions.cache.set(e, r);
    },
    async edit(p) {
      if (m.deleted) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
      m.edits.push(p);
      m.payload = p;
      if (p.embeds) m.embeds = p.embeds;
      return m;
    },
    async startThread(opts) {
      const t = fakeChannel(channel.guild, nextId(), opts.name, ChannelType.PublicThread);
      t.threadOpts = opts;
      m.thread = t;
      channel.guild?.channels.cache.set(t.id, t);
      return t;
    },
    async delete() {
      m.deleted = true;
      channel.messages.cache.delete(m.id);
    },
  };
  return m;
}

export function fakeChannel(guild, id, name, type = ChannelType.GuildText, { overwrites = [], parentId = null, perms = null } = {}) {
  const ch = {
    id,
    name,
    type,
    guild,
    guildId: guild?.id ?? null,
    parentId,
    sent: [],
    renames: [],
    failSend: false,
    permissionOverwrites: { cache: new Collection(overwrites.map((o) => [o.id, o])) },
    messages: {
      cache: new Collection(),
      async fetch(mid) {
        const m = ch.messages.cache.get(mid);
        if (!m) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
        return m;
      },
    },
    async send(payload) {
      if (ch.failSend) throw new Error("Missing Permissions");
      const m = fakeMessage(ch, payload, { author: { id: BOT, bot: true } });
      ch.sent.push(m);
      ch.messages.cache.set(m.id, m);
      return m;
    },
    async setName(n) {
      ch.renames.push(n);
      ch.name = n;
      return ch;
    },
    permissionsFor: () => new PermissionsBitField(perms ?? PermissionsBitField.All),
    toString: () => `<#${id}>`,
  };
  return ch;
}

export function fakeUser(id, username = "steve", { ageDays = 400, bot = false, now = Date.now() } = {}) {
  return { id, username, globalName: null, bot, createdTimestamp: now - ageDays * DAY, displayAvatarURL: () => `https://cdn.example/${id}.png` };
}

export function fakeMember(guild, user, roleIds = []) {
  const m = {
    id: user.id,
    user,
    guild,
    displayName: user.globalName ?? user.username,
    failRoles: false,
    roles: {
      cache: new Collection(roleIds.map((r) => [r, guild.roles.cache.get(r) ?? { id: r }])),
      async add(role) {
        const rid = role?.id ?? role;
        if (m.failRoles) throw new Error("Missing Permissions");
        m.roles.cache.set(rid, guild.roles.cache.get(rid) ?? { id: rid });
        guild.roleLog.push(["add", m.id, rid]);
      },
      async remove(role) {
        const rid = role?.id ?? role;
        if (m.failRoles) throw new Error("Missing Permissions");
        m.roles.cache.delete(rid);
        guild.roleLog.push(["remove", m.id, rid]);
      },
    },
  };
  guild.members.cache.set(m.id, m);
  return m;
}

export function fakeGuild({ botTop = 100, botPerms = [P.Administrator] } = {}) {
  const me = { id: BOT, roles: { highest: { position: botTop } }, permissions: new PermissionsBitField(botPerms) };
  const guild = {
    id: GUILD,
    name: "PREMIUM SKYGEN",
    memberCount: 41,
    roleLog: [],
    created: [],
    roles: {
      cache: new Collection(),
      everyone: null,
      async fetch(id) {
        return guild.roles.cache.get(id) ?? null;
      },
      async create(o) {
        const r = fakeRole(nextId(), o.name, { position: 1, mentionable: Boolean(o.mentionable) });
        guild.roles.cache.set(r.id, r);
        guild.created.push(o);
        return r;
      },
    },
    channels: {
      cache: new Collection(),
      async fetch(id) {
        const c = guild.channels.cache.get(id);
        if (!c) throw new Error("Unknown Channel");
        return c;
      },
    },
    members: {
      me,
      cache: new Collection(),
      async fetch(id) {
        const m = guild.members.cache.get(id);
        if (!m) throw Object.assign(new Error("Unknown Member"), { code: 10007 });
        return m;
      },
    },
  };
  const everyone = fakeRole(GUILD, "@everyone", { position: 0 });
  guild.roles.everyone = everyone;
  guild.roles.cache.set(GUILD, everyone);
  return guild;
}

export const ROLE = {
  member: "510000000000000001",
  mod: "510000000000000002",
  owner: "510000000000000003",
  ticketTool: "510000000000000004",
  staff: "510000000000000005",
};

/**
 * The owner's real layout: a verify gate (@everyone sees only #✅・verify, "Member" unlocks the rest), staff-only
 * channels, plus the channels the setup script adds (#📊・server-status, #🔢・counting, #❓・qotd, "🟢 Online: 0").
 */
export function premiumGuild(opts = {}) {
  const g = fakeGuild(opts);
  const roles = [
    fakeRole(ROLE.member, "Member", { position: 2 }),
    fakeRole(ROLE.staff, "Staff", { position: 8 }),
    fakeRole(ROLE.mod, "Moderator", { position: 10, perms: [P.KickMembers, P.ManageMessages] }),
    fakeRole(ROLE.ticketTool, "Ticket Tool", { position: 15, managed: true }),
    fakeRole(ROLE.owner, "Owner", { position: 20, perms: [P.Administrator] }),
  ];
  for (const r of roles) g.roles.cache.set(r.id, r);
  const V = P.ViewChannel;
  const locked = () => [overwrite(GUILD, { deny: [V] }), overwrite(ROLE.member, { allow: [V] })];
  const staffOnly = (extra = []) => [overwrite(GUILD, { deny: [V] }), overwrite(ROLE.mod, { allow: [V] }), ...extra];
  const add = (name, type = ChannelType.GuildText, o = {}) => {
    const c = fakeChannel(g, nextId(), name, type, o);
    g.channels.cache.set(c.id, c);
    return c;
  };
  const ch = {};
  ch.modOnly = add("moderator-only", ChannelType.GuildText, { overwrites: staffOnly() });
  ch.transcripts = add("transcripts", ChannelType.GuildText, { overwrites: staffOnly([overwrite(ROLE.ticketTool, { allow: [V] })]) });
  ch.joinVoice = add('ADD "PREMIUMSKYGEN" 2 JOIN', ChannelType.GuildVoice);
  const verifyCat = add("Verify Here !", ChannelType.GuildCategory);
  ch.verify = add("✅・verify", ChannelType.GuildText, { parentId: verifyCat.id, overwrites: [overwrite(GUILD, { allow: [V] }), overwrite(ROLE.member, { deny: [V] })] });
  const important = add("IMPORTANT CHANNELS", ChannelType.GuildCategory, { overwrites: locked() });
  const names = ["👋・welcome", "⚡・boosts", "📜・rules", "🎉・giveaways", "🤝・partnerships", "🎮🆕・realm-updates", "🌐🆕・discord-updates", "💲・donation-items", "📍・reaction-roles", "👀・sneak-peaks"];
  // Half are "synced" copies, half have no overwrites of their own (they fall back to the category's).
  const imp = names.map((n, i) => add(n, ChannelType.GuildText, { parentId: important.id, overwrites: i % 2 ? [] : locked() }));
  [ch.welcome, , ch.rules, ch.giveaways, , ch.updates, , , ch.roles] = imp;
  const tickets = add("TICKETS", ChannelType.GuildCategory, { overwrites: locked() });
  ch.tickets = add("🎫・tickets", ChannelType.GuildText, { parentId: tickets.id, overwrites: locked() });
  const community = add("COMMUNITY CHANNELS", ChannelType.GuildCategory, { overwrites: locked() });
  for (const [key, n] of [["general", "💬・general"], ["memes", "😂・memes"], ["lfg", "📈・lfg-proofs"], ["report", "❗・report"], ["suggestions", "💡・suggestions"], ["bots", "🤖・bot-commands"], ["realmChat", "🎮・realm-chat"], ["playerlist", "🎮・realm-playerlist"], ["status", "📊・server-status"], ["counting", "🔢・counting"], ["qotd", "❓・qotd"]]) {
    ch[key] = add(n, ChannelType.GuildText, { parentId: community.id, overwrites: locked() });
  }
  const voice = add("VOICE CHANNELS", ChannelType.GuildCategory, { overwrites: locked() });
  for (const n of ["MAIN VC", "AFK", "STREAM CHANNEL"]) add(n, ChannelType.GuildVoice, { parentId: voice.id, overwrites: locked() });
  add("funi admin vc :3", ChannelType.GuildVoice, { parentId: voice.id, overwrites: staffOnly() });
  ch.stat = add("🟢 Online: 0", ChannelType.GuildVoice, { parentId: voice.id, overwrites: locked() });
  ch.log = add("bot-logs", ChannelType.GuildText, { overwrites: staffOnly() });
  return { guild: g, ch };
}

export function fakeClient(guild, { intents = ["Guilds", "GuildMembers", "GuildMessages", "MessageContent"], ready = true } = {}) {
  const c = new EventEmitter();
  c.guilds = { cache: new Collection([[guild.id, guild]]), fetch: async () => guild };
  c.channels = { cache: guild.channels.cache, fetch: (id) => guild.channels.fetch(id) };
  c.options = { intents: new IntentsBitField(intents.map((n) => IntentsBitField.Flags[n])) };
  c.user = { id: BOT, tag: "PREMIUM SKYGEN#0001" };
  c.ready = ready;
  c.isReady = () => c.ready;
  return c;
}

/** A runtime on the premium guild. clock.t is "now"; advance it with clock.t += ms. */
export function setup({ guildOpts = {}, bridgeOpts = {}, store = fakeStore(), logChannel = true } = {}) {
  const { guild, ch } = premiumGuild(guildOpts);
  const clock = { t: Date.UTC(2026, 9, 3, 12, 0, 0) };
  const bridge = fakeBridge(bridgeOpts);
  const client = fakeClient(guild);
  const ctx = { store, bridge, config: CONFIG, log: silentLog, client, state: { intents: { members: true, chatBridge: true } } };
  if (logChannel) store.settings.set("discord.logChannelId", ch.log.id);
  const rt = createRuntime(ctx, { client, now: () => clock.t, random: () => 0 });
  ctx.community = rt;
  return { guild, ch, clock, bridge, client, ctx, rt, store };
}

function baseInteraction({ guild, user, member, perms = [] }) {
  const calls = [];
  const has = (flag) => perms.includes(flag) || perms.includes(P.Administrator);
  const i = {
    guild,
    guildId: guild.id,
    user,
    member,
    memberPermissions: { has },
    deferred: false,
    replied: false,
    calls,
    inGuild: () => true,
    async reply(p) {
      if (i.replied || i.deferred) throw new Error("already replied");
      i.replied = true;
      calls.push(["reply", p]);
    },
    async deferReply(p) {
      if (i.replied || i.deferred) throw new Error("already replied");
      i.deferred = true;
      calls.push(["defer", p]);
    },
    async editReply(p) {
      if (!i.replied && !i.deferred) throw new Error("edit before reply");
      calls.push(["edit", p]);
    },
    async update(p) {
      i.replied = true;
      calls.push(["update", p]);
    },
    async followUp(p) {
      calls.push(["followUp", p]);
    },
    last: () => calls.at(-1),
  };
  return i;
}

export function fakeButton({ guild, user, member, customId, perms, message = null }) {
  const i = baseInteraction({ guild, user, member, perms });
  return Object.assign(i, { customId, message, isButton: () => true, isStringSelectMenu: () => false });
}

export function fakeSelect({ guild, user, member, customId, values, options, perms }) {
  const i = baseInteraction({ guild, user, member, perms });
  return Object.assign(i, { customId, values, component: { options: options.map((value) => ({ value })) }, isButton: () => false, isStringSelectMenu: () => true });
}

export function fakeCommand({ guild, user, member, name, group = null, sub = null, opts = {}, perms = [] }) {
  const i = baseInteraction({ guild, user, member, perms });
  const get = (k) => (opts[k] === undefined ? null : opts[k]);
  return Object.assign(i, {
    commandName: name,
    isButton: () => false,
    isStringSelectMenu: () => false,
    options: {
      getSubcommand: () => sub,
      getSubcommandGroup: () => group,
      getString: get,
      getInteger: get,
      getBoolean: get,
      getChannel: get,
      getRole: get,
      getUser: get,
    },
  });
}

/** Title + description + fields (+ content) of the first embed of a payload, as text. */
export function textOf(payload) {
  const e = payload?.embeds?.[0];
  const d = e?.data ?? e ?? {};
  return [payload?.content, d.title, d.description, ...(d.fields ?? []).map((f) => `${f.name}: ${f.value}`), d.footer?.text].filter(Boolean).join("\n");
}

export const isEphemeral = (p) => (Number(p?.flags ?? 0) & MessageFlags.Ephemeral) === MessageFlags.Ephemeral;

/** The final private answer of an interaction (reply or edit of a deferred reply). */
export function answer(i) {
  const last = [...i.calls].reverse().find(([k]) => k === "reply" || k === "edit" || k === "update");
  return last?.[1];
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
export { P };
