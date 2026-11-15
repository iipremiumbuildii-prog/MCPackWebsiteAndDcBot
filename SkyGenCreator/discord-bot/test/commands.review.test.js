// Fixes from the review round: who may change the staff/admin roles, @everyone as a role id, the linked
// role's permissions, ban-sync griefing, the overall chat limit, short-lived console/kick commands, console
// records hidden from non-admins, parked/too-late wording, log titles and linked names in autocomplete.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as setupCmd from "../src/commands/setup.js";
import * as consoleCmd from "../src/commands/console.js";
import * as mckick from "../src/commands/mckick.js";
import * as mcban from "../src/commands/mcban.js";
import * as give from "../src/commands/give.js";
import * as connect from "../src/commands/connect.js";
import * as delivery from "../src/commands/delivery.js";
import { roleIdFor, isAdmin } from "../src/discord/permissions.js";
import { onGuildBan, onDiscordMessage, BAN_SYNC_MIN_LINK_AGE_MS, CHAT_GLOBAL_BURST } from "../src/discord/gateway.js";
import { onCmdResult, wireBridge } from "../src/discord/events.js";
import { SHORT_TTL_MS } from "../src/discord/deliver.js";
import {
  setup, fakeInteraction, fakeChannel, fakeRole, fakeGuild, user, textOf, link, tick,
  GUILD, CHAT_CH, LOG_CH, STAFF_ROLE, ADMIN_ROLE, LINKED_ROLE, OWNER_ID, PermissionFlagsBits,
} from "./commands.fakes.js";

const P = PermissionFlagsBits;
const MANAGER = { who: user("400000000000000010", "manager"), perms: [P.ManageGuild] };
const ADMINISTRATOR = { who: user("400000000000000011", "boss"), perms: [P.Administrator] };
const OWNER = { who: user(OWNER_ID, "owner"), perms: [P.ManageGuild] };
const MOD = { who: user("400000000000000009", "mod"), perms: [P.ManageGuild] };
const ALEX = user("400000000000000001", "alex");

async function run(mod, spec) {
  const i = fakeInteraction(spec);
  await mod.execute(i, spec.ctx);
  return { i, text: textOf(i.last()[1]) };
}

test("/setup staff-role and admin-role need Administrator or the server owner, not just Manage Server", async () => {
  const { ctx, store } = setup();
  for (const sub of ["staff-role", "admin-role"]) {
    const { text } = await run(setupCmd, { ctx, name: "setup", sub, opts: { role: fakeRole(ADMIN_ROLE) }, ...MANAGER });
    assert.match(text, /Administrator/, sub);
  }
  assert.equal(store.settings.get("discord.adminRoleId"), undefined, "a Manage Server member can't make their own role the admin role");
  assert.equal(store.settings.get("discord.staffRoleId"), undefined);

  await run(setupCmd, { ctx, name: "setup", sub: "admin-role", opts: { role: fakeRole(ADMIN_ROLE) }, ...ADMINISTRATOR });
  assert.equal(store.settings.get("discord.adminRoleId"), ADMIN_ROLE);
  await run(setupCmd, { ctx, name: "setup", sub: "staff-role", opts: { role: fakeRole(STAFF_ROLE) }, ...OWNER });
  assert.equal(store.settings.get("discord.staffRoleId"), STAFF_ROLE, "the server owner may");

  const { text } = await run(setupCmd, { ctx, name: "setup", sub: "log-channel", opts: { channel: fakeChannel(LOG_CH) }, ...MANAGER });
  assert.match(text, /Log channel set/, "the other /setup options still only need Manage Server");
});

test("a role id equal to the server id (@everyone) is never a staff or admin role", async () => {
  const config = { guildId: GUILD, clientId: "1", staffRoleId: GUILD, adminRoleId: GUILD, serverId: "main" };
  const { ctx, store, bridge } = setup({ config });
  assert.equal(roleIdFor(ctx, "admin"), null);
  assert.equal(roleIdFor(ctx, "staff"), null);
  store.settings.set("discord.adminRoleId", GUILD);
  assert.equal(roleIdFor(ctx, "admin"), null, "a stored @everyone id is ignored too");
  // discord.js keeps @everyone (id = guild id) in every member's role cache
  const i = fakeInteraction({ name: "console", opts: { command: "op me" }, who: ALEX, roles: [GUILD] });
  assert.equal(isAdmin(i, ctx), false);
  await consoleCmd.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Only admins/);
  assert.equal(bridge.sent.length, 0);
  const view = fakeInteraction({ name: "setup", sub: "view", ...MANAGER });
  await setupCmd.execute(view, ctx);
  assert.match(textOf(view.last()[1]), /server ID/i, "/setup view explains the ignored .env value");
});

test("/setup linked-role refuses the staff/admin role and roles with moderator permissions", async () => {
  const { ctx, store } = setup();
  store.settings.set("discord.staffRoleId", STAFF_ROLE);
  store.settings.set("discord.adminRoleId", ADMIN_ROLE);
  const bad = [
    fakeRole(STAFF_ROLE),
    fakeRole(ADMIN_ROLE),
    fakeRole("200000000000000031", { perms: [P.Administrator] }),
    fakeRole("200000000000000032", { perms: [P.ManageGuild] }),
    fakeRole("200000000000000033", { perms: [P.ManageRoles] }),
    fakeRole("200000000000000034", { perms: [P.BanMembers] }),
  ];
  for (const role of bad) {
    const { text } = await run(setupCmd, { ctx, name: "setup", sub: "linked-role", opts: { role }, ...MANAGER });
    assert.match(text, /Can't use that role/, role.id);
  }
  assert.equal(store.settings.get("discord.linkedRoleId"), undefined);
  await run(setupCmd, { ctx, name: "setup", sub: "linked-role", opts: { role: fakeRole(LINKED_ROLE) }, ...MANAGER });
  assert.equal(store.settings.get("discord.linkedRoleId"), LINKED_ROLE);
});

test("/setup staff-role and admin-role refuse the linked role", async () => {
  const { ctx, store } = setup();
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  for (const sub of ["staff-role", "admin-role"]) {
    const { text } = await run(setupCmd, { ctx, name: "setup", sub, opts: { role: fakeRole(LINKED_ROLE) }, ...ADMINISTRATOR });
    assert.match(text, /Can't use that role/);
    assert.match(text, /linked role/i);
  }
  assert.equal(store.settings.get("discord.staffRoleId"), undefined);
});

test("/setup linked-role: the role-order warning says to run it again; chat-channel says to restart once", async () => {
  const { ctx, guild } = setup({ guildOpts: { botHighest: 10 } });
  const high = await run(setupCmd, { ctx, name: "setup", sub: "linked-role", opts: { role: fakeRole(LINKED_ROLE, { position: 20 }) }, ...MANAGER, guild });
  assert.match(high.text, /run `?\/setup linked-role`? again/i);
  const chat = await run(setupCmd, { ctx, name: "setup", sub: "chat-channel", opts: { channel: fakeChannel(CHAT_CH) }, ...MANAGER });
  assert.match(chat.text, /Restart the bot once/);
  assert.match(chat.text, /Message Content Intent/);
});

test("/setup view lists the problems it can see (channel permissions, role order)", async () => {
  const linked = fakeRole(LINKED_ROLE, { position: 20 });
  const { ctx, store, guild } = setup({ guildOpts: { botHighest: 10, roles: [linked] } });
  const logCh = fakeChannel(LOG_CH, { missing: [P.EmbedLinks] });
  ctx.client.channels.cache.set(LOG_CH, logCh);
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  const view = await run(setupCmd, { ctx, name: "setup", sub: "view", ...MANAGER, guild });
  assert.match(view.text, /Problems: /);
  assert.match(view.text, /Embed Links/);
  assert.match(view.text, /above/);

  const fine = setup();
  const ok = await run(setupCmd, { ctx: fine.ctx, name: "setup", sub: "view", ...MANAGER, guild: fine.guild });
  assert.match(ok.text, /Problems: None found/);
});

test("ban sync never auto-bans a link younger than 24 hours; staff are asked instead", async () => {
  const { ctx, store, bridge, logCh } = setup();
  store.settings.set("discord.banSync", true);
  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "p1", name: "Victim", at: Date.now() - 60 * 60 * 1000 });
  const ban = { guild: { id: GUILD }, user: ALEX, reason: "throwaway" };
  assert.equal(await onGuildBan(ctx, ban), null);
  assert.equal(bridge.sent.length, 0);
  const text = textOf(logCh.sent.at(-1));
  assert.match(text, /not applied/i);
  assert.match(text, /\/mcban/);

  store.links.set({ discordId: ALEX.id, discordTag: "alex", playerId: "p1", name: "Victim", at: Date.now() - BAN_SYNC_MIN_LINK_AGE_MS - 1000 });
  const cmd = await onGuildBan(ctx, ban);
  assert.equal(cmd.type, "mod.ban");
  assert.ok(BAN_SYNC_MIN_LINK_AGE_MS >= 24 * 60 * 60 * 1000);
});

test("Discord chat -> game has an overall limit, not only a per-member cooldown", async () => {
  const { ctx, store, bridge } = setup();
  store.settings.set("discord.chatChannelId", CHAT_CH);
  const msg = (n) => ({
    channelId: CHAT_CH, guildId: GUILD, author: user(`4100000000000000${String(n).padStart(2, "0")}`, `raider${n}`),
    member: { displayName: `raider${n}` }, cleanContent: "spam", attachments: new Map(), stickers: new Map(),
  });
  for (let n = 0; n < CHAT_GLOBAL_BURST + 10; n++) await onDiscordMessage(ctx, msg(n));
  assert.equal(bridge.sent.length, CHAT_GLOBAL_BURST, "a raid of many accounts is capped");
  ctx.state.chatBucket.at -= 5000; // 5 s later the bucket has refilled a little
  assert.ok(await onDiscordMessage(ctx, msg(90)));
  assert.ok(CHAT_GLOBAL_BURST <= 20);
});

test("/console and /mckick commands expire after 10 minutes if the server never picks them up", async () => {
  const { ctx, bridge, store } = setup({ bridgeOpts: { connected: false } });
  const c = await run(consoleCmd, { ctx, name: "console", opts: { command: "time set day" }, ...ADMINISTRATOR });
  await run(mckick, { ctx, name: "mckick", opts: { mcname: "Steve" }, ...MOD });
  await run(give, { ctx, name: "give", sub: "money", opts: { amount: "5", mcname: "Steve" }, ...MOD });
  assert.equal(SHORT_TTL_MS, 10 * 60 * 1000);
  assert.deepEqual(bridge.sentOpts.map((o) => o.ttlMs), [SHORT_TTL_MS, SHORT_TTL_MS, undefined], "gives never expire");
  assert.ok(store.queue.get(bridge.sent[0].id).expiresAt > Date.now());
  assert.match(c.text, /10 minutes/, "the 'saved' reply says it is dropped if the server stays away");
});

test("/delivery hides console commands from staff who aren't admins", async () => {
  const { ctx, bridge } = setup();
  const con = bridge.send({ type: "console", command: "op mod", by: "@boss" });
  const gift = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 1 });

  const list = await run(delivery, { ctx, name: "delivery", sub: "list", opts: { status: "all" }, ...MOD });
  assert.ok(list.text.includes(gift.id.slice(0, 8)));
  assert.ok(!list.text.includes(con.id.slice(0, 8)), "not listed");
  const st = await run(delivery, { ctx, name: "delivery", sub: "status", opts: { id: con.id }, ...MOD });
  assert.match(st.text, /No delivery/);
  const cancel = await run(delivery, { ctx, name: "delivery", sub: "cancel", opts: { id: con.id }, ...MOD });
  assert.match(cancel.text, /No delivery/);
  assert.equal(ctx.store.queue.get(con.id).status, "pending", "staff can't cancel an admin's console command");
  const ac = fakeInteraction({ name: "delivery", sub: "status", ...MOD, focused: { name: "id", value: "" } });
  await delivery.autocomplete(ac, ctx);
  assert.deepEqual(ac.last()[1].map((c) => c.value), [gift.id]);

  const admin = await run(delivery, { ctx, name: "delivery", sub: "list", opts: { status: "all" }, ...ADMINISTRATOR });
  assert.ok(admin.text.includes(con.id.slice(0, 8)), "admins still see console commands");
});

test("/delivery cancel on a parked delivery points to the in-game Deliveries screen", async () => {
  const { ctx, store, bridge } = setup();
  const parked = bridge.send({ type: "give.money", target: { name: "Stevee" }, amount: 1 });
  store.queue.setStatus(parked.id, "queued", "Stevee is offline");
  const { text } = await run(delivery, { ctx, name: "delivery", sub: "cancel", opts: { id: parked.id }, ...MOD });
  assert.match(text, /Too late/);
  assert.match(text, /Admin > Server & Setup > Discord Link > Deliveries/);
});

test("the parked reply shows the game's own reason (banned, never joined) and how to cancel", async () => {
  const { ctx, bridge } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "queued", ok: true, detail: "Steve is banned - it waits until they are unbanned and join" };
  const { text } = await run(give, { ctx, name: "give", sub: "money", opts: { amount: "5", mcname: "Steve" }, ...MOD });
  assert.match(text, /Give money: parked/);
  assert.match(text, /Steve is banned/);
  assert.doesNotMatch(text, /The player is offline/);
  assert.match(text, /Discord Link > Deliveries/);
});

test("result log titles follow the action (ban, kick, console), gives stay 'Delivery'", async () => {
  const { ctx, bridge, logCh } = setup();
  const ban = bridge.send({ type: "mod.ban", target: { name: "Steve" }, seconds: 0, reason: "x" });
  const kick = bridge.send({ type: "mod.kick", target: { name: "Steve" }, reason: "x" });
  const con = bridge.send({ type: "console", command: "list" });
  const gift = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 1 });
  for (const c of [ban, kick, con, gift]) await onCmdResult(ctx, { cmdId: c.id, ok: true, status: "done", detail: "ok" });
  assert.deepEqual(logCh.sent.map((p) => p.embeds[0].data.title), ["Minecraft ban done", "Minecraft kick done", "Console done", "Delivery done"]);
});

test("mcname autocomplete suggests linked players too, not only online ones", async () => {
  const { ctx, store } = setup({ bridgeOpts: { online: ["Griefer"] } });
  link(store, ALEX.id, "Grace");
  link(store, "400000000000000002", "Bob");
  const ac = fakeInteraction({ name: "mcban", ...MOD, focused: { name: "mcname", value: "gr" } });
  await mcban.autocomplete(ac, ctx);
  const got = ac.last()[1];
  assert.deepEqual(got.map((c) => c.value), ["Griefer", "Grace", "gr"]);
  assert.match(got[0].name, /online/);
  assert.match(got[1].name, /linked/);
});

test("wording matches the real menus and what /console can return", async () => {
  const json = give.data.toJSON();
  const pkg = json.options.find((o) => o.name === "package");
  assert.match(pkg.description, /Admin > Server & Setup > Discord Link > Packages/);
  const { ctx, bridge } = setup({ bridgeOpts: { packages: { list: [], at: 0 } } });
  const ac = fakeInteraction({ name: "give", sub: "package", ...MOD, focused: { name: "package", value: "" } });
  await give.autocomplete(ac, ctx);
  assert.match(ac.last()[1][0].name, /Admin > Server & Setup > Discord Link > Packages/);
  assert.ok(ac.last()[1][0].name.length <= 100);
  await tick(5);
  assert.equal(bridge.sent.length, 1);

  const c = await run(connect, { ctx, name: "connect", who: ALEX });
  assert.match(c.text, /Money & Ranks/);

  const con = consoleCmd.data.toJSON();
  assert.doesNotMatch(`${con.description} ${con.options[0].description}`, /output/i);
  assert.match(con.options[0].description, /succeeded|worked/i);
  assert.ok(con.options[0].description.length <= 100 && con.description.length <= 100);
});

test("a Linked role edited later to carry moderator permissions is not handed out on link", async () => {
  const unsafe = fakeRole(LINKED_ROLE, { perms: [P.Administrator] });
  const { ctx, store, bridge, guild, logCh } = setup({ guildOpts: { roles: [unsafe] } });
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  wireBridge(ctx);
  bridge.emit("linked", { discordId: ALEX.id, playerId: "p1", name: "Steve" });
  await tick(10);
  assert.deepEqual(guild.roleLog, [], "Administrator is never given to whoever links");
  assert.match(textOf(logCh.sent.at(-1)), /Not given/);

  guild.roles.cache.set(LINKED_ROLE, fakeRole(LINKED_ROLE)); // fixed: plain role again
  bridge.emit("linked", { discordId: ALEX.id, playerId: "p1", name: "Steve" });
  await tick(10);
  assert.deepEqual(guild.roleLog, [["add", ALEX.id, LINKED_ROLE]]);
});

test("staff-role and admin-role changes are refused for a guild owner check that can't be read", async () => {
  // no ownerId on the guild and no Administrator: refused (fail closed)
  const { ctx, store } = setup();
  const guild = fakeGuild({ ownerId: undefined });
  const { text } = await run(setupCmd, { ctx, name: "setup", sub: "admin-role", opts: { role: fakeRole(ADMIN_ROLE) }, ...MANAGER, guild });
  assert.match(text, /Administrator/);
  assert.equal(store.settings.get("discord.adminRoleId"), undefined);
});
