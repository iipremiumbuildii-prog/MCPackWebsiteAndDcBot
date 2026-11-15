// Reaction-role panels in the live bot (community/rolesync.js + roles-setup.js): the new default panels, reuse of
// the server's existing ping roles, zero-permission role creation, posting/editing without duplicates, restarts,
// deleted messages and roles, role order problems, Manage Roles missing, /setup reaction-roles and the buttons.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ChannelType, Collection, Events } from "discord.js";
import { DEFAULT_PANELS, buildRolePanels, cleanEmoji, createDefaultRoles, findPanelRole, resolvePanels } from "../src/community/roles.js";
import { createRolePanels, rolePanelSettings, wireRolePanels } from "../src/community/rolesync.js";
import { setReactionRoles } from "../src/community/roles-setup.js";
import { KEYS, normalizeName, updateConfig } from "../src/community/config.js";
import * as setupCmd from "../src/commands/setup.js";
import { setup, fakeChannel, fakeCommand, fakeMessage, fakeRole, fakeUser, fakeMember, fakeButton, fakeSelect, textOf, answer, tick, ROLE, P } from "./community.fakes.js";

const N = DEFAULT_PANELS.length;
// The live server's own ping roles, which the panels must reuse instead of making near-duplicates.
const LIVE = [
  ["520000000000000001", "📣・Announcement Ping"],
  ["520000000000000002", "👀・Sneak Peaks Ping"],
  ["520000000000000003", "🆙・Realm Update Ping"],
  ["520000000000000004", "🆙・Discord Update Ping"],
  ["520000000000000005", "🤝・Partnership Ping"],
];
// Staff and rank roles from the live server: no panel role may ever match one of these by name.
const STAFF = ["👑・OWNER", "👑・CO-OWNER", "🔧・DEVELOPER", "💻・HEAD CODER", "💻・CODER", "🏗️・HEAD BUILDER", "🏗️・BUILDER", "🛠️・STAFF MEMBER",
  "🛠️・HEAD OF STAFF", "🛠️・SENIOR ADMINISTRATOR", "🛠️・ADMINISTRATOR", "🛠️・JUNIOR ADMINISTRATOR", "🛠️・SENIOR MODERATOR", "🛠️・MODERATOR",
  "🛠️・TRIAL MODERATOR", "💰・1ST LEVEL DONATOR", "💰・2ND LEVEL DONATOR", "💰・3RD LEVEL DONATOR", "⛏・VERIFIED", "Tickets Support", "Tickets Admin",
  "😎・S1 PLAYER", "🤖・CELESTIAL BOTS", "Member", "Staff", "Admin", "Mod", "Helper"];
const BUILDER = "520000000000000010";
const CARL = "235148962103951360";

/** messages.fetch like discord.js: { message, force } / an id -> one message; { limit } -> the newest messages. */
function freshFetch(ch) {
  ch.messages.fetch = async (arg) => {
    if (arg && typeof arg === "object" && "limit" in arg) return new Collection([...ch.messages.cache].reverse().slice(0, arg.limit));
    const m = ch.messages.cache.get(typeof arg === "string" ? arg : arg?.message);
    if (!m) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
    return m;
  };
  return ch;
}

/** The premium guild plus the live ping roles, the staff BUILDER role, a Carl-bot post and a log recorder. */
function liveEnv({ above = false, guildOpts = {} } = {}) {
  const env = setup({ guildOpts });
  for (const [id, name] of LIVE) env.guild.roles.cache.set(id, fakeRole(id, name, { position: above ? 150 : 5 }));
  env.guild.roles.cache.set(BUILDER, fakeRole(BUILDER, "🏗️・BUILDER", { position: 9 }));
  for (const ch of env.guild.channels.cache.values()) freshFetch(ch);
  env.logs = { info: [], warn: [], error: [] };
  env.rt.log = { debug() {}, info: (m) => env.logs.info.push(m), warn: (m) => env.logs.warn.push(m), error: (m) => env.logs.error.push(m) };
  // Carl-bot's own reaction-role post, with the same title as ours: never edited, adopted or deleted
  env.carl = fakeMessage(env.ch.roles, { embeds: [{ title: "🔔 Notification Pings" }] }, { author: { id: CARL, bot: true } });
  env.ch.roles.messages.cache.set(env.carl.id, env.carl);
  return env;
}

const refsOf = (env) => env.store.settings.get(KEYS.posted, {})?.roles ?? {};
const msgOf = (env, panelId, ch = env.ch.roles) => ch.messages.cache.get(refsOf(env)[panelId]?.messageId);
const idsOn = (m) => m.payload.components.flatMap((r) => r.toJSON().components.flatMap((c) => (c.options ? c.options.map((o) => o.value) : [c.custom_id])));
const roleNamed = (env, name) => findPanelRole([...env.guild.roles.cache.values()], { name }, env.guild);
const runSetup = (env, opts) => {
  const user = fakeUser("760000000000000001", "jordan");
  const member = env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  return setReactionRoles(fakeCommand({ guild: env.guild, user, member, name: "setup", sub: "reaction-roles", opts, perms: [P.ManageGuild] }), env.ctx, env.guild.members.me);
};
const say = (res) => textOf({ embeds: [res.embed] });

test("default panels: more panels and roles, inside Discord's limits, never named like a staff or rank role", () => {
  assert.deepEqual(DEFAULT_PANELS.map((p) => p.id), ["pings", "platforms", "regions", "playstyle", "colours"], "the old panel ids are kept");
  assert.ok(DEFAULT_PANELS[0].roles.length >= 12, "more pings");
  const staff = new Set(STAFF.map(normalizeName));
  const seen = new Map();
  for (const p of DEFAULT_PANELS) {
    assert.ok(p.roles.length <= 24, `${p.id} fits a menu with "Remove my choice"`);
    for (const r of p.roles) {
      assert.equal(cleanEmoji(r.emoji), r.emoji, `${r.name} emoji`);
      for (const n of [r.name, ...(r.aliases ?? [])]) {
        const k = normalizeName(n);
        assert.ok(!staff.has(k), `${n} would match a staff/rank role`);
        assert.ok(!seen.has(k), `${n} is used by two roles`);
        seen.set(k, r.name);
      }
    }
  }
  let n = 0n;
  const withIds = DEFAULT_PANELS.map((p) => ({ ...p, roles: p.roles.map((r) => ({ ...r, roleId: String(580000000000000000n + n++) })) }));
  const payloads = buildRolePanels(withIds);
  assert.deepEqual(payloads.map((p) => p.panelId), DEFAULT_PANELS.map((p) => p.id));
  for (const p of payloads) {
    const rows = p.components.map((r) => r.toJSON());
    assert.ok(rows.length <= 5);
    for (const row of rows) {
      assert.ok(row.components.length <= 5);
      for (const c of row.components) {
        assert.ok(c.custom_id.length <= 100);
        if (c.options) assert.ok(c.options.length <= 25);
      }
    }
  }
  const menu = (id) => payloads.find((p) => p.panelId === id).components[0].toJSON().components[0];
  // "pick any" is buttons: a shared multi-select can't show what a member has, so one more pick would remove the rest
  const style = payloads.find((p) => p.panelId === "playstyle").components.flatMap((r) => r.toJSON().components);
  assert.equal(style.length, 6);
  assert.ok(style.every((c) => c.type === 2 && c.custom_id.startsWith("sgc:rr:t:")), "playstyle: one button per role");
  assert.ok(!DEFAULT_PANELS.some((p) => p.mode === "multi"), "no default panel is a multi-select");
  assert.equal(menu("colours").max_values, 1, "one name colour at a time");
  assert.equal(menu("colours").options.at(-1).value, "none");
  assert.ok(DEFAULT_PANELS.find((p) => p.id === "colours").roles.every((r) => Number.isInteger(r.color) && r.color > 0));
});

test("the server's own ping roles are reused by name or alias; the rest are made with no permissions", async () => {
  const env = liveEnv();
  const pings = resolvePanels(DEFAULT_PANELS, env.guild).panels.find((p) => p.id === "pings");
  assert.deepEqual(pings.roles.map((r) => r.roleId).sort(), LIVE.map(([id]) => id).sort());
  assert.equal(roleNamed(env, "Island Builder"), null, "the staff 🏗️・BUILDER role is never picked up");
  const total = DEFAULT_PANELS.reduce((s, p) => s + p.roles.length, 0);
  const created = await createDefaultRoles(env.guild, DEFAULT_PANELS, { styled: true });
  assert.equal(created.length, total - LIVE.length, "no near-duplicates of the 5 live ping roles");
  for (const o of env.guild.created) {
    assert.deepEqual(o.permissions, [], `${o.name} has no permissions`);
    assert.equal(o.hoist, false);
    assert.ok(!LIVE.some(([, name]) => normalizeName(name) === normalizeName(o.name)), o.name);
  }
  const made = (name) => env.guild.created.find((o) => o.name === name);
  assert.equal(made("🎉・Giveaway Ping").mentionable, true, "server style name; ping roles mentionable");
  assert.equal(made("🔴・Redstone Red").colors.primaryColor, 0xff5555);
  assert.equal(made("🔴・Redstone Red").mentionable, false);
  assert.deepEqual(await createDefaultRoles(env.guild, DEFAULT_PANELS, { styled: true }), [], "styled names count as the same role next time");
});

test("sync posts each panel once in #reaction-roles; a restart edits nothing and posts nothing", async () => {
  const env = liveEnv();
  const first = await createRolePanels(env.ctx).sync();
  assert.equal(first.ok, true);
  assert.equal(first.channel.id, env.ch.roles.id, "found 📍・reaction-roles by name");
  assert.equal(first.posted, N);
  assert.equal(env.ch.roles.sent.length, N);
  assert.deepEqual(Object.keys(refsOf(env)).sort(), DEFAULT_PANELS.map((p) => p.id).sort());
  assert.ok(idsOn(msgOf(env, "pings")).includes(`sgc:rr:t:${LIVE[0][0]}`), "the live Announcement Ping is on the panel");
  assert.equal(Object.keys(rolePanelSettings(env.store).made).length, first.created.length, "made roles are remembered");
  assert.deepEqual(Object.values(rolePanelSettings(env.store).seen).sort(), LIVE.map(([id]) => id).sort(), "the reused live roles are remembered too");
  assert.match(env.logs.info.join("\n"), /created \d+ reaction role\(s\) with no permissions/);
  assert.ok(env.guild.created.length > 0);
  for (const o of env.guild.created) {
    assert.deepEqual(o.permissions, [], `${o.name}: no permissions`);
    assert.equal(o.mentionable, false, `${o.name}: members can't mass-ping a role the live bot made`);
  }
  const roles = env.guild.created.length;
  const again = await createRolePanels(env.ctx).sync(); // a new process, same store
  assert.deepEqual([again.posted, again.edited, again.unchanged], [0, 0, N]);
  assert.equal(env.ch.roles.sent.length, N);
  assert.equal(env.guild.created.length, roles, "no role made twice");
  assert.equal(env.carl.edits.length, 0, "Carl-bot's post is left alone");
});

test("a deleted panel is posted again; lost ids are found again instead of doubling", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  await panels.sync();
  await msgOf(env, "pings").delete();
  const res = await panels.sync();
  assert.deepEqual([res.posted, res.unchanged], [1, N - 1]);
  assert.equal(env.ch.roles.sent.length, N + 1);
  env.store.settings.set(KEYS.posted, {}); // a wiped data folder
  const lost = await createRolePanels(env.ctx).sync();
  assert.deepEqual([lost.posted, lost.edited], [0, N], "its own messages are reused");
  assert.equal(env.ch.roles.sent.length, N + 1);
  assert.equal(env.carl.edits.length + Number(env.carl.deleted), 0, "the Carl-bot post with the same title is not taken");
});

test("a panel message the bot can't read is never posted a second time", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  await panels.sync();
  env.ch.roles.messages.fetch = async () => {
    throw Object.assign(new Error("Missing Access"), { code: 50001 });
  };
  const res = await panels.sync();
  assert.deepEqual([res.failed, res.posted], [N, 0]);
  assert.equal(env.ch.roles.sent.length, N);
  assert.equal(env.logs.warn.filter((w) => /Read Message History/.test(w)).length, 1, "one clear line");
  await panels.sync();
  assert.equal(env.logs.warn.filter((w) => /Read Message History/.test(w)).length, 1, "not repeated");
});

test("roles above the bot are left off with one clear log line and come back once the order is fixed", async () => {
  const env = liveEnv({ above: true });
  const panels = createRolePanels(env.ctx);
  const res = await panels.sync();
  assert.equal(res.blocked.length, LIVE.length);
  assert.equal(res.panels.find((p) => p.id === "pings").roles, DEFAULT_PANELS[0].roles.length - LIVE.length);
  assert.ok(!idsOn(msgOf(env, "pings")).includes(`sgc:rr:t:${LIVE[0][0]}`));
  await panels.sync();
  const lines = env.logs.warn.filter((w) => /left off the role panels/.test(w));
  assert.equal(lines.length, 1, "said once");
  assert.match(lines[0], /drag the bot's role .*above @📣・Announcement Ping/);
  for (const [id] of LIVE) env.guild.roles.cache.get(id).position = 5;
  const fixed = await panels.sync();
  assert.deepEqual([fixed.blocked.length, fixed.edited], [0, 1]);
  assert.ok(idsOn(msgOf(env, "pings")).includes(`sgc:rr:t:${LIVE[0][0]}`));
});

test("without Manage Roles nothing is made or posted, and the log names the permission once", async () => {
  const env = liveEnv({ guildOpts: { botPerms: [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory] } });
  const panels = createRolePanels(env.ctx);
  const res = await panels.sync();
  await panels.sync();
  assert.equal(res.rolesProblem, "manage_roles");
  assert.equal(env.guild.created.length, 0);
  assert.equal(env.ch.roles.sent.length, 0, "no panel whose buttons can't work");
  assert.equal(env.logs.warn.filter((w) => /needs the Manage Roles permission to create/.test(w)).length, 1);
  const shown = await runSetup(env, {});
  assert.match(say(shown), /Manage Roles/);
});

test("a deleted role the bot made isn't made again (show the panel to bring it back); a renamed one is kept", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  env.ctx.rolePanels = panels;
  await panels.sync();
  const made = rolePanelSettings(env.store).made;
  const red = env.guild.roles.cache.get(made[normalizeName("Redstone Red")]);
  red.name = "Red Name"; // staff renamed it
  env.guild.roles.cache.delete(made[normalizeName("Cherry Pink")]); // staff deleted it
  const count = env.guild.created.length;
  const res = await panels.sync();
  assert.equal(env.guild.created.length, count, "nothing re-made");
  assert.deepEqual(res.gone, ["Cherry Pink"]);
  assert.ok(idsOn(msgOf(env, "colours")).includes(red.id), "the renamed role stays on the panel");
  const back = await runSetup(env, { panel: "colours", show: true });
  assert.equal(env.guild.created.length, count + 1);
  assert.equal(env.guild.created.at(-1).name, "🌸・Cherry Pink");
  assert.match(say(back), /New roles \(1/);
});

test("/setup reaction-roles: hide removes only the bot's panel, a new channel moves them, enabled:false stops", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  env.ctx.rolePanels = panels;
  await panels.sync();
  const colours = msgOf(env, "colours");
  const hidden = await runSetup(env, { panel: "colours", show: false });
  assert.ok(colours.deleted);
  assert.ok(!env.carl.deleted);
  assert.deepEqual(rolePanelSettings(env.store).hidden, ["colours"]);
  assert.match(say(hidden), /Name Colour - hidden/);
  assert.equal(refsOf(env).colours, undefined);
  const half = await runSetup(env, { panel: "colours" });
  assert.match(say(half), /panel and show/);
  const bad = fakeChannel(env.guild, "600000000000099999", "locked", ChannelType.GuildText, { perms: [P.ViewChannel] });
  assert.match(say(await runSetup(env, { channel: bad })), /Send Messages, Embed Links, Read Message History/);
  const moved = await runSetup(env, { channel: env.ch.general });
  assert.match(say(moved), new RegExp(`<#${env.ch.general.id}>`));
  assert.equal(env.ch.general.sent.length, N - 1);
  assert.ok(env.ch.roles.sent.every((m) => m.deleted), "the old copies are gone");
  assert.ok(!env.carl.deleted);
  await runSetup(env, { enabled: false });
  assert.equal(rolePanelSettings(env.store).channelId, false);
  assert.equal((await panels.sync()).reason, "off");
  assert.equal(env.ch.general.sent.length, N - 1);
  await runSetup(env, { enabled: true });
  assert.equal(rolePanelSettings(env.store).channelId, null, "on again: #reaction-roles by name");
});

test("staff-built /community panels win over the default with the same id", async () => {
  const env = liveEnv();
  await updateConfig(env.store, "panels", [{ id: "pings", mode: "toggle", title: "📣 News", roles: [{ roleId: LIVE[0][0], label: "News" }] }]);
  const res = await createRolePanels(env.ctx).sync();
  assert.equal(res.panels.find((p) => p.id === "pings").roles, 1);
  assert.ok(!env.guild.created.some((o) => /Giveaway Ping/.test(o.name)), "their panel's roles aren't re-made");
  assert.equal(res.panels.length, N);
});

test("live wiring: role buttons and menus work, forged and foreign ids don't, detach unwires", async () => {
  const env = liveEnv();
  const before = env.client.listenerCount(Events.InteractionCreate);
  const detach = wireRolePanels(env.client, env.ctx, { firstMs: 60_000, everyMs: 3_600_000 });
  await env.ctx.rolePanels.sync();
  const user = fakeUser("710000000000000077", "sam", { now: env.clock.t });
  const member = fakeMember(env.guild, user, [ROLE.member]);
  const pings = msgOf(env, "pings");
  const giveaway = roleNamed(env, "Giveaway Ping");
  const click = fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${giveaway.id}`, message: pings });
  env.client.emit(Events.InteractionCreate, click);
  await tick(20);
  assert.ok(member.roles.cache.has(giveaway.id));
  assert.match(textOf(answer(click)), /Role added/);
  env.clock.t += 5000;
  const forged = fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${BUILDER}`, message: pings });
  assert.equal(await env.ctx.rolePanels.onInteraction(forged), true);
  assert.match(textOf(answer(forged)), /isn't on this panel/);
  assert.ok(!member.roles.cache.has(BUILDER), "the staff BUILDER role can't be grabbed with a made-up button");
  const [red, blue] = [roleNamed(env, "Redstone Red").id, roleNamed(env, "Lapis Blue").id];
  for (const pick of [red, blue]) {
    const i = fakeSelect({ guild: env.guild, user, member, customId: "sgc:rr:s:colours", values: [pick], options: [red, blue, "none"] });
    assert.equal(await env.ctx.rolePanels.onInteraction(i), true);
  }
  assert.deepEqual([member.roles.cache.has(red), member.roles.cache.has(blue)], [false, true], "one name colour at a time");
  const foreign = fakeButton({ guild: env.guild, user, member, customId: "giveaway:enter" });
  assert.equal(await env.ctx.rolePanels.onInteraction(foreign), false);
  assert.equal(foreign.calls.length, 0, "other bots' buttons get no answer from us");
  detach();
  assert.equal(env.client.listenerCount(Events.InteractionCreate), before);
  assert.equal(env.ctx.rolePanels, null);
  assert.equal(typeof wireRolePanels(null, env.ctx), "function");
});

test("/setup has the reaction-roles subcommand and stays inside Discord's command size", () => {
  const json = setupCmd.data.toJSON();
  const sub = json.options.find((o) => o.name === "reaction-roles");
  assert.deepEqual(sub.options.map((o) => o.name), ["channel", "panel", "show", "enabled"]);
  assert.deepEqual(sub.options[1].choices.map((c) => c.value), DEFAULT_PANELS.map((p) => p.id));
  assert.ok(sub.description.length <= 100);
  assert.ok(json.options.length <= 25);
  assert.ok(JSON.stringify(json).length < 8000);
});

test("a server role the panels found by name is not made again after staff delete or rename it", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  env.ctx.rolePanels = panels;
  await panels.sync();
  const count = env.guild.created.length;
  env.guild.roles.cache.delete(LIVE[1][0]); // staff deleted 👀・Sneak Peaks Ping
  env.guild.roles.cache.get(LIVE[4][0]).name = "🤝・Partner News"; // and renamed 🤝・Partnership Ping to something else
  const res = await panels.sync();
  assert.equal(env.guild.created.length, count, "no replacement is made behind staff's back");
  assert.deepEqual([...res.gone].sort(), ["Partnership Ping", "Sneak Peaks Ping"]);
  assert.ok(!idsOn(msgOf(env, "pings")).includes(`sgc:rr:t:${LIVE[4][0]}`), "the renamed role left the panel");
  await panels.sync();
  assert.equal(env.logs.info.filter((l) => /deleted or renamed on the server/.test(l)).length, 1, "said once");
  const back = await runSetup(env, { panel: "pings", show: true });
  assert.deepEqual(env.guild.created.slice(count).map((o) => o.name).sort(), ["👀・Sneak Peaks Ping", "🤝・Partnership Ping"]);
  assert.match(say(back), /New roles \(2/);
});

test("coloured roles above the name colours are named once in the log and in /setup reaction-roles", async () => {
  const env = liveEnv();
  const VERIFIED = "520000000000000020";
  const MOD = "520000000000000021";
  env.guild.roles.cache.set(VERIFIED, Object.assign(fakeRole(VERIFIED, "⛏・VERIFIED", { position: 30 }), { colors: { primaryColor: 0x55ff55 } }));
  env.guild.roles.cache.set(MOD, Object.assign(fakeRole(MOD, "🛠️・MODERATOR", { position: 40, perms: [P.KickMembers] }), { colors: { primaryColor: 0xff0000 } }));
  const panels = createRolePanels(env.ctx);
  env.ctx.rolePanels = panels;
  const res = await panels.sync();
  assert.deepEqual(res.colourBlockers.map((r) => r.id), [VERIFIED], "staff showing their staff colour is expected");
  await panels.sync();
  assert.equal(env.logs.info.filter((l) => /win over the 🎨 name colours/.test(l)).length, 1, "said once");
  assert.match(say(await runSetup(env, {})), new RegExp(`Name colours: .*<@&${VERIFIED}>`));
  env.guild.roles.cache.get(VERIFIED).colors.primaryColor = 0; // the owner took VERIFIED's colour away
  assert.deepEqual((await panels.sync()).colourBlockers, []);
});

test("playstyle buttons add one more role without taking the others away", async () => {
  const env = liveEnv();
  const panels = createRolePanels(env.ctx);
  await panels.sync();
  const user = fakeUser("710000000000000078", "alex", { now: env.clock.t });
  const member = fakeMember(env.guild, user, [ROLE.member]);
  const [grinder, trader] = [roleNamed(env, "Grinder").id, roleNamed(env, "Trader").id];
  for (const id of [grinder, trader]) {
    const click = fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${id}`, message: msgOf(env, "playstyle") });
    assert.equal(await panels.onInteraction(click), true);
    assert.match(textOf(answer(click)), /Role added/);
    env.clock.t += 2000;
  }
  assert.ok(member.roles.cache.has(grinder) && member.roles.cache.has(trader), "both playstyles kept");
});

test("a role creation that fails half way keeps the roles already made, says why once and makes none twice", async () => {
  const env = liveEnv();
  const create = env.guild.roles.create;
  let calls = 0;
  env.guild.roles.create = async (o) => {
    if (++calls > 3) throw Object.assign(new Error("Maximum number of server roles reached (250)"), { code: 30005 });
    return create(o);
  };
  const panels = createRolePanels(env.ctx);
  const res = await panels.sync();
  assert.equal(res.created.length, 3, "the 3 made before the failure are reported");
  assert.match(res.rolesProblem, /Maximum number/);
  assert.equal(Object.keys(rolePanelSettings(env.store).made).length, 3, "saved as they were made");
  assert.ok(env.ch.roles.sent.length > 0, "panels with the roles that exist still go up");
  await panels.sync();
  assert.equal(env.logs.warn.filter((w) => /couldn't create a reaction role/.test(w)).length, 1, "said once");
  assert.equal(env.guild.created.length, 3, "no role made twice");
});
