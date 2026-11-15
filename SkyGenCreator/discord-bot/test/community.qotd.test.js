// Question of the Day: time zones, once per day at the hour, staff questions first, cycling, role ping.

import { test } from "node:test";
import assert from "node:assert/strict";
import { addQuestion, allQuestions, loadQotd, localParts, pickQuestion, removeQuestion } from "../src/community/qotd.js";
import { QOTD_QUESTIONS } from "../src/community/qotd-questions.js";
import { setup, fakeStore, textOf } from "./community.fakes.js";

test("localParts follows the time zone", () => {
  const t = Date.UTC(2026, 9, 3, 2, 30); // 02:30 UTC
  assert.deepEqual(localParts(t, "UTC"), { date: "2026-10-03", hour: 2 });
  assert.deepEqual(localParts(t, "America/New_York"), { date: "2026-10-02", hour: 22 });
  assert.deepEqual(localParts(t, "Not/AZone"), { date: "2026-10-03", hour: 2 }, "bad zone falls back to UTC");
});

test("pickQuestion: staff questions first, never repeats until everything was asked", async () => {
  const store = fakeStore();
  await addQuestion(store, "What's your favourite gen?", "1");
  const st = loadQotd(store);
  assert.equal(pickQuestion(st, () => 0.99).id, "c1");
  st.used = allQuestions(st).map((q) => q.id).filter((id) => id !== "b7");
  assert.equal(pickQuestion(st, () => 0.5).id, "b7", "the only unused one");
  st.used = allQuestions(st).map((q) => q.id);
  const again = pickQuestion(st, () => 0);
  assert.equal(st.used.length, 0, "cycle restarted");
  assert.equal(again.id, "c1");
  assert.ok(QOTD_QUESTIONS.length >= 50);
});

test("addQuestion / removeQuestion validate", async () => {
  const store = fakeStore();
  assert.deepEqual(await addQuestion(store, "hey", "1"), { ok: false, reason: "too_short" });
  assert.equal((await addQuestion(store, "  Best   island   name?  ", "1")).ok, true);
  assert.deepEqual(await addQuestion(store, "best island name?", "1"), { ok: false, reason: "duplicate" });
  assert.deepEqual(await addQuestion(store, QOTD_QUESTIONS[0], "1"), { ok: false, reason: "duplicate" });
  assert.equal(loadQotd(store).custom[0].text, "Best island name?");
  assert.equal(await removeQuestion(store, 1), true);
  assert.equal(await removeQuestion(store, 1), false);
});

test("check(): waits for the hour, posts once per local day with a role ping and a thread", async () => {
  const env = setup();
  const pingRole = "750000000000000001";
  env.store.settings.set("community.config", { qotd: { hour: 18, timezone: "Europe/London", roleId: pingRole } });
  env.clock.t = Date.UTC(2026, 9, 3, 16, 0); // 17:00 in London (BST)
  assert.equal(await env.rt.qotd.check(), null, "too early");
  env.clock.t = Date.UTC(2026, 9, 3, 17, 5); // 18:05 London
  const res = await env.rt.qotd.check();
  assert.equal(res.ok, true);
  assert.equal(res.number, 1);
  const msg = env.ch.qotd.sent[0];
  assert.equal(msg.payload.content, `<@&${pingRole}>`);
  assert.deepEqual(msg.payload.allowedMentions, { roles: [pingRole] });
  assert.match(textOf(msg.payload), /Question of the Day #1/);
  assert.equal(msg.thread.name, "QOTD #1 answers");
  env.clock.t += 60 * 60_000;
  assert.equal(await env.rt.qotd.check(), null, "only once a day");
  env.clock.t = Date.UTC(2026, 9, 4, 17, 0);
  const next = await env.rt.qotd.check();
  assert.equal(next.number, 2);
  assert.notEqual(env.ch.qotd.sent[1].payload.embeds[0].data.description, msg.payload.embeds[0].data.description, "a different question");
});

test("post({ force }) posts now; no ping role means no mentions; failures don't mark the day", async () => {
  const env = setup();
  env.ch.qotd.failSend = true;
  assert.deepEqual(await env.rt.qotd.post(), { ok: false, reason: "send_failed" });
  assert.equal(loadQotd(env.store).lastDate, null);
  env.ch.qotd.failSend = false;
  const res = await env.rt.qotd.post({ force: true });
  assert.equal(res.ok, true);
  assert.deepEqual(env.ch.qotd.sent[0].payload.allowedMentions, { parse: [] });
  assert.equal((await env.rt.qotd.post({ force: true })).number, 2);
  env.store.settings.set("community.config", { qotd: { channelId: false } });
  assert.deepEqual(await env.rt.qotd.post({ force: true }), { ok: false, reason: "no_channel" });
});
