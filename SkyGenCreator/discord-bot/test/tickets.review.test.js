// Ticket review fixes, against how Discord really behaves: no Read Message History = an EMPTY history (not an
// error), so the panel must not be posted again every minute; the panel button answers from the cache (a form has
// to be the first answer within 3 seconds); two forms at once make one ticket; a ticket whose first message
// failed is locked away; slow member adds happen after the member's answer; a ticket closed without Manage
// Threads is never "open" again; prune reaches every ticket; transcripts say when Discord hid members' text.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MessageType } from "discord.js";
import { TICKET_KEYS, getState } from "../src/tickets/config.js";
import { isOurPanel } from "../src/tickets/panel.js";
import { HIDDEN_NOTE, messageLines, transcriptFile, transcriptText } from "../src/tickets/manage.js";
import { world, click, submit, answer, nextId, ROLE, MIN, BOT, P } from "./tickets.fakes.js";

const REPORT = { player: "Griefer123", what: "He burned my base", details: "" };
const panelsIn = (ch) => ch.alive().filter((m) => isOurPanel(m, BOT));
const chat = (w, ch, n) => {
  const alex = w.member("alex");
  for (let k = 0; k < n; k++) ch.say(alex, `message ${k}`);
};

async function openTicket(w, who, type = "report", values = REPORT) {
  await w.ctx.tickets.onInteraction(click(w, who, `sgtk:open:${type}`, { channel: w.ch.report }));
  const form = submit(w, who, `sgtk:form:${type}`, values, { channel: w.ch.report });
  await w.ctx.tickets.onInteraction(form);
  return { thread: w.ch.tickets.made.at(-1), form };
}

test("no Read Message History in #report (Discord answers with an empty history): ONE panel, not a new one every minute", async () => {
  const w = world();
  w.ch.report.deny.add(P.ReadMessageHistory);
  for (let k = 0; k < 10; k++) {
    await w.tickets.tick();
    w.clock.t += 2 * MIN;
  }
  assert.equal(w.ch.report.log.length, 1, "posted once");
  assert.equal(panelsIn(w.ch.report).length, 1);
  assert.equal(panelsIn(w.ch.tickets).length, 1, "the other channel is fine");
  assert.ok(w.log.warns().some((t) => /can't read #❗・report \(no Read Message History\)/.test(t)));
  assert.ok(w.log.warns().some((t) => /missing permissions[\s\S]*❗・report: Read Message History/.test(t)));
});

test("a saved panel Discord can't tell us about right now (network error) is never doubled; it moves down later", async () => {
  const w = world();
  await w.tickets.tick();
  const first = panelsIn(w.ch.report)[0];
  chat(w, w.ch.report, 60); // deeper than one read
  const real = w.ch.report.messages.fetch;
  w.ch.report.messages.fetch = async (arg) => {
    if (arg?.message) throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    return real(arg);
  };
  w.clock.t += 6 * MIN;
  await w.tickets.tick();
  assert.deepEqual(panelsIn(w.ch.report), [first], "no second panel while unsure");
  w.ch.report.messages.fetch = real;
  w.clock.t += 2 * MIN;
  await w.tickets.tick();
  assert.ok(first.deleted, "then moved down");
  assert.equal(panelsIn(w.ch.report).length, 1);
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT);
});

test("...but when Discord can't say for 30 minutes, the panel is put back anyway (it must stay findable)", async () => {
  const w = world();
  await w.tickets.tick();
  chat(w, w.ch.report, 60);
  const real = w.ch.report.messages.fetch;
  w.ch.report.messages.fetch = async (arg) => {
    if (arg?.message) throw Object.assign(new Error("Internal Server Error"), { status: 500 });
    return real(arg);
  };
  for (let k = 0; k < 14; k++) {
    w.clock.t += 2 * MIN;
    await w.tickets.tick();
  }
  assert.notEqual(w.ch.report.alive().at(-1).author.id, BOT, "26 minutes unsure: still waiting");
  w.clock.t += 5 * MIN; // 31 minutes since the first unsure check
  await w.tickets.tick();
  assert.equal(w.ch.report.alive().at(-1).author.id, BOT, "back at the bottom");
});

test("the panel button answers from the cache only; the form checks with Discord and links the idle open ticket", async () => {
  const w = world();
  const alex = w.member("alex");
  const { thread } = await openTicket(w, alex);
  w.guild.channels.cache.delete(thread.id); // after a restart an idle (archived) thread isn't cached
  thread.archived = true;
  let fetches = 0;
  const real = w.guild.channels.fetch;
  w.guild.channels.fetch = async (id) => {
    fetches++;
    return id === thread.id ? thread : real(id);
  };
  w.clock.t += 2 * MIN;
  const b = click(w, alex, "sgtk:open:report", { channel: w.ch.report });
  await w.tickets.onInteraction(b);
  assert.deepEqual(b.kinds(), ["modal"], "the form, at once");
  assert.equal(fetches, 0, "no Discord call before the form");

  const f = submit(w, alex, "sgtk:form:report", REPORT, { channel: w.ch.report });
  await w.tickets.onInteraction(f);
  assert.match(answer(f).content, new RegExp(`already have an open Report a Player ticket: <#${thread.id}>`));
  assert.equal(thread.archived, false, "woken up");
  assert.equal(w.ch.tickets.made.length, 1, "no second ticket");
});

test("a cached idle ticket is linked first and woken up after the answer", async () => {
  const w = world();
  const alex = w.member("alex");
  const { thread } = await openTicket(w, alex);
  thread.archived = true;
  const b = click(w, alex, "sgtk:open:report", { channel: w.ch.report });
  let answeredFirst = null;
  thread.setArchived = async (v) => {
    answeredFirst = b.calls.length > 0;
    thread.archived = v;
    return thread;
  };
  await w.tickets.onInteraction(b);
  assert.deepEqual(b.kinds(), ["reply"]);
  assert.equal(answeredFirst, true);
  assert.equal(thread.archived, false);
});

test("two forms of different types sent at the same moment (two devices) make ONE ticket", async () => {
  const w = world();
  const alex = w.member("alex");
  const a = submit(w, alex, "sgtk:form:report", REPORT);
  const b = submit(w, alex, "sgtk:form:support", { topic: "lost items", details: "after a crash" });
  await Promise.all([w.tickets.onInteraction(a), w.tickets.onInteraction(b)]);
  assert.equal(w.ch.tickets.made.length, 1);
  assert.match(answer(b).content, /wait \d+ seconds/);
});

test("the ticket's first message can't be posted: the empty thread is locked away, the member can try again", async () => {
  const w = world();
  const alex = w.member("alex");
  w.ch.tickets.failThreadSend = true;
  const { thread, form } = await openTicket(w, alex);
  assert.match(answer(form).content, /couldn't be opened/);
  assert.equal(thread.locked, true);
  assert.equal(thread.archived, true);
  assert.deepEqual(thread.added, [], "the member was never added to an empty ticket");
  assert.deepEqual(getState(w.store).open, {});
  assert.ok(w.log.warns().some((t) => /couldn't post in report-alex-1/.test(t)));

  w.ch.tickets.failThreadSend = false;
  const { thread: next, form: again } = await openTicket(w, alex);
  assert.notEqual(next, thread, "no cooldown after a failed ticket");
  assert.match(answer(again).content, /Your ticket is open/);
});

test("staff the bot can't ping are added AFTER the member's answer; the member list is fetched with a time limit", async () => {
  const w = world({ botPerms: [P.SendMessages, P.ViewChannel, P.CreatePrivateThreads, P.SendMessagesInThreads, P.ManageThreads, P.EmbedLinks, P.ReadMessageHistory, P.AttachFiles] });
  const sam = w.member("sam", [ROLE.ticketsSupport]);
  const alex = w.member("alex");
  const f = submit(w, alex, "sgtk:form:report", REPORT);
  let addedAtAnswer = null;
  const edit = f.editReply;
  f.editReply = async (p) => {
    addedAtAnswer = [...(w.ch.tickets.made[0]?.added ?? [])];
    return edit(p);
  };
  await w.tickets.onInteraction(f);
  assert.deepEqual(addedAtAnswer, [alex.id]);
  assert.ok(w.ch.tickets.made[0].added.includes(sam.id));
  assert.deepEqual(w.guild.members.fetchArgs, [{ time: 15_000 }]);

  const v = world({ botPerms: [P.SendMessages, P.ViewChannel, P.CreatePrivateThreads, P.SendMessagesInThreads, P.ManageThreads, P.EmbedLinks, P.ReadMessageHistory] });
  v.ctx.state.intents = { members: false, chatBridge: false, limited: true };
  await openTicket(v, v.member("alex"));
  assert.equal(v.guild.members.fetches, 0, "no Server Members Intent: never wait 2 minutes for a member list that won't come");
});

test("a ticket closed without Manage Threads (archived, not locked) is never open again: no second close or transcript", async () => {
  const w = world();
  const alex = w.member("alex");
  const sam = w.member("sam", [ROLE.staffMember]);
  const { thread } = await openTicket(w, alex);
  thread.failEdit = true;
  await w.tickets.onInteraction(click(w, sam, "sgtk:closeyes", { channel: thread }));
  assert.equal(thread.archived, true);
  assert.equal(thread.locked, false);

  for (const id of ["sgtk:close", "sgtk:closeyes", "sgtk:claim"]) {
    const again = click(w, sam, id, { channel: thread, message: thread.log[0] });
    await w.tickets.onInteraction(again);
    assert.match(answer(again).content, /already closed/, id);
  }
  assert.equal(w.ch.transcripts.log.length, 1);
  assert.deepEqual(getState(w.store).open, {});
});

test("open tickets of threads deleted while the bot was off are pruned - all of them, not only the first 25", async () => {
  const w = world();
  const live = Array.from({ length: 25 }, () => nextId());
  const gone = Array.from({ length: 5 }, () => nextId());
  for (const id of live) w.guild.channels.cache.set(id, { id, name: "report-x-1", locked: false, archived: false });
  const open = Object.fromEntries([...live, ...gone].map((id, k) => [id, { userId: "790000000000000001", type: "report", n: k + 1, at: 0, claimedBy: null }]));
  w.store.settings.set(TICKET_KEYS.state, { n: 30, open });
  await w.tickets.tick();
  w.clock.t += 31 * MIN;
  await w.tickets.tick();
  const left = Object.keys(getState(w.store).open);
  assert.equal(left.length, 25);
  for (const id of gone) assert.ok(!left.includes(id), "a deleted thread is dropped");
});

test("the 3-open limit only counts tickets whose thread still exists", async () => {
  const w = world();
  const alex = w.member("alex");
  const open = {};
  for (const type of ["report", "support", "donation"]) open[nextId()] = { userId: alex.id, type, n: 1, at: 0, claimedBy: null };
  w.store.settings.set(TICKET_KEYS.state, { n: 3, open }); // their threads were deleted by hand
  const { form } = await openTicket(w, alex, "appeal", { ign: "Alex", why: "x", unban: "y" });
  assert.match(answer(form).content, /Your ticket is open/);
  assert.deepEqual(Object.values(getState(w.store).open).map((x) => x.type), ["appeal"]);
});

test("transcripts say when Discord hid members' text (no Message Content Intent) and show Discord's thread messages", async () => {
  const at = Date.UTC(2026, 9, 4, 13, 5, 9);
  const hidden = { id: "2", createdTimestamp: at, author: { id: "43", username: "kid", bot: false }, content: "", embeds: [], attachments: new Map(), system: false };
  const added = { id: "3", createdTimestamp: at, author: { id: BOT, username: "bot", bot: true }, content: "", system: true, type: MessageType.RecipientAdd, mentions: { users: new Map([["44", { id: "44", username: "sam" }]]) }, embeds: [], attachments: new Map() };
  assert.match(messageLines(hidden)[0], /kid \(kid, 43\): \(text hidden by Discord - Message Content Intent is off\)/);
  assert.match(messageLines(added)[0], /: \(added sam to the thread\)$/);
  const text = transcriptText({ thread: { name: "report-kid-1" }, ticket: { type: "report", n: 1, userId: "43", at, claimedBy: null }, closedBy: { id: "9", username: "sam" }, closedAt: at, messages: [added, hidden] });
  assert.ok(text.startsWith(HIDDEN_NOTE));

  const w = world();
  const alex = w.member("alex");
  const sam = w.member("sam", [ROLE.ticketsSupport]);
  const { thread } = await openTicket(w, alex);
  thread.say(alex, ""); // what a member's message looks like to a bot without the intent
  await w.tickets.onInteraction(click(w, sam, "sgtk:closeyes", { channel: thread }));
  assert.match(w.ch.transcripts.log[0].files[0].attachment.toString("utf8"), /Message Content Intent/);
  assert.ok(w.log.warns().some((t) => /Message Content Intent/.test(t)));
});

test("a huge transcript is cut on a whole line to fit one Discord file", () => {
  const small = transcriptFile("short\n");
  assert.equal(small.toString("utf8"), "short\n");
  const buf = transcriptFile("one line of text\n".repeat(100), 200);
  assert.ok(buf.length <= 200, String(buf.length));
  const text = buf.toString("utf8");
  assert.match(text, /^(one line of text\n)+\[transcript cut here[^\n]*\n$/);
});

test("the permission report never throws (it is also called without await)", async () => {
  const w = world();
  w.tickets.permissionProblems = async () => {
    throw new Error("boom");
  };
  assert.deepEqual(await w.tickets.reportPerms(true), []);
});

test("members who can't write in threads in #tickets: the owner is told once, the member still gets the form", async () => {
  const w = world();
  const alex = w.member("alex");
  w.ch.tickets.noThreadSend.add(alex.id);
  const b = click(w, alex, "sgtk:open:support", { channel: w.ch.report });
  await w.tickets.onInteraction(b);
  assert.deepEqual(b.kinds(), ["modal"]);
  await w.tickets.onInteraction(click(w, alex, "sgtk:open:report", { channel: w.ch.report }));
  assert.equal(w.log.warns().filter((t) => /Send Messages in Threads/.test(t)).length, 1);
});
