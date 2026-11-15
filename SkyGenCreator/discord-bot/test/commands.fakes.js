// Test doubles for the Discord side: an in-memory store with the BOT INTERNAL API, a bridge EventEmitter,
// interactions, guilds, channels and a client. No network, no real Discord. (Not a test file itself.)

import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { PermissionFlagsBits, MessageFlags } from "discord.js";
import { makeContext } from "../src/discord/context.js";
import { createRedeemCodes } from "../src/store/redeem.js";
import { normalizeCommand } from "../src/bridge/protocol.js";

/** A store file handle that keeps nothing (the real collection logic, in memory). */
export const memoryFile = () => ({ load: () => null, serialize() {}, touch() {} });

export const GUILD = "100000000000000001";
export const CLIENT = "100000000000000002";
export const BOT_ID = "100000000000000003";
export const CONFIG = Object.freeze({ guildId: GUILD, clientId: CLIENT, staffRoleId: null, adminRoleId: null, serverId: "main" });
export const STAFF_ROLE = "200000000000000001";
export const ADMIN_ROLE = "200000000000000002";
export const LINKED_ROLE = "200000000000000003";
export const LOG_CH = "300000000000000001";
export const CHAT_CH = "300000000000000002";
export const OWNER_ID = "400000000000000099";

export const silentLog = { debug() {}, info() {}, warn() {}, error() {} };

export function user(id = "400000000000000001", username = "alex", extra = {}) {
  return { id, username, tag: username, globalName: null, bot: false, ...extra };
}

const OPEN = new Set(["pending", "sent"]);

export function fakeStore({ now = () => Date.now() } = {}) {
  const links = new Map();
  const codes = new Map();
  const items = new Map();
  const settings = new Map();
  let n = 0;
  const store = {
    links: {
      byDiscord: (id) => (links.has(String(id)) ? { ...links.get(String(id)) } : undefined),
      byPlayer: (pid) => [...links.values()].find((l) => l.playerId === pid),
      byName: (name) => [...links.values()].find((l) => l.name.toLowerCase() === String(name).trim().toLowerCase()),
      set(l) {
        const link = { discordTag: "", at: now(), ...l };
        links.set(link.discordId, link);
        return { ...link };
      },
      remove(id) {
        const l = links.get(String(id));
        links.delete(String(id));
        return l;
      },
      all: () => [...links.values()].map((l) => ({ ...l })),
      count: () => links.size,
    },
    codes: {
      rate: false,
      create(discordId, opts = {}) {
        if (this.rate) throw Object.assign(new Error("Too many codes"), { code: "RATE", retryAfterMs: 12000 });
        for (const [c, r] of codes) if (r.discordId === discordId) codes.delete(c);
        const code = `K${String(++n).padStart(5, "0")}`.slice(0, 6).replace(/0/g, "Q");
        codes.set(code, { code, discordId, tag: opts.tag ?? "", createdAt: now(), expiresAt: now() + 600000 });
        return code;
      },
      peek: (code) => (codes.has(code) ? { ...codes.get(code) } : undefined),
      consume(code) {
        const r = codes.get(code);
        codes.delete(code);
        return r?.discordId;
      },
      active: (discordId) => [...codes.values()].find((r) => r.discordId === discordId),
    },
    queue: {
      enqueue(input, opts = {}) {
        if (!input || typeof input.type !== "string") throw Object.assign(new Error("bad command"), { name: "ProtocolError", code: "INVALID" });
        const t = now();
        // redeem code commands go through the real validator, so these tests also prove the wire shape
        const cmd = input.type.startsWith("code.")
          ? normalizeCommand(input, { id: crypto.randomUUID(), at: t })
          : { ...structuredClone(input), id: crypto.randomUUID(), at: t, by: input.by ?? "bot" };
        const expiresAt = opts.ttlMs ? t + opts.ttlMs : null;
        items.set(cmd.id, { id: cmd.id, server: "main", status: "pending", cmd, createdAt: t, updatedAt: t, expiresAt, tries: 0, detail: "", history: [{ status: "pending", at: t }] });
        return structuredClone(cmd);
      },
      get: (id) => (items.has(String(id)) ? structuredClone(items.get(String(id))) : undefined),
      list({ status, target, type, limit = 25 } = {}) {
        const wanted = status === "open" ? new Set(["pending", "sent", "acked", "queued"]) : Array.isArray(status) ? new Set(status) : status ? new Set([status]) : null;
        const out = [];
        for (const rec of [...items.values()].reverse()) {
          if (out.length >= limit) break;
          if (wanted && !wanted.has(rec.status)) continue;
          if (type && rec.cmd.type !== type) continue;
          if (target) {
            const t = rec.cmd.target ?? {};
            const want = typeof target === "object" ? target : { name: target };
            const hit = (want.playerId && t.playerId === want.playerId) || (want.name && t.name?.toLowerCase() === want.name.toLowerCase());
            if (!hit) continue;
          }
          out.push(structuredClone(rec));
        }
        return out;
      },
      setStatus(id, status, detail = "") {
        const rec = items.get(id);
        rec.status = status;
        rec.detail = detail;
        rec.updatedAt = now();
        rec.history.push({ status, at: rec.updatedAt, ...(detail ? { detail } : {}) });
      },
      markResult(id, status, detail) {
        store.queue.setStatus(id, status, detail);
        return store.queue.get(id);
      },
      cancel(id) {
        const rec = items.get(String(id));
        if (!rec) return { ok: false, reason: "not_found" };
        if (!OPEN.has(rec.status)) return { ok: false, reason: "too_late", record: structuredClone(rec) };
        const wasSent = rec.status === "sent";
        store.queue.setStatus(rec.id, "cancelled", "cancelled");
        return { ok: true, wasSent, record: structuredClone(rec) };
      },
      stats() {
        const out = { pending: 0, sent: 0, acked: 0, queued: 0, done: 0, delivered: 0, failed: 0, cancelled: 0, expired: 0 };
        for (const rec of items.values()) out[rec.status]++;
        return out;
      },
    },
    settings: {
      get: (k, fallback) => (settings.has(k) ? structuredClone(settings.get(k)) : fallback),
      set(k, v) {
        if (v === undefined || v === null) settings.delete(k);
        else settings.set(k, structuredClone(v));
        return v ?? undefined;
      },
    },
    redeem: createRedeemCodes(memoryFile(), { now }),
    close() {},
  };
  return store;
}

/** A button press on a message the bot sent (update = acknowledge + edit that message). */
export function fakeButton({ customId, who = user(), perms = [], roles = [], guildId = GUILD } = {}) {
  const calls = [];
  const has = (flag) => perms.includes(flag) || perms.includes(PermissionFlagsBits.Administrator);
  const b = {
    customId,
    guildId,
    user: who,
    member: { id: who.id, roles: { cache: new Set(roles) } },
    memberPermissions: { has },
    deferred: false,
    replied: false,
    calls,
    inGuild: () => Boolean(guildId),
    isButton: () => true,
    isChatInputCommand: () => false,
    isAutocomplete: () => false,
    async update(p) {
      if (b.replied || b.deferred) throw new Error("already acknowledged");
      b.deferred = true;
      calls.push(["update", p]);
    },
    async reply(p) {
      if (b.replied || b.deferred) throw new Error("already acknowledged");
      b.replied = true;
      calls.push(["reply", p]);
    },
    async editReply(p) {
      if (!b.replied && !b.deferred) throw new Error("edit before acknowledge");
      calls.push(["edit", p]);
    },
    last: () => calls.at(-1),
    kinds: () => calls.map((c) => c[0]),
  };
  return b;
}

/** The custom ids of the buttons in a reply payload. */
export function buttonIds(payload) {
  return (payload?.components ?? []).flatMap((row) => (row.toJSON ? row.toJSON() : row).components.map((c) => c.custom_id));
}

/** Bridge double: send() = store.queue.enqueue; answer() emits a cmd.result like the real bridge. */
export function fakeBridge(store, { connected = true, online = [], tps = 19.8, max = 20, packages } = {}) {
  const b = new EventEmitter();
  b.state = { connected, lastSyncMs: connected ? Date.now() - 1000 : null, online, tps, max };
  b.sent = [];
  b.sentOpts = [];
  b.autoAnswer = null;
  b.status = () => ({ ...b.state, online: [...b.state.online] });
  b.send = (cmd, opts = {}) => {
    const c = store.queue.enqueue(cmd, opts);
    b.sent.push(c);
    b.sentOpts.push({ ...opts });
    if (b.autoAnswer) setTimeout(() => b.answer(c.id, b.autoAnswer.status, b.autoAnswer.ok, b.autoAnswer.detail), 5);
    return c;
  };
  b.answer = (cmdId, status = "done", ok = true, detail = "") => {
    store.queue.markResult(cmdId, status, detail);
    b.emit("cmd.result", { id: `ev-${cmdId}`, type: "cmd.result", at: Date.now(), cmdId, ok, status, detail });
  };
  if (packages) b.packages = () => structuredClone(packages);
  return b;
}

export function fakeChannel(id, { missing = [] } = {}) {
  const ch = {
    id,
    name: `ch-${id.slice(-3)}`,
    sent: [],
    async send(payload) {
      ch.sent.push(payload);
      return payload;
    },
    permissionsFor: () => ({ has: (flag) => !missing.includes(flag) }),
    toString: () => `<#${id}>`,
  };
  return ch;
}

/** perms: PermissionFlagsBits the role grants (Administrator implies all, like discord.js). */
export function fakeRole(id, { position = 5, managed = false, perms = [] } = {}) {
  const has = (flag) => perms.includes(flag) || perms.includes(PermissionFlagsBits.Administrator);
  return { id, position, managed, permissions: { has }, toString: () => `<@&${id}>` };
}

export function fakeGuild({ id = GUILD, botHighest = 50, botPerms = [PermissionFlagsBits.ManageRoles], absent = [], ownerId = OWNER_ID, roles = [] } = {}) {
  const members = new Map();
  const roleLog = [];
  const mk = (uid) => {
    const m = {
      id: uid,
      roles: {
        cache: new Set(),
        async add(r) {
          m.roles.cache.add(r);
          roleLog.push(["add", uid, r]);
        },
        async remove(r) {
          m.roles.cache.delete(r);
          roleLog.push(["remove", uid, r]);
        },
      },
    };
    return m;
  };
  const me = { id: BOT_ID, roles: { highest: { position: botHighest } }, permissions: { has: (f) => botPerms.includes(f) } };
  return {
    id,
    ownerId,
    roleLog,
    memberMap: members,
    roles: { cache: new Map(roles.map((r) => [r.id, r])) },
    members: {
      me,
      fetchMe: async () => me,
      async fetch(uid) {
        if (absent.includes(uid)) throw Object.assign(new Error("Unknown Member"), { code: 10007 });
        if (!members.has(uid)) members.set(uid, mk(uid));
        return members.get(uid);
      },
    },
  };
}

export function fakeClient(guild, channels = []) {
  const map = new Map(channels.map((c) => [c.id, c]));
  return {
    channels: {
      cache: map,
      async fetch(id) {
        if (!map.has(id)) throw new Error("Unknown Channel");
        return map.get(id);
      },
    },
    guilds: { cache: new Map([[guild.id, guild]]), fetch: async () => guild },
  };
}

/** perms: list of PermissionFlagsBits; roles: role ids the member has. */
export function fakeInteraction({ name, sub = null, opts = {}, who = user(), perms = [], roles = [], guildId = GUILD, guild = null, focused = null } = {}) {
  const calls = [];
  const has = (flag) => perms.includes(flag) || perms.includes(PermissionFlagsBits.Administrator);
  const i = {
    commandName: name,
    guildId,
    user: who,
    guild: guild ?? fakeGuild(),
    member: { id: who.id, roles: { cache: new Set(roles) } },
    memberPermissions: { has },
    deferred: false,
    replied: false,
    responded: false,
    calls,
    inGuild: () => Boolean(guildId),
    isChatInputCommand: () => !focused,
    isAutocomplete: () => Boolean(focused),
    options: {
      getSubcommand: () => sub,
      getString: (k) => opts[k] ?? null,
      getInteger: (k) => opts[k] ?? null,
      getBoolean: (k) => opts[k] ?? null,
      getUser: (k) => opts[k] ?? null,
      getChannel: (k) => opts[k] ?? null,
      getRole: (k) => opts[k] ?? null,
      getFocused: (full) => (full ? focused : focused?.value),
    },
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
    async followUp(p) {
      calls.push(["followUp", p]);
    },
    async respond(choices) {
      i.responded = true;
      calls.push(["respond", choices]);
    },
    last: () => calls.at(-1),
    kinds: () => calls.map((c) => c[0]),
  };
  return i;
}

/** Flattens the first embed of a reply payload to text for assertions. */
export function textOf(payload) {
  const e = payload?.embeds?.[0];
  const d = e?.data ?? e ?? {};
  return [d.title, d.description, ...(d.fields ?? []).map((f) => `${f.name}: ${f.value}`)].filter(Boolean).join("\n");
}

export function colorOf(payload) {
  const e = payload?.embeds?.[0];
  return (e?.data ?? e)?.color;
}

export const isEphemeral = (p) => (Number(p?.flags ?? 0) & MessageFlags.Ephemeral) === MessageFlags.Ephemeral;

/** A ready ctx with a guild, log + chat channels and a client. */
export function setup({ bridgeOpts = {}, guildOpts = {}, resultWaitMs = 60, config = CONFIG } = {}) {
  const store = fakeStore();
  const bridge = fakeBridge(store, bridgeOpts);
  const ctx = makeContext({ store, bridge, config, log: silentLog, resultWaitMs });
  const guild = fakeGuild(guildOpts);
  const logCh = fakeChannel(LOG_CH);
  const chatCh = fakeChannel(CHAT_CH);
  ctx.client = fakeClient(guild, [logCh, chatCh]);
  store.settings.set("discord.logChannelId", LOG_CH);
  return { store, bridge, ctx, guild, logCh, chatCh };
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

export function link(store, discordId, name, playerId = `p-${name.toLowerCase()}`) {
  return store.links.set({ discordId, discordTag: "tag", playerId, name, at: Date.now() - 1000 });
}

export { PermissionFlagsBits };
