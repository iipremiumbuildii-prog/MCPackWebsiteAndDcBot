// /suggest and /suggestion approve|deny.

import { test } from "node:test";
import assert from "node:assert/strict";
import { runSuggest, runSuggestion, SUGGEST_COOLDOWN_MS } from "../src/community/suggestions.js";
import { COLOR } from "../src/community/util.js";
import { setup, fakeUser, fakeMember, fakeCommand, textOf, answer, isEphemeral, P } from "./community.fakes.js";

function suggest(env, user, idea) {
  const member = env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  return fakeCommand({ guild: env.guild, user, member, name: "suggest", opts: { idea } });
}

function decide(env, sub, number, { reason = null, perms = [P.ManageGuild], user = fakeUser("730000000000000099", "staffer") } = {}) {
  const member = env.guild.members.cache.get(user.id) ?? fakeMember(env.guild, user);
  return fakeCommand({ guild: env.guild, user, member, name: "suggestion", sub, opts: { number, reason }, perms });
}

test("/suggest posts a numbered embed with ✅/❌ votes and a thread", async () => {
  const env = setup();
  const user = fakeUser("730000000000000001", "ivy", { now: env.clock.t });
  const i = suggest(env, user, "Add a weekly build battle with a crate key prize");
  await runSuggest(env.rt, i);
  const msg = env.ch.suggestions.sent[0];
  assert.match(textOf(msg.payload), /Suggestion #1[\s\S]*weekly build battle[\s\S]*Open - vote/);
  assert.equal(msg.payload.embeds[0].data.author.name, "ivy");
  assert.deepEqual(msg.payload.allowedMentions, { parse: [] });
  assert.deepEqual(msg.reacts, ["✅", "❌"]);
  assert.match(msg.thread.name, /^#1 Add a weekly/);
  assert.ok(isEphemeral(i.calls[0][1]));
  assert.match(textOf(answer(i)), /Suggestion #1 posted/);
  const rec = env.store.settings.get("community.suggestions");
  assert.equal(rec.next, 2);
  assert.deepEqual(rec.items[0], { n: 1, channelId: env.ch.suggestions.id, messageId: msg.id, threadId: msg.thread.id, authorId: user.id, status: "open", at: env.clock.t });
});

test("/suggest has a cooldown; numbers keep counting", async () => {
  const env = setup();
  const user = fakeUser("730000000000000002", "jo");
  await runSuggest(env.rt, suggest(env, user, "First idea for the server"));
  const again = suggest(env, user, "Second idea for the server");
  await runSuggest(env.rt, again);
  assert.match(textOf(answer(again)), /suggest again in 120 seconds/);
  env.clock.t += SUGGEST_COOLDOWN_MS;
  await runSuggest(env.rt, suggest(env, user, "Second idea for the server"));
  assert.match(textOf(env.ch.suggestions.sent[1].payload), /Suggestion #2/);
});

test("/suggest says so when there's no suggestions channel", async () => {
  const env = setup();
  env.store.settings.set("community.config", { suggestions: { channelId: false } });
  const i = suggest(env, fakeUser("730000000000000003", "kim"), "Something nice for everyone");
  await runSuggest(env.rt, i);
  assert.match(textOf(answer(i)), /Suggestions are off/);
});

test("staff approve: green embed, votes without the bot's own, reason, author pinged in the thread", async () => {
  const env = setup();
  const author = fakeUser("730000000000000004", "lux");
  await runSuggest(env.rt, suggest(env, author, "More generator tiers please"));
  const msg = env.ch.suggestions.sent[0];
  for (let k = 0; k < 4; k++) await msg.react("✅");
  await msg.react("❌");
  const i = decide(env, "approve", 1, { reason: "Coming next update" });
  await runSuggestion(env.rt, i);
  const edited = msg.edits[0].embeds[0].data;
  assert.equal(edited.color, COLOR.ok);
  const fields = Object.fromEntries(edited.fields.map((f) => [f.name, f.value]));
  assert.match(fields.Status, /Approved by <@730000000000000099>/);
  assert.equal(fields.Votes, "✅ 4 • ❌ 1");
  assert.equal(fields.Reason, "Coming next update");
  assert.match(edited.description, /More generator tiers/, "original text kept");
  const note = msg.thread.sent[0].payload;
  assert.match(note.content, /<@730000000000000004> your suggestion was \*\*approved ✅\*\*: Coming next update/);
  assert.deepEqual(note.allowedMentions, { users: ["730000000000000004"] });
  assert.equal(env.store.settings.get("community.suggestions").items[0].status, "approved");
  assert.match(textOf(answer(i)), /#1 approved/);
});

test("deny works, non-staff and unknown numbers are refused", async () => {
  const env = setup();
  await runSuggest(env.rt, suggest(env, fakeUser("730000000000000005", "max"), "Remove all the trees"));
  const member = decide(env, "deny", 1, { perms: [], user: fakeUser("730000000000000006", "nobody") });
  await runSuggestion(env.rt, member);
  assert.match(textOf(answer(member)), /Staff only/);
  const missing = decide(env, "deny", 42);
  await runSuggestion(env.rt, missing);
  assert.match(textOf(answer(missing)), /no suggestion #42/);
  const i = decide(env, "deny", 1);
  await runSuggestion(env.rt, i);
  assert.equal(env.ch.suggestions.sent[0].edits[0].embeds[0].data.color, COLOR.error);
  assert.match(env.ch.suggestions.sent[0].thread.sent[0].payload.content, /denied ❌\*\*\. Thanks for sharing/);
});

test("the staff role from /setup counts as staff", async () => {
  const env = setup();
  env.store.settings.set("discord.staffRoleId", "510000000000000005");
  await runSuggest(env.rt, suggest(env, fakeUser("730000000000000007", "ola"), "A parkour map in spawn"));
  const user = fakeUser("730000000000000008", "helper");
  const member = fakeMember(env.guild, user, ["510000000000000005"]);
  const i = fakeCommand({ guild: env.guild, user, member, name: "suggestion", sub: "approve", opts: { number: 1 } });
  await runSuggestion(env.rt, i);
  assert.match(textOf(answer(i)), /#1 approved/);
});
