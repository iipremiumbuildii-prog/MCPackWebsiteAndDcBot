// Button reaction roles: panel building, name -> id resolution, toggle buttons, exclusive select menus, guards.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ComponentType } from "discord.js";
import { DEFAULT_PANELS, buildRolePanels, createDefaultRoles, resolvePanels, sendable } from "../src/community/roles.js";
import { createComponentRouter, parseCustomId } from "../src/community/interactions.js";
import { setup, fakeRole, fakeUser, fakeMember, fakeButton, fakeSelect, textOf, answer, ROLE, P } from "./community.fakes.js";

const PANEL_ROLES = {
  rt: ["560000000000000001", "Realm Updates Ping"],
  giveaway: ["560000000000000002", "Giveaway Ping"],
  xbox: ["560000000000000011", "Xbox"],
  ps: ["560000000000000012", "PlayStation"],
  pc: ["560000000000000015", "PC"],
  eu: ["560000000000000021", "Europe"],
};

function withPanelRoles(env) {
  for (const [id, name] of Object.values(PANEL_ROLES)) env.guild.roles.cache.set(id, fakeRole(id, name, { position: 3 }));
  return env;
}

test("resolvePanels maps the setup script's role names to ids and lists what's missing", () => {
  const env = withPanelRoles(setup());
  const { panels, missing } = resolvePanels(DEFAULT_PANELS, env.guild);
  const pings = panels.find((p) => p.id === "pings");
  assert.deepEqual(pings.roles.map((r) => r.roleId), [PANEL_ROLES.rt[0], PANEL_ROLES.giveaway[0]]);
  assert.ok(missing.some((m) => m.name === "QOTD Ping"));
  assert.equal(panels.find((p) => p.id === "platforms").roles.length, 3);
});

test("buildRolePanels: toggle panels are buttons, exclusive panels a select with a 'remove' option", () => {
  const env = withPanelRoles(setup());
  const payloads = buildRolePanels(resolvePanels(DEFAULT_PANELS, env.guild).panels);
  assert.deepEqual(payloads.map((p) => p.panelId), ["pings", "platforms", "regions"]);
  const pings = payloads[0].components.map((r) => r.toJSON());
  assert.equal(pings[0].components[0].type, ComponentType.Button);
  assert.equal(pings[0].components[0].custom_id, `sgc:rr:t:${PANEL_ROLES.rt[0]}`);
  assert.equal(pings[0].components[0].emoji.name, "🎮");
  const menu = payloads[1].components[0].toJSON().components[0];
  assert.equal(menu.type, ComponentType.StringSelect);
  assert.equal(menu.custom_id, "sgc:rr:s:platforms");
  assert.equal(menu.max_values, 1);
  assert.equal(menu.min_values, 0);
  assert.deepEqual(menu.options.map((o) => o.value), [PANEL_ROLES.xbox[0], PANEL_ROLES.ps[0], PANEL_ROLES.pc[0], "none"]);
  assert.equal(menu.options[0].emoji.name, "🟩");
  assert.match(textOf(payloads[0]), /Realm Updates/);
  assert.equal(sendable(payloads[0]).panelId, undefined);
});

test("24 toggle roles fit in 5 rows of buttons", () => {
  const roles = Array.from({ length: 24 }, (_, i) => ({ roleId: String(570000000000000000n + BigInt(i)), label: `R${i}` }));
  const [p] = buildRolePanels([{ id: "big", mode: "toggle", title: "Big", roles }]);
  assert.equal(p.components.length, 5);
  assert.equal(p.components.at(-1).toJSON().components.length, 4);
});

test("toggle button adds the role, a second click removes it", async () => {
  const env = withPanelRoles(setup());
  const route = createComponentRouter(env.rt);
  const user = fakeUser("710000000000000001", "amy", { now: env.clock.t });
  const member = fakeMember(env.guild, user, [ROLE.member]);
  const id = `sgc:rr:t:${PANEL_ROLES.giveaway[0]}`;
  const first = fakeButton({ guild: env.guild, user, member, customId: id });
  await route(first);
  assert.ok(member.roles.cache.has(PANEL_ROLES.giveaway[0]));
  assert.match(textOf(answer(first)), /Role added/);
  const tooFast = fakeButton({ guild: env.guild, user, member, customId: id });
  await route(tooFast);
  assert.match(textOf(answer(tooFast)), /Slow down/);
  env.clock.t += 2000;
  const second = fakeButton({ guild: env.guild, user, member, customId: id });
  await route(second);
  assert.equal(member.roles.cache.has(PANEL_ROLES.giveaway[0]), false);
  assert.match(textOf(answer(second)), /Role removed/);
});

test("role buttons refuse staff, verify and moderation roles even with a forged custom id", async () => {
  const env = withPanelRoles(setup());
  env.store.settings.set("discord.staffRoleId", ROLE.staff);
  const route = createComponentRouter(env.rt);
  const user = fakeUser("710000000000000002", "eve", { now: env.clock.t });
  const member = fakeMember(env.guild, user);
  for (const roleId of [ROLE.staff, ROLE.mod, ROLE.owner, ROLE.ticketTool]) {
    env.clock.t += 5000;
    const i = fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${roleId}` });
    await route(i);
    assert.match(textOf(answer(i)), /Can't give that role/, roleId);
  }
  env.clock.t += 5000;
  const gate = fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${ROLE.member}` });
  await route(gate);
  assert.match(textOf(answer(gate)), /Can't give that role/, "the discovered verify role can't be grabbed past the age check");
  assert.equal(env.guild.roleLog.length, 0, "nothing was given");
});

test("exclusive select swaps the role; 'Remove my choice' clears it", async () => {
  const env = withPanelRoles(setup());
  const route = createComponentRouter(env.rt);
  const user = fakeUser("710000000000000003", "kai", { now: env.clock.t });
  const member = fakeMember(env.guild, user, [ROLE.member, PANEL_ROLES.xbox[0]]);
  const options = [PANEL_ROLES.xbox[0], PANEL_ROLES.ps[0], PANEL_ROLES.pc[0], "none"];
  const pick = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:platforms", values: [PANEL_ROLES.pc[0]], options });
  await route(pick);
  assert.ok(member.roles.cache.has(PANEL_ROLES.pc[0]));
  assert.equal(member.roles.cache.has(PANEL_ROLES.xbox[0]), false);
  assert.match(textOf(answer(pick)), /Added: \*\*PC\*\*[\s\S]*Removed: \*\*Xbox\*\*/);
  const clear = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:platforms", values: ["none"], options });
  await route(clear);
  assert.equal(member.roles.cache.has(PANEL_ROLES.pc[0]), false);
  assert.ok(member.roles.cache.has(ROLE.member), "other roles untouched");
  const same = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:platforms", values: ["none"], options });
  await route(same);
  assert.match(textOf(answer(same)), /Nothing changed/);
});

test("select values that aren't options of that menu are ignored", async () => {
  const env = withPanelRoles(setup());
  const user = fakeUser("710000000000000004", "max", { now: env.clock.t });
  const member = fakeMember(env.guild, user);
  const i = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:regions", values: [ROLE.owner], options: [PANEL_ROLES.eu[0], "none"] });
  await createComponentRouter(env.rt)(i);
  assert.equal(env.guild.roleLog.length, 0);
});

test("a broken role in a menu is reported to staff while the others still change", async () => {
  const env = withPanelRoles(setup());
  env.guild.roles.cache.get(PANEL_ROLES.ps[0]).position = 500; // above the bot
  const user = fakeUser("710000000000000005", "lee", { now: env.clock.t });
  const member = fakeMember(env.guild, user, [PANEL_ROLES.xbox[0]]);
  const i = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:platforms", values: [PANEL_ROLES.ps[0]], options: [PANEL_ROLES.xbox[0], PANEL_ROLES.ps[0]] });
  await createComponentRouter(env.rt)(i);
  assert.equal(member.roles.cache.has(PANEL_ROLES.xbox[0]), false);
  assert.match(textOf(answer(i)), /Couldn't change: PlayStation/);
  assert.match(textOf(env.ch.log.sent[0].payload), /broken role/);
});

test("router: parses ids, ignores foreign components, answers old buttons and other servers", async () => {
  assert.deepEqual(parseCustomId("sgc:rr:t:123"), { kind: "toggle", roleId: "123" });
  assert.deepEqual(parseCustomId("sgc:v"), { kind: "verify", roleId: null });
  assert.equal(parseCustomId("ticket:open"), null);
  const env = setup();
  const route = createComponentRouter(env.rt);
  const user = fakeUser("710000000000000006", "ann", { now: env.clock.t });
  const member = fakeMember(env.guild, user);
  assert.equal(await route(fakeButton({ guild: env.guild, user, member, customId: "giveaway:enter" })), false, "GiveawayBot / Ticket Tool buttons are left alone");
  const old = fakeButton({ guild: env.guild, user, member, customId: "sgc:zzz" });
  await route(old);
  assert.match(textOf(answer(old)), /isn't used/);
  const other = fakeButton({ guild: env.guild, user, member, customId: "sgc:v" });
  other.guildId = "999999999999999999";
  await route(other);
  assert.match(textOf(answer(other)), /Wrong server/);
});

test("createDefaultRoles only creates the missing roles, ping roles mentionable", async () => {
  const env = withPanelRoles(setup());
  const created = await createDefaultRoles(env.guild);
  assert.ok(!created.includes("Xbox"));
  assert.ok(created.includes("QOTD Ping"));
  assert.equal(env.guild.created.find((o) => o.name === "QOTD Ping").mentionable, true);
  assert.equal(env.guild.created.find((o) => o.name === "Asia").mentionable, false);
  assert.deepEqual(env.guild.created.find((o) => o.name === "Asia").permissions, []);
  assert.deepEqual(await createDefaultRoles(env.guild), []);
  assert.ok(P.ManageRoles);
});

test("cleanEmoji accepts unicode and server emojis, rejects text", async () => {
  const { cleanEmoji } = await import("../src/community/roles.js");
  for (const ok of ["🎮", "🟩", "🇪🇺", "1️⃣", "👨‍👩‍👧", "<:skygen:123456789012345678>", "<a:spin:123456789012345678>"]) assert.equal(cleanEmoji(ok), ok, ok);
  for (const bad of ["abc", "1", ":smile:", "", null, "🎮abc", "<:x:12>"]) assert.equal(cleanEmoji(bad), null, String(bad));
  for (const r of DEFAULT_PANELS.flatMap((p) => p.roles)) assert.equal(cleanEmoji(r.emoji), r.emoji, `default ${r.name}`);
});
