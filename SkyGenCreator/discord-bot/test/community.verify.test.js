// Verify gate: gate-role discovery from the permission overwrites, the panel, the button, the new-account check.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ButtonStyle, ChannelType } from "discord.js";
import { buildVerifyPanel, discoverGateRole } from "../src/community/verify.js";
import { createComponentRouter } from "../src/community/interactions.js";
import { setup, fakeGuild, fakeChannel, fakeRole, fakeUser, fakeMember, fakeButton, textOf, isEphemeral, answer, ROLE, DAY, P, overwrite } from "./community.fakes.js";

function click(env, user, customId, { member, perms, message } = {}) {
  const m = member ?? env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  return fakeButton({ guild: env.guild, user, member: m, customId, perms, message });
}

test("discoverGateRole finds the role that unlocks the locked channels (not staff, bots or admins)", () => {
  const { guild } = setup();
  const found = discoverGateRole(guild);
  assert.equal(found?.roleId, ROLE.member);
  assert.equal(found.hidesVerify, true, "Member is denied #verify");
  assert.ok(found.lockedChannels >= 20, `counted ${found.lockedChannels} locked channels`);
});

test("discoverGateRole returns null when nothing is locked", () => {
  const g = fakeGuild();
  g.roles.cache.set("520000000000000001", fakeRole("520000000000000001", "Member"));
  g.channels.cache.set("530000000000000001", fakeChannel(g, "530000000000000001", "general"));
  assert.equal(discoverGateRole(g), null);
});

test("discoverGateRole ignores a lone role that only unlocks one channel", () => {
  const g = fakeGuild();
  const r = fakeRole("520000000000000002", "VIP");
  g.roles.cache.set(r.id, r);
  g.channels.cache.set("530000000000000002", fakeChannel(g, "530000000000000002", "vip", ChannelType.GuildText, {
    overwrites: [overwrite(g.id, { deny: [P.ViewChannel] }), overwrite(r.id, { allow: [P.ViewChannel] })],
  }));
  assert.equal(discoverGateRole(g), null);
});

test("buildVerifyPanel bakes the role into a green ✅ Verify button", () => {
  const panel = buildVerifyPanel({ roleId: ROLE.member, rulesChannelId: "540000000000000001" });
  const row = panel.components[0].toJSON();
  assert.equal(row.components[0].custom_id, `sgc:v:${ROLE.member}`);
  assert.equal(row.components[0].label, "Verify");
  assert.equal(row.components[0].emoji.name, "✅");
  assert.equal(row.components[0].style, ButtonStyle.Success);
  assert.match(textOf(panel), /<#540000000000000001>/);
  assert.equal(buildVerifyPanel().components[0].toJSON().components[0].custom_id, "sgc:v");
});

test("Verify gives the gate role, answers privately and welcomes them in #welcome", async () => {
  const env = setup();
  const route = createComponentRouter(env.rt);
  const user = fakeUser("700000000000000001", "alex", { now: env.clock.t });
  const i = click(env, user, `sgc:v:${ROLE.member}`);
  assert.equal(await route(i), true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(env.guild.roleLog, [["add", user.id, ROLE.member]]);
  assert.ok(isEphemeral(i.calls[0][1]), "deferred privately");
  assert.match(textOf(answer(i)), /You're in!/);
  assert.match(textOf(answer(i)), new RegExp(`<#${env.ch.roles.id}>`), "links #reaction-roles");
  const welcome = env.ch.welcome.sent[0];
  assert.ok(welcome, "welcome posted");
  assert.match(textOf(welcome.payload), /Welcome <@700000000000000001>/);
  assert.deepEqual(welcome.payload.allowedMentions, { users: [user.id] });
  assert.equal(env.ch.log.sent.length, 0, "no staff alert for an old account");
});

test("already verified members just get the links", async () => {
  const env = setup();
  const user = fakeUser("700000000000000002", "bea", { now: env.clock.t });
  fakeMember(env.guild, user, [ROLE.member]);
  const i = click(env, user, "sgc:v");
  await createComponentRouter(env.rt)(i);
  assert.equal(env.guild.roleLog.length, 0);
  assert.match(textOf(answer(i)), /already verified/);
});

test("a brand-new account is let in but staff get an alert", async () => {
  const env = setup();
  const user = fakeUser("700000000000000003", "newbie", { ageDays: 1, now: env.clock.t });
  await createComponentRouter(env.rt)(click(env, user, "sgc:v"));
  assert.deepEqual(env.guild.roleLog, [["add", user.id, ROLE.member]]);
  const alert = env.ch.log.sent[0];
  assert.match(textOf(alert.payload), /New account verified/);
  assert.equal(alert.payload.components.length, 0);
});

test("strict mode holds new accounts for a staff 'Let them in' click", async () => {
  const env = setup();
  env.store.settings.set("community.config", { verify: { strict: true, minAgeDays: 7 } });
  const route = createComponentRouter(env.rt);
  const user = fakeUser("700000000000000004", "fresh", { ageDays: 2, now: env.clock.t });
  const i = click(env, user, "sgc:v");
  await route(i);
  assert.equal(env.guild.roleLog.length, 0, "not verified yet");
  assert.match(textOf(answer(i)), /staff member will let you in/);
  const alert = env.ch.log.sent[0];
  const button = alert.payload.components[0].toJSON().components[0];
  assert.equal(button.custom_id, `sgc:va:${user.id}`);

  // clicking twice does not spam staff
  await route(click(env, user, "sgc:v"));
  assert.equal(env.ch.log.sent.length, 1);

  const rando = fakeUser("700000000000000005", "rando", { now: env.clock.t });
  const denied = click(env, rando, button.custom_id, { message: alert });
  await route(denied);
  assert.match(textOf(answer(denied)), /Only staff/);
  assert.equal(env.guild.roleLog.length, 0);

  const mod = fakeUser("700000000000000006", "mod", { now: env.clock.t });
  const ok = click(env, mod, button.custom_id, { perms: [P.ManageGuild], message: alert });
  await route(ok);
  assert.deepEqual(env.guild.roleLog, [["add", user.id, ROLE.member]]);
  const [kind, payload] = ok.last();
  assert.equal(kind, "update");
  assert.deepEqual(payload.components, [], "button removed");
  assert.match(textOf(payload), /Let in by <@700000000000000006>/);
});

test("a gate role above the bot breaks verify loudly (once) instead of failing silently", async () => {
  const env = setup({ guildOpts: { botTop: 2 } });
  const route = createComponentRouter(env.rt);
  const i = click(env, fakeUser("700000000000000007", "x", { now: env.clock.t }), "sgc:v");
  await route(i);
  assert.match(textOf(answer(i)), /Verification is down/);
  assert.match(textOf(env.ch.log.sent[0].payload), /above/);
  await route(click(env, fakeUser("700000000000000008", "y", { now: env.clock.t }), "sgc:v"));
  assert.equal(env.ch.log.sent.length, 1, "alert rate limited");
});

test("a forged verify button can't hand out an admin role", async () => {
  const env = setup();
  const user = fakeUser("700000000000000009", "sneaky", { now: env.clock.t });
  env.store.settings.set("community.config", { verify: {} });
  const i = click(env, user, `sgc:v:${ROLE.owner}`);
  // the configured role wins over the button; with none configured the button's role is checked
  await createComponentRouter(env.rt)(i);
  assert.equal(env.guild.roleLog.length, 0);
  assert.match(textOf(answer(i)), /Verification is down/);
  assert.match(textOf(env.ch.log.sent[0].payload), /Administrator/);
});

test("the button keeps working with the configured role even if it was posted for another role", async () => {
  const env = setup();
  env.store.settings.set("community.config", { verify: { roleId: ROLE.member } });
  const user = fakeUser("700000000000000010", "z", { now: env.clock.t });
  await createComponentRouter(env.rt)(click(env, user, `sgc:v:${ROLE.owner}`));
  assert.deepEqual(env.guild.roleLog, [["add", user.id, ROLE.member]]);
});

test("verify still works with account age off", async () => {
  const env = setup();
  env.store.settings.set("community.config", { verify: { minAgeDays: 0, strict: true } });
  const user = fakeUser("700000000000000011", "baby", { ageDays: 0, now: env.clock.t });
  await createComponentRouter(env.rt)(click(env, user, "sgc:v"));
  assert.deepEqual(env.guild.roleLog, [["add", user.id, ROLE.member]]);
  assert.equal(env.ch.log.sent.length, 0);
  assert.ok(DAY > 0);
});
