// The welcome card: the picture (size, avatar in the circle, ring kept, placeholder when there's no avatar), the
// avatar download rules, the post when a member joins, and /setup welcome-channel + /setup welcome.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ChannelType } from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { renderWelcomeCard, fetchAvatar, cleanName, DEFAULT_CIRCLE, CARD_W, CARD_H } from "../src/discord/welcome-card.js";
import { onMemberJoin, welcomeSettings, WELCOME_KEY } from "../src/discord/welcome.js";
import * as setupCmd from "../src/commands/setup.js";
import { setup, fakeInteraction, textOf, GUILD, PermissionFlagsBits } from "./commands.fakes.js";

const WELCOME_CH = "300000000000000021";
const OTHER_CH = "300000000000000022";
const MANAGER = { perms: [PermissionFlagsBits.ManageGuild] };
const AVATAR_URL = "https://cdn.discordapp.com/avatars/400000000000000005/abc.png?size=256";

async function solidPng(color, size = 64) {
  const c = createCanvas(size, size);
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  return c.encode("png");
}

/** A stand-in for the owner's template: navy, a navy circle with a gold ring at the default spot. */
async function fakeTemplate() {
  const c = createCanvas(CARD_W, CARD_H);
  const g = c.getContext("2d");
  g.fillStyle = "#0F1631";
  g.fillRect(0, 0, CARD_W, CARD_H);
  g.fillStyle = "#1B2550";
  g.beginPath();
  g.arc(800, 250, 170, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = "#F5C542";
  g.beginPath();
  g.arc(800, 250, 170.5, 0, Math.PI * 2);
  g.stroke();
  return loadImage(await c.encode("png"));
}

async function pixels(png) {
  const img = await loadImage(png);
  const c = createCanvas(img.width, img.height);
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  return { width: img.width, height: img.height, at: (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)] };
}
const near = (a, b, tol = 12) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const RED = [230, 30, 40];

test("generated banner (no template): 1100x500 PNG, the avatar fills the circle, a gold ring around it", async () => {
  const card = await renderWelcomeCard({ name: "Steve", memberNumber: 42, avatar: await solidPng("rgb(230,30,40)"), background: null });
  assert.equal(card.png.subarray(1, 4).toString(), "PNG");
  assert.deepEqual([card.width, card.height, card.template, card.avatarDrawn], [1100, 500, false, true]);
  const p = await pixels(card.png);
  assert.deepEqual([p.width, p.height], [1100, 500]);
  const { x, y, r } = DEFAULT_CIRCLE;
  assert.ok(near(p.at(x, y), RED), `centre is the avatar: ${p.at(x, y)}`);
  assert.ok(near(p.at(x - r + 6, y), RED), "the avatar reaches the circle's edge");
  assert.ok(near(p.at(x + r + 4, y), [245, 197, 66], 20), `gold ring: ${p.at(x + r + 4, y)}`);
  assert.ok(!near(p.at(x + r + 20, y), RED), "nothing outside the circle");
});

test("owner's template: the avatar goes inside its circle and the template's gold ring stays visible", async () => {
  const card = await renderWelcomeCard({ name: "Alex", memberNumber: 7, avatar: await solidPng("rgb(230,30,40)"), background: await fakeTemplate() });
  assert.deepEqual([card.width, card.height, card.template, card.avatarDrawn], [1100, 500, true, true]);
  const p = await pixels(card.png);
  assert.ok(near(p.at(800, 250), RED));
  assert.ok(near(p.at(800, 250 - 160), RED), "fills up to the inner radius");
  assert.ok(near(p.at(800 + 171, 250), [245, 197, 66], 20), `the ring is untouched: ${p.at(971, 250)}`);
  assert.ok(near(p.at(20, 20), [15, 22, 49]), "the template's background is kept");
});

test("no avatar (or a broken one): a placeholder silhouette, no error", async () => {
  for (const avatar of [null, Buffer.from("not an image")]) {
    const card = await renderWelcomeCard({ name: "Ghost", avatar, background: await fakeTemplate() });
    assert.equal(card.avatarDrawn, false);
    const p = await pixels(card.png);
    assert.ok(near(p.at(800, 230), [51, 64, 122]), `silhouette head: ${p.at(800, 230)}`);
    assert.ok(near(p.at(800 - 150, 250 - 40), [27, 37, 80]), "placeholder circle");
  }
});

test("names: one line, invisible characters removed, at most 32 characters, never empty", () => {
  assert.equal(cleanName("  Steve \n the   builder "), "Steve the builder");
  assert.equal(cleanName("a".repeat(50)).length, 32);
  assert.equal(cleanName(""), "New member");
});

test("the avatar is only downloaded from Discord's CDN, small and in time; anything else -> placeholder", async () => {
  const png = await solidPng("blue");
  const okFetch = async () => ({ ok: true, headers: { get: () => String(png.length) }, arrayBuffer: async () => png });
  const member = (url) => ({ displayAvatarURL: () => url });
  assert.deepEqual(await fetchAvatar(member(AVATAR_URL), { fetchImpl: okFetch }), png);
  assert.equal(await fetchAvatar(member("https://evil.example/a.png"), { fetchImpl: okFetch }), null);
  assert.equal(await fetchAvatar(member("http://cdn.discordapp.com/a.png"), { fetchImpl: okFetch }), null);
  assert.equal(await fetchAvatar(member(AVATAR_URL), { fetchImpl: async () => ({ ok: false }) }), null);
  assert.equal(await fetchAvatar(member(AVATAR_URL), { fetchImpl: async () => { throw new Error("timeout"); } }), null);
  const huge = async () => ({ ok: true, headers: { get: () => String(10 * 1024 * 1024) }, arrayBuffer: async () => png });
  assert.equal(await fetchAvatar(member(AVATAR_URL), { fetchImpl: huge }), null);
  assert.equal(await fetchAvatar({}, { fetchImpl: okFetch }), null);
});

/** A text channel that records what was sent. */
function textChannel(id, name, { fail = false } = {}) {
  const ch = { id, name, type: ChannelType.GuildText, sent: [], toString: () => `<#${id}>`, permissionsFor: () => ({ has: () => true }) };
  ch.send = async (p) => {
    if (fail) throw new Error("Missing Permissions");
    ch.sent.push(p);
    return p;
  };
  return ch;
}

function world({ channels = [textChannel(WELCOME_CH, "👋・welcome"), textChannel(OTHER_CH, "general")] } = {}) {
  const w = setup();
  w.guild.channels = { cache: new Map(channels.map((c) => [c.id, c])), fetch: async (id) => w.guild.channels.cache.get(id) ?? null };
  w.guild.memberCount = 128;
  for (const c of channels) w.ctx.client.channels.cache.set(c.id, c);
  w.channels = Object.fromEntries(channels.map((c) => [c.id, c]));
  return w;
}

async function newMember(w, extra = {}) {
  const png = await solidPng("rgb(230,30,40)", 128);
  return {
    id: "400000000000000005",
    displayName: "SteveTheBuilder",
    guild: w.guild,
    user: { id: "400000000000000005", username: "steve", bot: false },
    displayAvatarURL: () => AVATAR_URL,
    _fetch: async () => ({ ok: true, headers: { get: () => String(png.length) }, arrayBuffer: async () => png }),
    ...extra,
  };
}

test("a member joins: the welcome channel (found by name) gets the card + a line that mentions only them", async () => {
  const w = world();
  const m = await newMember(w);
  const sent = await onMemberJoin(w.ctx, m, { fetchImpl: m._fetch, background: null });
  assert.ok(sent);
  const [post] = w.channels[WELCOME_CH].sent;
  assert.equal(post.content, "Welcome to PREMIUM SKYGEN, <@400000000000000005>! You're member #128.");
  assert.deepEqual(post.allowedMentions, { users: ["400000000000000005"] });
  assert.equal(post.files[0].name, "welcome.png");
  const p = await pixels(post.files[0].attachment);
  assert.deepEqual([p.width, p.height], [1100, 500]);
  assert.ok(near(p.at(800, 250), RED), "their avatar is in the circle");
  assert.equal(w.channels[OTHER_CH].sent.length, 0);

  assert.equal(await onMemberJoin(w.ctx, m, { fetchImpl: m._fetch, background: null }), null, "join/leave/join within 10 minutes: one card");
  assert.equal(await onMemberJoin(w.ctx, await newMember(w, { id: "400000000000000006", user: { id: "400000000000000006", bot: true } })), null, "bots get no card");
  assert.equal(await onMemberJoin(w.ctx, await newMember(w, { id: "400000000000000007", guild: { id: "999999999999999999" } })), null, "other servers are ignored");
  assert.equal(w.channels[WELCOME_CH].sent.length, 1);
});

test("the avatar can't be fetched: the card still goes out with the placeholder", async () => {
  const w = world();
  const m = await newMember(w);
  await onMemberJoin(w.ctx, m, { fetchImpl: async () => { throw new Error("offline"); }, background: null });
  const p = await pixels(w.channels[WELCOME_CH].sent[0].files[0].attachment);
  assert.ok(!near(p.at(800, 250), RED));
});

test("off, a configured channel, no channel at all, and a channel the bot can't post in", async () => {
  const w = world();
  w.store.settings.set(WELCOME_KEY, { enabled: false });
  assert.equal(await onMemberJoin(w.ctx, await newMember(w), { background: null }), null);
  w.store.settings.set(WELCOME_KEY, { enabled: true, channelId: OTHER_CH });
  const m = await newMember(w);
  await onMemberJoin(w.ctx, m, { fetchImpl: m._fetch, background: null });
  assert.equal(w.channels[OTHER_CH].sent.length, 1, "the configured channel wins over the #welcome name");

  const none = world({ channels: [textChannel(OTHER_CH, "general")] });
  assert.equal(await onMemberJoin(none.ctx, await newMember(none), { background: null }), null);

  const warns = [];
  const locked = world({ channels: [textChannel(WELCOME_CH, "welcome", { fail: true })] });
  locked.ctx.log.warn = (msg) => warns.push(msg);
  const lm = await newMember(locked);
  assert.equal(await onMemberJoin(locked.ctx, lm, { fetchImpl: lm._fetch, background: null }), null);
  assert.match(warns.join("\n"), /Attach Files/);
});

test("/setup welcome-channel and /setup welcome: channel, on/off, circle position, private preview", async () => {
  const w = world();
  w.guild.members.me.permissions = { has: () => true };
  const noFiles = textChannel(OTHER_CH, "general");
  noFiles.permissionsFor = () => ({ has: (f) => f !== PermissionFlagsBits.AttachFiles });
  const bad = fakeInteraction({ name: "setup", sub: "welcome-channel", opts: { channel: noFiles }, guild: w.guild, ...MANAGER });
  await setupCmd.execute(bad, w.ctx);
  assert.match(textOf(bad.last()[1]), /Missing permissions[\s\S]*Attach Files/);

  const set = fakeInteraction({ name: "setup", sub: "welcome-channel", opts: { channel: w.channels[WELCOME_CH] }, guild: w.guild, ...MANAGER });
  await setupCmd.execute(set, w.ctx);
  assert.match(textOf(set.last()[1]), /Welcome channel set/);
  assert.equal(welcomeSettings(w.store).channelId, WELCOME_CH);

  const off = fakeInteraction({ name: "setup", sub: "welcome", opts: { enabled: false, "circle-x": 790, "circle-radius": 160 }, guild: w.guild, ...MANAGER });
  await setupCmd.execute(off, w.ctx);
  assert.match(textOf(off.last()[1]), /Welcome card updated[\s\S]*Status: Off[\s\S]*x 790, y 250, radius 160/);
  const s = welcomeSettings(w.store);
  assert.deepEqual([s.enabled, s.channelId, s.circle], [false, WELCOME_CH, { x: 790, y: 250, r: 160 }]);

  const view = fakeInteraction({ name: "setup", sub: "view", guild: w.guild, ...MANAGER });
  await setupCmd.execute(view, w.ctx);
  assert.match(textOf(view.last()[1]), /Welcome card: Off/);

  const preview = fakeInteraction({ name: "setup", sub: "welcome", opts: { enabled: true, preview: true }, guild: w.guild, ...MANAGER });
  preview.member = { ...(await newMember(w)), displayAvatarURL: () => "https://example.com/not-discord.png" };
  await setupCmd.execute(preview, w.ctx);
  const reply = preview.last()[1];
  assert.equal(reply.files?.[0]?.name, "welcome.png", "the preview card is attached to the private reply");
  assert.match(reply.content, /Welcome to PREMIUM SKYGEN/);
  assert.equal(welcomeSettings(w.store).enabled, true);
  assert.equal(GUILD, w.guild.id);
});
