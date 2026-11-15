// /codes list|info|revoke and what happens on Discord when the game reports code.redeemed.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as codes from "../src/commands/codes.js";
import { wireBridge } from "../src/discord/events.js";
import { describeCommand } from "../src/discord/format.js";
import { setup, fakeInteraction, user, textOf, tick, PermissionFlagsBits } from "./commands.fakes.js";

const MOD = user("400000000000000009", "mod");
const ALEX = user("400000000000000001", "alex");
const STAFF = { who: MOD, perms: [PermissionFlagsBits.ManageGuild] };
const REWARDS = [{ kind: "money", amount: 5000 }, { kind: "item", item: "minecraft:diamond", amount: 3 }];

const cmd = (sub, opts = {}, extra = {}) => fakeInteraction({ name: "codes", sub, opts, ...STAFF, ...extra });

/** A code the way /generate makes it: record + queued code.create. */
function makeCode(ctx, over = {}) {
  const rec = ctx.store.redeem.create({ rewards: REWARDS, uses: 1, expiresAt: Date.now() + 3_600_000, by: "@mod", note: "", ...over });
  const c = ctx.bridge.send({ type: "code.create", by: "@mod", code: rec.code, rewards: rec.rewards, uses: rec.uses, expiresAt: rec.expiresAt, forPlayer: rec.forPlayer ?? undefined });
  return ctx.store.redeem.attach(rec.code, c.id);
}

test("/codes is staff only", async () => {
  const { ctx } = setup();
  const i = fakeInteraction({ name: "codes", sub: "list", who: ALEX });
  await codes.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Only staff/);
});

test("/codes list: open codes newest first; all=true shows the rest too", async () => {
  const { ctx, store } = setup();
  const empty = cmd("list");
  await codes.execute(empty, ctx);
  assert.match(textOf(empty.last()[1]), /No open codes/);
  const a = makeCode(ctx, { forPlayer: { name: "Steve" } });
  const b = makeCode(ctx);
  const c = makeCode(ctx);
  store.redeem.revoke(c.code, { by: "@mod" });
  store.redeem.setCreateResult(b.code, true, "");
  const i = cmd("list");
  await codes.execute(i, ctx);
  const t = textOf(i.last()[1]);
  assert.ok(t.indexOf(b.code) < t.indexOf(a.code), "newest first");
  assert.ok(!t.includes(c.code), "revoked codes are not open");
  assert.match(t, new RegExp(`${b.code}\` \\*\\*Active\\*\\*`));
  assert.match(t, new RegExp(`${a.code}\` \\*\\*Queued\\*\\* Steve`));
  const all = cmd("list", { all: true });
  await codes.execute(all, ctx);
  assert.match(textOf(all.last()[1]), new RegExp(`${c.code}\` \\*\\*Revoked`));
});

test("/codes info: any typing of the code, everything about it", async () => {
  const { ctx, store } = setup();
  const a = makeCode(ctx, { uses: 2, note: "order 9", forPlayer: { name: "Steve", playerId: "p-steve" } });
  store.redeem.applyRedeemed({ id: "ev1", code: a.code, playerId: "p-steve", name: "Steve", usesLeft: 1, at: Date.now() });
  const i = cmd("info", { code: a.code.toLowerCase().replace(/-/g, " ") });
  await codes.execute(i, ctx);
  const t = textOf(i.last()[1]);
  assert.match(t, new RegExp(`Code ${a.code}`));
  assert.match(t, /Status: Active[\s\S]*For: Steve[\s\S]*Uses: 1 of 2 left[\s\S]*Note: order 9[\s\S]*Redeemed by: Steve/);
  assert.match(t, /5,000 money[\s\S]*3 x minecraft:diamond/);
  const miss = cmd("info", { code: "SG-ZZZZ-ZZZZ" });
  await codes.execute(miss, ctx);
  assert.match(textOf(miss.last()[1]), /No code/);
  const junk = cmd("info", { code: "hello" });
  await codes.execute(junk, ctx);
  assert.match(textOf(junk.last()[1]), /doesn't look like a code/);
});

test("/codes revoke: sends code.revoke and shows the game's answer; the log masks the code", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  const a = makeCode(ctx);
  store.queue.setStatus(a.cmdId, "done");
  bridge.autoAnswer = { status: "done", ok: true, detail: `revoked ${a.code}` };
  const i = cmd("revoke", { code: a.code });
  await codes.execute(i, ctx);
  const sent = bridge.sent.at(-1);
  assert.deepEqual([sent.type, sent.code, sent.by], ["code.revoke", a.code, "@mod"]);
  assert.match(textOf(i.last()[1]), /Revoke code: done/);
  const rec = store.redeem.get(a.code);
  assert.equal(rec.status, "revoked");
  assert.equal(rec.revokeCmdId, sent.id);
  await tick(10);
  const logs = logCh.sent.map(textOf).join("\n---\n");
  assert.match(logs, /Revoke code[\s\S]*Code revoke done/);
  assert.ok(!logs.includes(a.code), `the full code is masked in the log:\n${logs}`);
  const again = cmd("revoke", { code: a.code });
  await codes.execute(again, ctx);
  assert.match(textOf(again.last()[1]), /Already revoked/);
  assert.equal(bridge.sent.filter((c) => c.type === "code.revoke").length, 1);
});

test("/codes revoke on a code that never left the bot: cancelled in the queue, nothing sent", async () => {
  const { ctx, store, bridge } = setup();
  const a = makeCode(ctx);
  const i = cmd("revoke", { code: a.code });
  await codes.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /never reached the server/);
  assert.equal(store.queue.get(a.cmdId).status, "cancelled");
  assert.equal(store.redeem.get(a.code).status, "revoked");
  assert.equal(bridge.sent.filter((c) => c.type === "code.revoke").length, 0);
});

test("code.redeemed from the game: the record is updated once and the log says who (masked code)", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  const a = makeCode(ctx, { uses: 2, note: "order 5" });
  const ev = { id: "g-1", type: "code.redeemed", at: Date.now(), code: a.code, playerId: "p-steve", name: "Steve", usesLeft: 1 };
  bridge.emit("code.redeemed", ev, undefined);
  bridge.emit("code.redeemed", ev, undefined); // a repeat
  await tick(10);
  const rec = store.redeem.get(a.code);
  assert.equal(rec.usesLeft, 1);
  assert.equal(rec.redemptions.length, 1);
  assert.equal(rec.status, "active", "a redeemed code was clearly accepted by the game");
  const logs = logCh.sent.map(textOf).filter((t) => t.startsWith("Redeem code used"));
  assert.equal(logs.length, 2, "logged (the bridge dedupes repeats before they reach Discord)");
  assert.match(logs[0], new RegExp(`Code: \`${a.code.slice(0, 8)}\\*\\*\\*\\*\`[\\s\\S]*Player: Steve[\\s\\S]*Uses left: 1[\\s\\S]*Note: order 5`));
  assert.ok(!logs[0].includes(a.code));

  bridge.emit("code.redeemed", { ...ev, id: "g-2", code: "SG-ZZZZ-ZZZZ" }, undefined);
  await tick(10);
  assert.match(logCh.sent.map(textOf).at(-1), /no record of/);
});

test("code.revoked from the game: marked revoked (idempotent), masked log 'revoked in game by <by>', gone from /codes list", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  const a = makeCode(ctx, { uses: 3, note: "order 8" });
  store.redeem.setCreateResult(a.code, true, "");
  const ev = { id: "g-r1", type: "code.revoked", at: Date.now(), code: a.code, by: "AdminSteve" };
  bridge.emit("code.revoked", ev, undefined);
  await tick(10);
  const rec = store.redeem.get(a.code);
  assert.deepEqual([rec.status, rec.revokedBy], ["revoked", "in game: AdminSteve"]);
  const log = logCh.sent.map(textOf).find((t) => t.startsWith("Redeem code revoked in game by AdminSteve"));
  assert.ok(log, logCh.sent.map(textOf).join("\n---\n"));
  assert.match(log, new RegExp(`Code: \`${a.code.slice(0, 8)}\\*\\*\\*\\*\`[\\s\\S]*Revoked by: AdminSteve[\\s\\S]*Uses: 3 of 3 left[\\s\\S]*Note: order 8`));
  assert.ok(!log.includes(a.code), "the full code is masked");

  bridge.emit("code.revoked", { ...ev, id: "g-r2", by: "Other" }, undefined);
  await tick(10);
  assert.equal(store.redeem.get(a.code).revokedBy, "in game: AdminSteve", "the first revoker is kept");
  const list = cmd("list");
  await codes.execute(list, ctx);
  assert.match(textOf(list.last()[1]), /No open codes/);
  const again = cmd("revoke", { code: a.code });
  await codes.execute(again, ctx);
  assert.match(textOf(again.last()[1]), /Already revoked/);
  assert.equal(bridge.sent.filter((c) => c.type === "code.revoke").length, 0, "nothing is sent back to the game");
  const info = cmd("info", { code: a.code });
  await codes.execute(info, ctx);
  assert.match(textOf(info.last()[1]), /Status: Revoked[\s\S]*Revoked: .* by in game: AdminSteve/);
});

test("describeCommand never shows a full code (log lines, /delivery lists)", () => {
  const c = { type: "code.create", code: "SG-AB2C-D3EF", rewards: REWARDS, forPlayer: { name: "Steve" } };
  assert.equal(describeCommand(c), "redeem code SG-AB2C-**** (2 rewards, for Steve)");
  assert.equal(describeCommand({ type: "code.revoke", code: "SG-AB2C-D3EF" }), "revoke code SG-AB2C-****");
});

test("/codes autocomplete: revoke only offers open codes", async () => {
  const { ctx, store } = setup();
  const a = makeCode(ctx);
  const b = makeCode(ctx);
  store.redeem.revoke(b.code, { by: "@mod" });
  const i = fakeInteraction({ name: "codes", sub: "revoke", ...STAFF, focused: { name: "code", value: "" } });
  i.options.getSubcommand = () => "revoke";
  await codes.autocomplete(i, ctx);
  assert.deepEqual(i.last()[1].map((c) => c.value), [a.code]);
  const info = fakeInteraction({ name: "codes", sub: "info", ...STAFF, focused: { name: "code", value: a.code.slice(3, 6).toLowerCase() } });
  info.options.getSubcommand = () => "info";
  await codes.autocomplete(info, ctx);
  assert.ok(info.last()[1].some((c) => c.value === a.code));
});
