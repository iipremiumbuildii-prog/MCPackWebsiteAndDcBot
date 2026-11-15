// /generate: the prompt parser, the preview with Confirm / Cancel, who may click, what reaches the game and
// what the log channel shows (never the full code).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as generate from "../src/commands/generate.js";
import { parsePrompt, parseMoney, promptChoices, describeRewards } from "../src/discord/redeem-grammar.js";
import { wireBridge } from "../src/discord/events.js";
import { createRouter } from "../src/discord/interactions.js";
import { loadCommands } from "../src/discord/commands.js";
import { setup, fakeInteraction, fakeButton, buttonIds, user, textOf, colorOf, isEphemeral, link, tick, STAFF_ROLE, PermissionFlagsBits } from "./commands.fakes.js";
import { COLORS } from "../src/discord/embeds.js";

const MOD = user("400000000000000009", "mod");
const ALEX = user("400000000000000001", "alex");
const STAFF = { who: MOD, perms: [PermissionFlagsBits.ManageGuild] };
const PACKAGES = { at: Date.now(), list: [{ id: "starter", name: "Starter Kit", about: "" }, { id: "vip_bundle", name: "VIP Bundle", about: "" }] };

const run = (opts, extra = {}) => fakeInteraction({ name: "generate", opts, ...STAFF, ...extra });
const ok = (text, packages) => {
  const r = parsePrompt(text, { packages });
  assert.ok(r.ok, `${text}: ${r.error}`);
  return r.rewards;
};
const bad = (text, re, packages) => {
  const r = parsePrompt(text, { packages });
  assert.equal(r.ok, false, text);
  assert.match(r.error, re, text);
};

test("parser: every token form in the grammar", () => {
  assert.deepEqual(ok("money:50000"), [{ kind: "money", amount: 50000 }]);
  assert.deepEqual(ok("MONEY:50k"), [{ kind: "money", amount: 50000 }]);
  assert.deepEqual(ok("money:1.5m"), [{ kind: "money", amount: 1500000 }]);
  assert.deepEqual(ok("money:1b"), [{ kind: "money", amount: 1e9 }]);
  assert.deepEqual(ok("rank:VIP"), [{ kind: "rank", rank: "VIP" }]);
  assert.deepEqual(ok("item:diamond"), [{ kind: "item", item: "minecraft:diamond", amount: 1 }]);
  assert.deepEqual(ok("item:minecraft:diamond x3"), [{ kind: "item", item: "minecraft:diamond", amount: 3 }]);
  assert.deepEqual(ok("item:diamond*3"), [{ kind: "item", item: "minecraft:diamond", amount: 3 }]);
  assert.deepEqual(ok("item:sg:summon_wraith x1"), [{ kind: "item", item: "sg:summon_wraith", amount: 1 }]);
  assert.deepEqual(ok("key:mythic x2"), [{ kind: "key", crate: "mythic", amount: 2 }]);
  assert.deepEqual(ok('key:"Mythic Crate" X2'), [{ kind: "key", crate: "Mythic Crate", amount: 2 }]);
  assert.deepEqual(ok("package:starter"), [{ kind: "package", package: "starter" }], "no package list yet: passed on as typed");
  assert.deepEqual(ok('package:"starter kit"', PACKAGES.list), [{ kind: "package", package: "starter" }], "by name, any case -> id");
});

test("parser: several tokens make one code; spaces or commas; same things add up", () => {
  const r = ok("money:50k, item:diamond x5,key:mythic x2 rank:VIP package:vip_bundle item:diamond*3 money:500", PACKAGES.list);
  assert.deepEqual(r, [
    { kind: "money", amount: 50500 },
    { kind: "item", item: "minecraft:diamond", amount: 8 },
    { kind: "key", crate: "mythic", amount: 2 },
    { kind: "rank", rank: "VIP" },
    { kind: "package", package: "vip_bundle" },
  ]);
  assert.equal(describeRewards(r), "50,500 money, 8 x minecraft:diamond, 2 mythic keys, rank VIP, package vip_bundle");
});

test("parser: anything else is a clear error naming the bad token", () => {
  bad("", /empty/);
  bad("diamonds", /`diamonds`.*money: rank: item: key: package:/);
  bad("money:50k gems:5", /`gems:5`/);
  bad("money:lots", /`money:lots`.*whole number/);
  bad("money:1.2345k", /`money:1.2345k`/);
  bad("money:2b", /at most 1,000,000,000/);
  bad("money:600m money:600m", /at most 1,000,000,000/);
  bad("item:diamond x0", /1-6,400/);
  bad("item:diamond x7000", /1-6,400/);
  bad("item:diamond x2 x3", /`x3`.*right after/);
  bad("item:diamond*2 x3", /twice/);
  bad("money:5 x3", /`x3`/);
  bad("rank:VIP*2", /doesn't take a count/);
  bad("item:Bad/Item", /item id/);
  bad("rank:VIP rank:MVP", /only one rank/);
  bad("item:", /nothing after/);
  bad('key:"Mythic', /quote/);
  bad("package:nope", /no package called "nope"/, PACKAGES.list);
  bad(`money:1 ${"item:dirt ".repeat(40)}`, /too long/);
  bad(Array.from({ length: 11 }, (_, i) => `item:block_${i}`).join(" "), /At most 10/);
  assert.equal(parseMoney("$20k"), 20000);
  assert.equal(parseMoney("0"), null);
});

test("prompt autocomplete keeps what was typed and completes kinds, packages and items", () => {
  const a = promptChoices("money:5k pa", { packages: PACKAGES.list });
  assert.equal(a[0].value, "money:5k pa");
  assert.ok(a.some((c) => c.value === "money:5k package:"));
  const b = promptChoices("money:5k package:vi", { packages: PACKAGES.list });
  assert.ok(b.some((c) => c.value === "money:5k package:vip_bundle" && /VIP Bundle/.test(c.name)));
  const c = promptChoices("item:diam", { items: ["diamond", "diamond_block", "emerald"] });
  assert.deepEqual(c.map((x) => x.value), ["item:diam", "item:diamond", "item:diamond_block"]);
  assert.ok(promptChoices("x".repeat(150)).every((x) => x.value.length <= 100));
});

test("/generate is staff only (same check as /give)", async () => {
  const { ctx, store } = setup();
  const i = fakeInteraction({ name: "generate", who: ALEX, opts: { prompt: "money:5k" } });
  await generate.execute(i, ctx);
  assert.match(textOf(i.last()[1]), /Only staff/);
  assert.equal(ctx.state.codeDrafts.size, 0);
  store.settings.set("discord.staffRoleId", STAFF_ROLE);
  const okI = fakeInteraction({ name: "generate", who: ALEX, roles: [STAFF_ROLE], opts: { prompt: "money:5k" } });
  await generate.execute(okI, ctx);
  assert.match(textOf(okI.last()[1]), /Make this code\?/);
});

test("bad prompt / for / expires: private error with the grammar, nothing made", async () => {
  const { ctx, bridge } = setup();
  const i = run({ prompt: "money:5k unicorn" });
  await generate.execute(i, ctx);
  const t = textOf(i.last()[1]);
  assert.match(t, /Can't make that code[\s\S]*`unicorn`[\s\S]*How to write a prompt[\s\S]*money:50k/);
  assert.ok(isEphemeral(i.last()[1]));
  for (const opts of [{ prompt: "money:1", expires: "perm" }, { prompt: "money:1", expires: "400d" }, { prompt: "money:1", expires: "10s" }, { prompt: "money:1", for: "<@400000000000000001>" }, { prompt: "money:1", for: "bad!name" }]) {
    const j = run(opts);
    await generate.execute(j, ctx);
    assert.match(textOf(j.last()[1]), /Can't make that code/, JSON.stringify(opts));
  }
  assert.equal(bridge.sent.length, 0);
  assert.equal(ctx.state.codeDrafts.size, 0);
});

/** Runs /generate and returns { i, ok, no } (the two button ids). */
async function preview(ctx, opts, extra) {
  const i = run(opts, extra);
  await generate.execute(i, ctx);
  const [okId, noId] = buttonIds(i.last()[1]);
  return { i, ok: okId, no: noId };
}

test("preview -> Confirm: code saved, code.create queued with everything, reply shows the code, log masks it", async () => {
  const { ctx, store, bridge, logCh } = setup();
  wireBridge(ctx);
  link(store, ALEX.id, "Steve", "p-steve");
  const p = await preview(ctx, { prompt: "money:50k item:diamond x5 key:mythic x2", for: "<@400000000000000001>", uses: 3, expires: "7d", note: "order #77" });
  const prev = textOf(p.i.last()[1]);
  assert.match(prev, /Make this code\?[\s\S]*50,000 money[\s\S]*5 x minecraft:diamond[\s\S]*2 mythic keys/);
  assert.match(prev, /For: Steve[\s\S]*Uses: 3[\s\S]*Expires: 1 week after you confirm[\s\S]*Note: order \\#77/);
  assert.ok(isEphemeral(p.i.last()[1]));
  assert.match(p.ok, /^sgcode:ok:[0-9a-f]{16}$/);
  assert.equal(bridge.sent.length, 0, "nothing is made before Confirm");

  bridge.autoAnswer = { status: "done", ok: true, detail: "code saved" };
  const b = fakeButton({ customId: p.ok, ...STAFF });
  const t0 = Date.now();
  await generate.onButton(b, ctx);
  const cmd = bridge.sent[0];
  assert.equal(cmd.type, "code.create");
  assert.match(cmd.code, /^SG-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.deepEqual(cmd.rewards, [{ kind: "money", amount: 50000 }, { kind: "item", item: "minecraft:diamond", amount: 5 }, { kind: "key", crate: "mythic", amount: 2 }]);
  assert.deepEqual(cmd.forPlayer, { name: "Steve", playerId: "p-steve" });
  assert.equal(cmd.uses, 3);
  assert.ok(Math.abs(cmd.expiresAt - (t0 + 7 * 86400000)) < 5000);
  assert.equal(cmd.note, "order #77");
  assert.equal(cmd.by, "@mod");

  assert.deepEqual(b.kinds(), ["update", "edit"]);
  assert.match(textOf(b.calls[0][1]), /sending\.\.\./);
  assert.deepEqual(b.last()[1].components, [], "the buttons are gone");
  const final = textOf(b.last()[1]);
  assert.match(final, new RegExp(`Code created - active[\\s\\S]*${cmd.code}[\\s\\S]*/claimcode ${cmd.code}`));
  assert.equal(colorOf(b.last()[1]), COLORS.ok);

  const rec = store.redeem.get(cmd.code);
  assert.equal(rec.status, "active");
  assert.equal(rec.cmdId, cmd.id);
  assert.equal(rec.byId, MOD.id);
  await tick(10);
  const logs = logCh.sent.map(textOf).join("\n---\n");
  assert.match(logs, new RegExp(`Redeem code created[\\s\\S]*${cmd.code.slice(0, 8)}\\*\\*\\*\\*`));
  assert.ok(!logs.includes(cmd.code), "the full code never reaches the log channel");

  const again = fakeButton({ customId: p.ok, ...STAFF });
  await generate.onButton(again, ctx);
  assert.match(textOf(again.last()[1]), /expired/i, "a second click makes nothing");
  assert.equal(bridge.sent.length, 1);
});

test("Cancel, someone else's click, a timed-out preview and a member who lost staff make nothing", async () => {
  const { ctx, bridge } = setup();
  const a = await preview(ctx, { prompt: "rank:VIP" });
  const other = fakeButton({ customId: a.ok, who: user("400000000000000077", "other"), perms: [PermissionFlagsBits.ManageGuild] });
  await generate.onButton(other, ctx);
  assert.match(textOf(other.last()[1]), /Only the staff member who ran \/generate/);
  assert.equal(other.last()[0], "reply", "the other member gets a private note; the preview stays");
  const no = fakeButton({ customId: a.no, ...STAFF });
  await generate.onButton(no, ctx);
  assert.match(textOf(no.last()[1]), /Cancelled[\s\S]*No code was made/);
  assert.deepEqual(no.last()[1].components, []);

  const b = await preview(ctx, { prompt: "rank:VIP" });
  ctx.state.codeDrafts.forEach((d) => (d.at -= generate.DRAFT_MS + 1));
  const late = fakeButton({ customId: b.ok, ...STAFF });
  await generate.onButton(late, ctx);
  assert.match(textOf(late.last()[1]), /Preview expired/);

  const c = await preview(ctx, { prompt: "rank:VIP" });
  const demoted = fakeButton({ customId: c.ok, who: MOD });
  await generate.onButton(demoted, ctx);
  assert.match(textOf(demoted.last()[1]), /no longer staff/);
  assert.equal(bridge.sent.length, 0);
});

test("server offline: queued - works as soon as the server syncs; a late answer still updates the reply", async () => {
  const { ctx, bridge, store } = setup({ bridgeOpts: { connected: false } });
  wireBridge(ctx);
  const p = await preview(ctx, { prompt: "money:1000" });
  const b = fakeButton({ customId: p.ok, ...STAFF });
  await generate.onButton(b, ctx);
  assert.match(textOf(b.last()[1]), /Code created - queued[\s\S]*works as soon as the server syncs/);
  const cmd = bridge.sent[0];
  assert.equal(store.redeem.get(cmd.code).status, "pending");
  bridge.answer(cmd.id, "done", true, "saved");
  await tick(10);
  assert.match(textOf(b.last()[1]), /Code created - active/);
});

test("the game refuses the code (unknown rank): the reply says it doesn't work and why", async () => {
  const { ctx, bridge, store } = setup();
  wireBridge(ctx);
  bridge.autoAnswer = { status: "failed", ok: false, detail: "unknown rank \"Nope\"" };
  const p = await preview(ctx, { prompt: "rank:Nope" });
  const b = fakeButton({ customId: p.ok, ...STAFF });
  await generate.onButton(b, ctx);
  assert.match(textOf(b.last()[1]), /Code refused by the server[\s\S]*does \*\*not\*\* work: unknown rank "Nope"/);
  assert.equal(colorOf(b.last()[1]), COLORS.error);
  assert.equal(store.redeem.get(bridge.sent[0].code).status, "failed");
});

test("for: a typed Minecraft name, a linked name (gets the playerId), or empty = anyone; autocomplete finds Discord tags", async () => {
  const { ctx, store, bridge } = setup();
  link(store, ALEX.id, "Steve", "p-steve");
  for (const [forText, want] of [["Notch", { name: "Notch" }], ["steve", { name: "Steve", playerId: "p-steve" }], ["@tag", { name: "Steve", playerId: "p-steve" }], [undefined, undefined]]) {
    const p = await preview(ctx, { prompt: "money:1", for: forText });
    await generate.onButton(fakeButton({ customId: p.ok, ...STAFF }), ctx);
    assert.deepEqual(bridge.sent.at(-1).forPlayer, want, String(forText));
  }
  const ac = fakeInteraction({ name: "generate", ...STAFF, focused: { name: "for", value: "ta" } });
  await generate.autocomplete(ac, ctx);
  assert.ok(ac.last()[1].some((c) => c.value === "Steve" && /Discord @tag/.test(c.name)));
  const pr = fakeInteraction({ name: "generate", ...STAFF, focused: { name: "prompt", value: "package:" } });
  await generate.autocomplete(pr, ctx);
  assert.match(pr.last()[1].map((c) => c.name).join("|"), /no packages yet/);
  const nope = fakeInteraction({ name: "generate", who: ALEX, focused: { name: "prompt", value: "money" } });
  await generate.autocomplete(nope, ctx);
  assert.deepEqual(nope.last()[1], [], "no suggestions for non-staff");
});

test("router: the Confirm button reaches /generate; other buttons are left alone", async () => {
  const { ctx, bridge } = setup();
  const route = createRouter(ctx, loadCommands());
  const i = run({ prompt: "money:5" });
  await route(i);
  const [okId] = buttonIds(i.last()[1]);
  const b = fakeButton({ customId: okId, ...STAFF });
  assert.equal(await route(b), true);
  assert.equal(bridge.sent.length, 1);
  const foreign = fakeButton({ customId: "sgc:v", ...STAFF });
  assert.equal(await route(foreign), undefined);
  assert.equal(foreign.calls.length, 0);
  const wrong = fakeButton({ customId: okId, ...STAFF, guildId: "999999999999999999" });
  await route(wrong);
  assert.match(textOf(wrong.last()[1]), /only works in its own/);
});
