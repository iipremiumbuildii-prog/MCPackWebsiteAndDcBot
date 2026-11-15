// The update log (content/changelog.json -> discord/updates.js): Discord lines to #discord-updates, game lines to
// #game-updates, the ping role pinged once (never @everyone), never posted twice after a restart or a lost data
// folder, /setup updates-channel and /setup updates-post, and the post on start. (The changelog format, the
// one-message MAIN / STAFF layout and editing an old post in place: commands.updates.layout.test.js.)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { EventEmitter } from "node:events";
import { Events } from "discord.js";
import { publishUpdates, pingRole, UPDATES_KEY, UPDATES_POSTED_KEY, MAX_BACKLOG } from "../src/discord/updates.js";
import { startDiscord } from "../src/discord/index.js";
import * as setupCmd from "../src/commands/setup.js";
import { fakeInteraction, fakeBridge, fakeStore, textOf, silentLog, BOT_ID, GUILD, CONFIG, PermissionFlagsBits } from "./commands.fakes.js";
import { DISCORD_CH, GAME_CH, OTHER_CH, DISCORD_PING, REALM_PING, MANAGER, NAMES, textChannel, role, entry, world, assertSafeMentions, ownPost, removeTempDirs } from "./updates.fakes.js";

after(removeTempDirs);

test("on start: Discord lines go to #discord-updates, game lines to #game-updates, each pinging its role once", async () => {
  const w = world();
  const report = await w.publish();
  assert.equal(report.discord.status, "posted");
  assert.equal(report.game.status, "posted");
  assert.equal(w.discordCh.sent.length, 1);
  assert.equal(w.gameCh.sent.length, 1);
  assert.equal(w.otherCh.sent.length + w.reportCh.sent.length, 0);
  const d = w.discordCh.sent[0];
  assert.equal(d.content, `🌐 <@&${DISCORD_PING}> a new Discord update is out!`);
  assert.deepEqual(d.allowedMentions, { parse: [], roles: [DISCORD_PING] });
  assert.match(textOf(d), /Discord Update • v1\.1\.0[\s\S]*🎫 Tickets in <#310000000000000003>\n▸ Plain line/);
  assert.equal(w.gameCh.sent[0].content, `🎮 <@&${REALM_PING}> a new game update is out!`);
  assert.deepEqual(w.gameCh.sent[0].allowedMentions, { parse: [], roles: [REALM_PING] });
  assert.match(textOf(w.gameCh.sent[0]), /Game Update • v1\.1\.0[\s\S]*Game change in 1\.1\.0/);
  assert.doesNotMatch(textOf(d), /Game change/);
  assertSafeMentions([w.discordCh, w.gameCh]);
  assert.equal(w.store.settings.get(UPDATES_POSTED_KEY).discord.upTo, "1.1.0");
});

test("after a restart nothing is posted twice; a new entry is posted alone", async () => {
  const w = world();
  await w.publish();
  const again = await w.publish();
  assert.equal(again.discord.status, "up-to-date");
  assert.equal(w.discordCh.sent.length + w.gameCh.sent.length, 2);
  assert.equal(w.discordCh.edits + w.gameCh.edits, 0, "nothing changed, nothing edited");
  fs.writeFileSync(w.file, JSON.stringify({ entries: [entry("1.2.0", { game: [] }), entry("1.1.0")] }));
  const next = await w.publish();
  assert.deepEqual(next.discord.versions, ["1.2.0"]);
  assert.equal(next.game.status, "up-to-date", "1.2.0 has no game lines");
  assert.equal(w.discordCh.sent.length, 2);
  assert.equal(w.gameCh.sent.length, 1);
  assert.match(w.discordCh.sent[1].content, /Discord Update Ping|<@&/);
});

test("a lost data folder: the bot finds its own posts in the channel and does not post them again", async () => {
  const w = world();
  await w.publish();
  w.store.settings.set(UPDATES_POSTED_KEY, null);
  w.discordCh.mk({ embeds: [{ title: "someone else", footer: { text: "💎 PREMIUM SKYGEN • Discord update v9.9.9" } }] }, "400000000000000001");
  const r = await w.publish();
  assert.equal(r.discord.status, "up-to-date");
  assert.equal(r.game.status, "up-to-date");
  assert.equal(w.discordCh.sent.length + w.gameCh.sent.length, 2);
  assert.equal(w.store.settings.get(UPDATES_POSTED_KEY).discord.upTo, "1.1.0", "found again and saved");
  assert.deepEqual(w.store.settings.get(UPDATES_POSTED_KEY).game.last.messageIds, [w.gameCh.all()[0].id], "and which message it is");
});

test("a brand-new install posts only the newest entry; a long gap posts at most the newest few, pinging once", async () => {
  const many = Array.from({ length: 8 }, (_, i) => entry(`1.${i}.0`));
  const fresh = world({ entries: many });
  await fresh.publish();
  assert.equal(fresh.discordCh.sent.length, 1);
  assert.match(textOf(fresh.discordCh.sent[0]), /v1\.7\.0/);

  const gap = world({ entries: many });
  gap.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.0.0" }, game: { upTo: "1.7.0" } });
  const r = await gap.publish();
  assert.deepEqual(r.discord.versions, ["1.3.0", "1.4.0", "1.5.0", "1.6.0", "1.7.0"].slice(-MAX_BACKLOG));
  assert.equal(r.game.status, "up-to-date");
  assert.equal(gap.discordCh.sent.filter((p) => p.content).length, 1, "one ping for the whole batch");
  assert.ok(gap.discordCh.sent[0].content, "on the first message");
});

test("ping off: no mention at all; turned off: nothing posted; the @everyone role is never pinged", async () => {
  const w = world();
  w.store.settings.set(UPDATES_KEY, { discord: { ping: false }, game: { enabled: false } });
  const r = await w.publish();
  assert.equal(r.game.status, "off");
  assert.equal(w.gameCh.sent.length, 0);
  assert.equal(w.discordCh.sent[0].content, undefined);
  assert.deepEqual(w.discordCh.sent[0].allowedMentions, { parse: [] });
  assert.equal(pingRole(w.guild, "discord", { roleId: GUILD }), null, "a stored @everyone id is refused");
  assertSafeMentions([w.discordCh]);
});

test("both kinds in the same channel: two posts, and a lost record still finds each kind's own post", async () => {
  const w = world();
  w.store.settings.set(UPDATES_KEY, { discord: { channelId: OTHER_CH }, game: { channelId: OTHER_CH } });
  await w.publish();
  assert.equal(w.otherCh.sent.length, 2);
  w.store.settings.set(UPDATES_POSTED_KEY, null);
  await w.publish();
  assert.equal(w.otherCh.sent.length, 2);
  assert.equal(w.otherCh.edits, 0, "neither kind takes over the other's post");
  assert.equal(w.discordCh.sent.length + w.gameCh.sent.length, 0);
});

test("no updates channel and no permission: a warning, nothing thrown, and it tries again next time", async () => {
  const w = world();
  w.guild.channels.cache.delete(DISCORD_CH);
  const r = await w.publish({ kinds: ["discord"] });
  assert.equal(r.discord.status, "no-channel");
  assert.match(w.warnings.join("\n"), /no Discord updates channel found[\s\S]*\/setup updates-channel/);
  const locked = world();
  locked.discordCh.send = async () => {
    throw new Error("Missing Permissions");
  };
  assert.equal((await locked.publish({ kinds: ["discord"] })).discord.status, "failed");
  assert.equal(locked.store.settings.get(UPDATES_POSTED_KEY), undefined, "not marked as posted");
  const nameless = world();
  nameless.guild.channels.cache.delete(GAME_CH);
  await nameless.publish({ kinds: ["game"] });
  assert.match(nameless.warnings.join("\n"), /no game updates channel found \(looked for #game-updates\)/);
});

test("/setup updates-channel: checks permissions, refuses @everyone, sets channel, ping and role; /setup view shows it", async () => {
  const w = world();
  const guild = w.guild;
  guild.members.me.permissions = { has: () => true };
  const run = async (opts) => {
    const i = fakeInteraction({ name: "setup", sub: "updates-channel", opts, guild, ...MANAGER });
    await setupCmd.execute(i, w.ctx);
    return textOf(i.last()[1]);
  };
  const noPerms = textChannel("310000000000000009", "updates", { missing: [PermissionFlagsBits.EmbedLinks] });
  assert.match(await run({ kind: "game", channel: noPerms }), /Missing permissions[\s\S]*Embed Links/);
  assert.match(await run({ kind: "game", "ping-role": role(GUILD, "@everyone") }), /never pings everyone/);
  assert.equal(w.store.settings.get(UPDATES_KEY), undefined);

  const text = await run({ kind: "game", channel: w.otherCh, ping: false });
  assert.match(text, /Game updates updated[\s\S]*<#310000000000000004>[\s\S]*no ping[\s\S]*updates-post kind:game/);
  assert.deepEqual(w.store.settings.get(UPDATES_KEY), { game: { channelId: OTHER_CH, ping: false } });
  await run({ kind: "discord", "ping-role": w.guild.roles.cache.get(REALM_PING) });
  assert.equal(w.store.settings.get(UPDATES_KEY).discord.roleId, REALM_PING);
  assert.equal(w.store.settings.get(UPDATES_KEY).game.channelId, OTHER_CH, "the other kind is kept");

  const view = fakeInteraction({ name: "setup", sub: "view", guild, ...MANAGER });
  await setupCmd.execute(view, w.ctx);
  assert.match(textOf(view.last()[1]), /Update log: Discord updates: <#310000000000000001> \(found by name\) • pings <@&320000000000000002>[\s\S]*Game updates: <#310000000000000004> • no ping/);
});

test("/setup updates-post: refreshes the latest post in place, re-posts it once when deleted, posts new entries first", async () => {
  const w = world();
  const post = async (opts = {}) => {
    const i = fakeInteraction({ name: "setup", sub: "updates-post", opts, guild: w.guild, ...MANAGER });
    await setupCmd.execute(i, w.ctx);
    return textOf(i.last()[1]);
  };
  const first = await publishUpdates(w.ctx, { file: w.file, kinds: ["discord"] });
  assert.equal(first.discord.status, "posted");
  fs.writeFileSync(w.file, JSON.stringify({ entries: [entry("1.1.0", { discord: ["Fixed typo"] })] }));
  const r = await publishUpdates(w.ctx, { file: w.file, kinds: ["discord"], repost: true });
  assert.equal(r.discord.status, "refreshed");
  assert.equal(w.discordCh.sent.length, 1, "edited, not posted again");
  assert.match(textOf({ embeds: w.discordCh.all()[0].embeds }), /Fixed typo/);

  await w.discordCh.all()[0].delete();
  const again = await publishUpdates(w.ctx, { file: w.file, kinds: ["discord"], repost: true });
  assert.equal(again.discord.status, "reposted");
  assert.equal(w.discordCh.all().length, 1);
  assert.equal(w.discordCh.sent[1].content, undefined, "a re-post never pings");

  // the slash command itself (real changelog file): the game channel has nothing yet, so it gets the newest entry
  const text = await post();
  assert.match(text, /Update log posted[\s\S]*Discord updates:[\s\S]*Game updates:\*\* posted v[\d.]+ in <#310000000000000002>/);
  assert.equal(w.gameCh.sent.length, 1);
  assertSafeMentions([w.discordCh, w.gameCh]);
});

test("the /setup command still builds: the update subcommands are there and within Discord's limits", () => {
  const json = setupCmd.data.toJSON();
  const subs = json.options.map((o) => o.name);
  assert.ok(subs.includes("updates-channel") && subs.includes("updates-post"));
  assert.ok(subs.length <= 25, `${subs.length} subcommands`);
  for (const s of json.options) {
    assert.ok(s.description.length <= 100, s.name);
    for (const o of s.options ?? []) assert.ok(o.description.length <= 100 && /^[a-z0-9-]{1,32}$/.test(o.name), `${s.name} ${o.name}`);
  }
  // Discord also caps one command's names + descriptions + choice names/values at 8000 characters in total
  const size = (o) => (o.name?.length ?? 0) + (o.description?.length ?? 0) + (o.choices ?? []).reduce((n, c) => n + c.name.length + String(c.value).length, 0) + (o.options ?? []).reduce((n, x) => n + size(x), 0);
  assert.ok(size(json) <= 8000, `/setup is ${size(json)} characters`);
});

test("a crash between posting and saving: the post is found in the channel, not posted (or pinged) again", async () => {
  const w = world({ entries: [entry("1.0.0"), entry("1.1.0")] });
  w.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.0.0" }, game: { upTo: "1.0.0" } });
  ownPost(w.discordCh, "discord", "1.1.0");
  const r = await w.publish();
  assert.equal(r.discord.status, "up-to-date");
  assert.equal(w.discordCh.sent.length + w.discordCh.edits, 0);
  assert.equal(w.store.settings.get(UPDATES_POSTED_KEY).discord.upTo, "1.1.0", "the record catches up");
  assert.deepEqual(r.game.versions, ["1.1.0"], "the other kind still goes out");
  const broken = world();
  broken.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "garbage" } });
  assert.equal((await broken.publish({ kinds: ["discord"] })).discord.status, "posted", "a broken record doesn't block posting");
});

test("a channel whose messages can't be read: nothing posted without a record; with a record it posts", async () => {
  const w = world();
  w.discordCh.messages.fetch = async () => {
    throw new Error("socket hang up");
  };
  const r = await w.publish({ kinds: ["discord"] });
  assert.equal(r.discord.status, "failed");
  assert.equal(w.discordCh.sent.length, 0, "could be a double post - wait for the next start");
  assert.match(w.warnings.join("\n"), /couldn't read/);
  w.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.0.0" } });
  assert.equal((await w.publish({ kinds: ["discord"] })).discord.status, "posted");
});

test("no Embed Links in the found channel: nothing posted, nothing marked; when up to date it stays quiet", async () => {
  const w = world();
  w.discordCh.permissionsFor = () => ({ has: (f) => f !== PermissionFlagsBits.EmbedLinks });
  const r = await w.publish({ kinds: ["discord"] });
  assert.equal(r.discord.status, "failed");
  assert.match(r.discord.detail, /Embed Links/);
  assert.equal(w.discordCh.sent.length, 0);
  assert.equal(w.store.settings.get(UPDATES_POSTED_KEY), undefined);
  w.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.1.0" } });
  w.warnings.length = 0;
  assert.equal((await w.publish({ kinds: ["discord"] })).discord.status, "up-to-date");
  assert.deepEqual(w.warnings, []);
});

test("a backlog cut off by a failed send: what went out is marked (pinged once), the rest goes out on the next run", async () => {
  const w = world({ entries: [entry("1.0.0"), entry("1.1.0"), entry("1.2.0")] });
  w.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.0.0" } });
  const send = w.discordCh.send;
  let calls = 0;
  w.discordCh.send = async (p) => {
    if (++calls === 2) throw new Error("Service Unavailable");
    return send(p);
  };
  const r = await w.publish({ kinds: ["discord"] });
  assert.equal(r.discord.status, "partial");
  assert.deepEqual(r.discord.versions, ["1.1.0"]);
  assert.equal(w.store.settings.get(UPDATES_POSTED_KEY).discord.upTo, "1.1.0");
  assert.equal(w.discordCh.sent.filter((p) => p.content).length, 1);
  const next = await w.publish({ kinds: ["discord"] });
  assert.deepEqual(next.discord.versions, ["1.2.0"]);
  assert.deepEqual(w.discordCh.all().map((m) => m.embeds[0].title), ["🌐 Discord Update • v1.1.0", "🌐 Discord Update • v1.2.0"], "each version once");
});

test("a copy left by a restart in the middle of a re-post is cleaned up: the first post stays, edited in place", async () => {
  const w = world();
  await w.publish({ kinds: ["discord"] });
  const [first] = w.discordCh.all();
  ownPost(w.discordCh, "discord", "1.1.0"); // the second copy; the record still names the first
  const r = await w.publish({ kinds: ["discord"], repost: true });
  assert.equal(r.discord.status, "refreshed");
  assert.deepEqual(w.discordCh.all().map((m) => m.id), [first.id], "one post left: the first one");
  assert.match(first.payload.content, new RegExp(`<@&${DISCORD_PING}>`), "with its ping line");
  assert.equal(w.discordCh.sent.length, 1, "nothing posted again");
  assert.deepEqual(w.store.settings.get(UPDATES_POSTED_KEY).discord.last.messageIds, [first.id]);
});

test("startDiscord posts the update log once logged in, and a second start does not post it again", async () => {
  const store = fakeStore();
  const discordCh = textChannel(DISCORD_CH, NAMES.discord);
  const gameCh = textChannel(GAME_CH, NAMES.game);
  const guild = { id: GUILD, channels: { cache: new Map([[DISCORD_CH, discordCh], [GAME_CH, gameCh]]) }, roles: { cache: new Map() }, members: {} };
  const factory = () => {
    const c = new EventEmitter();
    c.user = { id: BOT_ID, tag: "SkyGen#0001" };
    c.guilds = { cache: new Map([[GUILD, guild]]) };
    c.channels = { cache: new Map([[DISCORD_CH, discordCh], [GAME_CH, gameCh]]), fetch: async () => null };
    c.login = async () => setTimeout(() => c.emit(Events.ClientReady, c), 2);
    c.destroy = async () => {};
    return c;
  };
  const config = Object.assign(Object.create(null), CONFIG);
  Object.defineProperty(config, "token", { value: "fake.token.value", enumerable: false });
  for (let run = 0; run < 2; run++) {
    const discord = await startDiscord({ store, bridge: fakeBridge(store), config, log: silentLog, loginTimeoutMs: 500, clientFactory: factory });
    await discord.ctx.state.updatesRun;
    await discord.stop();
  }
  assert.equal(discordCh.sent.length, 1);
  assert.equal(gameCh.sent.length, 1);
  assert.equal(discordCh.edits + gameCh.edits, 0, "the second start has nothing to change");
  assert.match(textOf(discordCh.sent[0]), /Discord Update • v\d/);
  assert.equal(discordCh.sent[0].content, undefined, "no ping role in this server: no mention");
});
