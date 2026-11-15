// Role panels against REAL discord.js classes: a Guild built offline from raw API data, REST intercepted (no
// network, the client never logs in). Checks the exact bodies discord.js sends for the roles and panel messages,
// that a restart sends nothing, and that real ButtonInteraction / StringSelectMenuInteraction objects (built by
// discord.js from raw interaction payloads) are answered: role added, forged ids refused, one colour at a time.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Client, Events, PermissionFlagsBits as P, PermissionsBitField } from "discord.js";
import { DEFAULT_PANELS } from "../src/community/roles.js";
import { createRolePanels, rolePanelSettings } from "../src/community/rolesync.js";
import { fakeBridge, fakeStore } from "./community.fakes.js";

const GUILD = "1556001190000000000";
const BOT = "1556001190000000001";
const APP = BOT;
const BOT_ROLE = "1556001190000000002";
const CHANNEL = "1556001193283551250";
const MEMBER = "1556001190000000009";
const ANNOUNCE = "1556001190000000011"; // above the bot's role: left off until the owner drags the bot up
const DISCORD_UPD = "1556001190000000012"; // below it: reused
const BUILDER = "1556001190000000013"; // staff role: never on a panel, never handed out
const VERIFIED = "1556001190000000014"; // coloured role above the name colours
let next = 1556300000000000000n;
const newId = () => String(next++);
const bits = (...f) => String(new PermissionsBitField(f).bitfield);
const user = (id, username) => ({ id, username, discriminator: "0", avatar: null, global_name: null });
const role = (id, name, position, extra = {}) => ({ id, name, position, permissions: "0", colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: false, managed: false, mentionable: false, flags: 0, ...extra });

function offline() {
  const client = new Client({ intents: [] });
  client.user = { id: BOT };
  const raw = {
    id: GUILD, name: "PREMIUM SKYGEN", owner_id: "1000000000000000001", features: [], verification_level: 1, default_message_notifications: 0, explicit_content_filter: 1,
    system_channel_id: null, system_channel_flags: 0, afk_channel_id: null, afk_timeout: 300, rules_channel_id: null, public_updates_channel_id: null, emojis: [], stickers: [],
    member_count: 2, mfa_level: 0, premium_tier: 0, nsfw_level: 0, preferred_locale: "en-US", icon: null, splash: null, banner: null, description: null,
    roles: [
      role(GUILD, "@everyone", 0, { permissions: bits(P.ViewChannel, P.SendMessages, P.ReadMessageHistory) }),
      role(BOT_ROLE, "PREMIUM SKYGEN", 3, { managed: true, tags: { bot_id: BOT }, permissions: bits(P.ManageRoles, P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory) }),
      role(DISCORD_UPD, "🆙・Discord Update Ping", 2),
      role(ANNOUNCE, "📣・Announcement Ping", 10),
      role(VERIFIED, "⛏・VERIFIED", 15, { colors: { primary_color: 0x55ff55, secondary_color: null, tertiary_color: null } }),
      role(BUILDER, "🏗️・BUILDER", 20),
    ],
    channels: [{ id: CHANNEL, type: 0, name: "📍・reaction-roles", position: 0, parent_id: null, guild_id: GUILD, permission_overwrites: [] }],
    members: [{ user: { ...user(BOT, "PREMIUM SKYGEN"), bot: true }, roles: [BOT_ROLE], joined_at: new Date(0).toISOString(), deaf: false, mute: false, flags: 0 }],
  };
  const guild = client.guilds._add(raw);
  const requests = [];
  const messages = new Map(); // id -> raw message in #reaction-roles
  const handle = async (method, route, opts = {}) => {
    const body = opts.body === undefined ? undefined : JSON.parse(JSON.stringify(opts.body)); // what goes on the wire
    requests.push({ method, route, body });
    if (method === "post" && route === `/guilds/${GUILD}/roles`) {
      return { ...role(newId(), body.name, 1), colors: body.colors ?? role("0", "", 0).colors, hoist: Boolean(body.hoist), mentionable: Boolean(body.mentionable), permissions: String(body.permissions ?? "0") };
    }
    if (method === "post" && route === `/channels/${CHANNEL}/messages`) {
      const m = { id: newId(), channel_id: CHANNEL, author: { ...user(BOT, "PREMIUM SKYGEN"), bot: true }, content: "", embeds: body.embeds ?? [], components: body.components ?? [],
        timestamp: new Date(0).toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], pinned: false, type: 0, flags: 0 };
      messages.set(m.id, m);
      return m;
    }
    const one = route.match(new RegExp(`^/channels/${CHANNEL}/messages/(\\d+)$`));
    if (one) {
      const m = messages.get(one[1]);
      if (!m) throw Object.assign(new Error("Unknown Message"), { code: 10008, status: 404 });
      if (method === "get") return m;
      if (method === "patch") return Object.assign(m, { embeds: body.embeds ?? m.embeds, components: body.components ?? m.components });
      if (method === "delete") return void messages.delete(one[1]);
    }
    if (method === "get" && route === `/channels/${CHANNEL}/messages`) return [...messages.values()].reverse();
    if ((method === "put" || method === "delete") && new RegExp(`^/guilds/${GUILD}/members/${MEMBER}/roles/\\d+$`).test(route)) return undefined;
    if (method === "post" && /^\/interactions\/\d+\/[\w-]+\/callback$/.test(route)) return undefined;
    if (method === "patch" && route.startsWith(`/webhooks/${APP}/`)) return { id: newId(), channel_id: CHANNEL, author: user(BOT, "PREMIUM SKYGEN"), content: "", embeds: body.embeds ?? [], components: [], timestamp: new Date(0).toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], pinned: false, type: 0, flags: 64 };
    throw new Error(`unexpected ${method.toUpperCase()} ${route}`);
  };
  for (const m of ["get", "post", "patch", "put", "delete"]) client.rest[m] = (route, o) => handle(m, route, o);
  const logs = [];
  const log = { debug() {}, info: (t) => logs.push(t), warn: (t) => logs.push(t), error: (t) => logs.push(t) };
  const ctx = { store: fakeStore(), bridge: fakeBridge(), config: { guildId: GUILD, clientId: APP, staffRoleId: null, adminRoleId: null }, log, client, state: { intents: { members: true, chatBridge: false } } };
  return { client, guild, requests, messages, ctx, logs };
}

/** A real discord.js interaction built from a raw payload, the way the gateway hands it to the bot. */
function interact(env, data, { roles = [] } = {}) {
  const got = new Promise((resolve) => env.client.once(Events.InteractionCreate, resolve));
  env.client.actions.InteractionCreate.handle({
    id: newId(), application_id: APP, type: 3, token: `tok-${newId()}`, version: 1, guild_id: GUILD, channel_id: CHANNEL, locale: "en-US", guild_locale: "en-US",
    app_permissions: "0", entitlements: [], authorizing_integration_owners: {}, context: 0,
    member: { user: user(MEMBER, "sam"), roles, joined_at: new Date(0).toISOString(), deaf: false, mute: false, flags: 0, permissions: bits(P.ViewChannel) },
    ...data,
  });
  return got;
}

const since = (env, n) => env.requests.slice(n);
const panelMessage = (env, panelId) => env.messages.get(env.ctx.store.settings.get("community.posted", {}).roles[panelId].messageId);
const customIds = (m) => m.components.flatMap((row) => row.components.map((c) => c.custom_id));
const answerText = (reqs) => JSON.stringify(reqs.filter((r) => r.route.includes("/callback") || r.route.startsWith("/webhooks/")).map((r) => r.body));

test("real discord.js: roles made with permissions 0 and not mentionable, panels posted once, a restart sends nothing", async () => {
  const env = offline();
  const panels = createRolePanels(env.ctx);
  const res = await panels.sync();
  assert.equal(res.ok, true, JSON.stringify(res));
  const made = env.requests.filter((r) => r.method === "post" && r.route.endsWith("/roles"));
  const total = DEFAULT_PANELS.reduce((n, p) => n + p.roles.length, 0);
  assert.equal(made.length, total - 2, "the two live ping roles are reused, not doubled");
  for (const { body } of made) {
    assert.equal(body.permissions, "0", `${body.name}: no permissions on the wire`);
    assert.equal(body.mentionable, false, `${body.name}: not mentionable`);
    assert.equal(body.hoist, false);
  }
  assert.equal(made.find((r) => r.body.name === "🔴・Redstone Red").body.colors.primary_color, 0xff5555);
  const posts = env.requests.filter((r) => r.method === "post" && r.route === `/channels/${CHANNEL}/messages`);
  assert.equal(posts.length, DEFAULT_PANELS.length);
  for (const { body } of posts) {
    assert.deepEqual(body.allowed_mentions, { parse: [] });
    assert.ok(body.components.length <= 5 && body.components.every((row) => row.type === 1 && row.components.length <= 5));
    assert.ok(body.embeds[0].description.length <= 4096);
  }
  const pings = customIds(panelMessage(env, "pings"));
  assert.ok(pings.includes(`sgc:rr:t:${DISCORD_UPD}`), "the live Discord Update Ping is on the panel");
  assert.ok(!pings.includes(`sgc:rr:t:${ANNOUNCE}`), "a role above the bot's role is left off");
  assert.ok(!pings.includes(`sgc:rr:t:${BUILDER}`));
  assert.deepEqual(res.colourBlockers.map((r) => r.id), [VERIFIED], "the coloured VERIFIED role hides the name colours");
  assert.equal(rolePanelSettings(env.ctx.store).seen["discord-update-ping"], DISCORD_UPD);

  const n = env.requests.length;
  const again = await createRolePanels(env.ctx).sync(); // a restart: new instance, same store and server
  assert.deepEqual([again.posted, again.edited, again.unchanged], [0, 0, DEFAULT_PANELS.length]);
  assert.deepEqual(since(env, n).map((r) => r.method), Array(DEFAULT_PANELS.length).fill("get"), "only reads its own messages back");
});

test("real discord.js: a button gives the role, a forged id is refused, the colour menu keeps one colour", async () => {
  const env = offline();
  const panels = createRolePanels(env.ctx);
  await panels.sync();
  const pings = panelMessage(env, "pings");
  const giveaway = env.guild.roles.cache.find((r) => r.name === "🎉・Giveaway Ping");
  let n = env.requests.length;
  const click = await interact(env, { message: pings, data: { custom_id: `sgc:rr:t:${giveaway.id}`, component_type: 2 } });
  assert.equal(click.isButton(), true);
  assert.equal(await panels.onInteraction(click), true);
  let sent = since(env, n);
  assert.ok(sent.some((r) => r.method === "put" && r.route.endsWith(`/members/${MEMBER}/roles/${giveaway.id}`)), "role added through discord.js");
  assert.equal(sent.find((r) => r.route.includes("/callback")).body.data.flags, 64, "private answer");
  assert.match(answerText(sent), /Role added/);

  n = env.requests.length;
  const forged = await interact(env, { message: pings, data: { custom_id: `sgc:rr:t:${BUILDER}`, component_type: 2 } });
  assert.equal(await panels.onInteraction(forged), true);
  sent = since(env, n);
  assert.ok(!sent.some((r) => r.method === "put"), "the staff BUILDER role is never handed out");
  assert.match(answerText(sent), /isn't on this panel/);

  const colours = panelMessage(env, "colours");
  const red = env.guild.roles.cache.find((r) => r.name === "🔴・Redstone Red").id;
  const blue = env.guild.roles.cache.find((r) => r.name === "🔵・Lapis Blue").id;
  n = env.requests.length;
  const pick = await interact(env, { message: colours, data: { custom_id: "sgc:rr:s:colours", component_type: 3, values: [blue] } }, { roles: [red] });
  assert.equal(pick.isStringSelectMenu(), true);
  assert.equal(await panels.onInteraction(pick), true);
  sent = since(env, n).filter((r) => r.route.includes("/members/"));
  assert.deepEqual(sent.map((r) => [r.method, r.route.split("/").at(-1)]).sort(), [["delete", red], ["put", blue]], "red swapped for blue");
  const forgedPick = await interact(env, { message: colours, data: { custom_id: "sgc:rr:s:colours", component_type: 3, values: [BUILDER] } });
  n = env.requests.length;
  await panels.onInteraction(forgedPick);
  assert.ok(!since(env, n).some((r) => r.method === "put"), "a value that isn't an option of the menu is ignored");
});
