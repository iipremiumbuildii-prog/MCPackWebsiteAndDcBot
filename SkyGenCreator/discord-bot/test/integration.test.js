// The four parts added together on one bot - donation items, reaction roles, tickets and the update log:
//  - /setup carries each new subcommand once, and `npm run register` would publish all of them;
//  - each part keeps its state under its own store keys;
//  - startDiscord wires every part once, on the client that logged in (also after an intent fallback), nothing
//    reads the server before Discord says "ready", and stop() unwires it all;
//  - one start (real store on disk) puts every panel and post in its channel; a restart posts nothing twice;
//  - a ticket staff role is never handed out by a role panel.
// Fakes only: no network, no real Discord.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Collection, Events } from "discord.js";
import { commandBodies } from "../src/discord/commands.js";
import { registerCommands } from "../src/discord/register.js";
import { startDiscord } from "../src/discord/index.js";
import { openStore } from "../src/store/index.js";
import { SETTING } from "../src/discord/settings.js";
import { WELCOME_KEY } from "../src/discord/welcome.js";
import { COUNTER_KEY } from "../src/discord/playercount.js";
import { MESSAGE_KEY } from "../src/discord/playerlist.js";
import { UPDATES_KEY, UPDATES_POSTED_KEY } from "../src/discord/updates.js";
import { versionOfPost } from "../src/discord/changelog.js";
import { TICKET_KEYS } from "../src/tickets/config.js";
import { isOurPanel } from "../src/tickets/panel.js";
import { CHANNEL_KEY as DONATION_CHANNEL_KEY, POSTS_KEY as DONATION_POSTS_KEY } from "../src/donations/index.js";
import { markerKey } from "../src/donations/posts.js";
import { CATALOG_FILE } from "../src/donations/defaults.js";
import { SETTINGS_KEY as ROLE_PANELS_KEY, createRolePanels } from "../src/community/rolesync.js";
import { DEFAULT_PANELS } from "../src/community/roles.js";
import { KEYS as COMMUNITY_KEYS, normalizeName, updateConfig } from "../src/community/config.js";
import { fakeBridge } from "./commands.fakes.js";
import { BOT, GUILD, ROLE, answer, fakeButton, fakeClient, fakeMember, fakeMessage, fakeRole, fakeUser, premiumGuild, setup, tick } from "./community.fakes.js";

const NEW_SUBS = ["updates-channel", "updates-post", "tickets", "donations-channel", "donations-refresh", "reaction-roles"];
const quiet = { debug() {}, info() {}, warn() {}, error() {}, child: () => quiet };

/** messages.fetch like discord.js: { message, force } / an id -> one message (10008 when gone); { limit } -> newest first. */
function freshFetch(ch) {
  ch.messages.fetch = async (arg) => {
    if (arg && typeof arg === "object" && "limit" in arg) return new Collection([...ch.messages.cache].reverse().slice(0, arg.limit));
    const m = ch.messages.cache.get(typeof arg === "string" ? arg : arg?.message);
    if (!m) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
    return m;
  };
  return ch;
}

/** The owner's server layout (community.fakes premiumGuild) with message history on every text channel. */
function liveServer() {
  const { guild, ch } = premiumGuild();
  for (const c of guild.channels.cache.values()) if (c.messages) freshFetch(c);
  const byName = (n) => [...guild.channels.cache.values()].find((c) => c.type === ChannelType.GuildText && normalizeName(c.name) === n);
  return { guild, ch, byName };
}

/** Client factory: each login answers "ready" (or a disallowed-intents close) a moment later; counts early reads. */
function factoryFor(guild, made, outcomes = []) {
  return (_config, opts) => {
    const c = fakeClient(guild, { ready: false });
    const guilds = c.guilds;
    c.early = 0; // reads of client.guilds before "ready"
    Object.defineProperty(c, "guilds", {
      configurable: true,
      get() {
        if (!c.ready) c.early++;
        return guilds;
      },
    });
    c.opts = opts;
    const outcome = outcomes[made.length] ?? "ready";
    c.login = async () => {
      setTimeout(() => {
        if (outcome === "disallowed") c.emit(Events.ShardDisconnect, { code: 4014 }, 0);
        else {
          c.ready = true;
          c.emit(Events.ClientReady, c);
        }
      }, 2);
      return "ok";
    };
    c.destroy = async () => {
      c.destroyed = true;
    };
    made.push(c);
    return c;
  };
}

function botConfig() {
  const config = { guildId: GUILD, clientId: "500000000000000003", staffRoleId: null, adminRoleId: null, serverId: "main" };
  Object.defineProperty(config, "token", { value: "fake.token.value", enumerable: false });
  return config;
}

/** Starts the bot on a real store in `dataDir`, then runs now what its timers do a few seconds after login. */
async function boot(dataDir, server, made, { outcomes = [], logs = { warn: [], error: [] } } = {}) {
  const store = openStore(dataDir, { log: quiet });
  const log = { ...quiet, warn: (m) => logs.warn.push(String(m)), error: (m) => logs.error.push(String(m)) };
  const discord = await startDiscord({ store, bridge: fakeBridge(store, { connected: false }), config: botConfig(), log, loginTimeoutMs: 500, clientFactory: factoryFor(server.guild, made, outcomes) });
  const ctx = discord.ctx;
  await ctx.state.updatesRun;
  const results = { tickets: await ctx.tickets.tick({ wait: true }), roles: await ctx.rolePanels.sync(), donations: await ctx.donations.sync() };
  return { store, discord, ctx, results, logs };
}

const ownMessages = (ch) => [...ch.messages.cache.values()].filter((m) => m.author?.id === BOT);
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "sg-integration-"));

test("/setup has every new subcommand exactly once, and `npm run register` publishes them all", async () => {
  const sent = [];
  const rest = {
    async put(route, { body }) {
      sent.push({ route, body });
      return body;
    },
  };
  const { names } = await registerCommands({ clientId: "500000000000000003", guildId: GUILD }, { rest });
  assert.equal(new Set(names).size, names.length, "no two commands share a name");
  assert.deepEqual(sent[0].body, commandBodies(), "register sends exactly the bot's command list");
  const setupBody = sent[0].body.find((c) => c.name === "setup");
  const subs = setupBody.options.filter((o) => o.type === 1).map((o) => o.name);
  assert.equal(new Set(subs).size, subs.length, "no two /setup subcommands share a name");
  for (const s of NEW_SUBS) assert.ok(subs.includes(s), `/setup ${s} is registered`);
  assert.ok(subs.length <= 25, "Discord allows 25 subcommands");
});

test("each part keeps its state under its own store keys", () => {
  const keys = [
    ...Object.values(SETTING), WELCOME_KEY, COUNTER_KEY, MESSAGE_KEY, "bridge.packages", "bridge.config",
    UPDATES_KEY, UPDATES_POSTED_KEY, ...Object.values(TICKET_KEYS), DONATION_CHANNEL_KEY, DONATION_POSTS_KEY,
    ROLE_PANELS_KEY, ...Object.values(COMMUNITY_KEYS),
  ];
  assert.equal(new Set(keys).size, keys.length, `a store key is used twice: ${keys.filter((k, i) => keys.indexOf(k) !== i)}`);
  for (const k of keys) assert.ok(k.length <= 100, `${k} fits the store's key limit`);
  // the donation catalog lives next to the store's own files, under a name the store never uses
  assert.ok(!["links", "codes", "queue", "settings", "seen", "redeem"].some((n) => `${n}.json` === CATALOG_FILE));
});

test("one start puts up every panel and post; a restart posts nothing twice and makes no role twice", async () => {
  const dataDir = tmpDir();
  const server = liveServer();
  const made = [];
  try {
    const first = await boot(dataDir, server, made);
    const ch = {
      report: server.byName("report"),
      tickets: server.byName("tickets"),
      roles: server.byName("reaction-roles"),
      donations: server.byName("donation-items"),
      discordUpdates: server.byName("discord-updates"),
      realmUpdates: server.byName("realm-updates"),
    };
    assert.deepEqual(first.logs.error, [], "no errors on start");
    assert.equal(made.reduce((n, c) => n + c.early, 0), 0, "nothing reads the server before Discord says ready");
    for (const c of [ch.report, ch.tickets]) assert.equal(ownMessages(c).filter((m) => isOurPanel(m, BOT)).length, 1, `one ticket panel in #${c.name}`);
    assert.equal(ownMessages(ch.roles).length, DEFAULT_PANELS.length, "one message per role panel");
    assert.equal(first.results.roles.ok, true);
    const donationPosts = ownMessages(ch.donations);
    assert.equal(first.results.donations.state, "ok");
    assert.ok(donationPosts.length > 1 && donationPosts.every((m) => markerKey(m)), "the how-to-buy post and the items");
    assert.ok(ownMessages(ch.discordUpdates).some((m) => versionOfPost(m, "discord")), "Discord update posted");
    assert.ok(ownMessages(ch.realmUpdates).some((m) => versionOfPost(m, "game")), "game update posted");
    assert.ok(fs.existsSync(path.join(dataDir, CATALOG_FILE)), "the donation catalog was written to the data folder");
    for (const k of [TICKET_KEYS.state, DONATION_POSTS_KEY, COMMUNITY_KEYS.posted, ROLE_PANELS_KEY, UPDATES_POSTED_KEY]) {
      assert.ok(first.store.settings.get(k, null), `${k} saved`);
    }

    // a role button on the live client is answered once (only the role panels take sgc:rr ids)
    const pings = ownMessages(ch.roles).find((m) => m.embeds[0]?.data?.title === DEFAULT_PANELS[0].title);
    const customId = pings.payload.components[0].toJSON().components[0].custom_id;
    const user = fakeUser("710000000000000001", "sam");
    const member = fakeMember(server.guild, user, [ROLE.member]);
    const click = fakeButton({ guild: server.guild, user, member, customId, message: pings });
    made.at(-1).emit(Events.InteractionCreate, click);
    await tick(30);
    assert.equal(click.calls.filter(([k]) => k === "reply" || k === "defer").length, 1, "answered exactly once");
    assert.ok(member.roles.cache.has(customId.split(":").at(-1)), "the role was given");
    assert.match(JSON.stringify(answer(click)), /Role added/);

    await first.discord.stop();
    first.store.close();
    const before = new Map([...server.guild.channels.cache.values()].filter((c) => c.messages).map((c) => [c.id, c.messages.cache.size]));
    const rolesMade = server.guild.created.length;

    const second = await boot(dataDir, server, made);
    assert.deepEqual(second.logs.error, []);
    for (const [id, n] of before) assert.equal(server.guild.channels.cache.get(id).messages.cache.size, n, `nothing new in #${server.guild.channels.cache.get(id).name}`);
    assert.equal(server.guild.created.length, rolesMade, "no role made twice");
    assert.deepEqual(Object.values(second.results.tickets.results), ["ok", "ok"]);
    assert.equal(second.results.roles.posted + second.results.roles.edited, 0);
    assert.equal(second.results.donations.posted + second.results.donations.edited, 0);
    await second.discord.stop();
    second.store.close();
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("after an intent fallback every part is wired once, on the client that logged in; stop() unwires", async () => {
  const dataDir = tmpDir();
  const server = liveServer();
  const made = [];
  try {
    const { store, discord, ctx } = await boot(dataDir, server, made, { outcomes: ["disallowed", "ready"] });
    const [dead, live] = made;
    assert.equal(made.length, 2);
    assert.equal(dead.destroyed, true);
    for (const ev of [Events.GuildRoleUpdate, Events.GuildRoleDelete, Events.MessageDelete]) assert.equal(dead.listenerCount(ev), 0, `nothing on the dropped client (${ev})`);
    assert.equal(live.listenerCount(Events.InteractionCreate), 3, "commands, tickets and role panels: one listener each");
    assert.equal(live.listenerCount(Events.GuildRoleUpdate), 1);
    assert.ok(ctx.tickets && ctx.donations && ctx.rolePanels);
    await discord.stop();
    assert.equal(ctx.tickets, null);
    assert.equal(ctx.donations, null);
    assert.equal(ctx.rolePanels, null);
    assert.equal(live.listenerCount(Events.GuildRoleUpdate), 0);
    store.close();
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("a ticket staff role is never handed out by a role panel", async () => {
  const env = setup();
  for (const c of env.guild.channels.cache.values()) if (c.messages) freshFetch(c);
  const helper = fakeRole("530000000000000001", "🛠️・HELPER", { position: 5 }); // no permissions, below the bot
  const support = fakeRole("530000000000000002", "Tickets Support", { position: 6 });
  const team = fakeRole("530000000000000003", "Event Team", { position: 7 });
  for (const r of [helper, support, team]) env.guild.roles.cache.set(r.id, r);
  let ids = env.rt.protectedRoleIds(env.guild);
  assert.ok(ids.has(helper.id) && ids.has(support.id), "the automatic ticket staff roles");
  assert.ok(!ids.has(team.id));
  env.store.settings.set(TICKET_KEYS.config, { staffRoleIds: [team.id] });
  ids = env.rt.protectedRoleIds(env.guild);
  assert.ok(ids.has(team.id), "ticket staff roles picked with /setup tickets");
  env.store.settings.set(TICKET_KEYS.config, null);

  // a staff-built panel with them: they are left off, a plain role stays
  const plain = fakeRole("530000000000000004", "Builders Club", { position: 4 });
  env.guild.roles.cache.set(plain.id, plain);
  await updateConfig(env.store, "panels", [{ id: "teams", mode: "toggle", title: "Teams", roles: [helper, support, plain].map((r) => ({ roleId: r.id, label: r.name })) }]);
  const panels = createRolePanels(env.ctx);
  const res = await panels.sync();
  assert.deepEqual(res.blocked.filter((b) => b.panel === "teams").map((b) => b.roleId).sort(), [helper.id, support.id].sort());
  assert.equal(res.panels.find((p) => p.id === "teams").roles, 1);

  // a button for one of them still on an old message: refused when clicked
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`sgc:rr:t:${helper.id}`).setLabel("Helper").setStyle(ButtonStyle.Secondary));
  const old = fakeMessage(env.ch.roles, { components: [row] }, { author: { id: BOT, bot: true } });
  const user = fakeUser("710000000000000002", "alex");
  const member = fakeMember(env.guild, user, [ROLE.member]);
  await panels.onInteraction(fakeButton({ guild: env.guild, user, member, customId: `sgc:rr:t:${helper.id}`, message: old }));
  assert.equal(member.roles.cache.has(helper.id), false);
});
