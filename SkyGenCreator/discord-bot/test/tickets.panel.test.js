// Ticket panels: one in ❗・report and one in 🎫・tickets, found by name; saved and reused after a restart (also when
// the saved id was lost); moved to the bottom when buried under 8 messages or after 15 quiet minutes (rate
// limited); a deleted panel comes back; never two panels in one channel; turned off = removed; missing
// permissions logged once, by name.

import { test } from "node:test";
import assert from "node:assert/strict";
import { getState, updateTicketConfig, TICKET_KEYS } from "../src/tickets/config.js";
import { isOurPanel, panelPayload } from "../src/tickets/panel.js";
import { world, buttonIds, textOf, MIN, BOT, P } from "./tickets.fakes.js";

const panelsIn = (ch) => ch.alive().filter((m) => isOurPanel(m, BOT));
const chat = (w, ch, n) => {
  const alex = w.member("alex");
  for (let k = 0; k < n; k++) ch.say(alex, `message ${k}`);
};

test("the panel: four ticket buttons and the ticket explanation", () => {
  const p = panelPayload("PREMIUM SKYGEN");
  assert.deepEqual(buttonIds(p), ["sgtk:open:report", "sgtk:open:support", "sgtk:open:donation", "sgtk:open:appeal"]);
  const text = textOf(p);
  assert.match(text, /PREMIUM SKYGEN Tickets/);
  assert.match(text, /private thread/);
  for (const label of ["Report a Player", "Support", "Purchase \/ Donation", "Ban Appeal"]) assert.match(text, new RegExp(label));
  assert.deepEqual(p.allowedMentions, { parse: [] });
});

test("first check posts ONE panel in #report and ONE in #tickets (found by name); the next check changes nothing", async () => {
  const w = world();
  const res = await w.tickets.tick();
  assert.equal(res.state, "on");
  assert.equal(panelsIn(w.ch.report).length, 1);
  assert.equal(panelsIn(w.ch.tickets).length, 1);
  assert.equal(panelsIn(w.ch.general).length, 0);
  const saved = getState(w.store).panels;
  assert.equal(saved[w.ch.report.id].messageId, panelsIn(w.ch.report)[0].id);
  assert.equal(saved[w.ch.tickets.id].messageId, panelsIn(w.ch.tickets)[0].id);

  w.clock.t += 2 * MIN;
  const again = await w.tickets.tick();
  assert.deepEqual(Object.values(again.results), ["ok", "ok"]);
  assert.equal(w.ch.report.log.length, 1, "nothing new posted");
  assert.equal(w.ch.tickets.log.length, 1);
});

test("after a restart the saved panels are reused - also when the saved ids were lost", async () => {
  const w = world();
  await w.tickets.tick();
  const first = panelsIn(w.ch.report)[0];
  w.restart();
  await w.ctx.tickets.tick();
  assert.equal(w.ch.report.log.length, 1, "no second panel after a restart");

  w.store.settings.set(TICKET_KEYS.state, null); // new data folder
  w.restart();
  await w.ctx.tickets.tick();
  assert.equal(w.ch.report.log.length, 1, "found by its buttons, not posted again");
  assert.equal(getState(w.store).panels[w.ch.report.id].messageId, first.id, "the id is saved again");
});

test("a deleted panel comes back, at most once a minute", async () => {
  const w = world();
  await w.tickets.tick();
  await panelsIn(w.ch.report)[0].delete();
  w.clock.t += 2 * MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report).length, 1, "posted again");

  await panelsIn(w.ch.report)[0].delete();
  w.clock.t += 10_000;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report).length, 0, "not right away again (someone keeps deleting it)");
  w.clock.t += MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report).length, 1);
});

test("buried under 8 messages: moved to the bottom (old one deleted), at most once per 5 minutes", async () => {
  const w = world();
  await w.tickets.tick();
  const first = panelsIn(w.ch.report)[0];
  chat(w, w.ch.report, 7);
  w.clock.t += MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report)[0], first, "7 messages below it: stays");

  chat(w, w.ch.report, 1);
  w.clock.t += MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report)[0], first, "posted 2 minutes ago: a re-post waits until 5 minutes have passed");
  w.clock.t += 3 * MIN;
  await w.tickets.tick();
  const moved = panelsIn(w.ch.report);
  assert.equal(moved.length, 1, "never two panels");
  assert.notEqual(moved[0], first);
  assert.ok(first.deleted, "the buried one is deleted");
  assert.equal(w.ch.report.alive().at(-1), moved[0], "the new one is the last message");
  assert.equal(w.ch.report.alive().filter((m) => !m.deleted && m.author.id !== BOT).length, 8, "members' messages are never touched");

  chat(w, w.ch.report, 9);
  w.clock.t += MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report)[0], moved[0], "rate limited: not again within 5 minutes");
  w.clock.t += 5 * MIN;
  await w.tickets.tick();
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT, "moved down again");
  assert.equal(panelsIn(w.ch.report).length, 1);
});

test("the bury limit can be changed; a deeply buried (unseen) panel is replaced too", async () => {
  const w = world();
  await updateTicketConfig(w.store, { buryAfter: 3 });
  await w.tickets.tick();
  chat(w, w.ch.report, 3);
  w.clock.t += 5 * MIN;
  await w.tickets.tick();
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT);

  const before = panelsIn(w.ch.report)[0];
  chat(w, w.ch.report, 60); // further back than one read
  w.clock.t += 6 * MIN;
  await w.tickets.tick();
  assert.ok(before.deleted);
  assert.equal(panelsIn(w.ch.report).length, 1);
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT);
});

test("quiet channel: a panel that isn't the last message moves down after 15 quiet minutes", async () => {
  const w = world();
  await w.tickets.tick();
  chat(w, w.ch.report, 2);
  w.clock.t += 10 * MIN;
  await w.tickets.tick();
  assert.notEqual(w.ch.report.alive().at(-1).author.id, BOT, "still chatting recently");
  w.clock.t += 6 * MIN;
  await w.tickets.tick();
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT);
  assert.equal(panelsIn(w.ch.report).length, 1);
});

test("never two of our panels in a channel: extra copies are deleted; other bots' messages are left alone", async () => {
  const w = world();
  await w.tickets.tick();
  const kept = panelsIn(w.ch.tickets)[0];
  const ticketTool = { id: "730000000000000001", username: "Ticket Tool", bot: true };
  const theirs = w.ch.tickets.post({ content: "Ticket Tool panel", components: [] }, ticketTool);
  await w.ch.tickets.send(panelPayload()); // a stray second panel of ours
  await w.tickets.tick();
  assert.deepEqual(panelsIn(w.ch.tickets), [kept]);
  assert.equal(theirs.deleted, false);
});

test("turning tickets off removes both panels; on posts them again; a changed channel moves the panel", async () => {
  const w = world();
  await w.tickets.tick();
  await updateTicketConfig(w.store, { enabled: false });
  const off = await w.tickets.tick();
  assert.equal(off.state, "off");
  assert.equal(panelsIn(w.ch.report).length + panelsIn(w.ch.tickets).length, 0);
  assert.deepEqual(getState(w.store).panels, {});

  await updateTicketConfig(w.store, { enabled: true, reportChannelId: w.ch.general.id });
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.general).length, 1, "the chosen report channel");
  assert.equal(panelsIn(w.ch.report).length, 0);
  assert.equal(panelsIn(w.ch.tickets).length, 1);
});

test("missing permissions: ONE clear log line naming them (not every minute); the panel is still kept up", async () => {
  const w = world();
  for (const p of [P.CreatePrivateThreads, P.ManageThreads]) w.ch.tickets.deny.add(p);
  w.ch.transcripts.deny.add(P.AttachFiles);
  w.ch.report.failRead = true; // no Read Message History
  await w.tickets.tick();
  const warns = w.log.warns();
  const perm = warns.filter((t) => /missing permissions/.test(t));
  assert.equal(perm.length, 1);
  assert.match(perm[0], /🎫・tickets: Create Private Threads, Manage Threads/);
  assert.match(perm[0], /transcripts: Attach Files/);
  assert.match(perm[0], /owner has to grant/);
  assert.ok(warns.some((t) => /Read Message History/.test(t)));
  assert.equal(panelsIn(w.ch.report).length, 1, "history unreadable: a panel is still posted");

  w.clock.t += 2 * MIN;
  await w.tickets.tick();
  assert.equal(w.log.warns().filter((t) => /missing permissions/.test(t)).length, 1, "not repeated");
  assert.equal(w.ch.report.log.length, 1, "the saved panel still exists: nothing new");
});

test("a failed post is retried later, not every tick", async () => {
  const w = world();
  w.ch.report.failSend = true;
  await w.tickets.tick();
  assert.ok(w.log.warns().some((t) => /can't post the ticket panel in #❗・report/.test(t)));
  w.ch.report.failSend = false;
  w.clock.t += MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report).length, 0, "waits after a failure");
  w.clock.t += 5 * MIN;
  await w.tickets.tick();
  assert.equal(panelsIn(w.ch.report).length, 1);
});

test("checks run one at a time and do nothing before the client is ready", async () => {
  const w = world();
  w.ctx.client.isReady = () => false;
  assert.equal((await w.tickets.tick()).state, "not ready");
  w.ctx.client.isReady = () => true;
  const [a, b] = await Promise.all([w.tickets.tick(), w.tickets.tick()]);
  assert.equal(a, b, "the second call joins the running check");
  assert.equal(panelsIn(w.ch.report).length, 1);
});
