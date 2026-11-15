// /community (staff setup), command definitions, initCommunity wiring.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Events } from "discord.js";
import { communityCommands, communityWantsMessages, initCommunity, COMMUNITY_INTENTS } from "../src/community/index.js";
import { runCommunity } from "../src/community/command.js";
import { getConfig } from "../src/community/config.js";
import { DEFAULT_PANELS } from "../src/community/roles.js";
import { setup, fakeRole, fakeUser, fakeMember, fakeCommand, fakeButton, fakeMessage, textOf, answer, tick, ROLE, P, CONFIG, silentLog } from "./community.fakes.js";

const OWNER = fakeUser("760000000000000001", "jordan");

function cmd(env, group, sub, opts = {}, { perms = [P.ManageGuild], user = OWNER } = {}) {
  const member = env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  return fakeCommand({ guild: env.guild, user, member, name: "community", group, sub, opts, perms });
}

async function run(env, ...args) {
  const i = cmd(env, ...args);
  await runCommunity(env.rt, i);
  return i;
}

test("command definitions are valid Discord JSON with unique names", () => {
  const bodies = communityCommands.map((c) => c.data.toJSON());
  assert.deepEqual(bodies.map((b) => b.name), ["community", "suggest", "suggestion"]);
  for (const c of communityCommands) assert.equal(typeof c.execute, "function");
  const community = bodies[0];
  const groups = community.options.map((o) => o.name);
  assert.deepEqual(groups, ["view", "setup", "roles", "post", "qotd"]);
  assert.equal(COMMUNITY_INTENTS.length, 4);
});

test("/community is staff only", async () => {
  const env = setup();
  const i = await run(env, null, "view", {}, { perms: [], user: fakeUser("760000000000000002", "kid") });
  assert.match(textOf(answer(i)), /Staff only/);
});

test("/community view shows what was found by name on a fresh server", async () => {
  const env = setup();
  const i = await run(env, null, "view");
  const text = textOf(answer(i));
  assert.match(text, new RegExp(`Role: <@&${ROLE.member}> \\*\\(found from channel permissions\\)`));
  assert.match(text, new RegExp(`Channel: <#${env.ch.welcome.id}> \\*\\(found by name\\)`));
  assert.match(text, new RegExp(`Board: <#${env.ch.status.id}>`));
  assert.match(text, new RegExp(`Online counter: <#${env.ch.stat.id}>`));
  assert.match(text, new RegExp(`Channel: <#${env.ch.counting.id}>`));
  assert.match(text, /Greets when they verify/);
});

test("setup welcome / counting / status: set a channel, turn off, back to automatic", async () => {
  const env = setup();
  await run(env, "setup", "welcome", { channel: env.ch.general, mode: "join", goodbye: false });
  let cfg = getConfig(env.store);
  assert.equal(cfg.welcome.channelId, env.ch.general.id);
  assert.equal(cfg.welcome.mode, "join");
  assert.equal(cfg.welcome.goodbye, false);
  const off = await run(env, "setup", "counting", { enabled: false });
  assert.equal(getConfig(env.store).counting.channelId, false);
  assert.match(textOf(answer(off)), /Channel: off/);
  assert.equal(communityWantsMessages(env.store), false);
  await run(env, "setup", "counting", { enabled: true, reset: true });
  assert.equal(getConfig(env.store).counting.channelId, null);
  assert.equal(env.store.settings.get("community.counting").count, 0);
  await run(env, "setup", "status", { join_info: " play.example.net:19132 ", stat_channel: env.ch.stat });
  cfg = getConfig(env.store);
  assert.equal(cfg.status.joinInfo, "play.example.net:19132");
  assert.equal(cfg.status.statChannelId, env.ch.stat.id);
});

test("setup verify refuses dangerous roles, saves strict mode, and auto_role forgets the role", async () => {
  const env = setup();
  const bad = await run(env, "setup", "verify", { role: env.guild.roles.cache.get(ROLE.mod) });
  assert.match(textOf(answer(bad)), /Kick Members/);
  assert.equal(getConfig(env.store).verify.roleId, null);
  await run(env, "setup", "verify", { role: env.guild.roles.cache.get(ROLE.member), strict: true, min_age_days: 7, alerts: env.ch.modOnly });
  let v = getConfig(env.store).verify;
  assert.deepEqual([v.roleId, v.strict, v.minAgeDays, v.alertChannelId], [ROLE.member, true, 7, env.ch.modOnly.id]);
  await run(env, "setup", "verify", { auto_role: true });
  v = getConfig(env.store).verify;
  assert.equal(v.roleId, null);
  assert.equal(v.strict, true, "other settings kept");
});

test("setup qotd checks the time zone and warns about an unmentionable ping role", async () => {
  const env = setup();
  const bad = await run(env, "setup", "qotd", { timezone: "Mars/Olympus" });
  assert.match(textOf(answer(bad)), /Unknown time zone/);
  const role = fakeRole("760000000000000010", "QOTD Ping", { mentionable: false });
  const i = await run(env, "setup", "qotd", { timezone: "America/Chicago", hour: 9, ping_role: role });
  assert.match(textOf(answer(i)), /isn't mentionable/);
  const q = getConfig(env.store).qotd;
  assert.deepEqual([q.timezone, q.hour, q.roleId], ["America/Chicago", 9, role.id]);
});

test("roles defaults + post roles, then roles add refreshes the posted panels in place", async () => {
  const env = setup();
  await run(env, "roles", "defaults");
  assert.ok(env.guild.created.length >= 18, "standard roles created");
  const posted = await run(env, "post", "roles");
  const n = DEFAULT_PANELS.length; // pings, platforms, regions, playstyle, colours
  assert.match(textOf(answer(posted)), new RegExp(`${n} new / 0 updated`));
  assert.equal(env.ch.roles.sent.length, n, "posted in #reaction-roles by default");
  const vip = fakeRole("760000000000000020", "Builder", { position: 3 });
  env.guild.roles.cache.set(vip.id, vip);
  const add = await run(env, "roles", "add", { panel: "pings", role: vip, emoji: "🧱", label: "Builders" });
  assert.match(textOf(answer(add)), /were updated/);
  assert.equal(env.ch.roles.sent.length, n, "no new messages");
  const pingsMsg = env.ch.roles.sent[0];
  const ids = pingsMsg.edits.at(-1).components.flatMap((r) => r.toJSON().components.map((c) => c.custom_id));
  assert.ok(ids.includes(`sgc:rr:t:${vip.id}`));
  const refused = await run(env, "roles", "add", { panel: "pings", role: env.guild.roles.cache.get(ROLE.owner) });
  assert.match(textOf(answer(refused)), /Can't use that role/);
  await run(env, "roles", "remove", { role: vip });
  assert.ok(!getConfig(env.store).panels.some((p) => p.roles.some((r) => r.roleId === vip.id)));
});

test("post verify uses the discovered gate role and edits the same message next time", async () => {
  const env = setup();
  const first = await run(env, "post", "verify");
  assert.match(textOf(answer(first)), new RegExp(`gives <@&${ROLE.member}>`));
  const msg = env.ch.verify.sent[0];
  assert.equal(msg.payload.components[0].toJSON().components[0].custom_id, `sgc:v:${ROLE.member}`);
  await run(env, "post", "verify");
  assert.equal(env.ch.verify.sent.length, 1);
  assert.equal(msg.edits.length, 1);
});

test("qotd add / list / now", async () => {
  const env = setup();
  await run(env, "qotd", "add", { question: "Which gen tier is the best value?" });
  const list = await run(env, "qotd", "list");
  assert.match(textOf(answer(list)), /\*\*1\.\*\* Which gen tier/);
  const now = await run(env, "qotd", "now");
  assert.match(textOf(answer(now)), /QOTD #1 posted/);
  assert.match(textOf(env.ch.qotd.sent[0].payload), /Which gen tier/);
});

test("initCommunity wires buttons, members, messages and the bridge; stop() unwires", async () => {
  const env = setup();
  const ctx = { ...env.ctx, community: null };
  const handle = initCommunity(env.client, ctx, { now: () => env.clock.t, random: () => 0, statusEveryMs: 3_600_000, qotdEveryMs: 3_600_000 });
  assert.equal(ctx.community, handle.runtime);
  assert.deepEqual(handle.runtime.intents, { members: true, messages: true });
  await tick(5); // first status tick + report run on start
  env.store.settings.set("community.config", { welcome: { mode: "join" } });
  const user = fakeUser("760000000000000030", "newguy", { now: env.clock.t });
  const member = fakeMember(env.guild, user);
  env.client.emit(Events.GuildMemberAdd, member);
  await tick(5);
  assert.equal(env.ch.welcome.sent.length, 1);

  const button = fakeButton({ guild: env.guild, user, member, customId: "sgc:v" });
  env.client.emit(Events.InteractionCreate, button);
  await tick(5);
  assert.ok(member.roles.cache.has(ROLE.member));

  env.client.emit(Events.MessageCreate, fakeMessage(env.ch.counting, {}, { author: user, member, content: "1" }));
  await tick(5);
  assert.equal(env.store.settings.get("community.counting").count, 1);

  env.bridge.emit("status", { online: ["Steve"], max: 10, tps: 20 });
  assert.deepEqual(handle.runtime.lastStatus.online, ["Steve"]);

  handle.stop();
  assert.equal(env.client.listenerCount(Events.InteractionCreate), 0);
  assert.equal(env.bridge.listenerCount("status"), 0);
  env.client.emit(Events.GuildMemberAdd, fakeMember(env.guild, fakeUser("760000000000000031", "late")));
  await tick(5);
  assert.equal(env.ch.welcome.sent.length, 1, "nothing after stop");
});

test("initCommunity waits for ready before starting timers, and communityCommands use ctx.community", async () => {
  const env = setup();
  env.client.ready = false;
  const ctx = { store: env.store, bridge: env.bridge, config: CONFIG, log: silentLog, client: env.client };
  const handle = initCommunity(env.client, ctx, { now: () => env.clock.t, statusEveryMs: 3_600_000, qotdEveryMs: 3_600_000 });
  handle.runtime.status.onStatus({ online: ["A"] });
  await tick(5);
  assert.equal(env.ch.status.sent.length, 0, "not started before ready");
  env.client.ready = true;
  env.client.emit(Events.ClientReady, env.client);
  await tick(10);
  assert.equal(env.ch.status.sent.length, 1, "started on ready");
  const i = fakeCommand({ guild: env.guild, user: OWNER, member: fakeMember(env.guild, OWNER), name: "community", sub: "view", perms: [P.ManageGuild] });
  await communityCommands[0].execute(i, ctx);
  assert.match(textOf(answer(i)), /Community setup/);
  handle.stop();
});

test("roles add rejects a bad emoji; post explains a missing permission", async () => {
  const env = setup();
  const role = fakeRole("760000000000000040", "Builder", { position: 3 });
  env.guild.roles.cache.set(role.id, role);
  const bad = await run(env, "roles", "add", { panel: "pings", role, emoji: "lol" });
  assert.match(textOf(answer(bad)), /Bad emoji/);
  await run(env, "roles", "add", { panel: "pings", role, emoji: "🧱" });
  env.ch.roles.failSend = true;
  const post = await run(env, "post", "roles");
  assert.match(textOf(answer(post)), /Missing Permissions[\s\S]*Send Messages/);
});
