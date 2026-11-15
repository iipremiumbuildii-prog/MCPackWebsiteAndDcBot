// Ticket flow: panel button -> form -> private thread under 🎫・tickets with the member added and the staff roles
// pinged; one open ticket per type, cooldown and limits; Claim / Close for staff only; closing saves a transcript
// file in #transcripts and locks + archives the thread; buttons keep working after a restart (and with a lost
// state); missing permissions are told to the member and logged once for the owner.

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { ChannelType, Events } from "discord.js";
import { TICKET_KEYS, getState, threadName, typeFromThreadName } from "../src/tickets/config.js";
import { messageLines, transcriptText } from "../src/tickets/manage.js";
import { wireTickets } from "../src/tickets/index.js";
import { wireClient } from "../src/discord/gateway.js";
import { world, click, submit, answer, textOf, buttonIds, isEphemeral, ROLE, MIN, BOT, P } from "./tickets.fakes.js";

const REPORT = { player: "Griefer123", what: "He burned my base\nand took my gens", details: "https://clips.example/1" };

/** Presses the panel button and sends the form. -> { thread, button, form } */
async function openTicket(w, who, type = "report", values = REPORT) {
  const button = click(w, who, `sgtk:open:${type}`, { channel: w.ch.report });
  await w.tickets.onInteraction(button);
  const form = submit(w, who, `sgtk:form:${type}`, values, { channel: w.ch.report });
  await w.tickets.onInteraction(form);
  return { thread: w.ch.tickets.made.at(-1), button, form };
}

const opening = (thread) => thread.log[0];

test("panel button shows the form; sending it opens a PRIVATE thread with the member added and staff pinged", async () => {
  const w = world();
  const alex = w.member("alex", [ROLE.verified]);
  const button = click(w, alex, "sgtk:open:report", { channel: w.ch.report });
  assert.equal(await w.tickets.onInteraction(button), true);
  assert.deepEqual(button.kinds(), ["modal"]);
  const modal = button.calls[0][1].toJSON();
  assert.equal(modal.custom_id, "sgtk:form:report");
  assert.equal(modal.components.length, 3);
  assert.deepEqual(modal.components.map((c) => c.component.custom_id), ["player", "what", "details"]);
  assert.equal(modal.components[2].component.required, false);

  const form = submit(w, alex, "sgtk:form:report", REPORT, { channel: w.ch.report });
  await w.tickets.onInteraction(form);
  const thread = w.ch.tickets.made[0];
  assert.equal(thread.name, "report-alex-1");
  assert.equal(thread.opts.type, ChannelType.PrivateThread);
  assert.equal(thread.opts.invitable, false);
  assert.deepEqual(thread.added, [alex.id]);
  const first = opening(thread);
  for (const id of [alex.id]) assert.match(first.content, new RegExp(`<@${id}>`));
  for (const r of [ROLE.staffMember, ROLE.moderator, ROLE.ticketsSupport, ROLE.ticketsAdmin]) assert.match(first.content, new RegExp(`<@&${r}>`));
  assert.doesNotMatch(first.content, new RegExp(`<@&(${ROLE.verified}|${ROLE.donator}|${ROLE.ticketTool})>`), "only staff roles");
  assert.deepEqual(first.allowedMentions.users, [alex.id]);
  assert.equal(first.allowedMentions.roles.length, 4);
  const text = textOf(first);
  assert.match(text, /Report a Player - ticket #1/);
  assert.match(text, /Griefer123/);
  assert.match(text, /burned my base\nand took my gens/);
  assert.deepEqual(buttonIds(first), ["sgtk:claim", "sgtk:close"]);
  const reply = answer(form);
  assert.ok(isEphemeral(form.calls[0][1]), "deferred privately");
  assert.match(reply.content, new RegExp(`<#${thread.id}>`));
  assert.deepEqual(getState(w.store).open[thread.id], { userId: alex.id, type: "report", n: 1, at: w.clock.t, claimedBy: null });
});

test("one open ticket per type (pressing again links it); another type after the 1 minute cooldown; max 3 open", async () => {
  const w = world();
  const alex = w.member("alex");
  const { thread } = await openTicket(w, alex, "report");
  const again = click(w, alex, "sgtk:open:report", { channel: w.ch.tickets });
  await w.tickets.onInteraction(again);
  assert.deepEqual(again.kinds(), ["reply"], "no form");
  assert.match(answer(again).content, new RegExp(`already have an open Report a Player ticket: <#${thread.id}>`));

  const soon = click(w, alex, "sgtk:open:support", { channel: w.ch.tickets });
  await w.tickets.onInteraction(soon);
  assert.match(answer(soon).content, /wait \d+ seconds/);

  w.clock.t += MIN;
  await openTicket(w, alex, "support", { topic: "lost items", details: "after a crash" });
  w.clock.t += MIN;
  await openTicket(w, alex, "donation", { ign: "Alex", what: "2nd Level Donator" });
  w.clock.t += MIN;
  const { form } = await openTicket(w, alex, "appeal", { ign: "Alex", why: "x", unban: "y" });
  assert.match(answer(form).content, /3 open tickets/);
  assert.equal(w.ch.tickets.made.length, 3);
  assert.deepEqual(w.ch.tickets.made.map((t) => t.name), ["report-alex-1", "support-alex-2", "donation-alex-3"]);
});

test("a double-sent form never makes two threads", async () => {
  const w = world();
  const alex = w.member("alex");
  const a = submit(w, alex, "sgtk:form:report", REPORT);
  const b = submit(w, alex, "sgtk:form:report", REPORT);
  await Promise.all([w.tickets.onInteraction(a), w.tickets.onInteraction(b)]);
  assert.equal(w.ch.tickets.made.length, 1);
});

test("Claim is staff only; a staff member claims once and the button shows who", async () => {
  const w = world();
  const alex = w.member("alex");
  const sam = w.member("sam", [ROLE.ticketsSupport]);
  const { thread } = await openTicket(w, alex);
  const msg = opening(thread);

  const nope = click(w, alex, "sgtk:claim", { channel: thread, message: msg });
  await w.tickets.onInteraction(nope);
  assert.match(answer(nope).content, /Only staff/);

  const claim = click(w, sam, "sgtk:claim", { channel: thread, message: msg });
  await w.tickets.onInteraction(claim);
  const upd = answer(claim);
  assert.equal(claim.calls[0][0], "update");
  const row = upd.components[0].toJSON();
  assert.equal(row.components[0].disabled, true);
  assert.match(row.components[0].label, /Claimed by sam/);
  assert.match(textOf(upd), new RegExp(`Claimed by: <@${sam.id}>`));
  assert.equal(getState(w.store).open[thread.id].claimedBy, sam.id);
  assert.match(thread.log.at(-1).content, new RegExp(`<@${sam.id}> claimed this ticket. <@${alex.id}>`));

  const mod = w.member("mo", [ROLE.moderator]);
  const twice = click(w, mod, "sgtk:claim", { channel: thread, message: msg });
  await w.tickets.onInteraction(twice);
  assert.match(answer(twice).content, /already claimed/);
});

test("Close: staff only, asks first, then a transcript file in #transcripts and the thread locked + archived", async () => {
  const w = world();
  const alex = w.member("alex");
  const sam = w.member("sam", [ROLE.staffMember]);
  const { thread } = await openTicket(w, alex);
  thread.say(alex, "here is a screenshot");
  w.clock.t += 5 * MIN;
  thread.say(sam, "thanks, he is banned");

  const nope = click(w, alex, "sgtk:close", { channel: thread });
  await w.tickets.onInteraction(nope);
  assert.match(answer(nope).content, /Only staff/);

  const ask = click(w, sam, "sgtk:close", { channel: thread });
  await w.tickets.onInteraction(ask);
  assert.ok(isEphemeral(ask.calls[0][1]));
  assert.deepEqual(buttonIds(answer(ask)), ["sgtk:closeyes"]);
  assert.equal(thread.locked, false, "nothing happens before the confirm");

  const yes = click(w, sam, "sgtk:closeyes", { channel: thread });
  await w.tickets.onInteraction(yes);
  assert.match(answer(yes).content, /Ticket closed. Transcript saved in/);
  assert.equal(thread.locked, true);
  assert.equal(thread.archived, true);
  assert.deepEqual(getState(w.store).open, {});

  const saved = w.ch.transcripts.log;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].files[0].name, "report-alex-1.txt");
  const text = saved[0].files[0].attachment.toString("utf8");
  assert.match(text, /^Ticket: report-alex-1 \(#1\)/);
  assert.match(text, /Type: Report a Player/);
  assert.match(text, /Griefer123/, "the form answers are in it");
  assert.match(text, /alex \(alex, \d+\): here is a screenshot/);
  assert.match(text, /sam \(sam, \d+\): thanks, he is banned/);
  assert.ok(text.indexOf("here is a screenshot") < text.indexOf("thanks, he is banned"), "oldest first");
  assert.match(textOf(saved[0]), new RegExp(`Closed by: <@${sam.id}>`));
  assert.deepEqual(saved[0].allowedMentions, { parse: [] });
  assert.match(textOf(thread.log.at(-1)), /Ticket closed/);

  const again = click(w, sam, "sgtk:closeyes", { channel: thread });
  await w.tickets.onInteraction(again);
  assert.match(answer(again).content, /already closed/);

  w.clock.t += MIN;
  const { thread: next } = await openTicket(w, alex);
  assert.equal(next.name, "report-alex-2", "a closed ticket doesn't block a new one");
});

test("Manage Threads or the bot's staff role also count as ticket staff; no lock permission = archived only", async () => {
  const w = world();
  const alex = w.member("alex");
  const helper = w.member("helper");
  const { thread } = await openTicket(w, alex);
  thread.failEdit = true;
  const yes = click(w, helper, "sgtk:closeyes", { channel: thread, perms: [P.ManageThreads] });
  await w.tickets.onInteraction(yes);
  assert.match(answer(yes).content, /couldn't be locked/);
  assert.equal(thread.archived, true);
  assert.equal(thread.locked, false);
});

test("the buttons keep working after a restart, and even when the saved state was lost", async () => {
  const w = world();
  const alex = w.member("alex");
  const sam = w.member("sam", [ROLE.ticketsAdmin]);
  const { thread } = await openTicket(w, alex);
  w.restart();
  const claim = click(w, sam, "sgtk:claim", { channel: thread, message: opening(thread) });
  await w.ctx.tickets.onInteraction(claim);
  assert.equal(getState(w.store).open[thread.id].claimedBy, sam.id);

  w.store.settings.set(TICKET_KEYS.state, null);
  w.restart();
  const yes = click(w, sam, "sgtk:closeyes", { channel: thread });
  await w.ctx.tickets.onInteraction(yes);
  assert.equal(thread.locked, true, "recognised by its name and owner");
  assert.equal(w.ch.transcripts.log.length, 1);
});

test("a thread deleted by hand doesn't block a new ticket", async () => {
  const w = world();
  const alex = w.member("alex");
  const { thread } = await openTicket(w, alex);
  w.guild.channels.cache.delete(thread.id);
  w.clock.t += MIN;
  const { thread: next } = await openTicket(w, alex);
  assert.notEqual(next, thread);
  assert.equal(Object.keys(getState(w.store).open).length, 1);
});

test("missing Create Private Threads: the member is told, the owner gets one clear log line", async () => {
  const w = world();
  w.ch.tickets.deny.add(P.CreatePrivateThreads);
  const alex = w.member("alex");
  const b1 = click(w, alex, "sgtk:open:support");
  await w.tickets.onInteraction(b1);
  assert.match(answer(b1).content, /can't be opened right now/);
  assert.deepEqual(b1.kinds(), ["reply"], "no form when it can't work");
  const b2 = click(w, alex, "sgtk:open:support");
  await w.tickets.onInteraction(b2);
  const lines = w.log.warns().filter((t) => /missing permissions/.test(t));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Create Private Threads/);
  assert.equal(w.ch.tickets.made.length, 0);
});

test("a member who can't see #tickets is told instead of getting an invisible ticket", async () => {
  const w = world();
  const alex = w.member("alex");
  w.ch.tickets.hiddenFrom.add(alex.id);
  const b = click(w, alex, "sgtk:open:report", { channel: w.ch.report });
  await w.tickets.onInteraction(b);
  assert.match(answer(b).content, /can't see/);
});

test("staff roles the bot can't ping are added to the thread one by one", async () => {
  const w = world({ botPerms: [P.SendMessages, P.ViewChannel, P.CreatePrivateThreads, P.SendMessagesInThreads, P.ManageThreads, P.EmbedLinks, P.ReadMessageHistory, P.AttachFiles] });
  const sam = w.member("sam", [ROLE.ticketsSupport]);
  const mo = w.member("mo", [ROLE.moderator]);
  const alex = w.member("alex");
  const { thread } = await openTicket(w, alex);
  assert.deepEqual(new Set(thread.added), new Set([alex.id, sam.id, mo.id]));
  assert.ok(w.log.warns().some((t) => /can't ping/.test(t)));
});

test("tickets off: the button says so; other buttons and other servers are left alone", async () => {
  const w = world();
  const alex = w.member("alex");
  assert.equal(await w.tickets.onInteraction(click(w, alex, "sgc:v")), false);
  assert.equal(await w.tickets.onInteraction(click(w, alex, "sgcode:ok:x")), false);
  const other = click(w, alex, "sgtk:open:report", { guildId: "799999999999999999" });
  assert.equal(await w.tickets.onInteraction(other), true);
  assert.match(answer(other).content, /own server/);

  w.store.settings.set(TICKET_KEYS.config, { enabled: false });
  const off = click(w, alex, "sgtk:open:report");
  await w.tickets.onInteraction(off);
  assert.match(answer(off).content, /closed right now/);
  const old = click(w, alex, "sgtk:open:nonsense");
  await w.tickets.onInteraction(old);
  assert.match(answer(old).content, /isn't used any more/);
});

test("too many tickets at once (raid): new ones pause", async () => {
  const w = world();
  for (let k = 0; k < 15; k++) await openTicket(w, w.member(`user${k}`));
  assert.equal(w.ch.tickets.made.length, 15);
  const { form } = await openTicket(w, w.member("late"));
  assert.match(answer(form).content, /try again in a few minutes/);
  w.clock.t += 11 * MIN;
  await openTicket(w, w.member("later"));
  assert.equal(w.ch.tickets.made.length, 16);
});

test("form answers full of markdown stay inside Discord's field limit", async () => {
  const w = world();
  const { thread } = await openTicket(w, w.member("alex"), "report", { player: "x", what: "*".repeat(1000), details: "_".repeat(1000) });
  const fields = opening(thread).embeds[0].toJSON().fields;
  for (const f of fields) assert.ok(f.value.length <= 1024, `${f.name}: ${f.value.length}`);
});

test("wired into the bot: the Discord client hands ticket buttons to ctx.tickets; detach cleans up", async () => {
  const w = world();
  const detach = wireTickets(w.ctx, { now: () => w.clock.t, tickMs: 3_600_000 });
  const client = new EventEmitter();
  wireClient(client, w.ctx, new Map());
  const b = Object.assign(click(w, w.member("alex"), "sgtk:open:report", { channel: w.ch.report }), { isChatInputCommand: () => false, isAutocomplete: () => false, inGuild: () => true });
  client.emit(Events.InteractionCreate, b);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(b.kinds(), ["modal"], "only the ticket handler answered");
  detach();
  assert.equal(w.ctx.tickets, null);
});

test("thread names and transcript lines", () => {
  assert.equal(threadName("report", { username: "Alex_The.Great" }, 12), "report-alexthegreat-12");
  assert.equal(threadName("appeal", { username: "ツ" }, 3), "appeal-user-3");
  assert.equal(typeFromThreadName("donation-bob-4"), "donation");
  assert.equal(typeFromThreadName("general-chat"), null);
  const msg = {
    id: "1",
    createdTimestamp: Date.UTC(2026, 9, 4, 13, 5, 9),
    author: { id: "42", username: "bob", bot: false },
    member: { displayName: "Bobby" },
    content: "line one\nline two",
    embeds: [{ data: { title: "T", description: "D", fields: [{ name: "F", value: "V" }] } }],
    attachments: new Map([["a", { name: "proof.png", url: "https://cdn.example/proof.png" }]]),
  };
  assert.deepEqual(messageLines(msg), [
    "[2026-10-04 13:05:09 UTC] Bobby (bob, 42): line one\n    line two",
    "    [embed] T - D",
    "    - F: V",
    "    [file] proof.png https://cdn.example/proof.png",
  ]);
  const text = transcriptText({ thread: { name: "report-bob-1" }, ticket: { type: "report", n: 1, userId: "42", at: 0, claimedBy: null }, closedBy: { id: BOT, username: "x", bot: true }, closedAt: 0, messages: [msg] });
  assert.match(text, /Claimed by: nobody/);
  assert.match(text, /Messages: 1\n/);
});
