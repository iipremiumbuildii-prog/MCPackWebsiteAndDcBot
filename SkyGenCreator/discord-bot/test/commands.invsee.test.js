// /invsee: the staff gate, name checks, a server that isn't connected, the request over the bridge and the
// three ways it ends (the inventory arrives / the game says why not / no answer), the picture attached to a
// private reply, the "Post in channel" button, and the log lines.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as invsee from "../src/commands/invsee.js";
import { wireBridge } from "../src/discord/events.js";
import { createInvsee } from "../src/invsee/index.js";
import { setup, fakeInteraction, fakeButton, buttonIds, user, textOf, isEphemeral, link, tick, STAFF_ROLE, PermissionFlagsBits } from "./commands.fakes.js";
import { SAMPLE_EVENT, sampleData } from "./invsee.fixtures.js";

const MOD = user("400000000000000009", "mod");
const ALEX = user("400000000000000001", "alex");
const STAFF = { who: MOD, perms: [PermissionFlagsBits.ManageGuild] };
const PNG_SIG = "89504e470d0a1a0a";

/** A ready ctx whose pictures are drawn without textures (tiles), fast and the same on every machine. */
function kit(opts = {}) {
  const k = setup(opts);
  k.ctx.invsee = createInvsee({ setting: "off" });
  k.ctx.invseeWaitMs = opts.waitMs ?? 300;
  wireBridge(k.ctx);
  return k;
}

/** The game's answer to the last inv.see: the inv.data event, then the cmd.result (like a real sync). */
function answerWith(bridge, overrides = {}, { result = true } = {}) {
  const cmd = bridge.sent.at(-1);
  bridge.emit("inv.data", { ...sampleData(), ...overrides, cmdId: cmd.id });
  if (result) bridge.answer(cmd.id, "done", true, "sent the inventory");
  return cmd;
}

async function run(k, opts, answer) {
  const i = fakeInteraction({ name: "invsee", opts, ...STAFF });
  const done = invsee.execute(i, k.ctx);
  await tick(5);
  answer?.();
  await done;
  return i;
}

test("/invsee is staff only, checks the name, and needs a connected server", async () => {
  const k = kit();
  const member = fakeInteraction({ name: "invsee", opts: { player: "Steve" }, who: ALEX });
  await invsee.execute(member, k.ctx);
  assert.match(textOf(member.last()[1]), /Only staff/);
  const role = fakeInteraction({ name: "invsee", opts: { player: "bad<name>" }, who: ALEX, roles: [STAFF_ROLE] });
  k.store.settings.set("discord.staffRoleId", STAFF_ROLE);
  await invsee.execute(role, k.ctx);
  assert.match(textOf(role.last()[1]), /doesn't look like a Minecraft name/, "the staff role passes the gate");
  k.bridge.state.connected = false;
  const off = fakeInteraction({ name: "invsee", opts: { player: "Steve" }, ...STAFF });
  await invsee.execute(off, k.ctx);
  assert.match(textOf(off.last()[1]), /isn't connected/);
  assert.ok(isEphemeral(off.last()[1]));
  assert.equal(k.bridge.sent.length, 0, "nothing was asked");
});

test("the inventory arrives: a private reply with the picture inside the embed, the list as text, a share button", async () => {
  const k = kit();
  link(k.store, ALEX.id, "l0oJORDANo0l", "-4294967295");
  const i = await run(k, { player: "l0oJORDANo0l" }, () => answerWith(k.bridge));
  const sent = k.bridge.sent[0];
  assert.deepEqual([sent.type, sent.target], ["inv.see", { playerId: "-4294967295", name: "l0oJORDANo0l" }], "a linked name goes by its player id");
  assert.equal(k.bridge.sentOpts[0].ttlMs, invsee.REQUEST_TTL_MS, "never delivered late");
  assert.deepEqual(i.kinds(), ["defer", "edit"]);
  assert.ok(isEphemeral(i.calls[0][1]), "private to the staff member");
  const payload = i.last()[1];
  const [file] = payload.files;
  assert.equal(file.name, "invsee-l0oJORDANo0l.png");
  assert.equal(Buffer.from(file.attachment).subarray(0, 8).toString("hex"), PNG_SIG);
  assert.equal(payload.embeds[0].data.image.url, "attachment://invsee-l0oJORDANo0l.png");
  const text = textOf(payload);
  assert.match(text, /l0oJORDANo0l's inventory/);
  assert.match(text, /Offline.*saved <t:\d+:R>/);
  assert.match(text, /Head: Diamond Helmet - Protection IV \(worn 11%\)/);
  assert.match(text, /"Excalibur" Diamond Sword - Sharpness V, Unbreaking III, Looting III \(worn 24%\)/);
  assert.match(text, /Fortune 50 \\\(SG\\\)/, "SG enchants are marked");
  assert.match(text, /Ender chest \(5\/27, 9 locked\)/);
  assert.match(text, /64 Iron Ingot/);
  assert.deepEqual(buttonIds(payload).map((id) => id.split(":").slice(0, 2).join(":")), ["sginv:share"]);
  await tick(5);
  const log = k.logCh.sent.map(textOf).join("\n");
  assert.match(log, /Inventory viewed/);
  assert.match(log, /look at the inventory of l0oJORDANo0l/);
  assert.doesNotMatch(log, /Delivery/, "the result itself is not logged a second time");
});

test("the game says why not (never joined, nothing saved): a clear private error", async () => {
  const k = kit();
  const i = await run(k, { player: "Nobody" }, () => k.bridge.answer(k.bridge.sent[0].id, "failed", false, "Nobody has never joined this server - check the spelling"));
  assert.match(textOf(i.last()[1]), /Can't show Nobody's inventory/);
  assert.match(textOf(i.last()[1]), /never joined this server/);
  assert.equal(i.last()[1].files, undefined);
});

test("no answer in time, and a 'done' whose inventory never came", async () => {
  const k = kit({ waitMs: 60 });
  const quiet = await run(k, { player: "Steve" });
  assert.match(textOf(quiet.last()[1]), /No answer/);
  const k2 = kit({ waitMs: 500 });
  const lost = await run(k2, { player: "Steve" }, () => k2.bridge.answer(k2.bridge.sent[0].id, "done", true, "sent"));
  assert.match(textOf(lost.last()[1]), /the inventory itself didn't arrive/);
});

test("a live, shortened answer says so; when the picture fails the text still goes out", async () => {
  const k = kit();
  const live = await run(k, { player: "Steve" }, () => answerWith(k.bridge, { live: true, trim: 2 }));
  assert.match(textOf(live.last()[1]), /\*\*Live\*\*/);
  assert.match(textOf(live.last()[1]), /shortened to fit/);
  const clog = await run(k, { player: "Steve" }, () => answerWith(k.bridge, { note: "Combat logged: 2 stacks were dropped where they left" }));
  assert.match(textOf(clog.last()[1]), /Combat logged: 2 stacks were dropped where they left/, "the game's note is in the reply");
  k.ctx.invsee = { render: async () => { throw new Error("no canvas"); } };
  const broken = await run(k, { player: "Steve" }, () => answerWith(k.bridge));
  assert.deepEqual(broken.last()[1].files, []);
  assert.match(textOf(broken.last()[1]), /Picture: Couldn't be drawn/);
  assert.match(textOf(broken.last()[1]), /Excalibur/);
});

test("Post in channel: only the staff member who asked, once, as a public message, logged", async () => {
  const k = kit();
  const i = await run(k, { player: "Steve" }, () => answerWith(k.bridge));
  const [customId] = buttonIds(i.last()[1]);
  const other = fakeButton({ customId, who: ALEX, perms: [PermissionFlagsBits.ManageGuild] });
  await invsee.onButton(other, k.ctx);
  assert.match(textOf(other.last()[1]), /Not yours/);
  const press = fakeButton({ customId, who: MOD, perms: [PermissionFlagsBits.ManageGuild] });
  press.channelId = "300000000000000005";
  await invsee.onButton(press, k.ctx);
  const posted = press.last()[1];
  assert.equal(isEphemeral(posted), false, "public");
  assert.equal(posted.files.length, 1);
  assert.match(textOf(posted), /Shared by: <@400000000000000009>/);
  const again = fakeButton({ customId, who: MOD, perms: [PermissionFlagsBits.ManageGuild] });
  await invsee.onButton(again, k.ctx);
  assert.match(textOf(again.last()[1]), /Already posted/, "one post per reply, and the second press is told why");
  assert.ok(isEphemeral(again.last()[1]));
  await tick(5);
  assert.match(k.logCh.sent.map(textOf).join("\n"), /Inventory shared/);
});

test("Post in channel needs the member to still be staff", async () => {
  const k = kit();
  const i = await run(k, { player: "Steve" }, () => answerWith(k.bridge));
  const [customId] = buttonIds(i.last()[1]);
  const press = fakeButton({ customId, who: MOD });
  await invsee.onButton(press, k.ctx);
  assert.match(textOf(press.last()[1]), /no longer staff/);
});

test("autocomplete: online and linked names, for staff only", async () => {
  const k = kit({ bridgeOpts: { online: ["Steve", "Alex"] } });
  const staff = fakeInteraction({ name: "invsee", focused: { name: "player", value: "st" }, ...STAFF });
  await invsee.autocomplete(staff, k.ctx);
  assert.deepEqual(staff.last()[1].map((c) => c.value), ["Steve", "st"]);
  const member = fakeInteraction({ name: "invsee", focused: { name: "player", value: "st" }, who: ALEX });
  await invsee.autocomplete(member, k.ctx);
  assert.deepEqual(member.last()[1], []);
});

test("waitAnswer: data first wins; a failed result alone; data a moment after 'done'", async () => {
  const k = kit();
  const late = invsee.waitAnswer(k.ctx, "c1", 400);
  k.bridge.emit("cmd.result", { cmdId: "c1", ok: true, status: "done", detail: "" });
  await tick(20);
  k.bridge.emit("inv.data", { ...sampleData(), cmdId: "c1" });
  assert.equal((await late).data.name, SAMPLE_EVENT.name);
  const failed = invsee.waitAnswer(k.ctx, "c2", 400);
  k.bridge.emit("cmd.result", { cmdId: "c2", ok: false, status: "failed", detail: "offline, nothing saved" });
  assert.equal((await failed).result.detail, "offline, nothing saved");
});
