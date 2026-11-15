// Setup script, planning: read-only, finds the verify gate, matches names, copies category visibility.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PermissionFlagsBits as P, ChannelType } from "discord.js";
import { actionsOf, bp, createDemoGuild, createFakeGuild, demoDescription, fakeKit, lines, planFor } from "./setup.fakes.js";
import { normName } from "../src/setup/names.js";
import { computeRoleOrder } from "../src/setup/plan-roles.js";
import { resolveParts } from "../src/setup/plan.js";

const ALLOWED_KINDS = new Set(["role.create", "role.order", "channel.create", "overwrite.add", "guild.edit", "automod.create", "community.enable", "onboarding.edit", "content.post", "panel.post"]);

test("normName ignores emoji, ・, dashes and case but keeps +", () => {
  assert.equal(normName("📣・Announcements"), "announcements");
  assert.equal(normName("🎮🆕・realm-updates"), "realmupdates");
  assert.equal(normName("VIP+"), "vip+");
  assert.notEqual(normName("MVP+"), normName("MVP"));
  assert.equal(normName("⬆️・level-ups"), normName("level ups"));
});

test("planning never calls Discord and only uses additive action kinds", async () => {
  const guild = createDemoGuild();
  const { plan } = await planFor(guild);
  assert.deepEqual(guild.calls, []);
  assert.ok(plan.actions.length > 40);
  for (const a of plan.actions) assert.ok(ALLOWED_KINDS.has(a.kind), a.kind);
});

test("the verify-gate role is discovered from overwrites and reused as Member", async () => {
  const { plan, snap } = await planFor(createDemoGuild());
  assert.equal(plan.gate.role.name, "Verified");
  assert.equal(plan.gate.hidesVerify, true);
  const created = actionsOf(plan, "role.create").map((a) => a.role.name);
  assert.ok(!created.includes("Member"), "Member must not be created when a gate role exists");
  assert.ok(!created.includes("Server Booster"));
  for (const n of ["Owner", "Admin", "Moderator", "Helper", "Media", "MVP+", "MVP", "VIP+", "VIP", "Linked", "Level 5", "Level 50", "Giveaway Ping", "Xbox", "Europe"]) assert.ok(created.includes(n), n);
  assert.equal(plan.bindings.roles.member, snap.roles.find((r) => r.name === "Verified").id);
  assert.ok(lines(plan, "ROLES").some((l) => l.includes("Member -> @Verified")));
});

test("the gate is found by name-agnostic overwrites, not by the role name", async () => {
  const desc = demoDescription();
  desc.roles[2].name = "✨ Citizen";
  for (const c of desc.channels) for (const o of c.overwrites ?? []) if (o.role === "Verified") o.role = "✨ Citizen";
  const { plan } = await planFor(createFakeGuild(desc));
  assert.equal(plan.gate.role.name, "✨ Citizen");
});

test("existing roles and channels are matched by normalised name and never re-made", async () => {
  const desc = demoDescription();
  desc.roles.push({ name: "mods" }, { name: "🎮 XBOX" }, { name: "Giveaways" });
  desc.channels.push({ name: "announcements", parent: "IMPORTANT CHANNELS", sync: true }, { name: "music", type: "voice", parent: "VOICE CHANNELS", sync: true });
  const { plan } = await planFor(createFakeGuild(desc));
  const roles = actionsOf(plan, "role.create").map((a) => a.role.name);
  const chans = actionsOf(plan, "channel.create").map((a) => a.channel.name);
  assert.ok(!roles.includes("Moderator") && !roles.includes("Xbox") && !roles.includes("Giveaway Ping"));
  assert.ok(!chans.includes("📣・announcements") && !chans.includes("Music"));
  assert.ok(lines(plan, "ROLES").some((l) => l.includes("@Moderator already exists (as @mods)")));
});

test("new channels copy their category's visibility; read-only and chat modes adjust only Send", async () => {
  const { plan, snap } = await planFor(createDemoGuild());
  const gate = snap.roles.find((r) => r.name === "Verified").id;
  const ch = (name) => actionsOf(plan, "channel.create").find((a) => a.channel.name === name);
  const ann = ch("📣・announcements");
  const everyone = ann.channel.overwrites.find((o) => o.target.id === snap.everyone.id);
  const member = ann.channel.overwrites.find((o) => o.target.id === gate);
  assert.ok(everyone.deny & P.ViewChannel);
  assert.ok(member.allow & P.ViewChannel);
  assert.ok(member.deny & P.SendMessages, "read-only for members");
  assert.ok(ann.channel.overwrites.some((o) => o.target.role === "admin" && o.allow & P.SendMessages), "admins can still post");
  assert.equal(ann.channel.type, ChannelType.GuildText, "no Community -> text channel");
  assert.equal(ann.parent.id, snap.channels.find((c) => c.name === "IMPORTANT CHANNELS").id);
  const trading = ch("🤝・trading");
  const tm = trading.channel.overwrites.find((o) => o.target.id === gate);
  assert.ok(tm.allow & P.ViewChannel && !(tm.deny & P.SendMessages));
  assert.equal(trading.channel.rateLimitPerUser, 30);
  const gaming = ch("Gaming 1");
  assert.equal(gaming.channel.type, ChannelType.GuildVoice);
  assert.ok(gaming.channel.overwrites.find((o) => o.target.id === snap.everyone.id).deny & P.ViewChannel);
});

test("the STAFF category is private to staff roles + the bot; mc-console to admins only", async () => {
  const { plan, snap } = await planFor(createDemoGuild());
  const cat = actionsOf(plan, "channel.create").find((a) => a.category);
  assert.equal(cat.channel.name, "STAFF");
  const targets = cat.channel.overwrites.map((o) => o.target.role ?? (o.target.id === snap.everyone.id ? "@everyone" : o.target.id === snap.me.id ? "bot" : o.target.id));
  assert.deepEqual(targets, ["@everyone", "owner", "admin", "moderator", "helper", "bot"]);
  const logs = actionsOf(plan, "channel.create").find((a) => a.channel.name === "🛡️・mod-logs");
  assert.deepEqual(logs.parent, { key: "staff" });
  const consoleCh = actionsOf(plan, "channel.create").find((a) => a.channel.name === "🖥️・mc-console");
  const roles = consoleCh.channel.overwrites.filter((o) => o.target.role).map((o) => o.target.role);
  assert.deepEqual(roles, ["owner", "admin"]);
});

test("existing channels' overwrites are only ever extended by allow-only grants for new roles", async () => {
  const { plan } = await planFor(createDemoGuild());
  const grants = actionsOf(plan, "overwrite.add");
  assert.deepEqual([...new Set(grants.map((g) => g.channel))].sort(), ["moderatorOnly", "transcripts"]);
  for (const g of grants) {
    assert.ok(["admin", "moderator", "helper"].includes(g.target.role), "Owner has Administrator and needs no grant");
    assert.equal(g.allow, P.ViewChannel | P.SendMessages | P.ReadMessageHistory);
  }
});

test("server settings only get stricter; join messages go off only when the bot welcomes", async () => {
  const desc = demoDescription();
  desc.settings.verificationLevel = 3; // High - stricter than Medium
  const guild = createFakeGuild(desc);
  const { plan } = await planFor(guild);
  const edit = actionsOf(plan, "guild.edit")[0];
  assert.equal(edit.patch.verificationLevel, undefined);
  assert.equal(edit.patch.defaultMessageNotifications, 1);
  assert.equal(edit.patch.explicitContentFilter, 2);
  assert.equal(edit.patch.systemChannelFlags & 1, 1);
  assert.deepEqual(edit.refs, { systemChannel: "welcome", afkChannel: "afk" });
  assert.ok(lines(plan, "SERVER SETTINGS").some((l) => l.includes("stricter than the blueprint - kept")));
  const { plan: noWelcome } = await planFor(createFakeGuild(demoDescription()), { kit: fakeKit({ welcome: false }) });
  assert.equal(actionsOf(noWelcome, "guild.edit")[0].patch.systemChannelFlags, undefined);
});

test("AutoMod: one-per-server kinds that exist are kept, the rest added with alerts and exemptions", async () => {
  const desc = demoDescription();
  desc.automod = [{ name: "Block spam", triggerType: 3 }];
  const { plan } = await planFor(createFakeGuild(desc));
  const rules = actionsOf(plan, "automod.create").map((a) => a.rule);
  assert.deepEqual(rules.map((r) => r.name), ["SkyGen - Mention spam", "SkyGen - Bad words", "SkyGen - Invite links"]);
  const invites = rules.find((r) => r.name.includes("Invite"));
  assert.deepEqual(invites.exemptChannels, ["partnerships", "realmChat"]);
  // World chat is unmoderated: every SkyGen rule leaves it alone.
  for (const r of rules) assert.ok(r.exemptChannels.includes("realmChat"), r.name);
  assert.ok(invites.actions.some((a) => a.type === 2 && a.channel === "modLogs"));
  assert.ok(lines(plan, "AUTOMOD").some((l) => l.includes('already has a Spam rule ("Block spam")')));
  const mention = rules.find((r) => r.name.includes("Mention"));
  assert.equal(mention.triggerMetadata.mentionTotalLimit, 5);
  assert.ok(mention.actions.some((a) => a.type === 3 && a.metadata.durationSeconds === 600));
});

test("a server without a verify gate keeps channels public and gets a Member role", async () => {
  const desc = demoDescription();
  desc.roles = desc.roles.filter((r) => r.name !== "Verified");
  desc.channels = desc.channels.map((c) => ({ ...c, overwrites: c.overwrites ? [] : undefined }));
  const { plan } = await planFor(createFakeGuild(desc));
  assert.equal(plan.gate, null);
  assert.ok(actionsOf(plan, "role.create").some((a) => a.role.name === "Member"));
  const faq = actionsOf(plan, "channel.create").find((a) => a.channel.name === "❓・faq");
  assert.ok(faq.channel.overwrites.every((o) => !(o.deny & P.ViewChannel)), "no View deny on a public server");
});

test("warns when the bot's role is below roles it must hand out", async () => {
  const desc = demoDescription();
  const bot = desc.roles.shift();
  desc.roles.push(bot); // bot role at the bottom, below Verified
  const { plan } = await planFor(createFakeGuild(desc));
  assert.ok(lines(plan, "ROLES").some((l) => l.startsWith("!") && l.includes("is BELOW @Verified")));
});

test("--only limits the plan to those parts; unknown parts are rejected", async () => {
  const { plan } = await planFor(createDemoGuild(), { parts: resolveParts(["roles"]) });
  assert.ok(plan.actions.length > 0);
  assert.ok(plan.actions.every((a) => a.part === "roles"));
  assert.throws(() => resolveParts(["channel"]), /unknown part channel/);
  assert.ok(!resolveParts([]).has("community"));
  assert.ok(resolveParts([], true).has("community"));
});

test("role panels' extra role names are created so the panels work, and flagged", async () => {
  const { plan } = await planFor(createDemoGuild());
  const extras = actionsOf(plan, "role.create").filter((a) => a.key.startsWith("extra:")).map((a) => a.role.name);
  assert.deepEqual(extras, ["LFG Ping"]);
  assert.ok(lines(plan, "ROLES").some((l) => l.includes("align them")));
});

test("computeRoleOrder lifts other bots, then the new top roles, keeping everything else in order", () => {
  const r = (id, extra = {}) => ({ id, name: id, managed: false, botId: null, ...extra });
  const roles = [r("bot", { managed: true, botId: "me" }), r("old1"), r("arcane", { managed: true, botId: "a" }), r("owner"), r("old2"), r("ping")];
  const res = computeRoleOrder(roles, { botRoleId: "bot", ownBotId: "me", liftBots: true, topIds: ["owner"] });
  assert.equal(res.changed, true);
  assert.deepEqual(res.desired.map((x) => x.id), ["arcane", "owner", "old1", "old2", "ping"]);
  assert.deepEqual(res.positions.map((p) => p.position), [5, 4, 3, 2, 1]);
  const same = computeRoleOrder(res.desired.length ? [roles[0], ...res.desired] : roles, { botRoleId: "bot", ownBotId: "me", topIds: ["owner"] });
  assert.equal(same.changed, false);
  assert.equal(computeRoleOrder(roles, { botRoleId: "nope", topIds: [] }).changed, false);
});

test("community part: Onboarding is saved but left off when @everyone sees too few channels", async () => {
  const { plan } = await planFor(createDemoGuild(), { community: true });
  const enable = actionsOf(plan, "community.enable")[0];
  assert.deepEqual([enable.rules, enable.updates], ["rules", "moderatorOnly"]);
  const ob = actionsOf(plan, "onboarding.edit")[0];
  assert.equal(ob.enabled, false);
  assert.deepEqual(ob.prompts.map((p) => p.title), bp.community.onboarding.map((q) => q.title));
  assert.ok(ob.prompts[1].singleSelect);
  assert.ok(lines(plan, "COMMUNITY").some((l) => l.includes("left OFF")));
});
