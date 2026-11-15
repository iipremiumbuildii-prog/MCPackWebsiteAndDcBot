// The live player list (/setup playerlist-channel): one message, always edited, found again after a restart,
// posted again when deleted, "Server offline" after 2 minutes of silence, at most one edit per 5 s.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayerlist, wirePlayerlist, playerlistEmbed, MESSAGE_KEY } from "../src/discord/playerlist.js";
import { snapshot } from "../src/community/status.js";
import * as setupCmd from "../src/commands/setup.js";
import { setup, fakeInteraction, textOf, tick, BOT_ID, PermissionFlagsBits } from "./commands.fakes.js";

const LIST_CH = "300000000000000007";
const MANAGER = { perms: [PermissionFlagsBits.ManageGuild] };

/** A text channel whose messages can be fetched (by id or the last N), edited and deleted. */
function listChannel(id = LIST_CH, { missing = [] } = {}) {
  const msgs = new Map();
  let n = 0;
  const ch = {
    id,
    name: "world-players",
    sends: 0,
    edits: 0,
    permissionsFor: () => ({ has: (flag) => !missing.includes(flag) }),
    toString: () => `<#${id}>`,
    messages: {
      cache: new Map(),
      async fetch(arg) {
        if (typeof arg === "string") {
          if (!msgs.has(arg)) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
          return msgs.get(arg);
        }
        return new Map([...msgs].reverse());
      },
    },
    async send(p) {
      ch.sends++;
      return ch.mk(p);
    },
    mk(p, author = BOT_ID) {
      const m = {
        id: `50000000000000${String(++n).padStart(4, "0")}`,
        channelId: id,
        author: { id: author },
        payload: p,
        embeds: p.embeds.map((e) => e.data ?? e),
        async edit(q) {
          if (!msgs.has(m.id)) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
          ch.edits++;
          m.payload = q;
          m.embeds = q.embeds.map((e) => e.data ?? e);
          return m;
        },
      };
      msgs.set(m.id, m);
      return m;
    },
    remove: (m) => msgs.delete(m.id),
    all: () => [...msgs.values()],
  };
  return ch;
}

/** ctx with the list channel set, a bot user and a controllable clock. */
function world({ online = ["Steve", "alex", "Bea"], channel = listChannel(), gapMs = 40 } = {}) {
  const w = setup({ bridgeOpts: { online } });
  w.ctx.client.user = { id: BOT_ID };
  w.ctx.client.channels.cache.set(channel.id, channel);
  w.store.settings.set("discord.playerlistChannelId", channel.id);
  w.clock = { t: Date.now() };
  w.list = createPlayerlist(w.ctx, { now: () => w.clock.t, gapMs });
  w.ch = channel;
  w.text = () => textOf(channel.all().at(-1)?.payload);
  return w;
}

test("the embed: 🟢 Online now: N with sorted names, Updated time; Server offline after 2 minutes of silence", () => {
  const t = Date.now();
  const on = snapshot({ bridge: { status: () => ({}) }, lastStatus: { online: ["Steve", "alex", "Bea", "Steve"], at: t - 1000 }, now: () => t });
  const text = textOf({ embeds: [playerlistEmbed(on, t)] });
  assert.match(text, /^🟢 Online now: 3\n• alex\n• Bea\n• Steve\nUpdated: <t:\d+:R>/);
  const off = snapshot({ bridge: { status: () => ({}) }, lastStatus: { online: ["Steve"], at: t - 121_000 }, now: () => t });
  assert.match(textOf({ embeds: [playerlistEmbed(off, t)] }), /^🔴 Server offline[\s\S]*Last seen: <t:\d+:R>[\s\S]*Updated: <t:\d+:R>/);
  const empty = snapshot({ bridge: { status: () => ({}) }, lastStatus: { online: [], at: t }, now: () => t });
  assert.match(textOf({ embeds: [playerlistEmbed(empty, t)] }), /Online now: 0\nNobody is online/);
  const many = Array.from({ length: 200 }, (_, i) => `Player_${String(i).padStart(3, "0")}_name`);
  const big = playerlistEmbed(snapshot({ bridge: { status: () => ({}) }, lastStatus: { online: many, at: t }, now: () => t }), t);
  assert.ok(big.data.description.length <= 4096 && /and \d+ more/.test(big.data.description), "a long list is capped");
});

test("posts one message, then only edits it; the id is saved", async () => {
  const w = world();
  assert.equal(await w.list.flush(), "posted");
  assert.match(w.text(), /Online now: 3[\s\S]*alex[\s\S]*Bea[\s\S]*Steve/);
  w.list.onJoin({ name: "Notch" });
  w.clock.t += 6000;
  assert.equal(await w.list.flush(), "edited");
  assert.equal(await w.list.flush(), "unchanged", "nothing changed: no edit");
  w.list.onLeave({ name: "steve" });
  assert.equal(await w.list.flush(), "edited");
  assert.equal(w.ch.sends, 1, "never a second message");
  assert.equal(w.ch.all().length, 1);
  assert.match(w.text(), /Online now: 3[\s\S]*Notch/);
  assert.doesNotMatch(w.text(), /Steve/);
  assert.deepEqual(w.store.settings.get(MESSAGE_KEY), { channelId: LIST_CH, messageId: w.ch.all()[0].id });
});

test("after a restart it edits the same message (saved id), or finds its own list when the id was lost", async () => {
  const w = world();
  await w.list.flush();
  const first = w.ch.all()[0];
  const again = createPlayerlist(w.ctx, { now: () => w.clock.t });
  again.onStatus({ online: ["Zed"] });
  assert.equal(await again.flush(), "edited");
  assert.equal(w.ch.sends, 1);
  w.ch.mk({ embeds: [{ title: "someone else's message" }] }, "400000000000000001");
  w.store.settings.set(MESSAGE_KEY, null); // new data folder
  const third = createPlayerlist(w.ctx, { now: () => w.clock.t });
  third.onStatus({ online: ["Yan"] });
  assert.equal(await third.flush(), "edited", "found by scanning the channel for the bot's own list");
  assert.equal(w.ch.sends, 1);
  assert.match(textOf(first.payload), /Yan/);
  assert.equal(w.store.settings.get(MESSAGE_KEY).messageId, first.id, "and its id is saved again");
});

test("a deleted list is posted again (once)", async () => {
  const w = world();
  await w.list.flush();
  w.ch.remove(w.ch.all()[0]);
  w.list.onJoin({ name: "Notch" });
  assert.equal(await w.list.flush(), "posted");
  assert.equal(w.ch.sends, 2);
  assert.equal(w.ch.all().length, 1);
  assert.equal(w.store.settings.get(MESSAGE_KEY).messageId, w.ch.all()[0].id);
});

test("the bridge goes silent for over 2 minutes: Server offline; back online when it talks again", async () => {
  const w = world();
  w.list.onStatus({ online: ["Steve"] });
  await w.list.flush();
  w.bridge.state.lastSyncMs = w.clock.t;
  w.clock.t += 121_000;
  assert.equal(await w.list.flush(), "edited");
  assert.match(w.text(), /Server offline/);
  w.bridge.state.lastSyncMs = w.clock.t;
  w.list.onStatus({ online: ["Steve", "Alex"] });
  await w.list.flush();
  assert.match(w.text(), /Online now: 2/);
});

test("rate limit: a burst of joins/leaves/status makes at most one edit per gap, with the latest list", async () => {
  const w = world({ gapMs: 60 });
  w.clock = { get t() { return Date.now(); } };
  const list = createPlayerlist(w.ctx, { gapMs: 60 });
  list.onStatus({ online: ["A"] });
  await tick(20);
  assert.equal(w.ch.sends, 1, "the first update goes out at once");
  const t0 = Date.now();
  for (let i = 0; i < 30; i++) list.onJoin({ name: `P${i}` });
  list.onLeave({ name: "P0" });
  await tick(30);
  assert.equal(w.ch.edits, 0, "nothing within the gap");
  await tick(80);
  assert.equal(w.ch.edits, 1, "one merged edit after the gap");
  assert.ok(Date.now() - t0 >= 40);
  const text = w.text();
  assert.match(text, /Online now: 30/);
  assert.match(text, /P29/);
  assert.doesNotMatch(text, /• P0\n/);
  list.stop();
});

test("no channel set: nothing is posted", async () => {
  const w = world();
  w.store.settings.set("discord.playerlistChannelId", null);
  assert.equal(await w.list.flush(), "off");
  assert.equal(w.ch.sends, 0);
});

test("wired to the bridge: status, join and leave events update the list", async () => {
  const w = world();
  const detach = wirePlayerlist(w.ctx, { gapMs: 10, tickMs: 60_000 });
  w.bridge.emit("status", { online: ["Steve"] });
  await tick(30);
  assert.match(w.text(), /Online now: 1[\s\S]*Steve/);
  w.bridge.emit("join", { name: "Alex", playerId: "p-a" });
  await tick(30);
  assert.match(w.text(), /Online now: 2[\s\S]*Alex/);
  w.bridge.emit("leave", { name: "Steve", playerId: "p-s" });
  await tick(30);
  assert.match(w.text(), /Online now: 1/);
  assert.equal(w.ch.sends, 1);
  detach();
  assert.equal(w.ctx.playerlist, null);
  assert.equal(w.bridge.listenerCount("status"), 0);
});

test("/setup playerlist-channel: checks permissions, posts the list at once, empty turns it off, /setup view shows it", async () => {
  const w = world();
  w.store.settings.set("discord.playerlistChannelId", null);
  w.ctx.playerlist = createPlayerlist(w.ctx, { gapMs: 10 });
  const guild = w.guild;
  guild.members.me.permissions = { has: () => true };

  const noPerms = listChannel("300000000000000008", { missing: [PermissionFlagsBits.ReadMessageHistory] });
  const bad = fakeInteraction({ name: "setup", sub: "playerlist-channel", opts: { channel: noPerms }, guild, ...MANAGER });
  await setupCmd.execute(bad, w.ctx);
  assert.match(textOf(bad.last()[1]), /Missing permissions[\s\S]*Read Message History/);
  assert.equal(w.store.settings.get("discord.playerlistChannelId"), undefined);

  const i = fakeInteraction({ name: "setup", sub: "playerlist-channel", opts: { channel: w.ch }, guild, ...MANAGER });
  await setupCmd.execute(i, w.ctx);
  assert.match(textOf(i.last()[1]), /Player list set[\s\S]*editing one message/);
  assert.equal(w.store.settings.get("discord.playerlistChannelId"), LIST_CH);
  assert.equal(w.ch.sends, 1, "the list is posted right away");

  const view = fakeInteraction({ name: "setup", sub: "view", guild, ...MANAGER });
  await setupCmd.execute(view, w.ctx);
  assert.match(textOf(view.last()[1]), new RegExp(`Player list: <#${LIST_CH}>`));

  const off = fakeInteraction({ name: "setup", sub: "playerlist-channel", opts: {}, guild, ...MANAGER });
  await setupCmd.execute(off, w.ctx);
  assert.match(textOf(off.last()[1]), /Player list off/);
  assert.equal(await w.ctx.playerlist.flush(), "off");
});
