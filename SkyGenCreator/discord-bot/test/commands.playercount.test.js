// The live player count channel in the player list's section: made once (locked, view access copied from the
// category), reused, found again, made again when deleted; renames throttled to 2 per 10 minutes with ONE trailing
// rename to the latest count; 429s; offline; missing Manage Channels; and the list title's own count.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ChannelType, Client, OverwriteType, PermissionFlagsBits as P, PermissionsBitField, RateLimitError } from "discord.js";
import { createPlayerlist } from "../src/discord/playerlist.js";
import { createPlayercount, createRenameThrottle, rateLimitWait, COUNTER_KEY, RENAME_WINDOW_MS, RENAME_MARGIN_MS } from "../src/discord/playercount.js";
import { createClient, rejectChannelEditLimit } from "../src/discord/client.js";
import { makeContext } from "../src/discord/context.js";
import * as setupCmd from "../src/commands/setup.js";
import { setup, fakeStore, fakeBridge, fakeInteraction, textOf, tick, silentLog, BOT_ID, GUILD, CONFIG } from "./commands.fakes.js";

const CAT = "300000000000000020";
const CAT2 = "300000000000000022";
const LIST_CH = "300000000000000021";
const VERIFIED = "200000000000000009";
const STAFF = "200000000000000010";
const WINDOW = RENAME_WINDOW_MS + RENAME_MARGIN_MS;
const MANAGER = { perms: [P.ManageGuild] };
const settle = () => tick(5);
const byId = (list) => Object.fromEntries(list.map((o) => [o.id, o]));

/** A clock plus setTimeout/clearTimeout the test drives: advance(ms) moves time and runs the timers that are due. */
function fakeTime(start = Date.now()) {
  const timers = new Set();
  const time = {
    t: start,
    now: () => time.t,
    setTimer(fn, ms) {
      const h = { fn, at: time.t + ms };
      timers.add(h);
      return h;
    },
    clearTimer: (h) => timers.delete(h),
    /** ms left on each armed timer. */
    get armed() {
      return [...timers].map((h) => h.at - time.t);
    },
    async advance(ms) {
      time.t += ms;
      for (const h of [...timers].sort((a, b) => a.at - b.at)) {
        if (h.at > time.t) continue;
        timers.delete(h);
        h.fn();
      }
      await settle();
    },
  };
  return time;
}

/**
 * The player list's section: category CAT (overrides: @everyone can't see it, VERIFIED can see and join) with the
 * list channel in it, a channel manager that makes voice channels, and the bot's permissions in the category.
 */
function section(guild, { perms = [P.ViewChannel, P.ManageChannels, P.Connect, P.SendMessages], overrides } = {}) {
  const sec = { perms, creates: [], failCreate: [], cache: new Map() };
  let n = 0;
  const category = (id, name) => ({
    id,
    name,
    type: ChannelType.GuildCategory,
    guild,
    permissionOverwrites: {
      cache: new Map((overrides ?? [
        { id: GUILD, type: OverwriteType.Role, allow: 0n, deny: P.ViewChannel },
        { id: VERIFIED, type: OverwriteType.Role, allow: P.ViewChannel | P.Connect, deny: 0n },
      ]).map((o) => [o.id, o])),
    },
    permissionsFor: () => new PermissionsBitField(sec.perms),
  });
  sec.category = category(CAT, "🎮 WORLD");
  sec.other = category(CAT2, "💬 CHAT");
  const msgs = new Map();
  const list = {
    id: LIST_CH,
    name: "world-players",
    type: ChannelType.GuildText,
    guild,
    parentId: CAT,
    sends: 0,
    permissionsFor: () => ({ has: () => true }),
    toString: () => `<#${LIST_CH}>`,
    messages: { cache: msgs, fetch: async () => new Map() },
    async send(p) {
      list.sends++;
      const m = { id: `50000000000000${String(++n).padStart(4, "0")}`, channelId: LIST_CH, author: { id: BOT_ID }, embeds: p.embeds.map((e) => e.data ?? e) };
      m.edit = async (q) => ((m.embeds = q.embeds.map((e) => e.data ?? e)), m);
      msgs.set(m.id, m);
      return m;
    },
  };
  sec.list = list;
  sec.title = () => [...msgs.values()].at(-1)?.embeds[0]?.title;
  for (const c of [sec.category, sec.other, list]) sec.cache.set(c.id, c);
  guild.channels = {
    cache: sec.cache,
    async create(opts) {
      sec.creates.push(opts);
      const fail = sec.failCreate.shift();
      if (fail) throw fail;
      const ch = {
        id: `31000000000000${String(++n).padStart(4, "0")}`,
        name: opts.name,
        type: opts.type,
        parentId: opts.parent,
        guild,
        renames: [],
        async setName(name) {
          ch.renames.push(name);
          ch.name = name;
          return ch;
        },
      };
      sec.cache.set(ch.id, ch);
      return ch;
    },
  };
  return sec;
}

/** ctx with the list channel set in a section, the game online with `online`, and a driven clock. */
function world({ online = ["Steve", "alex", "Bea"], perms, overrides } = {}) {
  const w = setup({ bridgeOpts: { online } });
  w.ctx.client.user = { id: BOT_ID };
  w.time = fakeTime();
  w.sec = section(w.guild, { perms, overrides });
  w.ctx.client.channels.cache.set(LIST_CH, w.sec.list);
  w.store.settings.set("discord.playerlistChannelId", LIST_CH);
  w.bridge.state.lastSyncMs = w.time.t;
  w.make = (gapMs = 0) => createPlayerlist(w.ctx, { now: w.time.now, gapMs, counter: { setTimer: w.time.setTimer, clearTimer: w.time.clearTimer } });
  w.list = w.make();
  /** The game reports who is online (a bridge sync) without starting the list's own timers. */
  w.say = (names) => Object.assign(w.bridge.state, { online: names, lastSyncMs: w.time.t });
  w.counters = () => [...w.sec.cache.values()].filter((c) => c.type === ChannelType.GuildVoice);
  w.counter = () => w.counters().at(-1);
  return w;
}

test("the count channel: made once at the top of the list's category, nobody can join, view access copied; reused, found by name, made again when deleted", async () => {
  const w = world();
  assert.equal(await w.list.flush(), "posted");
  assert.equal(w.sec.creates.length, 1);
  const c = w.sec.creates[0];
  assert.deepEqual([c.name, c.type, c.parent, c.position], ["🟢 Online: 3", ChannelType.GuildVoice, CAT, 0]);
  const ow = byId(c.permissionOverwrites);
  assert.equal(ow[GUILD].deny, P.ViewChannel | P.Connect | P.SendMessages, "@everyone: the category's view rule, and can't join or type");
  assert.equal(ow[VERIFIED].allow, P.ViewChannel, "verified members can see it (copied) but their Connect is gone");
  assert.equal(ow[BOT_ID].type, OverwriteType.Member);
  assert.equal(ow[BOT_ID].allow, P.ViewChannel | P.Connect | P.ManageChannels, "the bot keeps what it needs to rename it");
  const first = w.counter();
  assert.deepEqual(w.store.settings.get(COUNTER_KEY), { channelId: first.id, renames: [] });

  const restarted = w.make();
  w.say(["Steve"]);
  await restarted.flush();
  assert.equal(w.sec.creates.length, 1, "a restart reuses the saved channel");
  assert.deepEqual(first.renames, ["🟢 Online: 1"]);

  w.store.settings.set(COUNTER_KEY, null); // new data folder
  const lost = w.make();
  await lost.flush();
  assert.equal(w.sec.creates.length, 1, "found by its name in the category, no second channel");
  assert.equal(w.store.settings.get(COUNTER_KEY).channelId, first.id);

  w.sec.cache.delete(first.id); // someone deleted it
  await lost.flush();
  await lost.flush();
  assert.equal(w.sec.creates.length, 2, "made again, once");
  assert.equal(w.counters().length, 1);
  assert.equal(w.store.settings.get(COUNTER_KEY).channelId, w.counter().id);
  assert.equal(w.counter().name, "🟢 Online: 1", "made with the current count");
});

test("the list moves to another category: a new count channel there, the old one is left alone (and found again on the way back)", async () => {
  const w = world();
  await w.list.flush();
  const old = w.counter();
  w.sec.list.parentId = CAT2;
  await w.list.flush();
  assert.equal(w.sec.creates.length, 2);
  assert.equal(w.counter().parentId, CAT2);
  assert.ok(w.sec.cache.has(old.id), "never deletes a channel");
  w.sec.list.parentId = CAT;
  await w.list.flush();
  assert.equal(w.sec.creates.length, 2, "back in the first category: its old channel is reused");
  assert.equal(w.store.settings.get(COUNTER_KEY).channelId, old.id);
});

test("renames: 2 right away, then ONE trailing rename to the latest count when the 10 minute window opens", async () => {
  const time = fakeTime();
  const ch = { name: "🟢 Online: 0", renames: [] };
  const saved = [];
  const r = createRenameThrottle({
    now: time.now,
    setTimer: time.setTimer,
    clearTimer: time.clearTimer,
    current: () => ch.name,
    apply: async (name) => {
      ch.renames.push(name);
      ch.name = name;
    },
    onHistory: (h) => saved.push(h),
  });
  r.request("🟢 Online: 1");
  await settle();
  time.t += 1000;
  r.request("🟢 Online: 2");
  await settle();
  assert.deepEqual(ch.renames, ["🟢 Online: 1", "🟢 Online: 2"], "the first two go out at once");
  for (const n of [3, 4, 5, 6]) {
    time.t += 1000;
    r.request(`🟢 Online: ${n}`);
    await settle();
  }
  assert.equal(ch.renames.length, 2, "the third waits: no API call, nothing queued");
  assert.deepEqual(time.armed, [WINDOW - 5000], "one timer, for when the first rename leaves the window");
  await time.advance(WINDOW - 5001);
  assert.equal(ch.renames.length, 2, "not a moment early");
  await time.advance(1);
  assert.deepEqual(ch.renames, ["🟢 Online: 1", "🟢 Online: 2", "🟢 Online: 6"], "one trailing rename, to the latest count");
  assert.deepEqual(time.armed, []);

  r.request("🟢 Online: 7"); // window full again: waits...
  await settle();
  r.request("🟢 Online: 6"); // ...and the count goes back to what the channel shows
  await settle();
  await time.advance(WINDOW);
  assert.equal(ch.renames.length, 3, "nothing to change when the timer fires");
  assert.equal(saved.at(-1).length, 2, "the last renames are handed out to be saved for a restart");
});

test("a 429 on a rename: nothing is retried until Discord's retry time, then one rename to the latest count", async () => {
  const time = fakeTime();
  const ch = { name: "🟢 Online: 0", renames: [], calls: 0 };
  const errors = [];
  let fail = new RateLimitError({ timeToReset: 0, limit: 2, method: "PATCH", hash: "h", url: "/channels/1", route: "/channels/:id", majorParameter: "1", global: false, retryAfter: 240_000, sublimitTimeout: 240_000, scope: "user" });
  const r = createRenameThrottle({
    now: time.now,
    setTimer: time.setTimer,
    clearTimer: time.clearTimer,
    current: () => ch.name,
    apply: async (name) => {
      ch.calls++;
      if (fail) throw ((e) => ((fail = null), e))(fail);
      ch.renames.push(name);
      ch.name = name;
    },
    onError: (e) => errors.push(e),
  });
  r.request("🟢 Online: 1");
  await settle();
  for (const n of [2, 3, 4]) {
    time.t += 1000;
    r.request(`🟢 Online: ${n}`);
    await settle();
  }
  assert.equal(ch.calls, 1, "nothing is sent while Discord says wait");
  assert.deepEqual(time.armed, [237_000]);
  await time.advance(237_000);
  assert.deepEqual(ch.renames, ["🟢 Online: 4"]);
  assert.equal(ch.calls, 2);
  assert.deepEqual(errors, [], "a 429 isn't reported as a problem");
  assert.equal(rateLimitWait({ status: 429, rawError: { retry_after: 12.5 } }), 12_500);
  assert.equal(rateLimitWait(Object.assign(new Error("Missing Permissions"), { code: 50013, status: 403 })), null);
});

test("client: a 429 on a channel edit fails at once (no 10 minute wait inside discord.js); other routes still wait", async () => {
  assert.equal(rejectChannelEditLimit({ method: "PATCH", route: "/channels/:id" }), true);
  assert.equal(rejectChannelEditLimit({ method: "patch", route: "/channels/:id" }), true);
  for (const d of [{ method: "PATCH", route: "/channels/:id/messages/:id" }, { method: "POST", route: "/channels/:id/messages" }, { method: "PATCH", route: "/guilds/:id/channels" }, {}]) {
    assert.equal(rejectChannelEditLimit(d), false, JSON.stringify(d));
  }
  const client = createClient(CONFIG); // never logs in
  assert.equal(client.rest.options.rejectOnRateLimit, rejectChannelEditLimit);
  await client.destroy();
});

test("offline: '🔴 Server offline' after 2 minutes of silence, back to the count when the game talks again", async () => {
  const w = world();
  await w.list.flush();
  const ch = w.counter();
  w.time.t += 121_000;
  await w.list.flush();
  assert.equal(ch.name, "🔴 Server offline");
  assert.equal(w.sec.title(), "🔴 Server offline", "the list says the same");
  w.time.t += 30_000;
  w.say(["Steve", "Alex"]);
  await w.list.flush();
  assert.equal(ch.name, "🟢 Online: 2");
  assert.equal(w.sec.title(), "🟢 Online now: 2");
});

test("a restart keeps the 10 minute window, and doesn't flip the name to offline before the game had 2 minutes to talk", async () => {
  const w = world();
  await w.list.flush();
  const ch = w.counter();
  w.say(["Steve"]);
  await w.list.flush();
  w.time.t += 1000;
  w.say(["Steve", "Alex"]);
  await w.list.flush();
  assert.deepEqual(ch.renames, ["🟢 Online: 1", "🟢 Online: 2"]);
  assert.equal(w.store.settings.get(COUNTER_KEY).renames.length, 2, "saved");

  w.list.stop();
  w.bridge.state.lastSyncMs = null; // the bot restarted: nothing heard from the game yet
  const fresh = w.make();
  await fresh.flush();
  assert.equal(ch.name, "🟢 Online: 2", "kept: the game may simply not have synced yet");
  w.time.t += 121_000;
  await fresh.flush();
  assert.equal(ch.renames.length, 2, "offline now, but both renames of the window were used before the restart");
  await w.time.advance(WINDOW - 122_000);
  assert.equal(ch.name, "🔴 Server offline", "renamed once the window opens");
  assert.equal(ch.renames.length, 3);
  fresh.stop();
});

test("no Manage Channels in the category: one clear log line naming it, no API call, /setup says so; made as soon as it's given", async () => {
  const w = world({ perms: [P.ViewChannel, P.Connect, P.SendMessages] });
  const warnings = [];
  w.ctx.log.warn = (m) => warnings.push(m);
  for (let i = 0; i < 3; i++) assert.ok(["posted", "unchanged"].includes(await w.list.flush()), "the list itself keeps working");
  assert.equal(w.sec.creates.length, 0);
  const lines = warnings.filter((m) => /live player count/.test(m));
  assert.equal(lines.length, 1, "once, not every 30 s");
  assert.match(lines[0], /needs the Manage Channels permission in the "🎮 WORLD" category/);

  w.guild.members.me.permissions = { has: () => true };
  w.ctx.playerlist = w.list;
  const i = fakeInteraction({ name: "setup", sub: "playerlist-channel", opts: { channel: w.sec.list }, guild: w.guild, ...MANAGER });
  await setupCmd.execute(i, w.ctx);
  assert.match(textOf(i.last()[1]), /Player list set[\s\S]*Live count: For a live count in the channel list, give the bot \*\*Manage Channels\*\* in the/);
  const view = fakeInteraction({ name: "setup", sub: "view", guild: w.guild, ...MANAGER });
  await setupCmd.execute(view, w.ctx);
  assert.match(textOf(view.last()[1]), /Problems:[\s\S]*Manage Channels/);

  w.sec.perms.push(P.ManageChannels); // the owner gives it: no restart, the next update makes the channel
  await w.list.flush();
  assert.equal(w.sec.creates.length, 1);
  const view2 = fakeInteraction({ name: "setup", sub: "view", guild: w.guild, ...MANAGER });
  await setupCmd.execute(view2, w.ctx);
  assert.match(textOf(view2.last()[1]), new RegExp(`Player list: <#${LIST_CH}> \\(live count <#${w.counter().id}>\\)`));
});

test("the category's overrides use permissions the bot lacks: Discord refuses, so it copies only what it may set (still locked)", async () => {
  const w = world({ overrides: [{ id: GUILD, type: OverwriteType.Role, allow: 0n, deny: P.ViewChannel }, { id: STAFF, type: OverwriteType.Role, allow: P.ViewChannel | P.ManageMessages | P.MuteMembers, deny: 0n }] });
  w.guild.members.me.permissions = new PermissionsBitField([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory, P.Connect, P.ManageChannels, P.ManageRoles]);
  w.sec.failCreate.push(Object.assign(new Error("Missing Permissions"), { code: 50013, status: 403 }));
  await w.list.flush();
  assert.equal(w.sec.creates.length, 2);
  assert.equal(byId(w.sec.creates[0].permissionOverwrites)[STAFF].allow, P.ViewChannel | P.ManageMessages | P.MuteMembers, "first try: an exact copy");
  const second = byId(w.sec.creates[1].permissionOverwrites);
  assert.equal(second[STAFF].allow, P.ViewChannel, "staff can still see it; the permissions the bot lacks are left out");
  assert.equal(second[GUILD].deny, P.ViewChannel | P.Connect | P.SendMessages);
  assert.equal(w.counters().length, 1);
});

test("the list's title carries the live count and changes on every join and leave (and the count channel follows)", async () => {
  const w = world({ online: ["Steve", "Alex"] });
  const list = w.make(1);
  await list.flush();
  assert.equal(w.sec.title(), "🟢 Online now: 2");
  list.onJoin({ name: "Notch" });
  await tick(20);
  assert.equal(w.sec.title(), "🟢 Online now: 3");
  list.onLeave({ name: "steve" });
  await tick(20);
  assert.equal(w.sec.title(), "🟢 Online now: 2");
  assert.equal(w.sec.list.sends, 1, "one message, edited in place");
  assert.deepEqual(w.counter().renames, ["🟢 Online: 3", "🟢 Online: 2"]);
  list.stop();
});

const BOT_ROLE = "200000000000000077";

/** A real discord.js Guild built offline from raw API data, REST intercepted: no network, no login. */
function realGuild(botPerms) {
  const client = new Client({ intents: [] });
  client.user = { id: BOT_ID };
  const role = (id, name, permissions, position, extra = {}) => ({ id, name, color: 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: false, position, permissions: String(permissions), managed: false, mentionable: false, flags: 0, ...extra });
  const ow = (id, type, allow, deny) => ({ id, type, allow: String(allow), deny: String(deny) });
  const raw = {
    id: GUILD, name: "PREMIUM SKYGEN", owner_id: "400000000000000099", features: [], verification_level: 3, default_message_notifications: 0, explicit_content_filter: 1,
    system_channel_id: null, system_channel_flags: 0, afk_channel_id: null, afk_timeout: 300, rules_channel_id: null, public_updates_channel_id: null,
    emojis: [], stickers: [], member_count: 2, mfa_level: 0, premium_tier: 0, nsfw_level: 0, preferred_locale: "en-US", icon: null, splash: null, banner: null, description: null,
    roles: [role(GUILD, "@everyone", P.ViewChannel | P.SendMessages | P.Connect, 0), role(VERIFIED, "⛏・VERIFIED", 0n, 1), role(BOT_ROLE, "PREMIUM SKYGEN", botPerms, 5, { managed: true, tags: { bot_id: BOT_ID } })],
    channels: [
      { id: CAT, type: ChannelType.GuildCategory, name: "🎮 WORLD", position: 2, parent_id: null, permission_overwrites: [ow(GUILD, 0, 0n, P.ViewChannel), ow(VERIFIED, 0, P.ViewChannel | P.Connect, 0n), ow(BOT_ROLE, 0, P.ViewChannel, 0n)] },
      { id: LIST_CH, type: ChannelType.GuildText, name: "world-players", position: 0, parent_id: CAT, permission_overwrites: [] },
    ],
    members: [{ user: { id: BOT_ID, username: "PREMIUM SKYGEN", discriminator: "0", avatar: null, bot: true }, roles: [BOT_ROLE], joined_at: new Date(0).toISOString(), deaf: false, mute: false, flags: 0 }],
  };
  const guild = client.guilds._add(raw);
  const requests = [];
  const NEW = "310000000000009999";
  client.rest.post = async (route, opts) => {
    requests.push(["post", route, opts.body]);
    return { id: NEW, guild_id: GUILD, type: opts.body.type, name: opts.body.name, position: opts.body.position, parent_id: opts.body.parent_id, permission_overwrites: opts.body.permission_overwrites };
  };
  client.rest.patch = async (route, opts) => {
    requests.push(["patch", route, opts.body]);
    const ch = guild.channels.cache.get(route.split("/")[2]);
    return { id: ch.id, guild_id: GUILD, type: ch.type, name: opts.body.name ?? ch.name, position: ch.rawPosition, parent_id: ch.parentId, permission_overwrites: [...ch.permissionOverwrites.cache.values()].map((o) => o.toJSON()) };
  };
  return { client, guild, requests, NEW };
}

test("with real discord.js classes: the exact create and rename requests, and the real permission check", async () => {
  const ALL = P.ViewChannel | P.SendMessages | P.EmbedLinks | P.ReadMessageHistory | P.ManageRoles;
  const store = fakeStore();
  const snap = (count) => ({ online: true, count, names: [], lastHeard: Date.now() });

  const none = realGuild(ALL); // the invite's permissions: no Manage Channels
  const ctx0 = makeContext({ store, bridge: fakeBridge(store), config: CONFIG, log: silentLog });
  ctx0.client = none.client;
  const c0 = createPlayercount(ctx0);
  assert.deepEqual(await c0.sync(none.guild.channels.cache.get(LIST_CH), snap(3)), { state: "no-permission", missing: ["Manage Channels"], category: "🎮 WORLD" });
  assert.deepEqual(none.requests, [], "nothing is sent without the permission");

  const { client, guild, requests, NEW } = realGuild(ALL | P.ManageChannels);
  const ctx = makeContext({ store: fakeStore(), bridge: fakeBridge(store), config: CONFIG, log: silentLog });
  ctx.client = client;
  const counter = createPlayercount(ctx);
  const list = guild.channels.cache.get(LIST_CH);
  assert.deepEqual(await counter.sync(list, snap(3)), { state: "ok", channelId: NEW });
  const [method, route, body] = requests[0];
  assert.deepEqual([method, route, body.name, body.type, body.parent_id, body.position], ["post", `/guilds/${GUILD}/channels`, "🟢 Online: 3", 2, CAT, 0]);
  assert.deepEqual(byId(body.permission_overwrites), {
    [GUILD]: { id: GUILD, type: 0, allow: "0", deny: String(P.ViewChannel | P.Connect | P.SendMessages) },
    [VERIFIED]: { id: VERIFIED, type: 0, allow: String(P.ViewChannel), deny: "0" },
    [BOT_ROLE]: { id: BOT_ROLE, type: 0, allow: String(P.ViewChannel), deny: "0" },
    [BOT_ID]: { id: BOT_ID, type: 1, allow: String(P.ViewChannel | P.Connect | P.ManageChannels), deny: "0" },
  });
  const made = guild.channels.cache.get(NEW);
  assert.equal(made.constructor.name, "VoiceChannel");
  assert.equal(made.permissionsFor(guild.roles.cache.get(VERIFIED)).has(P.Connect), false, "verified members can't join");
  assert.equal(made.permissionsFor(guild.roles.cache.get(VERIFIED)).has(P.ViewChannel), true, "but they see it");
  const mine = made.permissionsFor(guild.members.me);
  assert.ok(mine.has(P.ViewChannel | P.ManageChannels | P.Connect), "the bot can still rename it (a voice channel also needs Connect)");

  await counter.sync(list, snap(4));
  await settle();
  assert.deepEqual(requests.slice(1).map(([m, r, b]) => [m, r, b.name]), [["patch", `/channels/${NEW}`, "🟢 Online: 4"]]);
  assert.equal(made.name, "🟢 Online: 4");
  counter.stop();
  await Promise.all([client.destroy(), none.client.destroy()]);
});
