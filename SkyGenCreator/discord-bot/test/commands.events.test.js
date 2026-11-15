// Bridge events -> Discord (logs, chat, roles), ban sync, Discord chat -> game, and the interaction router.

import { test } from "node:test";
import assert from "node:assert/strict";
import { wireBridge, onCmdResult } from "../src/discord/events.js";
import { onGuildBan, onDiscordMessage, CHAT_COOLDOWN_MS } from "../src/discord/gateway.js";
import { createRouter } from "../src/discord/interactions.js";
import { loadCommands } from "../src/discord/commands.js";
import { setup, fakeInteraction, user, textOf, isEphemeral, link, tick, GUILD, CHAT_CH, LINKED_ROLE } from "./commands.fakes.js";

const ALEX = user("400000000000000001", "alex");

test("game chat goes to the chat channel as plain text, escaped, mentions disabled", async () => {
  const { ctx, store, bridge, chatCh } = setup();
  store.settings.set("discord.chatChannelId", CHAT_CH);
  wireBridge(ctx);
  bridge.emit("chat", { name: "Cool_Guy", text: "hi @everyone **look** <@123>" });
  bridge.emit("join", { name: "Steve", playerId: "p1" });
  bridge.emit("leave", { name: "Steve", playerId: "p1" });
  await tick(10);
  assert.equal(chatCh.sent.length, 3);
  const first = chatCh.sent[0];
  assert.equal(first.embeds, undefined, "plain message, not an embed");
  assert.deepEqual(first.allowedMentions, { parse: [] });
  assert.equal(first.content, "**Cool\\_Guy**: hi @everyone \\*\\*look\\*\\* <@123\\>", "markdown and mention syntax escaped");
  assert.match(chatCh.sent[1].content, /joined the server/);
  assert.match(chatCh.sent[2].content, /left the server/);
});

test("no chat channel set: game chat is dropped quietly", async () => {
  const { ctx, bridge, chatCh, logCh } = setup();
  wireBridge(ctx);
  bridge.emit("chat", { name: "Steve", text: "hello" });
  await tick(5);
  assert.equal(chatCh.sent.length, 0);
  assert.equal(logCh.sent.length, 0);
});

test("cmd.result is logged with status; chat/link results are not", async () => {
  const { ctx, bridge, logCh } = setup();
  const give = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 5, by: "@mod" });
  const chat = bridge.send({ type: "chat", author: "a", text: "b" });
  await onCmdResult(ctx, { cmdId: chat.id, ok: true, status: "done" });
  assert.equal(logCh.sent.length, 0);
  await onCmdResult(ctx, { cmdId: give.id, ok: true, status: "delivered", detail: "given on join" });
  const text = textOf(logCh.sent[0]);
  assert.match(text, /Delivery delivered/);
  assert.match(text, /5 money to Steve/);
  assert.match(text, /Server said: given on join/);
});

test("a failing log channel never breaks the bridge handlers", async () => {
  const { ctx, bridge, logCh } = setup();
  logCh.send = async () => {
    throw new Error("Missing Permissions");
  };
  wireBridge(ctx);
  const cmd = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 5 });
  bridge.answer(cmd.id, "done");
  bridge.emit("ban", { name: "Steve", by: "Admin", reason: "x", seconds: 60 });
  await tick(10);
  assert.ok(true, "no throw");
});

test("in-game bans and unbans are logged with the linked Discord user", async () => {
  const { ctx, store, bridge, logCh } = setup();
  link(store, ALEX.id, "Steve", "p1");
  wireBridge(ctx);
  bridge.emit("ban", { name: "Steve", playerId: "p1", by: "Admin", reason: "xray", seconds: 3600 });
  bridge.emit("unban", { name: "Steve", by: "Admin" });
  await tick(10);
  const [ban, unban] = logCh.sent.map(textOf);
  assert.match(ban, /Banned in Minecraft/);
  assert.match(ban, /Length: 1 hour/);
  assert.match(ban, new RegExp(`<@${ALEX.id}>`));
  assert.match(unban, /Unbanned in Minecraft/);
});

test("in-game unlink removes the linked role (bridge already dropped the link)", async () => {
  const { ctx, store, bridge, guild, logCh } = setup();
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  (await guild.members.fetch(ALEX.id)).roles.cache.add(LINKED_ROLE);
  wireBridge(ctx);
  bridge.emit("unlink", { playerId: "p1", name: "Steve", discordId: ALEX.id });
  await tick(10);
  assert.deepEqual(guild.roleLog, [["remove", ALEX.id, LINKED_ROLE]]);
  assert.match(textOf(logCh.sent.at(-1)), /unlinked \(in game\)/);
});

test("server connected / disconnected is logged once a minute at most", async () => {
  const { ctx, bridge, logCh } = setup();
  wireBridge(ctx);
  bridge.emit("disconnected", {});
  bridge.emit("disconnected", {});
  bridge.emit("connected", {});
  await tick(10);
  assert.deepEqual(logCh.sent.map((p) => p.embeds[0].data.title), ["Server disconnected", "Server connected"]);
});

test("detach removes every bridge listener", () => {
  const { ctx, bridge } = setup();
  const detach = wireBridge(ctx);
  assert.ok(bridge.listenerCount("cmd.result") > 0);
  detach();
  assert.equal(bridge.eventNames().length, 0);
});

test("ban sync: on -> permanent MC ban of the linked account; off or unlinked -> nothing", async () => {
  const { ctx, store, bridge, logCh } = setup();
  store.links.set({ discordId: ALEX.id, discordTag: "tag", playerId: "p1", name: "Steve", at: Date.now() - 3 * 86400000 }); // older than 24 h
  const ban = { guild: { id: GUILD }, user: ALEX, reason: null, fetch: async () => ({ reason: "spam bots" }) };
  assert.equal(await onGuildBan(ctx, ban), null, "off by default");
  store.settings.set("discord.banSync", true);
  const cmd = await onGuildBan(ctx, ban);
  assert.equal(cmd.type, "mod.ban");
  assert.deepEqual(cmd.target, { playerId: "p1", name: "Steve" });
  assert.equal(cmd.seconds, 0);
  assert.equal(cmd.reason, "Banned on Discord: spam bots");
  assert.equal(cmd.by, "Discord ban sync");
  assert.match(textOf(logCh.sent.at(-1)), /Ban sync/);
  assert.equal(await onGuildBan(ctx, { guild: { id: GUILD }, user: user("400000000000000055", "x") }), null);
  assert.equal(await onGuildBan(ctx, { guild: { id: "999999999999999999" }, user: ALEX }), null, "other servers ignored");
  assert.equal(bridge.sent.length, 1);
});

function message(extra = {}) {
  return {
    channelId: CHAT_CH,
    guildId: GUILD,
    author: ALEX,
    member: { displayName: "Alex the Great" },
    cleanContent: "hello <:wave:123456789012345678>\nworld",
    attachments: new Map(),
    stickers: new Map(),
    ...extra,
  };
}

test("Discord chat -> game: cleaned, rate limited, bots/other channels/offline ignored", async () => {
  const { ctx, store, bridge } = setup();
  store.settings.set("discord.chatChannelId", CHAT_CH);
  const cmd = await onDiscordMessage(ctx, message({ attachments: new Map([["1", {}]]) }));
  assert.deepEqual([cmd.type, cmd.author, cmd.text], ["chat", "Alex the Great", "hello :wave: world [attachment]"]);
  assert.equal(await onDiscordMessage(ctx, message()), null, "cooldown");
  ctx.state.chatCooldown.clear();
  assert.equal(await onDiscordMessage(ctx, message({ author: { ...ALEX, bot: true } })), null);
  assert.equal(await onDiscordMessage(ctx, message({ channelId: "1" })), null);
  assert.equal(await onDiscordMessage(ctx, message({ webhookId: "5" })), null);
  assert.equal(await onDiscordMessage(ctx, message({ cleanContent: "   " })), null);
  bridge.state.connected = false;
  ctx.state.chatCooldown.clear();
  assert.equal(await onDiscordMessage(ctx, message()), null, "server offline: not queued");
  assert.equal(bridge.sent.length, 1);
  assert.ok(CHAT_COOLDOWN_MS >= 1000);
});

test("Discord chat -> game: a linked member shows as DiscordName (McName), always within 32 chars", async () => {
  const { ctx, store } = setup();
  store.settings.set("discord.chatChannelId", CHAT_CH);
  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "p9", name: "l0oJ0RDANo0l", at: Date.now() });
  const cmd = await onDiscordMessage(ctx, message());
  assert.equal(cmd.author, "Alex the Great (l0oJ0RDANo0l)");
  ctx.state.chatCooldown.clear();
  const long = await onDiscordMessage(ctx, message({ member: { displayName: "A really very long display name" } }));
  assert.ok(long.author.length <= 32, long.author);
  assert.ok(long.author.endsWith(" (l0oJ0RDANo0l)"), "the Minecraft name is never cut");
  ctx.state.chatCooldown.clear();
  const same = await onDiscordMessage(ctx, message({ member: { displayName: "l0oJ0RDANo0l" } }));
  assert.equal(same.author, "l0oJ0RDANo0l", "no doubled name when both are the same");
});

test("router: runs commands, refuses other servers, catches errors", async () => {
  const { ctx } = setup();
  const commands = loadCommands();
  const boom = { data: { name: "boom" }, execute: async (i) => { await i.deferReply({}); throw new Error("kaput"); } };
  commands.set("boom", boom);
  const errors = [];
  ctx.log.error = (m) => errors.push(m);
  const route = createRouter(ctx, commands);

  const ok = fakeInteraction({ name: "status" });
  await route(ok);
  assert.match(textOf(ok.last()[1]), /Minecraft server/);
  assert.equal(isEphemeral(ok.last()[1]), false, "/status is public");

  const other = fakeInteraction({ name: "status", guildId: "999999999999999999" });
  await route(other);
  assert.match(textOf(other.last()[1]), /only works in its own/);

  const broken = fakeInteraction({ name: "boom" });
  await route(broken);
  assert.deepEqual(broken.kinds(), ["defer", "edit"]);
  assert.match(textOf(broken.last()[1]), /Something went wrong/);
  assert.match(errors[0], /kaput/);

  const unknown = fakeInteraction({ name: "gone" });
  await route(unknown);
  assert.match(textOf(unknown.last()[1]), /npm run register/);
});

test("router: autocomplete errors answer an empty list", async () => {
  const { ctx } = setup();
  const commands = new Map([["x", { data: { name: "x" }, execute() {}, autocomplete: async () => { throw new Error("nope"); } }]]);
  ctx.log.warn = () => {};
  const route = createRouter(ctx, commands);
  const i = fakeInteraction({ name: "x", focused: { name: "a", value: "" } });
  await route(i);
  assert.deepEqual(i.last(), ["respond", []]);
});
