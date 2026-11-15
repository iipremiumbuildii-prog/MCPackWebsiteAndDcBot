// Live status: snapshot (online/offline), boards edited in place across restarts, the Online: N rename limit.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRuntime } from "../src/community/runtime.js";
import { snapshot, statName, tpsLabel, OFFLINE_AFTER_MS, RENAME_EVERY_MS } from "../src/community/status.js";
import { setup, textOf, silentLog } from "./community.fakes.js";

function heard(env, names, extra = {}) {
  env.rt.status.onStatus({ online: names, max: 20, tps: 19.6, ...extra });
}

test("snapshot: online while the bridge talked in the last 2 minutes, offline after", () => {
  const env = setup();
  assert.equal(snapshot(env.rt).online, false, "never heard");
  heard(env, ["Zed", "alex", "Bob", "alex"]);
  let s = snapshot(env.rt);
  assert.equal(s.online, true);
  assert.deepEqual(s.names, ["alex", "Bob", "Zed"], "sorted, unique");
  assert.equal(s.count, 3);
  assert.equal(s.tps, 19.6);
  env.clock.t += OFFLINE_AFTER_MS + 1;
  s = snapshot(env.rt);
  assert.equal(s.online, false);
  assert.equal(s.count, 0);
  env.bridge.state.lastSyncMs = env.clock.t - 1000; // a sync without a status event also counts
  assert.equal(snapshot(env.rt).online, true);
});

test("labels", () => {
  assert.equal(statName({ online: true, count: 7 }), "🟢 Online: 7");
  assert.equal(statName({ online: false, count: 0 }), "🔴 Server Offline");
  assert.match(tpsLabel(19.9), /smooth/);
  assert.match(tpsLabel(12), /laggy/);
  assert.equal(tpsLabel(null), null);
});

test("first tick posts the board, the player list and renames the stat channel", async () => {
  const env = setup();
  heard(env, ["Steve", "Alex"]);
  const res = await env.rt.status.tick();
  assert.deepEqual(res, { status: true, playerlist: true, renamed: true });
  assert.match(textOf(env.ch.status.sent[0].payload), /ONLINE[\s\S]*\*\*2\/20\*\* players[\s\S]*• Alex\n• Steve/);
  assert.match(textOf(env.ch.playerlist.sent[0].payload), /Players Online - 2\/20/);
  assert.deepEqual(env.ch.stat.renames, ["🟢 Online: 2"]);
  const saved = env.store.settings.get("community.status");
  assert.equal(saved.status.messageId, env.ch.status.sent[0].id);
  assert.equal(saved.playerlist.channelId, env.ch.playerlist.id);
});

test("later ticks edit the same messages; unchanged data is not re-sent for 5 minutes", async () => {
  const env = setup();
  heard(env, ["Steve"]);
  await env.rt.status.tick();
  env.clock.t += 60_000;
  heard(env, ["Steve"]);
  assert.deepEqual(await env.rt.status.tick(), { status: false, playerlist: false, renamed: false });
  heard(env, ["Steve", "Herobrine"]);
  env.clock.t += 60_000;
  const res = await env.rt.status.tick();
  assert.equal(res.status, true);
  assert.equal(env.ch.status.sent.length, 1, "no second message");
  assert.equal(env.ch.status.sent[0].edits.length, 1);
  assert.match(textOf(env.ch.status.sent[0].edits[0]), /Herobrine/);
  assert.equal(res.renamed, false, "renamed less than 10 minutes ago");
  env.clock.t += RENAME_EVERY_MS;
  heard(env, ["Steve", "Herobrine"]);
  assert.equal((await env.rt.status.tick()).renamed, true);
  assert.deepEqual(env.ch.stat.renames, ["🟢 Online: 1", "🟢 Online: 2"]);
});

test("after a restart the bot edits the board it posted before", async () => {
  const env = setup();
  heard(env, ["A"]);
  await env.rt.status.tick();
  const rt2 = createRuntime({ ...env.ctx, log: silentLog }, { client: env.client, now: () => env.clock.t });
  rt2.status.onStatus({ online: ["A", "B"], max: 20, tps: 20 });
  await rt2.status.tick();
  assert.equal(env.ch.status.sent.length, 1);
  assert.equal(env.ch.status.sent[0].edits.length, 1);
});

test("a deleted board is posted again", async () => {
  const env = setup();
  heard(env, ["A"]);
  await env.rt.status.tick();
  await env.ch.status.sent[0].delete();
  env.clock.t += 60_000;
  heard(env, ["A", "B"]);
  await env.rt.status.tick();
  assert.equal(env.ch.status.sent.length, 2);
  assert.equal(env.store.settings.get("community.status").status.messageId, env.ch.status.sent[1].id);
});

test("silent bridge -> offline board and '🔴 Server Offline'", async () => {
  const env = setup();
  heard(env, ["A"]);
  await env.rt.status.tick();
  env.clock.t += RENAME_EVERY_MS + 1;
  await env.rt.status.tick();
  assert.match(textOf(env.ch.status.sent[0].edits.at(-1)), /OFFLINE/);
  assert.match(textOf(env.ch.playerlist.sent[0].edits.at(-1)), /offline/);
  assert.equal(env.ch.stat.renames.at(-1), "🔴 Server Offline");
});

test("status features can be turned off one by one and join info is shown", async () => {
  const env = setup();
  env.store.settings.set("community.config", { status: { playerlistChannelId: false, statChannelId: false, joinInfo: "play.premiumskygen.net:19132" } });
  heard(env, []);
  const res = await env.rt.status.tick();
  assert.deepEqual(res, { status: true, playerlist: false, renamed: false });
  assert.match(textOf(env.ch.status.sent[0].payload), /play\.premiumskygen\.net:19132[\s\S]*Nobody online yet/);
});

test("a long player list is cut with '...and N more'", async () => {
  const env = setup();
  heard(env, Array.from({ length: 150 }, (_, i) => `Player_${String(i).padStart(3, "0")}_LongName`));
  await env.rt.status.tick();
  const field = env.ch.status.sent[0].payload.embeds[0].data.fields[0].value;
  assert.ok(field.length <= 1024);
  assert.match(field, /\.\.\.and \d+ more$/);
});
