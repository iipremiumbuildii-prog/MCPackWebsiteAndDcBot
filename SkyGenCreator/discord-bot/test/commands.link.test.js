// /connect, the "linked" event, /unlink and /whois.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as connect from "../src/commands/connect.js";
import * as unlink from "../src/commands/unlink.js";
import * as whois from "../src/commands/whois.js";
import { wireBridge } from "../src/discord/events.js";
import { setup, fakeInteraction, user, textOf, isEphemeral, link, tick, LINKED_ROLE, STAFF_ROLE, PermissionFlagsBits } from "./commands.fakes.js";

const ALEX = user("400000000000000001", "alex");
const BOB = user("400000000000000002", "bob");

test("/connect gives a private one-time code with instructions and passes the Discord tag", async () => {
  const { ctx, store } = setup();
  const i = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(i, ctx);
  const [kind, payload] = i.last();
  assert.equal(kind, "reply");
  assert.ok(isEphemeral(payload));
  const code = store.codes.active(ALEX.id).code;
  assert.equal(store.codes.active(ALEX.id).tag, "alex");
  const text = textOf(payload);
  assert.ok(text.includes(code), "shows the code");
  assert.ok(text.includes(`/link ${code}`), "tells them what to type");
  assert.match(text, /<t:\d+:R>/, "shows the expiry");
  assert.ok(ctx.state.pendingConnect.has(ALEX.id));
});

test("/connect warns when the server is offline but still gives the code", async () => {
  const { ctx } = setup({ bridgeOpts: { connected: false } });
  const i = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /isn't connected/);
});

test("/connect when rate limited re-shows the active code, or says how long to wait", async () => {
  const { ctx, store } = setup();
  await connect.execute(fakeInteraction({ name: "connect", who: ALEX }), ctx);
  const first = store.codes.active(ALEX.id).code;
  store.codes.rate = true;
  const again = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(again, ctx);
  assert.ok(textOf(again.last()[1]).includes(first));
  assert.match(textOf(again.last()[1]), /same as before/);
  const fresh = fakeInteraction({ name: "connect", who: BOB });
  await connect.execute(fresh, ctx);
  assert.match(textOf(fresh.last()[1]), /Try \*\*\/connect\*\* again in 12 seconds/);
});

test("/connect when already linked says so and makes no code", async () => {
  const { ctx, store } = setup();
  link(store, ALEX.id, "Steve");
  const i = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /already|linked to \*\*Steve\*\*/i);
  assert.equal(store.codes.active(ALEX.id), undefined);
});

test("linked event: edits the /connect reply, gives the linked role and logs", async () => {
  const { ctx, store, bridge, guild, logCh } = setup();
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  wireBridge(ctx);
  const i = fakeInteraction({ name: "connect", who: ALEX });
  await connect.execute(i, ctx);
  bridge.emit("linked", { discordId: ALEX.id, discordTag: "alex", playerId: "p1", name: "Steve_1", at: Date.now() });
  await tick(10);
  const [kind, payload] = i.last();
  assert.equal(kind, "edit");
  assert.match(textOf(payload), /Linked!/);
  assert.match(textOf(payload), /Steve\\_1/);
  assert.deepEqual(guild.roleLog, [["add", ALEX.id, LINKED_ROLE]]);
  assert.match(textOf(logCh.sent.at(-1)), /Account linked/);
  assert.equal(ctx.state.pendingConnect.has(ALEX.id), false);
});

test("linked event for a member who left: no crash, still logged", async () => {
  const { ctx, store, bridge, logCh } = setup({ guildOpts: { absent: [BOB.id] } });
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  wireBridge(ctx);
  bridge.emit("linked", { discordId: BOB.id, playerId: "p2", name: "Bob" });
  await tick(10);
  assert.match(textOf(logCh.sent.at(-1)), /Account linked/);
});

test("/unlink: removes the link, tells the game, removes the role, logs", async () => {
  const { ctx, store, bridge, guild, logCh } = setup();
  store.settings.set("discord.linkedRoleId", LINKED_ROLE);
  link(store, ALEX.id, "Steve", "p1");
  (await guild.members.fetch(ALEX.id)).roles.cache.add(LINKED_ROLE);
  const i = fakeInteraction({ name: "unlink", who: ALEX, guild });
  await unlink.execute(i, ctx);
  assert.equal(store.links.byDiscord(ALEX.id), undefined);
  assert.deepEqual(bridge.sent.map((c) => [c.type, c.playerId, c.by]), [["unlink", "p1", "@alex"]]);
  assert.deepEqual(guild.roleLog, [["remove", ALEX.id, LINKED_ROLE]]);
  assert.match(textOf(i.last()[1]), /no longer linked/);
  await tick(5);
  assert.match(textOf(logCh.sent.at(-1)), /Account unlinked/);
});

test("/unlink someone else: staff only", async () => {
  const { ctx, store } = setup();
  link(store, BOB.id, "Bob");
  const denied = fakeInteraction({ name: "unlink", who: ALEX, opts: { member: BOB } });
  await unlink.execute(denied, ctx);
  assert.match(textOf(denied.last()[1]), /Only staff/);
  assert.ok(store.links.byDiscord(BOB.id));
  const staff = fakeInteraction({ name: "unlink", who: ALEX, opts: { member: BOB }, roles: [STAFF_ROLE] });
  store.settings.set("discord.staffRoleId", STAFF_ROLE);
  await unlink.execute(staff, ctx);
  assert.equal(store.links.byDiscord(BOB.id), undefined);
});

test("/unlink when not linked", async () => {
  const { ctx } = setup();
  const i = fakeInteraction({ name: "unlink", who: ALEX });
  await unlink.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /don't have a linked/);
});

test("/whois: self, others only for staff, by Minecraft name", async () => {
  const { ctx, store, bridge } = setup({ bridgeOpts: { online: ["Steve"] } });
  link(store, ALEX.id, "Steve", "p1");
  link(store, BOB.id, "Bobby", "p2");

  const self = fakeInteraction({ name: "whois", who: ALEX });
  await whois.execute(self, ctx);
  const selfText = textOf(self.last()[1]);
  assert.match(selfText, /Steve/);
  assert.match(selfText, /In game now: Yes/);
  assert.doesNotMatch(selfText, /Player id/, "members don't see ids");

  const nosy = fakeInteraction({ name: "whois", who: ALEX, opts: { member: BOB } });
  await whois.execute(nosy, ctx);
  assert.match(textOf(nosy.last()[1]), /Only staff/);

  const mod = fakeInteraction({ name: "whois", who: ALEX, opts: { mcname: "bobby" }, perms: [PermissionFlagsBits.ManageGuild] });
  await whois.execute(mod, ctx);
  const modText = textOf(mod.last()[1]);
  assert.match(modText, new RegExp(`<@${BOB.id}>`));
  assert.match(modText, /Player id: `p2`/);
  assert.match(modText, /In game now: No/);

  const none = fakeInteraction({ name: "whois", who: ALEX, opts: { mcname: "Nobody" }, perms: [PermissionFlagsBits.ManageGuild] });
  await whois.execute(none, ctx);
  assert.match(textOf(none.last()[1]), /isn't linked/);
  assert.equal(bridge.sent.length, 0);
});

test("/whois autocomplete lists online players for staff only", async () => {
  const { ctx } = setup({ bridgeOpts: { online: ["Steve", "Alex", "Sam"] } });
  const staff = fakeInteraction({ name: "whois", perms: [PermissionFlagsBits.ManageGuild], focused: { name: "mcname", value: "s" } });
  await whois.autocomplete(staff, ctx);
  // online matches first (sorted), then the typed text so offline players can still be picked
  assert.deepEqual(staff.last()[1].map((c) => c.value), ["Sam", "Steve", "s"]);
  const member = fakeInteraction({ name: "whois", focused: { name: "mcname", value: "s" } });
  await whois.autocomplete(member, ctx);
  assert.deepEqual(member.last()[1], []);
});
