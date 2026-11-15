// The commands against bot-core's REAL store (temp folder) and protocol validation: proves every command
// shape the Discord side builds is accepted by normalizeCommand and that queue/list/cancel/stats line up.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { PermissionFlagsBits } from "discord.js";
import { openStore, CODE_ALPHABET } from "../src/store/index.js";
import { makeContext } from "../src/discord/context.js";
import { wireBridge } from "../src/discord/events.js";
import { onDiscordMessage, onGuildBan } from "../src/discord/gateway.js";
import * as connect from "../src/commands/connect.js";
import * as give from "../src/commands/give.js";
import * as mcban from "../src/commands/mcban.js";
import * as consoleCmd from "../src/commands/console.js";
import * as delivery from "../src/commands/delivery.js";
import * as status from "../src/commands/status.js";
import { fakeInteraction, fakeGuild, fakeClient, fakeChannel, user, textOf, tick, silentLog, CONFIG, GUILD, CHAT_CH, LOG_CH } from "./commands.fakes.js";

const dirs = [];
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

function realSetup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-bot-cmds-"));
  dirs.push(dir);
  const store = openStore(dir, { serverId: "main" });
  const bridge = new EventEmitter();
  bridge.state = { connected: true, lastSyncMs: Date.now(), online: ["Steve"], tps: 20, max: 10 };
  bridge.status = () => ({ ...bridge.state });
  bridge.send = (cmd, opts = {}) => store.queue.enqueue(cmd, { ...opts, server: "main" });
  bridge.packages = () => ({ list: [{ id: "starter", name: "Starter", about: "" }], at: Date.now() });
  const ctx = makeContext({ store, bridge, config: CONFIG, log: silentLog, resultWaitMs: 20 });
  const logCh = fakeChannel(LOG_CH);
  ctx.client = fakeClient(fakeGuild(), [logCh, fakeChannel(CHAT_CH)]);
  store.settings.set("discord.logChannelId", LOG_CH);
  return { store, bridge, ctx, logCh, close: () => store.close() };
}

const MOD = { who: user("400000000000000009", "mod"), perms: [PermissionFlagsBits.Administrator] };
const ALEX = user("400000000000000001", "alex");

test("real store: /connect code uses the store's alphabet and expiry", async () => {
  const { ctx, store, close } = realSetup();
  const i = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(i, ctx);
  const active = store.codes.active(ALEX.id);
  assert.match(active.code, new RegExp(`^[${CODE_ALPHABET}]{6}$`));
  assert.equal(active.tag, "alex");
  assert.ok(textOf(i.last()[1]).includes(`<t:${Math.floor(active.expiresAt / 1000)}:R>`));
  const again = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(again, ctx);
  assert.ok(textOf(again.last()[1]).includes(active.code), "rate limited -> same code shown again");
  close();
});

test("real store: every staff command shape passes protocol validation", async () => {
  const { ctx, store, close } = realSetup();
  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "-4294967295", name: "Steve" });
  const runs = [
    [give, { name: "give", sub: "item", opts: { item: "diamond", amount: 1000, member: ALEX, name: "N".repeat(50), lore: "a|b|c|d|e|f" } }],
    [give, { name: "give", sub: "money", opts: { amount: "1b", mcname: "Some Body" } }],
    [give, { name: "give", sub: "rank", opts: { rank: "MVP+", mcname: "Steve" } }],
    [give, { name: "give", sub: "package", opts: { package: "starter", mcname: "Steve" } }],
    [mcban, { name: "mcban", opts: { mcname: "Griefer", duration: "10y", reason: "r".repeat(200) } }],
    [consoleCmd, { name: "console", opts: { command: `say ${"x".repeat(490)}` } }],
  ];
  for (const [mod, spec] of runs) {
    const i = fakeInteraction({ ...spec, ...MOD });
    await mod.execute(i, ctx);
    assert.doesNotMatch(textOf(i.last()[1]), /not sent|rejected|Something went wrong/, `${spec.name} ${spec.sub ?? ""}: ${textOf(i.last()[1])}`);
  }
  const types = store.queue.list({ limit: 50 }).map((r) => r.cmd.type).reverse();
  assert.deepEqual(types, ["give.item", "give.money", "give.rank", "give.package", "mod.ban", "console"]);
  const item = store.queue.list({ type: "give.item" })[0].cmd;
  assert.deepEqual(item.target, { name: "Steve", playerId: "-4294967295" });
  assert.equal(item.lore.length, 5);
  assert.equal(item.by, "@mod");
  const con = store.queue.list({ type: "console" })[0];
  const t = con.expiresAt - con.createdAt;
  assert.ok(t > 0 && t <= 10 * 60 * 1000, "the real store keeps the 10-minute life time of a console command");
  assert.equal(store.queue.list({ type: "give.item" })[0].expiresAt, null, "gives never expire");
  close();
});

test("real store: chat bridge and ban sync commands are valid too", async () => {
  const { ctx, store, close } = realSetup();
  store.settings.set("discord.chatChannelId", CHAT_CH);
  store.settings.set("discord.banSync", true);
  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "p1", name: "Steve" }); // the store stamps "now"
  assert.equal(await onGuildBan(ctx, { guild: { id: GUILD }, user: ALEX, reason: "x" }), null, "a fresh link is never auto-banned");
  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "p1", name: "Steve", at: Date.now() - 2 * 86400000 }); // ban sync needs a link >= 24 h old
  const chat = await onDiscordMessage(ctx, {
    channelId: CHAT_CH, guildId: GUILD, author: ALEX, member: { displayName: "A".repeat(40) }, cleanContent: "y".repeat(400), attachments: new Map(),
  });
  assert.equal(chat.type, "chat");
  assert.equal(chat.author.length, 32);
  const ban = await onGuildBan(ctx, { guild: { id: GUILD }, user: ALEX, reason: "z".repeat(300) });
  assert.equal(ban.type, "mod.ban");
  assert.ok(ban.reason.length <= 200);
  assert.equal(store.queue.get(chat.id).expiresAt > 0, true, "chat expires if the server is down (queue ttl)");
  close();
});

test("real store: /delivery status, list by player and cancel", async () => {
  const { ctx, store, bridge, close } = realSetup();
  const a = bridge.send({ type: "give.money", target: { name: "Steve", playerId: "p1" }, amount: 5, by: "@mod" });
  const b = bridge.send({ type: "give.money", target: { name: "Alex" }, amount: 6, by: "@mod" });
  store.queue.markSent([b.id]);
  store.queue.ack([b.id]);
  store.queue.markResult(b.id, "queued", "Alex is offline");

  const st = fakeInteraction({ name: "delivery", sub: "status", opts: { id: b.id.slice(0, 8) }, ...MOD });
  await delivery.execute(st, ctx);
  assert.match(textOf(st.last()[1]), /Parked until the player joins/);
  assert.match(textOf(st.last()[1]), /Alex is offline/);

  const list = fakeInteraction({ name: "delivery", sub: "list", opts: { mcname: "steve" }, ...MOD });
  await delivery.execute(list, ctx);
  assert.ok(textOf(list.last()[1]).includes(a.id.slice(0, 8)));
  assert.ok(!textOf(list.last()[1]).includes(b.id.slice(0, 8)));

  const cancel = fakeInteraction({ name: "delivery", sub: "cancel", opts: { id: a.id }, ...MOD });
  await delivery.execute(cancel, ctx);
  assert.equal(store.queue.get(a.id).status, "cancelled");
  const late = fakeInteraction({ name: "delivery", sub: "cancel", opts: { id: b.id }, ...MOD });
  await delivery.execute(late, ctx);
  assert.match(textOf(late.last()[1]), /Too late/);

  const s = fakeInteraction({ name: "status" });
  await status.execute(s, ctx);
  assert.match(textOf(s.last()[1]), /Parked for offline players: 1/);
  close();
});

test("real store: a result arriving as the real bridge emits it (ev, record) updates the reply and the log", async () => {
  const { ctx, store, bridge, logCh, close } = realSetup();
  wireBridge(ctx);
  const i = fakeInteraction({ name: "give", sub: "money", opts: { amount: "7", mcname: "Steve" }, ...MOD });
  ctx.resultWaitMs = 500;
  const run = give.execute(i, ctx);
  await tick(10);
  const cmd = store.queue.list({ type: "give.money" })[0];
  const rec = store.queue.markResult(cmd.id, "done", "paid");
  bridge.emit("cmd.result", { id: "e1", type: "cmd.result", at: Date.now(), cmdId: cmd.id, ok: true, status: "done", detail: "paid" }, rec);
  await run;
  assert.match(textOf(i.last()[1]), /Give money: done/);
  await tick(10);
  assert.match(logCh.sent.map(textOf).join("\n"), /Delivery done/);
  close();
});
