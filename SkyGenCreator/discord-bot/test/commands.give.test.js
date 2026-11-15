// /give item|money|rank|package: permissions, targets, validation, delivery status in the reply.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as give from "../src/commands/give.js";
import { wireBridge } from "../src/discord/events.js";
import { setup, fakeInteraction, user, textOf, colorOf, isEphemeral, link, tick, STAFF_ROLE, PermissionFlagsBits } from "./commands.fakes.js";
import { COLORS } from "../src/discord/embeds.js";

const MOD = user("400000000000000009", "mod");
const ALEX = user("400000000000000001", "alex");
const STAFF = { who: MOD, perms: [PermissionFlagsBits.ManageGuild] };

function giveItem(opts, extra = {}) {
  return fakeInteraction({ name: "give", sub: "item", opts, ...STAFF, ...extra });
}

test("/give is staff only (staff role or Manage Server)", async () => {
  const { ctx, store, bridge } = setup();
  const i = fakeInteraction({ name: "give", sub: "money", who: ALEX, opts: { amount: "5", mcname: "Steve" } });
  await give.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Only staff/);
  assert.equal(bridge.sent.length, 0);
  store.settings.set("discord.staffRoleId", STAFF_ROLE);
  const ok = fakeInteraction({ name: "give", sub: "money", who: ALEX, roles: [STAFF_ROLE], opts: { amount: "5", mcname: "Steve" } });
  await give.execute(ok, ctx);
  assert.equal(bridge.sent.length, 1);
});

test("staff role from .env (STAFF_ROLE_ID) also counts", async () => {
  const { ctx, bridge } = setup({ config: { guildId: "100000000000000001", clientId: "1", staffRoleId: STAFF_ROLE, adminRoleId: null } });
  const i = fakeInteraction({ name: "give", sub: "money", who: ALEX, roles: [STAFF_ROLE], opts: { amount: "5", mcname: "Steve" } });
  await give.execute(i, ctx);
  assert.equal(bridge.sent.length, 1);
});

test("/give item to a linked member queues give.item with the link's playerId and shows done", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  link(store, ALEX.id, "Steve", "p-steve");
  bridge.autoAnswer = { status: "done", ok: true, detail: "Gave 64 diamonds" };
  const i = giveItem({ item: "diamond", amount: 64, member: ALEX, name: "Shiny", lore: "line one|line two" });
  await give.execute(i, ctx);
  const cmd = bridge.sent[0];
  assert.equal(cmd.type, "give.item");
  assert.deepEqual(cmd.target, { playerId: "p-steve", name: "Steve" });
  assert.equal(cmd.item, "minecraft:diamond");
  assert.equal(cmd.amount, 64);
  assert.equal(cmd.name, "Shiny");
  assert.deepEqual(cmd.lore, ["line one", "line two"]);
  assert.equal(cmd.by, "@mod");
  assert.deepEqual(i.kinds(), ["defer", "edit", "edit"]);
  assert.ok(isEphemeral(i.calls[0][1]));
  const final = i.last()[1];
  assert.match(textOf(final), /Give item: done/);
  assert.match(textOf(final), /Gave 64 diamonds/);
  assert.equal(colorOf(final), COLORS.ok);
  await tick(10);
  const logs = logCh.sent.map(textOf).join("\n---\n");
  assert.match(logs, /Give item/, "the action is logged");
  assert.match(logs, /Delivery done/, "the result is logged");
});

test("/give to an offline player: parked", async () => {
  const { ctx, bridge } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "queued", ok: true, detail: "" };
  const i = giveItem({ item: "minecraft:emerald", mcname: "Offline Guy" });
  await give.execute(i, ctx);
  assert.deepEqual(bridge.sent[0].target, { name: "Offline Guy" });
  assert.equal(bridge.sent[0].amount, 1, "amount defaults to 1");
  assert.match(textOf(i.last()[1]), /parked/);
});

test("/give failure is shown in red with the server's reason", async () => {
  const { ctx, bridge } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "failed", ok: false, detail: "unknown item" };
  const i = giveItem({ item: "sg:nope", mcname: "Steve" });
  await give.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /failed/);
  assert.match(textOf(i.last()[1]), /unknown item/);
  assert.equal(colorOf(i.last()[1]), COLORS.error);
});

test("/give with no answer within the wait says queued with the id", async () => {
  const { ctx, bridge } = setup({ resultWaitMs: 20 });
  wireBridge(ctx);
  const i = giveItem({ item: "diamond", mcname: "Steve" });
  await give.execute(i, ctx);
  const text = textOf(i.last()[1]);
  assert.match(text, /queued/);
  assert.ok(text.includes(`/delivery status id:${bridge.sent[0].id.slice(0, 8)}`));
});

test("/give while the server is disconnected: saved, no waiting", async () => {
  const { ctx, bridge } = setup({ bridgeOpts: { connected: false }, resultWaitMs: 5000 });
  const started = Date.now();
  const i = giveItem({ item: "diamond", mcname: "Steve" });
  await give.execute(i, ctx);
  assert.ok(Date.now() - started < 1000, "doesn't wait 5 s for a server that isn't there");
  assert.match(textOf(i.last()[1]), /saved/);
  assert.equal(bridge.sent.length, 1);
});

test("/give target errors: unlinked member, both, neither, bad name, bots", async () => {
  const { ctx, bridge } = setup();
  const cases = [
    [{ item: "diamond", member: ALEX }, /hasn't linked/],
    [{ item: "diamond", member: ALEX, mcname: "Steve" }, /not both/],
    [{ item: "diamond" }, /Who\?/],
    [{ item: "diamond", mcname: "bad\"name" }, /doesn't look like a Minecraft name/],
    [{ item: "diamond", member: user("400000000000000077", "botty", { bot: true }) }, /Bots/],
  ];
  for (const [opts, re] of cases) {
    const i = giveItem(opts);
    await give.execute(i, ctx);
    assert.match(textOf(i.last()[1]), re);
    assert.ok(isEphemeral(i.last()[1]));
  }
  assert.equal(bridge.sent.length, 0);
});

test("/give item validation", async () => {
  const { ctx, bridge } = setup();
  const i = giveItem({ item: "not an;item", mcname: "Steve" });
  await give.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /isn't a valid item id/);
  assert.equal(bridge.sent.length, 0);
});

test("/give money and rank", async () => {
  const { ctx, bridge } = setup();
  await give.execute(fakeInteraction({ name: "give", sub: "money", opts: { amount: "2500", mcname: "Steve" }, ...STAFF }), ctx);
  await give.execute(fakeInteraction({ name: "give", sub: "rank", opts: { rank: "VIP", mcname: "Steve" }, ...STAFF }), ctx);
  const bad = fakeInteraction({ name: "give", sub: "rank", opts: { rank: "<script>", mcname: "Steve" }, ...STAFF });
  await give.execute(bad, ctx);
  assert.match(textOf(bad.last()[1]), /Rank names/);
  assert.deepEqual(bridge.sent.map((c) => [c.type, c.amount ?? c.rank]), [["give.money", 2500], ["give.rank", "VIP"]]);
});

test("/give money takes 50000, 50k, 1.5m, 1b (same reader as /generate) and shows the dollar amount", async () => {
  const { ctx, bridge } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "done", ok: true, detail: "" };
  const typed = [["50000", 50000], ["50k", 50000], ["1.5m", 1500000], ["1B", 1e9], ["$20k", 20000], ["1,000,000", 1e6], ["2 500", 2500]];
  for (const [amount, want] of typed) {
    const i = fakeInteraction({ name: "give", sub: "money", opts: { amount, mcname: "Steve" }, ...STAFF });
    await give.execute(i, ctx);
    assert.equal(bridge.sent.at(-1).amount, want, amount);
    if (amount === "1B") assert.match(textOf(i.last()[1]), /Give money: done[\s\S]*\$1,000,000,000 money to Steve/);
  }
  assert.equal(bridge.sent.length, typed.length);
  for (const [amount, re] of [["lots", /`lots` isn't an amount of money[\s\S]*50k/], ["1.5", /isn't an amount/], ["0", /isn't an amount/], ["-5", /isn't an amount/], ["2b", /\$2,000,000,000 - the most you can give at once is \$1,000,000,000/], ["", /\(empty\)/]]) {
    const i = fakeInteraction({ name: "give", sub: "money", opts: { amount, mcname: "Steve" }, ...STAFF });
    await give.execute(i, ctx);
    assert.match(textOf(i.last()[1]), re, amount);
    assert.ok(isEphemeral(i.last()[1]), "the error is private");
  }
  assert.equal(bridge.sent.length, typed.length, "bad amounts send nothing");
});

test("/give package: autocomplete from the game's list, unknown names refused", async () => {
  const packages = { at: Date.now(), list: [{ id: "starter", name: "Starter Kit", about: "tools + food" }, { id: "vip", name: "VIP Bundle", about: "" }] };
  const { ctx, bridge } = setup({ bridgeOpts: { packages } });
  const ac = fakeInteraction({ name: "give", sub: "package", ...STAFF, focused: { name: "package", value: "kit" } });
  await give.autocomplete(ac, ctx);
  assert.deepEqual(ac.last()[1], [{ name: "Starter Kit - tools + food", value: "starter" }]);

  await give.execute(fakeInteraction({ name: "give", sub: "package", opts: { package: "VIP Bundle", mcname: "Steve" }, ...STAFF }), ctx);
  assert.equal(bridge.sent[0].package, "vip", "a typed package name maps to its id");

  const unknown = fakeInteraction({ name: "give", sub: "package", opts: { package: "gold", mcname: "Steve" }, ...STAFF });
  await give.execute(unknown, ctx);
  assert.match(textOf(unknown.last()[1]), /No package called/);
  assert.equal(bridge.sent.length, 1);
});

test("/give package with no packages yet explains where to make them and asks the game", async () => {
  const { ctx, bridge } = setup({ bridgeOpts: { packages: { list: [], at: 0 } } });
  const ac = fakeInteraction({ name: "give", sub: "package", ...STAFF, focused: { name: "package", value: "" } });
  await give.autocomplete(ac, ctx);
  assert.equal(ac.last()[1][0].value, give.NO_PACKAGES);
  await tick(5);
  assert.deepEqual(bridge.sent.map((c) => c.type), ["packages.list"], "asked the game for its list once");
  await give.autocomplete(fakeInteraction({ name: "give", sub: "package", ...STAFF, focused: { name: "package", value: "" } }), ctx);
  await tick(5);
  assert.equal(bridge.sent.length, 1, "not asked again right away");
  const pick = fakeInteraction({ name: "give", sub: "package", opts: { package: give.NO_PACKAGES, mcname: "Steve" }, ...STAFF });
  await give.execute(pick, ctx);
  assert.match(textOf(pick.last()[1]), /no packages yet/i);
});

test("package list falls back to the packages event cache when the bridge doesn't keep one", async () => {
  const { ctx, bridge } = setup();
  wireBridge(ctx);
  bridge.emit("packages", { list: [{ id: "kit", name: "Kit", about: "" }] });
  await tick(5);
  const ac = fakeInteraction({ name: "give", sub: "package", ...STAFF, focused: { name: "package", value: "" } });
  await give.autocomplete(ac, ctx);
  assert.deepEqual(ac.last()[1], [{ name: "Kit", value: "kit" }]);
});

test("/give item autocomplete suggests ids; non-staff get nothing", async () => {
  const { ctx } = setup();
  const ac = fakeInteraction({ name: "give", sub: "item", ...STAFF, focused: { name: "item", value: "netherite_s" } });
  await give.autocomplete(ac, ctx);
  const values = ac.last()[1].map((c) => c.value);
  assert.ok(values.includes("minecraft:netherite_sword"));
  assert.equal(values[0], "minecraft:netherite_s", "the typed id comes first");
  const member = fakeInteraction({ name: "give", sub: "item", who: ALEX, focused: { name: "item", value: "dia" } });
  await give.autocomplete(member, ctx);
  assert.deepEqual(member.last()[1], []);
});

test("a rejected command (bridge validation) is shown, not swallowed", async () => {
  const { ctx, bridge } = setup();
  bridge.send = () => {
    throw Object.assign(new Error("amount must be a whole number from 1 to 6400"), { name: "ProtocolError", code: "INVALID" });
  };
  const i = giveItem({ item: "diamond", mcname: "Steve" });
  await give.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /rejected: amount must be/);
});
