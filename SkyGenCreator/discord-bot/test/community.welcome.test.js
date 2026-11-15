// Welcome / goodbye: join vs verify mode, the gate role added by anyone, dedupe, bots, goodbye toggle.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Collection } from "discord.js";
import { welcomeMode } from "../src/community/welcome.js";
import { getConfig } from "../src/community/config.js";
import { setup, fakeUser, fakeMember, textOf, ROLE } from "./community.fakes.js";

test("welcomeMode: auto greets on verify when a gate role is known, else on join", () => {
  const cfg = getConfig(null);
  assert.equal(welcomeMode(cfg, ROLE.member), "verify");
  assert.equal(welcomeMode(cfg, null), "join");
  cfg.welcome.mode = "join";
  assert.equal(welcomeMode(cfg, ROLE.member), "join");
});

test("join mode: a welcome with the member count, quick links and a ping for the new member only", async () => {
  const env = setup();
  env.store.settings.set("community.config", { welcome: { mode: "join" } });
  const member = fakeMember(env.guild, fakeUser("720000000000000001", "nova", { now: env.clock.t }));
  assert.equal(await env.rt.welcome.onJoin(member), true);
  const p = env.ch.welcome.sent[0].payload;
  const text = textOf(p);
  assert.match(text, /Welcome to PREMIUM SKYGEN/);
  assert.match(text, /41st\*\* member/);
  for (const ch of [env.ch.rules, env.ch.roles, env.ch.general, env.ch.updates, env.ch.suggestions]) assert.match(text, new RegExp(`<#${ch.id}>`));
  assert.deepEqual(p.allowedMentions, { users: ["720000000000000001"] });
  assert.equal(p.embeds[0].data.thumbnail.url, "https://cdn.example/720000000000000001.png");
  assert.equal(await env.rt.welcome.onVerified(member), false, "not in verify mode");
});

test("verify mode: nothing on join; greeted when the gate role arrives (any source), only once", async () => {
  const env = setup();
  const user = fakeUser("720000000000000002", "orion", { now: env.clock.t });
  const member = fakeMember(env.guild, user);
  assert.equal(await env.rt.welcome.onJoin(member), false);
  assert.equal(env.ch.welcome.sent.length, 0);
  const before = { roles: { cache: new Collection() } };
  member.roles.cache.set(ROLE.member, { id: ROLE.member }); // e.g. staff gave the role by hand
  assert.equal(await env.rt.welcome.onMemberUpdate(before, member), true);
  assert.equal(await env.rt.welcome.onVerified(member), false, "the button path doesn't greet twice");
  assert.equal(env.ch.welcome.sent.length, 1);
  const unrelated = { roles: { cache: new Collection([[ROLE.member, {}]]) } };
  assert.equal(await env.rt.welcome.onMemberUpdate(unrelated, member), false, "other role changes are ignored");
});

test("bots are never greeted and goodbye can be turned off", async () => {
  const env = setup();
  env.store.settings.set("community.config", { welcome: { mode: "join" } });
  const bot = fakeMember(env.guild, fakeUser("720000000000000003", "carl", { bot: true }));
  assert.equal(await env.rt.welcome.onJoin(bot), false);
  const human = fakeMember(env.guild, fakeUser("720000000000000004", "pip"));
  env.guild.memberCount = 40;
  assert.equal(await env.rt.welcome.onLeave(human), true);
  const bye = env.ch.welcome.sent[0].payload;
  assert.match(textOf(bye), /\*\*pip\*\* left the server\. We're now \*\*40\*\* members/);
  assert.equal(bye.content, undefined, "no ping on goodbye");
  env.store.settings.set("community.config", { welcome: { mode: "join", goodbye: false } });
  assert.equal(await env.rt.welcome.onLeave(human), false);
});

test("verify mode: no goodbye for people who left without ever verifying", async () => {
  const env = setup();
  const raider = fakeMember(env.guild, fakeUser("720000000000000008", "raider"));
  assert.equal(await env.rt.welcome.onLeave(raider), false);
  const regular = fakeMember(env.guild, fakeUser("720000000000000009", "regular"), [ROLE.member]);
  assert.equal(await env.rt.welcome.onLeave(regular), true);
  assert.equal(env.ch.welcome.sent.length, 1);
});

test("a configured welcome channel wins; 'off' disables greetings", async () => {
  const env = setup();
  env.store.settings.set("community.config", { welcome: { mode: "join", channelId: env.ch.general.id } });
  const m = fakeMember(env.guild, fakeUser("720000000000000005", "rio"));
  await env.rt.welcome.onJoin(m);
  assert.equal(env.ch.general.sent.length, 1);
  env.store.settings.set("community.config", { welcome: { mode: "join", channelId: false } });
  env.clock.t += 11 * 60_000;
  assert.equal(await env.rt.welcome.onJoin(fakeMember(env.guild, fakeUser("720000000000000006", "sol"))), false);
});

test("markdown in names can't break the welcome", async () => {
  const env = setup();
  env.store.settings.set("community.config", { welcome: { mode: "join" } });
  const m = fakeMember(env.guild, fakeUser("720000000000000007", "**bold**_x_"));
  await env.rt.welcome.onJoin(m);
  assert.match(textOf(env.ch.welcome.sent[0].payload), /\\\*\\\*bold\\\*\\\*\\_x\\_/);
});
