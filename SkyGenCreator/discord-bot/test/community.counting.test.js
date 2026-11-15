// Counting game: next number, no double counting, wrong number resets, best kept, restart-safe.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCount, loadCount } from "../src/community/counting.js";
import { createRuntime } from "../src/community/runtime.js";
import { openStore } from "../src/store/index.js";
import { setup, fakeMessage, fakeUser, fakeMember, silentLog } from "./community.fakes.js";

const A = fakeUser("740000000000000001", "ana");
const B = fakeUser("740000000000000002", "ben");

function post(env, user, content, channel = env.ch.counting) {
  const member = env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  const m = fakeMessage(channel, {}, { author: user, member, content });
  return env.rt.counting.onMessage(m).then((r) => ({ r, m }));
}

test("parseCount reads a leading number only", () => {
  assert.equal(parseCount("12"), 12);
  assert.equal(parseCount("  13 lets go"), 13);
  assert.equal(parseCount("14abc"), null);
  assert.equal(parseCount("hi 15"), null);
  assert.equal(parseCount(""), null);
});

test("counting up, double counting refused, wrong number resets and keeps the best", async () => {
  const env = setup();
  assert.equal((await post(env, A, "1")).r, "ok");
  assert.equal((await post(env, B, "2")).r, "ok");
  const dbl = await post(env, B, "3");
  assert.equal(dbl.r, "double");
  assert.deepEqual(dbl.m.reacts, ["⛔"]);
  assert.match(env.ch.counting.sent.at(-1).payload.content, /can't count twice in a row[\s\S]*still \*\*3\*\*/);
  assert.equal(loadCount(env.store).count, 2, "not counted");
  const ok = await post(env, A, "3 yay");
  assert.deepEqual(ok.m.reacts, ["✅"]);
  const bad = await post(env, B, "5");
  assert.equal(bad.r, "wrong");
  assert.deepEqual(bad.m.reacts, ["❌"]);
  assert.match(env.ch.counting.sent.at(-1).payload.content, /\*\*ben\*\* ruined it at \*\*3\*\*! The next number was \*\*4\*\*[\s\S]*Best: \*\*3\*\*/);
  const st = loadCount(env.store);
  assert.equal(st.count, 0);
  assert.equal(st.best, 3);
  assert.equal(st.resets, 1);
  assert.equal(st.lastUserId, null, "the one who failed may start again");
  assert.equal((await post(env, B, "1")).r, "ok");
});

test("beating the record gets a trophy once; chatter, bots and other channels are ignored", async () => {
  const env = setup();
  env.store.settings.set("community.counting", { count: 0, best: 5 });
  for (let n = 1; n <= 5; n++) await post(env, n % 2 ? A : B, String(n));
  const rec = await post(env, B, "6");
  assert.equal(rec.r, "record");
  assert.deepEqual(rec.m.reacts, ["🏆"]);
  assert.deepEqual((await post(env, A, "7")).m.reacts, ["✅"]);
  assert.equal((await post(env, B, "nice one")).r, null);
  assert.equal((await post(env, fakeUser("740000000000000003", "carl", { bot: true }), "8")).r, null);
  assert.equal((await post(env, B, "8", env.ch.general)).r, null);
  assert.equal(loadCount(env.store).count, 7);
  assert.equal(loadCount(env.store).best, 7);
});

test("two people posting the same number at once: the late one gets 👀, no reset", async () => {
  const env = setup();
  await post(env, A, "1");
  const late = await post(env, B, "1");
  assert.equal(late.r, "late");
  assert.deepEqual(late.m.reacts, ["👀"]);
  assert.equal(loadCount(env.store).count, 1);
  env.clock.t += 10_000;
  assert.equal((await post(env, B, "1")).r, "wrong", "after the grace period it's a mistake");
});

test("messages are handled in order even when they arrive together", async () => {
  const env = setup();
  const mk = (user, n) => fakeMessage(env.ch.counting, {}, { author: user, member: fakeMember(env.guild, user), content: String(n) });
  const results = await Promise.all([env.rt.counting.onMessage(mk(A, 1)), env.rt.counting.onMessage(mk(B, 2)), env.rt.counting.onMessage(mk(A, 3))]);
  assert.deepEqual(results, ["ok", "ok", "ok"]);
});

test("deleting the last number is announced so nobody gets confused", async () => {
  const env = setup();
  await post(env, A, "1");
  const { m } = await post(env, B, "2");
  assert.equal(await env.rt.counting.onDelete(m), "announced");
  assert.match(env.ch.counting.sent.at(-1).payload.content, /<@740000000000000002> deleted their number \(\*\*2\*\*\)\. The next number is \*\*3\*\*/);
  assert.deepEqual(env.ch.counting.sent.at(-1).payload.allowedMentions, { parse: [] });
  assert.equal(await env.rt.counting.onDelete(m), null, "only once");
});

test("the count survives a bot restart (real store on disk)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-community-"));
  try {
    let store = openStore(dir);
    let env = setup({ store });
    await post(env, A, "1");
    await post(env, B, "2");
    store.close();
    store = openStore(dir);
    env = setup({ store });
    const rt2 = createRuntime({ ...env.ctx, log: silentLog }, { client: env.client, now: () => env.clock.t });
    env.rt = rt2;
    assert.equal((await post(env, A, "3")).r, "ok");
    assert.equal((await post(env, A, "4")).r, "double");
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
