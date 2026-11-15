// /mcban, /mcunban, /mckick, /console (RCON), /delivery status|list|cancel.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as mcban from "../src/commands/mcban.js";
import * as mcunban from "../src/commands/mcunban.js";
import * as mckick from "../src/commands/mckick.js";
import * as consoleCmd from "../src/commands/console.js";
import * as delivery from "../src/commands/delivery.js";
import { wireBridge } from "../src/discord/events.js";
import { setup, fakeInteraction, user, textOf, link, tick, ADMIN_ROLE, STAFF_ROLE, PermissionFlagsBits } from "./commands.fakes.js";

const MOD = user("400000000000000009", "mod");
const ALEX = user("400000000000000001", "alex");
const STAFF = { who: MOD, perms: [PermissionFlagsBits.ManageGuild] };

test("/mcban: duration + reason, linked member target, logged", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  link(store, ALEX.id, "Steve", "p1");
  bridge.autoAnswer = { status: "done", ok: true, detail: "Steve banned for 7 days" };
  const i = fakeInteraction({ name: "mcban", opts: { member: ALEX, duration: "7d", reason: "griefing\nspawn" }, ...STAFF });
  await mcban.execute(i, ctx);
  assert.deepEqual(bridge.sent.map((c) => [c.type, c.target, c.seconds, c.reason]), [["mod.ban", { playerId: "p1", name: "Steve" }, 604800, "griefing spawn"]]);
  assert.match(textOf(i.last()[1]), /Minecraft ban: done/);
  await tick(5);
  const logs = logCh.sent.map(textOf).join("\n");
  assert.match(logs, /Length: 1 week/);
  assert.match(logs, /Reason: griefing spawn/);
});

test("/mcban defaults to permanent with a default reason; bad durations refused", async () => {
  const { ctx, bridge } = setup();
  await mcban.execute(fakeInteraction({ name: "mcban", opts: { mcname: "Griefer" }, ...STAFF }), ctx);
  assert.equal(bridge.sent[0].seconds, 0);
  assert.equal(bridge.sent[0].reason, "No reason given");
  const bad = fakeInteraction({ name: "mcban", opts: { mcname: "Griefer", duration: "soon" }, ...STAFF });
  await mcban.execute(bad, ctx);
  assert.match(textOf(bad.last()[1]), /Bad duration/);
  assert.equal(bridge.sent.length, 1);
});

test("/mcban, /mcunban, /mckick are staff only", async () => {
  const { ctx, bridge } = setup();
  for (const [mod, name] of [[mcban, "mcban"], [mcunban, "mcunban"], [mckick, "mckick"]]) {
    const i = fakeInteraction({ name, opts: { mcname: "Steve" }, who: ALEX });
    await mod.execute(i, ctx);
    assert.match(textOf(i.last()[1]), /Only staff/, name);
  }
  assert.equal(bridge.sent.length, 0);
});

test("/mcunban and /mckick send the right commands", async () => {
  const { ctx, bridge } = setup();
  await mcunban.execute(fakeInteraction({ name: "mcunban", opts: { mcname: "Steve" }, ...STAFF }), ctx);
  await mckick.execute(fakeInteraction({ name: "mckick", opts: { mcname: "Steve", reason: "afk" }, ...STAFF }), ctx);
  assert.deepEqual(bridge.sent.map((c) => [c.type, c.target.name, c.reason]), [["mod.unban", "Steve", undefined], ["mod.kick", "Steve", "afk"]]);
});

test("/mcban autocomplete: online names for staff", async () => {
  const { ctx } = setup({ bridgeOpts: { online: ["Griefer", "Builder"] } });
  const ac = fakeInteraction({ name: "mcban", ...STAFF, focused: { name: "mcname", value: "gr" } });
  await mcban.autocomplete(ac, ctx);
  assert.deepEqual(ac.last()[1].map((c) => c.value), ["Griefer", "gr"]);
});

test("/console: admin role or Administrator only; staff are refused", async () => {
  const { ctx, store, bridge } = setup();
  const staff = fakeInteraction({ name: "console", opts: { command: "op me" }, who: ALEX, perms: [PermissionFlagsBits.ManageGuild], roles: [STAFF_ROLE] });
  await consoleCmd.execute(staff, ctx);
  assert.match(textOf(staff.last()[1]), /Only admins/);
  assert.equal(bridge.sent.length, 0);

  store.settings.set("discord.adminRoleId", ADMIN_ROLE);
  const admin = fakeInteraction({ name: "console", opts: { command: "/time set day" }, who: ALEX, roles: [ADMIN_ROLE] });
  await consoleCmd.execute(admin, ctx);
  assert.deepEqual(bridge.sent.map((c) => [c.type, c.command]), [["console", "time set day"]]);

  const owner = fakeInteraction({ name: "console", opts: { command: "list" }, who: ALEX, perms: [PermissionFlagsBits.Administrator] });
  await consoleCmd.execute(owner, ctx);
  assert.equal(bridge.sent.length, 2);
});

test("/console shows the server's output in a code block and logs the command", async () => {
  const { ctx, bridge, logCh } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "done", ok: true, detail: "There are 2/20 players online: Steve, Alex" };
  const i = fakeInteraction({ name: "console", opts: { command: "list" }, who: ALEX, perms: [PermissionFlagsBits.Administrator] });
  await consoleCmd.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /```\nThere are 2\/20 players online: Steve, Alex\n```/);
  await tick(5);
  assert.match(logCh.sent.map(textOf).join("\n"), /Command: ```\n\/list\n```/);
});

test("/console refuses an empty command", async () => {
  const { ctx, bridge } = setup();
  const i = fakeInteraction({ name: "console", opts: { command: "/" }, perms: [PermissionFlagsBits.Administrator] });
  await consoleCmd.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Bad command/);
  assert.equal(bridge.sent.length, 0);
});

test("/delivery status by short id shows status, history and detail", async () => {
  const { ctx, store, bridge } = setup();
  const cmd = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 10, by: "@mod" });
  store.queue.setStatus(cmd.id, "sent");
  store.queue.setStatus(cmd.id, "queued", "Steve is offline - parked");
  const i = fakeInteraction({ name: "delivery", sub: "status", opts: { id: cmd.id.slice(0, 8).toUpperCase() }, ...STAFF });
  await delivery.execute(i, ctx);
  const text = textOf(i.last()[1]);
  assert.match(text, /10 money to Steve/);
  assert.match(text, /Status: Parked until the player joins/);
  assert.match(text, /Server said: Steve is offline/);
  assert.match(text, /History: /);

  const none = fakeInteraction({ name: "delivery", sub: "status", opts: { id: "ffffffff" }, ...STAFF });
  await delivery.execute(none, ctx);
  assert.match(textOf(none.last()[1]), /No delivery/);
});

test("/delivery list: open by default, filter by player, hides chat traffic", async () => {
  const { ctx, store, bridge } = setup();
  const a = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 1 });
  bridge.send({ type: "give.money", target: { name: "Alex" }, amount: 2 });
  bridge.send({ type: "chat", author: "x", text: "hi" });
  const done = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 3 });
  store.queue.setStatus(done.id, "done");

  const open = fakeInteraction({ name: "delivery", sub: "list", ...STAFF });
  await delivery.execute(open, ctx);
  const text = textOf(open.last()[1]);
  assert.match(text, /Deliveries - Open/);
  assert.ok(text.includes(a.id.slice(0, 8)));
  assert.doesNotMatch(text, /chat from/);
  assert.ok(!text.includes(done.id.slice(0, 8)), "finished ones are not open");

  const steve = fakeInteraction({ name: "delivery", sub: "list", opts: { status: "all", mcname: "steve" }, ...STAFF });
  await delivery.execute(steve, ctx);
  const st = textOf(steve.last()[1]);
  assert.ok(st.includes(a.id.slice(0, 8)) && st.includes(done.id.slice(0, 8)));
  assert.doesNotMatch(st, /to Alex/);
});

test("/delivery cancel: only before the server has it; logged", async () => {
  const { ctx, store, bridge, logCh } = setup();
  const waiting = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 1 });
  const acked = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 2 });
  store.queue.setStatus(acked.id, "acked");

  const i = fakeInteraction({ name: "delivery", sub: "cancel", opts: { id: waiting.id }, ...STAFF });
  await delivery.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Cancelled/);
  assert.equal(store.queue.get(waiting.id).status, "cancelled");
  await tick(5);
  assert.match(textOf(logCh.sent.at(-1)), /Delivery cancelled/);

  const late = fakeInteraction({ name: "delivery", sub: "cancel", opts: { id: acked.id }, ...STAFF });
  await delivery.execute(late, ctx);
  assert.match(textOf(late.last()[1]), /Too late/);
});

test("/delivery id autocomplete: cancel only offers cancellable ones", async () => {
  const { ctx, store, bridge } = setup();
  const p = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 1 });
  const d = bridge.send({ type: "give.money", target: { name: "Steve" }, amount: 2 });
  store.queue.setStatus(d.id, "done");
  const ac = fakeInteraction({ name: "delivery", sub: "cancel", ...STAFF, focused: { name: "id", value: "" } });
  ac.options.getSubcommand = () => "cancel";
  await delivery.autocomplete(ac, ctx);
  assert.deepEqual(ac.last()[1].map((c) => c.value), [p.id]);
  const all = fakeInteraction({ name: "delivery", sub: "status", ...STAFF, focused: { name: "id", value: "" } });
  await delivery.autocomplete(all, ctx);
  assert.equal(all.last()[1].length, 2);
  assert.ok(all.last()[1].every((c) => c.name.length <= 100));
});

test("/delivery is staff only", async () => {
  const { ctx } = setup();
  const i = fakeInteraction({ name: "delivery", sub: "list", who: ALEX });
  await delivery.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Only staff/);
});
