// Setup script, --apply: idempotent, additive, records everything, retries rate limits, survives failures.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PermissionFlagsBits as P } from "discord.js";
import { actionsOf, applyTo, createDemoGuild, createFakeGuild, demoDescription, fakeKit, openState, planFor } from "./setup.fakes.js";
import { explain, withRetry } from "../src/setup/apply.js";

const overwritesOf = (ch) => [...ch.permissionOverwrites.cache.values()].map((o) => ({ id: o.id, allow: o.allow.bitfield, deny: o.deny.bitfield }));

test("apply builds everything, and a second run has nothing left to do", async () => {
  const guild = createDemoGuild();
  const first = await applyTo(guild);
  assert.equal(first.result.failed, 0, first.out.join("\n"));
  assert.equal(first.result.skipped, 0, first.out.join("\n"));
  for (const name of ["Owner", "Moderator", "MVP+", "Linked", "Level 50", "Giveaway Ping", "Oceania"]) assert.ok(guild.roleByName(name), name);
  assert.equal(guild.roleByName("Member"), undefined, "the gate role Verified is reused");
  for (const name of ["STAFF", "📣・announcements", "🛡️・mod-logs", "🖥️・mc-console", "Gaming 1", "Music"]) assert.ok(guild.channelByName(name), name);
  const staff = guild.channelByName("STAFF");
  assert.equal(guild.channelByName("🤖・bot-logs").parentId, staff.id, "staff channels go into the new STAFF category");

  const again = await planFor(guild, { state: first.state });
  assert.deepEqual(again.plan.actions.map((a) => a.label), []);
});

test("never deletes, renames or changes existing channels except allow-only grants", async () => {
  const guild = createDemoGuild();
  const before = new Map([...guild.channels.cache.values()].map((c) => [c.id, { name: c.name, parentId: c.parentId, ows: overwritesOf(c) }]));
  const rolesBefore = new Map([...guild.roles.cache.values()].map((r) => [r.id, { name: r.name, perms: r.permissions.bitfield }]));
  await applyTo(guild);
  for (const [id, b] of before) {
    const c = guild.channels.cache.get(id);
    assert.ok(c, `channel ${b.name} still exists`);
    assert.equal(c.name, b.name);
    assert.equal(c.parentId, b.parentId);
    if (["moderator-only", "transcripts"].includes(b.name)) {
      for (const o of b.ows) assert.deepEqual(overwritesOf(c).find((x) => x.id === o.id), o, "old overwrites untouched");
      const added = overwritesOf(c).filter((x) => !b.ows.some((o) => o.id === x.id));
      assert.equal(added.length, 3);
      for (const a of added) assert.equal(a.deny, 0n);
    } else {
      assert.deepEqual(overwritesOf(c), b.ows, `${b.name} overwrites unchanged`);
    }
  }
  for (const [id, r] of rolesBefore) {
    const now = guild.roles.cache.get(id);
    assert.equal(now.name, r.name);
    assert.equal(now.permissions.bitfield, r.perms);
  }
  assert.ok(!guild.calls.some((c) => /delete/i.test(c.method)));
});

test("new channels really get the category's visibility", async () => {
  const guild = createDemoGuild();
  await applyTo(guild);
  const verified = guild.roleByName("Verified").id;
  const ann = overwritesOf(guild.channelByName("📣・announcements"));
  assert.ok(ann.find((o) => o.id === guild.id).deny & P.ViewChannel);
  const v = ann.find((o) => o.id === verified);
  assert.ok(v.allow & P.ViewChannel && v.deny & P.SendMessages);
  const admin = guild.roleByName("Admin").id;
  assert.ok(ann.find((o) => o.id === admin).allow & P.SendMessages);
  const staffChat = overwritesOf(guild.channelByName("📋・staff-chat"));
  assert.ok(!staffChat.some((o) => o.id === verified), "members never see staff channels");
  assert.ok(staffChat.find((o) => o.id === guild.roleByName("Helper").id).allow & P.ViewChannel);
  assert.ok(staffChat.find((o) => o.id === guild.members.me.id).allow & P.ViewChannel);
});

test("role order: new staff/rank roles end up just under the bot, other bots lifted above them", async () => {
  const desc = demoDescription();
  desc.roles.push({ name: "Arcane", botId: "437808476106784770" });
  const guild = createFakeGuild(desc);
  await applyTo(guild);
  const sorted = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id).sort((a, b) => b.rawPosition - a.rawPosition).map((r) => r.name);
  assert.deepEqual(sorted.slice(0, 4), ["PREMIUM SKYGEN", "Arcane", "Owner", "Admin"]);
  assert.ok(sorted.indexOf("Level 5") < sorted.indexOf("Verified"), "level roles above the member role");
  assert.ok(sorted.indexOf("Arcane") < sorted.indexOf("Level 50"), "Arcane can give level roles");
});

test("server settings, AutoMod and messages are applied", async () => {
  const guild = createDemoGuild();
  await applyTo(guild);
  assert.equal(guild.verificationLevel, 2);
  assert.equal(guild.defaultMessageNotifications, 1);
  assert.equal(guild.explicitContentFilter, 2);
  assert.equal(guild.systemChannelId, guild.channelByName("👋・welcome").id);
  assert.equal(guild.afkChannelId, guild.channelByName("AFK").id);
  assert.equal(guild.systemChannelFlags & 1, 1);
  const rules = guild.calls.filter((c) => c.method === "automod.create").map((c) => c.rule);
  assert.equal(rules.length, 4);
  const invites = rules.find((r) => r.name.includes("Invite"));
  assert.equal(invites.exemptChannels[0], guild.channelByName("🤝・partnerships").id);
  // World chat is exempt from every rule (unmoderated tab).
  assert.equal(invites.exemptChannels.length, 2);
  for (const r of rules) assert.equal(r.exemptChannels.at(-1), invites.exemptChannels[1], r.name);
  assert.ok(invites.actions.some((a) => a.metadata.channel === guild.channelByName("🛡️・mod-logs").id));
  assert.ok(invites.exemptRoles.includes(guild.roleByName("Moderator").id));

  const rulesMsgs = [...guild.channelByName("📜・rules").sentMessages.values()];
  assert.equal(rulesMsgs.length, 1);
  assert.equal(rulesMsgs[0].pinned, true, "rules are pinned");
  assert.match(rulesMsgs[0].payload.embeds[0].description, new RegExp(`<#${guild.channelByName("❗・report").id}>`));
  assert.deepEqual(rulesMsgs[0].payload.allowedMentions, { parse: [] });
  assert.equal(guild.channelByName("📖・how-to-join").sentMessages.size, 0, "waits for {ip}/{port}");
  assert.equal(guild.channelByName("💲・donation-items").sentMessages.size, 0, "never posts {edit me}");
  assert.equal(guild.channelByName("👋・welcome").sentMessages.size, 0, "auto: false is never posted");
  const verify = [...guild.channelByName("✅・verify").sentMessages.values()].map((m) => m.payload.content);
  assert.deepEqual(verify, [`verify:${guild.roleByName("Verified").id}`], "only the panel, not the content's verify embed");
  const rr = [...guild.channelByName("📍・reaction-roles").sentMessages.values()];
  assert.equal(rr.length, 3, "intro + 2 panels");
  assert.equal(rr[0].payload.embeds[0].title, "Pick your roles");
});

test("placeholders filled from the environment let the waiting message go out", async () => {
  const guild = createDemoGuild();
  const { content } = await import("./setup.fakes.js");
  await applyTo(guild, { contentData: content({ CONTENT_IP: "play.example.net", CONTENT_PORT: "19132" }) });
  const msg = [...guild.channelByName("📖・how-to-join").sentMessages.values()][0];
  assert.match(msg.payload.embeds[0].description, /play\.example\.net:19132/);
  assert.equal(msg.payload.embeds[0].fields, undefined, "field that requires the empty gamertag is dropped");
});

test("channels where the bot already posted are left alone", async () => {
  const desc = demoDescription();
  desc.channels.find((c) => c.name === "📜・rules").messages = [{ author: "bot" }];
  desc.channels.find((c) => c.name === "✅・verify").messages = [{ author: "someone" }];
  const guild = createFakeGuild(desc);
  const botPosted = new Map([[guild.channelByName("📜・rules").id, { ours: 1, others: 0 }], [guild.channelByName("✅・verify").id, { ours: 0, others: 1 }]]);
  const { plan } = await planFor(guild, { botPosted });
  assert.ok(!actionsOf(plan, "content.post").some((a) => a.key === "rules"));
  const verifyLine = plan.sections.find((s) => s.title.startsWith("PANELS")).lines.find((l) => l.text.includes("verify panel"));
  assert.match(verifyLine.text, /1 message from others/);
});

test("the state file makes re-runs safe and a deleted channel is not re-made", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-setup-"));
  try {
    const file = path.join(dir, "setup-state.json");
    const guild = createDemoGuild();
    const st = openState(file, guild.id);
    await applyTo(guild, { state: st });
    const saved = JSON.parse(fs.readFileSync(file, "utf8")).guilds[guild.id];
    assert.equal(saved.channels.modLogs, guild.channelByName("🛡️・mod-logs").id);
    assert.ok(saved.posts.rules.messageIds.length === 1);
    assert.ok(saved.panels.verify);
    assert.equal(saved.runs.length, 1);

    const trading = guild.channelByName("🤝・trading");
    guild.channels.cache.delete(trading.id); // the owner deletes a channel we made
    guild.roleByName("Media").name = "Content Team"; // and renames a role we made
    const { plan } = await planFor(guild, { state: openState(file, guild.id) });
    assert.deepEqual(plan.actions.map((a) => a.label), []);
    const text = plan.sections.flatMap((s) => s.lines.map((l) => l.text)).join("\n");
    assert.match(text, /🤝・trading was made by an earlier run and deleted since - not re-made/);
    assert.match(text, /@Media already exists \(as @Content Team\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a 429 is retried after the wait Discord asks for", async () => {
  const guild = createDemoGuild();
  guild.failNext("roles.create", Object.assign(new Error("rate limited"), { status: 429, retryAfter: 1500 }));
  const { result, sleeps } = await applyTo(guild);
  assert.equal(result.failed, 0);
  assert.ok(sleeps.includes(1500));
  const sleepsSeen = [];
  await assert.rejects(withRetry(async () => { throw Object.assign(new Error("bad"), { status: 400 }); }, { sleep: async (ms) => sleepsSeen.push(ms) }), /bad/);
  assert.deepEqual(sleepsSeen, [], "a 400 is not retried");
});

test("one failed step doesn't stop the run, and the next run picks it up", async () => {
  const guild = createDemoGuild();
  guild.failNext("channels.create", Object.assign(new Error("Missing Permissions"), { code: 50013, status: 403 }));
  const first = await applyTo(guild);
  assert.equal(first.result.failed, 1);
  assert.ok(first.out.some((l) => l.includes("FAILED") && l.includes("Missing Permissions")));
  assert.equal(guild.channelByName("STAFF"), undefined);
  assert.equal(first.out.filter((l) => l.includes("skipped") && l.includes("category (staff) was not created")).length, 5, "its channels are skipped, not misplaced");
  const second = await applyTo(guild, { state: first.state });
  assert.equal(second.result.failed, 0);
  assert.ok(guild.channelByName("STAFF") && guild.channelByName("📋・staff-chat"));
  assert.equal([...guild.channels.cache.values()].filter((c) => c.name === "📣・announcements").length, 1, "nothing duplicated");
});

test("Community/Onboarding refusals are skipped with a clear message", async () => {
  const guild = createDemoGuild();
  const { out, result } = await applyTo(guild, { community: true });
  assert.equal(result.failed, 0);
  assert.ok(out.some((l) => l.includes("ok") && l.includes("turn on Community")));
  assert.ok(guild.features.includes("COMMUNITY"));
  assert.equal(guild.rulesChannelId, guild.channelByName("📜・rules").id);
  assert.equal(guild.publicUpdatesChannelId, guild.channelByName("moderator-only").id);
  assert.equal(guild.onboarding.enabled, false);
  assert.equal(guild.onboarding.prompts.length, 4);
  assert.ok(guild.onboarding.prompts[0].options.every((o) => o.roles.length === 1 && /^\d+$/.test(o.id)));

  const g2 = createDemoGuild();
  const real = g2.edit;
  g2.edit = async (patch) => {
    if (patch.features) throw Object.assign(new Error("Invalid Form Body: rules channel"), { code: 50035, status: 400 });
    return real(patch);
  };
  g2.editOnboarding = async () => { throw Object.assign(new Error("Onboarding requirements not met"), { code: 350000, status: 400 }); };
  const r2 = await applyTo(g2, { community: true });
  assert.equal(r2.result.failed, 0);
  assert.ok(r2.out.some((l) => l.includes("skipped") && l.includes("Discord refused Community")));
  assert.ok(r2.out.some((l) => l.includes("skipped") && l.includes("Discord refused Onboarding")));
});

test("panels are skipped with a note when the community builders are missing", async () => {
  const guild = createDemoGuild();
  const { plan } = await planFor(guild, { kit: fakeKit({ verify: false, roles: false }) });
  assert.equal(actionsOf(plan, "panel.post").length, 0);
  const text = plan.sections.find((s) => s.title.startsWith("PANELS")).lines.map((l) => l.text).join("\n");
  assert.match(text, /verify panel: skipped - verify panel: verify\.js not found/);
  assert.match(text, /roles panel: skipped - role panels: roles\.js not found/);
});

test("explain() turns Discord errors into plain reasons", () => {
  assert.match(explain({ code: 50013, message: "x" }), /Administrator/);
  assert.match(explain({ code: 30005 }), /250 roles/);
  assert.equal(explain(new Error("boom")), "boom");
});
