// Setup script against REAL discord.js classes: a Guild built offline from raw API data (the demo server), REST
// intercepted, so the test checks the snapshot reads real structures and the exact request bodies discord.js
// would send. No network: the client never logs in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client, PermissionFlagsBits as P } from "discord.js";
import bp from "../src/setup/blueprint.js";
import { discordApi } from "../src/setup/api.js";
import { applyPlan } from "../src/setup/apply.js";
import { buildPlan, resolveParts } from "../src/setup/plan.js";
import { buildSnapshot } from "../src/setup/snapshot.js";
import { openState } from "../src/setup/state.js";
import { content, createDemoGuild, fakeKit } from "./setup.fakes.js";

const BOT = bp.clientId;
let next = 1556200000000000000n;
const newId = () => String(next++);

/** Raw API guild payload from the demo fake guild. */
function rawGuild() {
  const fake = createDemoGuild();
  const roles = [...fake.roles.cache.values()].map((r) => ({
    id: r.id, name: r.name, color: r.color, colors: { primary_color: r.color, secondary_color: null, tertiary_color: null }, hoist: r.hoist,
    position: r.rawPosition, permissions: String(r.permissions.bitfield), managed: r.managed, mentionable: false, flags: 0,
    ...(r.tags ? { tags: { ...(r.tags.botId ? { bot_id: r.tags.botId } : {}), ...(r.tags.premiumSubscriberRole ? { premium_subscriber: null } : {}) } } : {}),
  }));
  const channels = [...fake.channels.cache.values()].map((c) => ({
    id: c.id, type: c.type, name: c.name, position: c.rawPosition, parent_id: c.parentId, guild_id: fake.id,
    permission_overwrites: [...c.permissionOverwrites.cache.values()].map((o) => ({ id: o.id, type: o.type, allow: String(o.allow.bitfield), deny: String(o.deny.bitfield) })),
  }));
  const botRole = roles.find((r) => r.tags?.bot_id === BOT);
  return {
    id: fake.id, name: fake.name, owner_id: "1000000000000000001", features: [], verification_level: 1, default_message_notifications: 0,
    explicit_content_filter: 1, system_channel_id: fake.systemChannelId, system_channel_flags: 0, afk_channel_id: null, afk_timeout: 300,
    rules_channel_id: null, public_updates_channel_id: null, roles, channels, emojis: [], stickers: [], member_count: 2, mfa_level: 0,
    premium_tier: 0, nsfw_level: 0, preferred_locale: "en-US", icon: null, splash: null, banner: null, description: null,
    members: [{ user: { id: BOT, username: "PREMIUM SKYGEN", discriminator: "0", avatar: null, bot: true }, roles: [botRole.id], joined_at: new Date(0).toISOString(), deaf: false, mute: false, flags: 0 }],
  };
}

function offlineGuild() {
  const client = new Client({ intents: [] });
  client.user = { id: BOT };
  const raw = rawGuild();
  const guild = client.guilds._add(raw);
  const requests = [];
  const roles = raw.roles;
  const handle = async (method, route, opts = {}) => {
    const body = opts.body;
    requests.push({ method, route, body });
    if (method === "post" && route === `/guilds/${guild.id}/roles`) {
      for (const r of roles) if (r.id !== guild.id) r.position += 1;
      const role = { id: newId(), name: body.name, colors: body.colors ?? { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: Boolean(body.hoist),
        position: 1, permissions: String(body.permissions?.toJSON?.() ?? body.permissions ?? 0), managed: false, mentionable: Boolean(body.mentionable), flags: 0 };
      roles.push(role);
      return role;
    }
    if (method === "patch" && route === `/guilds/${guild.id}/roles`) {
      for (const { id, position } of body) roles.find((r) => r.id === id).position = position;
      return roles;
    }
    if (method === "get" && route === `/guilds/${guild.id}/roles`) return roles;
    if (method === "post" && route === `/guilds/${guild.id}/channels`) return { id: newId(), guild_id: guild.id, type: body.type, name: body.name, position: body.position ?? 0, parent_id: body.parent_id ?? null, permission_overwrites: body.permission_overwrites ?? [], topic: body.topic ?? null, rate_limit_per_user: body.rate_limit_per_user ?? 0 };
    if (method === "put" && /^\/channels\/\d+\/permissions\/\d+$/.test(route)) return undefined;
    if (method === "patch" && route === `/guilds/${guild.id}`) return { ...raw, ...body, roles, channels: undefined };
    if (method === "get" && route === `/guilds/${guild.id}/auto-moderation/rules`) return [];
    if (method === "post" && route === `/guilds/${guild.id}/auto-moderation/rules`) return { id: newId(), guild_id: guild.id, creator_id: BOT, enabled: true, exempt_roles: [], exempt_channels: [], ...body, trigger_metadata: body.trigger_metadata ?? {} };
    if (method === "put" && route === `/guilds/${guild.id}/onboarding`) return { guild_id: guild.id, prompts: [], default_channel_ids: [], enabled: false, mode: 0 };
    if (method === "post" && /^\/channels\/\d+\/messages$/.test(route)) {
      return { id: newId(), channel_id: route.split("/")[2], author: { id: BOT, username: "PREMIUM SKYGEN", discriminator: "0", avatar: null, bot: true }, content: body.content ?? "", embeds: body.embeds ?? [], timestamp: new Date(0).toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], pinned: false, type: 0 };
    }
    if (method === "put" && /pins/.test(route)) return undefined;
    throw new Error(`unexpected ${method.toUpperCase()} ${route}`);
  };
  for (const m of ["get", "post", "patch", "put", "delete"]) client.rest[m] = (route, opts) => handle(m, route, opts);
  return { client, guild, requests };
}

test("snapshot reads real discord.js structures (bitfields, tags, overwrites, flags)", () => {
  const { client, guild } = offlineGuild();
  try {
    const snap = buildSnapshot(guild, guild.members.me);
    assert.equal(snap.me.id, BOT);
    assert.equal(snap.me.isAdmin, true);
    assert.equal(snap.roleById.get(snap.me.topRoleId).name, "PREMIUM SKYGEN");
    assert.ok(snap.roles.find((r) => r.name === "Server Booster").booster);
    assert.deepEqual(snap.bots.map((b) => b.id), [BOT]);
    const verify = snap.channels.find((c) => c.name === "✅・verify");
    assert.equal(verify.kind, "text");
    assert.ok(verify.overwrites.some((o) => o.id === guild.id && o.allow & P.ViewChannel));
    assert.equal(typeof snap.guild.systemChannelFlags, "number");
    assert.equal(snap.guild.verificationLevel, 1);
  } finally {
    client.destroy();
  }
});

test("--apply sends the request bodies Discord expects", async () => {
  const { client, guild, requests } = offlineGuild();
  try {
    const snap = buildSnapshot(guild, guild.members.me);
    const state = openState(null, guild.id);
    const data = content();
    const plan = buildPlan(snap, { bp, state: state.guild, parts: resolveParts([], true), content: data, kit: fakeKit(), community: true });
    const out = [];
    const res = await applyPlan(plan, { api: discordApi(guild), state: state.guild, out: (l) => out.push(l), sleep: async () => {}, delayMs: 0, content: data, kit: fakeKit() });
    assert.equal(res.failed, 0, out.filter((l) => l.includes("FAILED")).join("\n"));

    const roleCreates = requests.filter((r) => r.method === "post" && r.route.endsWith("/roles"));
    const owner = roleCreates.find((r) => r.body.name === "Owner").body;
    assert.equal(owner.colors.primary_color, 0xaa0000);
    assert.equal(BigInt(owner.permissions.toJSON()), P.Administrator);
    assert.equal(BigInt(roleCreates.find((r) => r.body.name === "Xbox").body.permissions.toJSON()), 0n, "cosmetic roles get no permissions");
    assert.equal(owner.mentionable, false);

    const positions = requests.find((r) => r.method === "patch" && r.route.endsWith("/roles")).body;
    assert.ok(positions.every((p) => typeof p.id === "string" && Number.isInteger(p.position)));

    const ann = requests.find((r) => r.route.endsWith("/channels") && r.body.name === "📣・announcements").body;
    assert.equal(ann.parent_id, snap.channels.find((c) => c.name === "IMPORTANT CHANNELS").id);
    for (const o of ann.permission_overwrites) {
      assert.ok([0, 1].includes(o.type));
      assert.equal(typeof o.allow, "string");
      assert.equal(typeof o.deny, "string");
    }
    const staffCat = requests.find((r) => r.route.endsWith("/channels") && r.body.name === "STAFF");
    const modLogs = requests.find((r) => r.route.endsWith("/channels") && r.body.name === "🛡️・mod-logs");
    assert.ok(modLogs.body.parent_id && requests.indexOf(staffCat) < requests.indexOf(modLogs));

    const grant = requests.find((r) => r.method === "put" && r.route.includes("/permissions/"));
    assert.equal(grant.body.type, 0);
    assert.equal(BigInt(grant.body.allow), P.ViewChannel | P.SendMessages | P.ReadMessageHistory);
    assert.equal(BigInt(grant.body.deny), 0n);

    const edits = requests.filter((r) => r.method === "patch" && r.route === `/guilds/${guild.id}`).map((r) => r.body);
    const settings = edits.find((b) => b.verification_level !== undefined && !b.features);
    assert.equal(settings.verification_level, 2);
    assert.equal(settings.default_message_notifications, 1);
    assert.equal(settings.explicit_content_filter, 2);
    assert.equal(settings.afk_timeout, undefined, "already 300 s");
    assert.equal(settings.afk_channel_id, snap.channels.find((c) => c.name === "AFK").id);
    assert.equal(settings.system_channel_id, snap.channels.find((c) => c.name === "👋・welcome").id);
    assert.equal(settings.system_channel_flags, 1);
    const community = edits.find((b) => b.features);
    assert.ok(community.features.includes("COMMUNITY"));
    assert.equal(community.rules_channel_id, snap.channels.find((c) => c.name === "📜・rules").id);

    const rules = requests.filter((r) => r.route.endsWith("/auto-moderation/rules") && r.method === "post").map((r) => r.body);
    const invites = rules.find((b) => b.name.includes("Invite"));
    assert.equal(invites.trigger_type, 1);
    assert.equal(invites.event_type, 1);
    assert.ok(invites.trigger_metadata.regex_patterns[0].includes("discord"));
    assert.ok(invites.actions.some((a) => a.type === 2 && /^\d+$/.test(a.metadata.channel_id)));
    assert.ok(invites.exempt_channels.length === 2 && invites.exempt_roles.length >= 4);
    const mentions = rules.find((b) => b.name.includes("Mention"));
    assert.equal(mentions.trigger_metadata.mention_total_limit, 5);
    assert.ok(mentions.actions.some((a) => a.type === 3 && a.metadata.duration_seconds === 600));
    assert.deepEqual(rules.find((b) => b.name.includes("Bad words")).trigger_metadata.presets, [1, 3, 2]);

    const onboarding = requests.find((r) => r.route.endsWith("/onboarding")).body;
    assert.equal(onboarding.enabled, false);
    assert.equal(onboarding.prompts.length, 4);
    for (const p of onboarding.prompts) {
      assert.match(p.id, /^\d+$/);
      for (const o of p.options) assert.ok(o.role_ids.length === 1 && /^\d+$/.test(o.id));
    }
    assert.equal(onboarding.prompts[0].options[0].emoji_name, "🟩");

    const msgs = requests.filter((r) => r.method === "post" && r.route.endsWith("/messages")).map((r) => r.body);
    assert.ok(msgs.length >= 4);
    for (const m of msgs) assert.deepEqual(m.allowed_mentions, { parse: [] });
    assert.ok(requests.some((r) => r.method === "put" && /pins/.test(r.route)), "the rules message is pinned");
  } finally {
    client.destroy();
  }
});
