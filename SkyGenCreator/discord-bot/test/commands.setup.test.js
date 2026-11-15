// /setup, /status, /online, command registration and startDiscord (login + intent fallback).

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Events, GatewayIntentBits, PermissionFlagsBits } from "discord.js";
import * as setupCmd from "../src/commands/setup.js";
import * as status from "../src/commands/status.js";
import * as online from "../src/commands/online.js";
import { commandBodies, loadCommands } from "../src/discord/commands.js";
import { registerCommands, explainRegisterError } from "../src/discord/register.js";
import { startDiscord } from "../src/discord/index.js";
import { intentsFor, isDisallowedIntents } from "../src/discord/client.js";
import {
  setup, fakeStore, fakeBridge, fakeInteraction, fakeChannel, fakeRole, user, textOf, isEphemeral, link, tick, silentLog,
  GUILD, CLIENT, CONFIG, LOG_CH, CHAT_CH, STAFF_ROLE, LINKED_ROLE,
} from "./commands.fakes.js";

const OWNER = { who: user("400000000000000010", "owner"), perms: [PermissionFlagsBits.ManageGuild] };

test("/setup requires Manage Server", async () => {
  const { ctx } = setup();
  const i = fakeInteraction({ name: "setup", sub: "view", roles: [STAFF_ROLE] });
  await setupCmd.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Manage Server/);
});

test("/setup log-channel checks the bot's permissions in that channel", async () => {
  const { ctx, store } = setup();
  const bad = fakeChannel("300000000000000009", { missing: [PermissionFlagsBits.EmbedLinks] });
  const i = fakeInteraction({ name: "setup", sub: "log-channel", opts: { channel: bad }, ...OWNER });
  await setupCmd.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Embed Links/);
  assert.equal(store.settings.get("discord.logChannelId"), LOG_CH, "unchanged");
  const good = fakeChannel("300000000000000008");
  const ok = fakeInteraction({ name: "setup", sub: "log-channel", opts: { channel: good }, ...OWNER });
  await setupCmd.execute(ok, ctx);
  assert.equal(store.settings.get("discord.logChannelId"), good.id);
});

test("/setup chat-channel: set (with the Message Content hint), then off", async () => {
  const { ctx, store } = setup();
  const ch = fakeChannel(CHAT_CH);
  const i = fakeInteraction({ name: "setup", sub: "chat-channel", opts: { channel: ch }, ...OWNER });
  await setupCmd.execute(i, ctx);
  assert.equal(store.settings.get("discord.chatChannelId"), CHAT_CH);
  assert.match(textOf(i.last()[1]), /Message Content Intent/);
  const off = fakeInteraction({ name: "setup", sub: "chat-channel", opts: {}, ...OWNER });
  await setupCmd.execute(off, ctx);
  assert.equal(store.settings.get("discord.chatChannelId"), undefined);
  assert.match(textOf(off.last()[1]), /Chat bridge off/);
});

test("/setup staff-role refuses @everyone and integration roles", async () => {
  const { ctx, store } = setup();
  const ADMINISTRATOR = { ...OWNER, perms: [PermissionFlagsBits.Administrator] }; // staff/admin roles need it
  for (const role of [fakeRole(GUILD), fakeRole("200000000000000077", { managed: true })]) {
    const i = fakeInteraction({ name: "setup", sub: "staff-role", opts: { role }, ...ADMINISTRATOR });
    await setupCmd.execute(i, ctx);
    assert.match(textOf(i.last()[1]), /Can't use that role/);
  }
  assert.equal(store.settings.get("discord.staffRoleId"), undefined);
  const i = fakeInteraction({ name: "setup", sub: "staff-role", opts: { role: fakeRole(STAFF_ROLE) }, ...ADMINISTRATOR });
  await setupCmd.execute(i, ctx);
  assert.equal(store.settings.get("discord.staffRoleId"), STAFF_ROLE);
});

test("/setup linked-role warns about role order and back-fills existing links", async () => {
  const { ctx, store, guild } = setup({ guildOpts: { botHighest: 10 } });
  link(store, "400000000000000001", "Steve");
  link(store, "400000000000000002", "Alex");
  const high = fakeInteraction({ name: "setup", sub: "linked-role", opts: { role: fakeRole(LINKED_ROLE, { position: 20 }) }, ...OWNER, guild });
  await setupCmd.execute(high, ctx);
  assert.match(textOf(high.last()[1]), /above/);
  const low = fakeInteraction({ name: "setup", sub: "linked-role", opts: { role: fakeRole(LINKED_ROLE, { position: 3 }) }, ...OWNER, guild });
  await setupCmd.execute(low, ctx);
  assert.match(textOf(low.last()[1]), /2 already-linked/);
  await tick(20);
  assert.equal(guild.roleLog.filter((r) => r[0] === "add").length, 2);
});

test("/setup ban-sync and view", async () => {
  const { ctx, store } = setup();
  const on = fakeInteraction({ name: "setup", sub: "ban-sync", opts: { enabled: true }, ...OWNER });
  await setupCmd.execute(on, ctx);
  assert.equal(store.settings.get("discord.banSync"), true);
  const view = fakeInteraction({ name: "setup", sub: "view", ...OWNER });
  await setupCmd.execute(view, ctx);
  const text = textOf(view.last()[1]);
  assert.match(text, /Ban sync: On/);
  assert.match(text, new RegExp(`Log channel: <#${LOG_CH}>`));
  assert.deepEqual(view.kinds(), ["defer", "edit"], "deferred: the problem checks may fetch channels");
  assert.ok(isEphemeral(view.calls[0][1]));
});

test("/status and /online are public and readable", async () => {
  const { ctx, store, bridge } = setup({ bridgeOpts: { online: ["Steve", "alex", "Bob"], tps: 19.94, max: 20 } });
  link(store, "400000000000000001", "Steve");
  bridge.send({ type: "give.money", target: { name: "x" }, amount: 1 });
  const s = fakeInteraction({ name: "status" });
  await status.execute(s, ctx);
  const st = textOf(s.last()[1]);
  assert.match(st, /Server: Online/);
  assert.match(st, /Players: 3 \/ 20/);
  assert.match(st, /TPS: 19.9/);
  assert.match(st, /Waiting to send: 1/);
  assert.match(st, /Linked accounts: 1/);
  assert.equal(isEphemeral(s.last()[1]), false);
  const o = fakeInteraction({ name: "online" });
  await online.execute(o, ctx);
  assert.match(textOf(o.last()[1]), /3 \/ 20 online\nalex, Bob, Steve/);
  bridge.state.connected = false;
  const off = fakeInteraction({ name: "online" });
  await online.execute(off, ctx);
  assert.match(textOf(off.last()[1]), /isn't connected/);
});

test("all 15 commands build valid JSON, guild-only; /setup needs Manage Server", () => {
  const bodies = commandBodies();
  assert.deepEqual(bodies.map((b) => b.name).sort(), ["codes", "connect", "console", "delivery", "generate", "give", "invsee", "mcban", "mckick", "mcunban", "online", "setup", "status", "unlink", "whois"]);
  for (const b of bodies) {
    assert.deepEqual(b.contexts, [0], `${b.name} is guild-only`);
    assert.ok(b.description.length <= 100);
    assert.ok(JSON.stringify(b).length < 8000);
  }
  assert.equal(bodies.find((b) => b.name === "setup").default_member_permissions, String(PermissionFlagsBits.ManageGuild));
  assert.equal(loadCommands().size, 15);
  assert.throws(() => loadCommands([{ data: { name: "a" }, execute() {} }, { data: { name: "a" }, execute() {} }]), /two commands/);
});

test("registerCommands PUTs the guild commands; errors are explained", async () => {
  const calls = [];
  const rest = { put: async (route, opts) => (calls.push([route, opts]), opts.body) };
  const res = await registerCommands({ clientId: CLIENT, guildId: GUILD }, { rest });
  assert.equal(res.count, 15);
  assert.ok(calls[0][1].body.some((b) => b.name === "invsee"), "npm run register includes /invsee");
  assert.equal(calls[0][0], `/applications/${CLIENT}/guilds/${GUILD}/commands`);
  assert.match(explainRegisterError({ status: 401 }), /token/);
  assert.match(explainRegisterError({ code: 50001 }), /applications.commands/);
  assert.match(explainRegisterError({ status: 404 }), /CLIENT_ID/);
});

test("intents: privileged ones only when needed", () => {
  const base = intentsFor({ members: false, chatBridge: false });
  assert.ok(base.includes(GatewayIntentBits.Guilds) && base.includes(GatewayIntentBits.GuildModeration));
  assert.ok(!base.includes(GatewayIntentBits.MessageContent) && !base.includes(GatewayIntentBits.GuildMembers));
  assert.ok(intentsFor({ chatBridge: true }).includes(GatewayIntentBits.MessageContent));
  assert.ok(intentsFor().includes(GatewayIntentBits.GuildMembers));
  assert.equal(isDisallowedIntents(new Error("Used disallowed intents")), true);
  assert.equal(isDisallowedIntents({ code: 4014 }), true);
  assert.equal(isDisallowedIntents(new Error("nope")), false);
});

/** A client double: login() then emits the scripted gateway outcome. */
function scriptedFactory(outcomes, made) {
  return (config, opts) => {
    const c = new EventEmitter();
    c.opts = opts;
    c.user = { tag: "SkyGen#0001" };
    c.guilds = { cache: new Map([[GUILD, {}]]) };
    c.destroyed = false;
    c.login = async (token) => {
      assert.equal(token, "fake.token.value");
      const outcome = outcomes[made.length - 1];
      setTimeout(() => {
        if (outcome === "ready") c.emit(Events.ClientReady, c);
        else if (outcome === "disallowed") c.emit(Events.ShardDisconnect, { code: 4014 }, 0);
        else if (outcome === "badtoken") c.emit(Events.ShardDisconnect, { code: 4004 }, 0);
      }, 2);
      return token;
    };
    c.destroy = async () => {
      c.destroyed = true;
    };
    made.push(c);
    return c;
  };
}

function bootArgs(outcomes, made, { chat = false } = {}) {
  const store = fakeStore();
  if (chat) store.settings.set("discord.chatChannelId", CHAT_CH);
  const bridge = fakeBridge(store);
  const config = Object.assign(Object.create(null), CONFIG);
  Object.defineProperty(config, "token", { value: "fake.token.value", enumerable: false });
  const warnings = [];
  const log = { ...silentLog, warn: (m) => warnings.push(m) };
  return { args: { store, bridge, config, log, loginTimeoutMs: 500, clientFactory: scriptedFactory(outcomes, made) }, warnings, bridge };
}

test("startDiscord logs in with full intents when the portal allows them", async () => {
  const made = [];
  const { args, bridge } = bootArgs(["ready"], made, { chat: true });
  const discord = await startDiscord(args);
  assert.equal(made.length, 1);
  assert.deepEqual(made[0].opts, { members: true, chatBridge: true });
  assert.ok(bridge.listenerCount("cmd.result") > 0);
  await discord.stop();
  assert.equal(made[0].destroyed, true);
  assert.equal(bridge.listenerCount("cmd.result"), 0);
});

test("startDiscord falls back when a privileged intent is not switched on, and says which", async () => {
  const made = [];
  const { args, warnings } = bootArgs(["disallowed", "disallowed", "ready"], made, { chat: true });
  const discord = await startDiscord(args);
  assert.deepEqual(made.map((c) => c.opts), [
    { members: true, chatBridge: true },
    { members: true, chatBridge: false },
    { members: false, chatBridge: false },
  ]);
  assert.ok(made[0].destroyed && made[1].destroyed && !made[2].destroyed);
  assert.equal(discord.ctx.state.intents.limited, true);
  assert.match(warnings.join("\n"), /WITHOUT Server Members Intent and Message Content Intent/);
  await discord.stop();
});

test("startDiscord with a bad token fails with a clear message and no fallback loop", async () => {
  const made = [];
  const { args } = bootArgs(["badtoken"], made);
  await assert.rejects(startDiscord(args), /DISCORD_TOKEN is wrong/);
  assert.equal(made.length, 1);
});
