// Test doubles for the ticket system: a PREMIUM SKYGEN-shaped guild (❗・report, 🎫・tickets, transcripts, the
// staff roles), channels with a message history, private threads, members, buttons, forms and /setup commands.
// Message ids grow with time, like Discord's. No network. (Not a test file itself.)

import { EventEmitter } from "node:events";
import { ChannelType, Collection, MessageFlags, PermissionFlagsBits as P, PermissionsBitField } from "discord.js";
import { makeContext } from "../src/discord/context.js";
import { createTickets } from "../src/tickets/index.js";

export const GUILD = "700000000000000001";
export const BOT = "700000000000000002";
export const CONFIG = Object.freeze({ guildId: GUILD, clientId: "700000000000000003", staffRoleId: null, adminRoleId: null, serverId: "main" });
export const MIN = 60_000;

let seq = 1000n;
export const nextId = () => String(710000000000000000n + seq++);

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
    links: { byDiscord: () => undefined, all: () => [] },
  };
}

/** A log that keeps every line: log.warns() -> the warn texts. */
export function recordingLog() {
  const lines = [];
  const add = (level) => (...a) => lines.push([level, a.map(String).join(" ")]);
  return { lines, debug() {}, info: add("info"), warn: add("warn"), error: add("error"), warns: () => lines.filter(([l]) => l === "warn").map(([, t]) => t) };
}

const unknown = (what, code) => Object.assign(new Error(`Unknown ${what}`), { code });

function fakeMessage(channel, payload, author, clock) {
  const m = {
    id: nextId(),
    channelId: channel.id,
    channel,
    guild: channel.guild,
    author,
    member: null,
    content: payload.content ?? "",
    embeds: payload.embeds ?? [],
    components: payload.components ?? [],
    files: payload.files ?? [],
    allowedMentions: payload.allowedMentions,
    attachments: new Collection(),
    createdTimestamp: clock.t,
    deleted: false,
    edits: [],
    async edit(p) {
      if (m.deleted) throw unknown("Message", 10008);
      m.edits.push(p);
      Object.assign(m, p);
      return m;
    },
    async delete() {
      if (m.deleted) throw unknown("Message", 10008);
      m.deleted = true;
    },
  };
  return m;
}

/**
 * messages.fetch like discord.js: an id / { message } -> one message, { limit, before } -> newest first. Like
 * Discord, a history read WITHOUT Read Message History is an empty list (no error); one message is Missing Access.
 */
function history(ch) {
  return {
    cache: new Collection(),
    async fetch(arg) {
      ch.reads++;
      if (ch.failRead) throw Object.assign(new Error("Missing Access"), { code: 50001 });
      const noHistory = ch.deny.has(P.ReadMessageHistory);
      const alive = ch.log.filter((m) => !m.deleted);
      if (typeof arg === "string" || arg?.message) {
        if (noHistory) throw Object.assign(new Error("Missing Access"), { code: 50001 });
        const id = typeof arg === "string" ? arg : arg.message;
        const hit = alive.find((m) => m.id === id);
        if (!hit) throw unknown("Message", 10008);
        return hit;
      }
      if (noHistory) return new Collection();
      let list = [...alive].reverse();
      if (arg?.before) list = list.filter((m) => BigInt(m.id) < BigInt(arg.before));
      list = list.slice(0, arg?.limit ?? 50);
      return new Collection(list.map((m) => [m.id, m]));
    },
  };
}

function botPerms(ch) {
  const g = ch.guild;
  const base = new PermissionsBitField(g.members.me.permissions.has(P.Administrator) ? PermissionsBitField.All : g.members.me.permissions.bitfield);
  return ch.deny.size ? base.remove([P.Administrator, ...ch.deny]) : base; // a denied permission = not an admin bot
}

function base(guild, id, name, type) {
  const ch = {
    id,
    name,
    type,
    guild,
    guildId: guild.id,
    log: [],
    deny: new Set(), // permissions the bot lacks here
    hiddenFrom: new Set(), // member ids that can't view it
    noThreadSend: new Set(), // member ids without Send Messages in Threads here
    reads: 0,
    failSend: false,
    failRead: false,
    post(payload, author) {
      const m = fakeMessage(ch, payload, author, guild.clock);
      ch.log.push(m);
      return m;
    },
    /** A member (or another bot) writes here. */
    say(who, content = "hi") {
      const m = ch.post({ content }, who.user ?? who);
      m.member = who.user ? who : null;
      return m;
    },
    async send(payload) {
      if (ch.failSend) throw new Error("Missing Permissions");
      return ch.post(payload, guild.botUser);
    },
    permissionsFor(who) {
      const wid = who?.id ?? who;
      if (wid === BOT) return botPerms(ch);
      if (ch.noThreadSend.has(wid)) return new PermissionsBitField(PermissionsBitField.All).remove([P.Administrator, P.SendMessagesInThreads]);
      return new PermissionsBitField(ch.hiddenFrom.has(wid) ? 0n : PermissionsBitField.All);
    },
    alive: () => ch.log.filter((m) => !m.deleted),
    toString: () => `<#${id}>`,
  };
  ch.messages = history(ch);
  guild.channels.cache.set(id, ch);
  return ch;
}

export function fakeText(guild, name) {
  const ch = base(guild, nextId(), name, ChannelType.GuildText);
  ch.made = [];
  ch.threads = {
    async create(opts) {
      if (ch.deny.has(P.CreatePrivateThreads) || ch.failThreads) throw new Error("Missing Permissions");
      const th = fakeThread(guild, ch, opts);
      ch.made.push(th);
      return th;
    },
  };
  return ch;
}

function fakeThread(guild, parent, opts) {
  const th = base(guild, nextId(), opts.name, opts.type);
  Object.assign(th, { opts, parentId: parent.id, parent, ownerId: BOT, archived: false, locked: false, createdTimestamp: guild.clock.t, added: [], edits: [], failEdit: false });
  th.deny = parent.deny;
  th.members = {
    async add(id) {
      th.added.push(id);
    },
  };
  const send = th.send;
  th.send = async (p) => {
    if (th.archived) throw new Error("Thread is archived");
    if (parent.failThreadSend) throw Object.assign(new Error("Missing Permissions"), { code: 50013 });
    return send(p);
  };
  th.edit = async (o) => {
    if (th.failEdit) throw new Error("Missing Permissions");
    th.edits.push(o);
    if (o.locked !== undefined) th.locked = o.locked;
    if (o.archived !== undefined) th.archived = o.archived;
    return th;
  };
  th.setArchived = async (v) => {
    th.archived = v;
    return th;
  };
  return th;
}

export function fakeRole(guild, id, name, { position = 1, managed = false, mentionable = false } = {}) {
  const r = {
    id,
    name,
    position,
    managed,
    mentionable,
    permissions: new PermissionsBitField(),
    get members() {
      return guild.members.cache.filter((m) => m.roles.cache.has(id));
    },
    toString: () => `<@&${id}>`,
  };
  guild.roles.cache.set(id, r);
  return r;
}

export function fakeGuild({ botPerms = [P.Administrator] } = {}) {
  const clock = { t: Date.UTC(2026, 9, 4, 12, 0, 0) };
  const me = { id: BOT, permissions: new PermissionsBitField(botPerms), roles: { highest: { position: 100 } } };
  const guild = {
    id: GUILD,
    name: "PREMIUM SKYGEN",
    ownerId: "790000000000000099",
    clock,
    botUser: { id: BOT, username: "PREMIUM SKYGEN", bot: true },
    roles: { cache: new Collection() },
    channels: {
      cache: new Collection(),
      async fetch(id) {
        const c = guild.channels.cache.get(id);
        if (!c) throw Object.assign(new Error("Unknown Channel"), { code: 10003 });
        return c;
      },
    },
    members: {
      me,
      cache: new Collection(),
      fetches: 0,
      fetchArgs: [],
      async fetch(id) {
        if (!id || typeof id === "object") {
          guild.members.fetches++;
          guild.members.fetchArgs.push(id);
          return guild.members.cache;
        }
        const m = guild.members.cache.get(id);
        if (!m) throw unknown("Member", 10007);
        return m;
      },
      fetchMe: async () => me,
    },
  };
  fakeRole(guild, GUILD, "@everyone", { position: 0 });
  return guild;
}

export function fakeMember(guild, username, roleIds = [], { id = nextId(), bot = false } = {}) {
  const user = { id, username, globalName: null, bot };
  const m = { id, user, guild, displayName: username, roles: { cache: new Collection(roleIds.map((r) => [r, guild.roles.cache.get(r) ?? { id: r }])) } };
  guild.members.cache.set(id, m);
  return m;
}

export const ROLE = {
  staffMember: "720000000000000001",
  moderator: "720000000000000002",
  ticketsSupport: "720000000000000003",
  ticketsAdmin: "720000000000000004",
  verified: "720000000000000005",
  donator: "720000000000000006",
  ticketTool: "720000000000000007",
};

/** The owner's layout + a ready ctx with a ticket service. w.restart() = a new service on the same store. */
export function world({ botPerms, log = recordingLog() } = {}) {
  const guild = fakeGuild({ botPerms });
  fakeRole(guild, ROLE.staffMember, "🛠️・STAFF MEMBER", { position: 30 });
  fakeRole(guild, ROLE.moderator, "🛠️・MODERATOR", { position: 25 });
  fakeRole(guild, ROLE.donator, "💰・1ST LEVEL DONATOR", { position: 20 });
  fakeRole(guild, ROLE.verified, "⛏・VERIFIED", { position: 10 });
  fakeRole(guild, ROLE.ticketsSupport, "Tickets Support", { position: 5 });
  fakeRole(guild, ROLE.ticketsAdmin, "Tickets Admin", { position: 6 });
  fakeRole(guild, ROLE.ticketTool, "Ticket Tool", { position: 40, managed: true });
  const ch = {
    transcripts: fakeText(guild, "transcripts"),
    updates: fakeText(guild, "🌐🆕・discord-updates"),
    tickets: fakeText(guild, "🎫・tickets"),
    general: fakeText(guild, "💬・general"),
    report: fakeText(guild, "❗・report"),
  };
  const store = fakeStore();
  const ctx = makeContext({ store, bridge: new EventEmitter(), config: CONFIG, log });
  ctx.client = {
    user: guild.botUser,
    guilds: { cache: new Collection([[GUILD, guild]]), fetch: async () => guild },
    channels: { cache: guild.channels.cache, fetch: (id) => guild.channels.fetch(id) },
    isReady: () => true,
  };
  const now = () => guild.clock.t;
  const w = {
    guild,
    ch,
    store,
    ctx,
    log,
    clock: guild.clock,
    tickets: createTickets(ctx, { now }),
    restart() {
      w.tickets = createTickets(ctx, { now });
      return w.tickets;
    },
    member: (name, roles = []) => fakeMember(guild, name, roles),
  };
  ctx.tickets = w.tickets;
  const restart = w.restart;
  w.restart = () => (ctx.tickets = restart());
  return w;
}

function interaction(w, who, { channel = null, message = null, perms = [], guildId = GUILD } = {}) {
  const calls = [];
  const i = {
    guild: w.guild,
    guildId,
    user: who.user,
    member: who,
    memberPermissions: new PermissionsBitField(perms),
    channel,
    channelId: channel?.id ?? null,
    message,
    deferred: false,
    replied: false,
    calls,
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
      if (i.replied || i.deferred) throw new Error("already replied");
      i.replied = true;
      calls.push(["update", p]);
    },
    async showModal(m) {
      if (i.replied || i.deferred) throw new Error("already replied");
      i.replied = true;
      calls.push(["modal", m]);
    },
    kinds: () => calls.map(([k]) => k),
  };
  return i;
}

export function click(w, who, customId, opts = {}) {
  return Object.assign(interaction(w, who, opts), { customId, isButton: () => true, isModalSubmit: () => false });
}

export function submit(w, who, customId, values, opts = {}) {
  const fields = {
    getTextInputValue(id) {
      if (!(id in values)) throw new Error(`no field ${id}`);
      return values[id];
    },
  };
  return Object.assign(interaction(w, who, opts), { customId, fields, isButton: () => false, isModalSubmit: () => true });
}

export function command(w, who, sub, opts = {}, perms = [P.ManageGuild]) {
  const get = (k) => (opts[k] === undefined ? null : opts[k]);
  return Object.assign(interaction(w, who, { perms }), {
    commandName: "setup",
    inGuild: () => true,
    options: { getSubcommand: () => sub, getString: get, getInteger: get, getBoolean: get, getChannel: get, getRole: get },
  });
}

/** The last private answer (reply / edit / update) of an interaction. */
export function answer(i) {
  return [...i.calls].reverse().find(([k]) => k === "reply" || k === "edit" || k === "update")?.[1];
}

/** Content + first embed as text. */
export function textOf(payload) {
  const e = payload?.embeds?.[0];
  const d = e?.data ?? e ?? {};
  return [payload?.content, d.title, d.description, ...(d.fields ?? []).map((f) => `${f.name}: ${f.value}`), d.footer?.text].filter(Boolean).join("\n");
}

/** Custom ids of the buttons in a payload or message. */
export function buttonIds(p) {
  return (p?.components ?? []).flatMap((row) => (row.toJSON ? row.toJSON() : row).components.map((c) => c.custom_id));
}

export const isEphemeral = (p) => (Number(p?.flags ?? 0) & MessageFlags.Ephemeral) === MessageFlags.Ephemeral;
export { P };
