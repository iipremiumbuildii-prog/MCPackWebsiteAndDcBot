// The update log's layout: content/changelog.json with "main" and "staff" lines per kind (the old flat lists still
// parse), ONE message per kind per version (MAIN UPDATES, a line of dashes, STAFF UPDATES) inside Discord's limits
// however long the entry is, and the posts that are already out - the live v1.1.0 posts in the old flat layout -
// edited in place on start: no new message, no second ping, never someone else's message, also after a restart.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Events } from "discord.js";
import { compareVersions, formatLine, loadChangelog, parseChangelog, updateMessages, versionOfPost, DIVIDER, KINDS, LIMITS } from "../src/discord/changelog.js";
import { UPDATES_POSTED_KEY, updatesChannel } from "../src/discord/updates.js";
import { normalizeName } from "../src/community/config.js";
import { startDiscord } from "../src/discord/index.js";
import { fakeBridge, fakeStore, silentLog, BOT_ID, GUILD, CONFIG, PermissionFlagsBits } from "./commands.fakes.js";
import { DISCORD_CH, GAME_CH, DISCORD_PING, REALM_PING, NAMES, textChannel, role, entry, world, assertSafeMentions, removeTempDirs } from "./updates.fakes.js";

after(removeTempDirs);

const T = Math.floor(Date.parse("2026-10-04T12:00:00Z") / 1000);
const POSTED_AT = "2026-10-04T14:05:40.183Z";
const STARTS_WITH_EMOJI = /^\p{Extended_Pictographic}/u;
const embedSize = (d) => (d.title?.length ?? 0) + (d.description?.length ?? 0) + (d.footer?.text?.length ?? 0) + (d.author?.name?.length ?? 0) + (d.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
/** The description split at the headings and the dashes: { head, main, staff }. */
function partsOf(description) {
  const [top, staff = null] = description.split(`\n\n${DIVIDER}\n`);
  const at = top.indexOf("### ");
  return { head: top.slice(0, at), main: top.slice(at), staff };
}

/** A post as the bot made them before this update (one flat list; the game kind was "Realm Update") - like the live v1.1.0 posts. */
function oldPost(ch, kind, lines, { msgId = null, content, part = "", author = BOT_ID } = {}) {
  const game = kind === "game";
  const embed = {
    color: game ? 0x22c55e : 0x5865f2,
    author: { name: "PREMIUM SKYGEN • Update Log" },
    title: `${game ? "🎮 Realm Update" : "🌐 Discord Update"} • v1.1.0${part}`,
    description: [`**${game ? "What's new in game" : "What's new on the Discord"}**`, `📅 <t:${T}:D>`, ...lines].join("\n"),
    footer: { text: `💎 PREMIUM SKYGEN • ${game ? "Realm" : "Discord"} update v1.1.0` },
    timestamp: POSTED_AT,
  };
  return ch.mk({ ...(content ? { content } : {}), embeds: [embed], allowedMentions: { parse: [] } }, author, msgId);
}

// What the running bot posted on 2026-10-04 (the flat v1.1.0 entry, before MAIN / STAFF).
const OLD_GAME = ["✨ /sgenchant: admins can add any enchant up to level 32767 - and it really works", "🎁 7 balanced crates plus a Key Shop where you buy keys with in-game money", "🧰 10 premade kits", "💤 /afk with rewards that grow with your rank and gens", "🎰 Casino games, each with its own menu", "🔓 Buy extra ender chest slots - click a locked slot to buy it", "🎮 Device icons in chat and under nametags", "📋 Join info on the sidebar", "🏝️ Plot save teleports you to your plot when you are too far away (not in combat)", "⛏️ Picking up someone else's gen tells you whose it is", "🌟 Enchanted items now glint", "🏷️ /nick no longer adds a ~ to your name", "👀 Admins see inventories as a chest grid with /invsee"];
const OLD_DISCORD = ["🟢 A live online-player counter now sits in the world player list section", "💬 World chat now shows names as DiscordName (MinecraftName)", "🎒 Staff can use /invsee to see a picture of a player's inventory", "🎫 New ticket panels in #report and #tickets - your ticket opens as a private thread", "💲 Check out the donation catalog in #donation-items (cosmetic perks)", "📍 More reaction roles in #reaction-roles", "📜 This update log - new updates are posted here automatically"];
// The live server: the channels (the game one renamed from realm-updates, same id), the posts and the store record.
const LIVE = Object.freeze({ discordCh: "1556001193283551248", gameCh: "1556001193283551247", discordMsg: "1556412014035730453", gameMsg: "1556412018158731296" });
const LIVE_RECORD = Object.freeze({
  discord: { upTo: "1.1.0", last: { version: "1.1.0", channelId: LIVE.discordCh, messageIds: [LIVE.discordMsg] }, at: 1791147940183 },
  game: { upTo: "1.1.0", last: { version: "1.1.0", channelId: LIVE.gameCh, messageIds: [LIVE.gameMsg] }, at: 1791147941211 },
});

test("the seed changelog: today's 1.1.0 split into main and staff for game and Discord - ONE message each, inside the limits", () => {
  const { entries, problems } = loadChangelog();
  assert.deepEqual(problems, []);
  const e = entries.find((x) => x.date === "2026-10-04");
  assert.equal(e?.version, "1.1.0");
  assert.match(e.game.main.join("\n"), /7 balanced crates[\s\S]*Key Shop[\s\S]*10 premade kits[\s\S]*\/afk[\s\S]*casino[\s\S]*Play Again[\s\S]*ender chest[\s\S]*Device icons[\s\S]*sidebar[\s\S]*plot[\s\S]*gen[\s\S]*glint[\s\S]*~[\s\S]*Donator I, II and III[\s\S]*supporter classes/);
  assert.match(e.game.staff.join("\n"), /\/sgenchant[\s\S]*32767[\s\S]*level 0[\s\S]*\/invsee[\s\S]*chest grid[\s\S]*\/nick list[\s\S]*Add Preset Crates[\s\S]*Add Preset Kits[\s\S]*donation presets[\s\S]*Ender chest slot settings[\s\S]*lucky-roll[\s\S]*Device icons on\/off[\s\S]*\$250k[\s\S]*Boss Crate/);
  assert.match(e.discord.main.join("\n"), /online-player counter[\s\S]*DiscordName \(MinecraftName\)[\s\S]*\{#report\} and \{#tickets\}[\s\S]*private thread[\s\S]*Donation items[\s\S]*supporter classes[\s\S]*reaction-role[\s\S]*name colours[\s\S]*update log/);
  assert.match(e.discord.staff.join("\n"), /\/invsee player:<name>[\s\S]*live or last seen[\s\S]*updates-channel[\s\S]*tickets[\s\S]*reaction-roles[\s\S]*donations-channel[\s\S]*donations-refresh[\s\S]*Claim[\s\S]*Close[\s\S]*transcript/);
  assert.doesNotMatch([...e.game.main, ...e.discord.main].join("\n"), /sgenchant|invsee|Admin >|\/setup|Claim/, "staff tools stay out of the players' part");
  for (const kind of KINDS) {
    const msgs = updateMessages(e, kind);
    assert.equal(msgs.length, 1, `${kind}: one message`);
    assert.equal(msgs[0].embeds.length, 1);
    const d = msgs[0].embeds[0].toJSON();
    assert.ok(d.description.length <= 4096 && embedSize(d) <= 6000);
    assert.equal(versionOfPost({ embeds: [d] }, kind), "1.1.0");
    const p = partsOf(d.description);
    assert.match(p.main, /^### MAIN UPDATES\n/);
    assert.match(p.staff, /^### STAFF UPDATES\n/);
    for (const line of [...e[kind].main, ...e[kind].staff]) {
      assert.ok(line.length <= 120 && STARTS_WITH_EMOJI.test(line), `short line with its own emoji: ${line}`);
      assert.ok((e[kind].main.includes(line) ? p.main : p.staff).includes(formatLine(line)), `shown in full in its part: ${line}`);
    }
  }
});

test("parseChangelog: old flat lists (all main) and { main, staff } both parse; wrong shapes, bad versions, duplicates and dates are reported", () => {
  assert.match(parseChangelog("{ nope").problems[0], /not valid JSON/);
  assert.match(parseChangelog('{"x":1}').problems[0], /entries/);
  const long = "x".repeat(LIMITS.line + 50);
  const { entries, problems } = parseChangelog(
    JSON.stringify([
      { version: "1.10.0", date: "2026-10-04", discord: ["  a  ", "", 5, long], game: [] },
      { version: "v1.9", date: "2026-02-30", game: ["b"] },
      { version: "1.9.0", discord: ["dupe"] },
      { version: "latest", discord: ["c"] },
      { version: "2.0.0", discord: { main: ["m"], staff: ["s"] }, game: { staff: ["only staff"] } },
      { version: "2.1.0", discord: "one line", game: { main: ["x"], admin: ["y"] } },
      { version: "2.2.0", game: { main: "not a list", staff: ["z"] } },
    ]),
  );
  assert.deepEqual(entries.map((e) => e.version), ["1.9", "1.10.0", "2.0.0", "2.1.0", "2.2.0"]);
  assert.equal(entries[0].date, null, "February 30th is not a date");
  assert.deepEqual(entries[0].game, { main: ["b"], staff: [] }, "a flat list is all main");
  assert.deepEqual(entries[1].discord.main.slice(0, 1), ["a"]);
  assert.equal(entries[1].discord.main[1].length, LIMITS.line);
  assert.deepEqual(entries[1].discord.staff, []);
  assert.deepEqual([entries[2].discord, entries[2].game], [{ main: ["m"], staff: ["s"] }, { main: [], staff: ["only staff"] }]);
  assert.deepEqual([entries[3].discord, entries[3].game], [{ main: [], staff: [] }, { main: ["x"], staff: [] }]);
  assert.deepEqual(entries[4].game, { main: [], staff: ["z"] });
  assert.equal(problems.length, 6, problems.join("\n"));
  assert.match(problems.join("\n"), /version 2\.1\.0 "discord" must be a list of lines or \{ "main"/);
  assert.match(problems.join("\n"), /version 2\.1\.0 "game" has "admin" - only "main" and "staff" are read/);
  assert.match(problems.join("\n"), /version 2\.2\.0 "game" "main" must be a list of lines/);
  assert.ok(compareVersions("1.10.0", "1.9.9") > 0 && compareVersions("1.1", "1.1.0") === 0 && compareVersions("2", "10") < 0);
});

test("lines: an emoji line keeps its emoji, a plain one gets a bullet, {#channel} becomes a link when it exists", () => {
  assert.equal(formatLine("🎫 Tickets"), "🎫 Tickets");
  assert.equal(formatLine("7 crates"), "▸ 7 crates");
  assert.equal(formatLine("see {#report}", (n) => (n === "report" ? "<#1>" : null)), "▸ see <#1>");
  assert.equal(formatLine("see {#nowhere}", () => null), "▸ see #nowhere");
});

test("ONE message: MAIN UPDATES, a line of dashes, then STAFF UPDATES; an empty part (and the dashes) is left out", () => {
  assert.match(DIVIDER, /^-{20,}$/, "a plain line of dashes, like the owner's sketch");
  const both = { version: "1.2.0", date: "2026-10-04", game: { main: ["🎁 Crates", "Kits"], staff: ["✨ /sgenchant"] }, discord: { main: ["💬 Chat"], staff: ["🎒 /invsee"] } };
  const msgs = updateMessages(both, "game");
  assert.equal(msgs.length, 1);
  const d = msgs[0].embeds[0].toJSON();
  assert.equal(d.title, "🎮 Game Update • v1.2.0");
  assert.equal(d.footer.text, "💎 PREMIUM SKYGEN • Game update v1.2.0");
  assert.equal(d.description, `📅 <t:${T}:D>\n\n### MAIN UPDATES\n🎁 Crates\n▸ Kits\n\n${DIVIDER}\n### STAFF UPDATES\n✨ /sgenchant`);
  const disc = updateMessages(both, "discord")[0].embeds[0].toJSON();
  assert.equal(disc.title, "🌐 Discord Update • v1.2.0", "the same layout for the Discord kind");
  assert.equal(disc.description, `📅 <t:${T}:D>\n\n### MAIN UPDATES\n💬 Chat\n\n${DIVIDER}\n### STAFF UPDATES\n🎒 /invsee`);

  const desc = (e, kind = "game") => updateMessages(e, kind)[0]?.embeds[0].toJSON().description ?? null;
  assert.equal(desc({ version: "1.3.0", game: { main: ["a"], staff: [] } }), "### MAIN UPDATES\n▸ a", "no staff lines: no dashes, no STAFF UPDATES");
  assert.equal(desc({ version: "1.3.0", game: { main: [], staff: ["s"] } }), "### STAFF UPDATES\n▸ s", "only staff lines: STAFF UPDATES alone");
  assert.equal(desc(entry("1.0.0")), `📅 <t:${T}:D>\n\n### MAIN UPDATES\n▸ Game change in 1.0.0`, "an old flat entry: all main");
  assert.equal(desc({ version: "1.3.0", title: "Halloween", game: { main: ["a"] } }), "## Halloween\n\n### MAIN UPDATES\n▸ a");
  assert.equal(desc({ version: "1.3.0", game: { main: [], staff: [] } }), null);
  assert.deepEqual(updateMessages({ version: "1.3.0", game: ["a"] }, "discord"), [], "no lines of this kind: nothing to post");
});

test("too much for one message: still ONE message inside Discord's limits - lines shortened, the rest folded into '...and N more'", () => {
  const many = (tag) => Array.from({ length: LIMITS.lines }, (_, i) => `${tag} ${i} ${"word ".repeat(70)}`);
  const { entries } = parseChangelog(JSON.stringify([{ version: "2.0.0", date: "2026-10-04", game: { main: many("main"), staff: many("staff") } }]));
  const msgs = updateMessages(entries[0], "game", { serverName: "S".repeat(60), iconURL: "https://cdn.example/icon.png" });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].embeds.length, 1);
  const d = msgs[0].embeds[0].toJSON();
  assert.ok(d.description.length <= LIMITS.description && d.description.length <= 4096, `${d.description.length} characters`);
  assert.ok(embedSize(d) <= 6000);
  const p = partsOf(d.description);
  assert.ok(p.main.startsWith("### MAIN UPDATES") && p.staff.startsWith("### STAFF UPDATES"), "MAIN, dashes, STAFF - in that order");
  for (const [name, text] of [["main", p.main], ["staff", p.staff]]) {
    const shown = text.split("\n").filter((l) => l.startsWith(`▸ ${name} `));
    const more = Number(/\n▸ \.\.\.and (\d+) more$/.exec(text)?.[1] ?? 0);
    assert.ok(shown.length > 5 && more > 0, `${name}: ${shown.length} shown, ${more} more`);
    assert.equal(shown.length + more, LIMITS.lines, `${name}: every line is shown or counted`);
    assert.ok(shown.every((l) => l.length <= 82 && l.endsWith("…")), "shortened");
  }

  // shortening alone is enough here: all 30 lines stay, cut on a space
  const mid = updateMessages({ version: "2.1.0", game: { main: Array.from({ length: 30 }, (_, i) => `line ${i} ${"abc ".repeat(50)}`) } }, "game")[0].embeds[0].toJSON().description;
  assert.ok(mid.length <= LIMITS.description);
  assert.equal(mid.split("\n").filter((l) => /^▸ line \d+ (abc )*abc…$/.test(l)).length, 30);
  assert.doesNotMatch(mid, /more$/);
  // emoji are never cut in half
  const emoji = parseChangelog(JSON.stringify([{ version: "3.0.0", game: { main: Array.from({ length: 40 }, () => "🎁".repeat(200)) } }])).entries[0];
  const ed = updateMessages(emoji, "game")[0].embeds[0].toJSON().description;
  assert.ok(ed.length <= LIMITS.description);
  assert.doesNotMatch(ed, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/, "no half emoji");
});

test("the renamed channel 🎮🆕・game-updates is found by name; the old realm-updates name still works; the new name wins", async () => {
  assert.equal(normalizeName(NAMES.game), "game-updates");
  const w = world();
  assert.equal(w.gameCh.name, "🎮🆕・game-updates");
  const found = await updatesChannel(w.ctx, w.guild, "game");
  assert.deepEqual([found.channel?.id, found.auto], [GAME_CH, true]);
  assert.equal((await w.publish({ kinds: ["game"] })).game.status, "posted");
  assert.equal(w.gameCh.sent.length, 1);
  const old = world({ gameName: "🎮🆕・realm-updates" });
  assert.equal((await updatesChannel(old.ctx, old.guild, "game")).channel?.id, GAME_CH);
  w.otherCh.name = "🎮🆕・realm-updates";
  assert.equal((await updatesChannel(w.ctx, w.guild, "game")).channel?.id, GAME_CH);
});

test("an update already out in the old flat layout is edited in place: no new message, no ping, its time kept; deleted = as before", async () => {
  const split = { version: "1.1.0", date: "2026-10-04", game: { main: ["🎁 7 balanced crates"], staff: ["✨ /sgenchant up to level 32767"] }, discord: [] };
  const w = world({ entries: [split] });
  const ping = `🎮 <@&${REALM_PING}> a new realm update is out!`;
  const old = oldPost(w.gameCh, "game", OLD_GAME, { content: ping });
  const foreign = oldPost(w.gameCh, "game", ["not ours"], { author: "400000000000000001" });
  w.store.settings.set(UPDATES_POSTED_KEY, { game: { upTo: "1.1.0", last: { version: "1.1.0", channelId: GAME_CH, messageIds: [old.id, foreign.id] } } });
  const r = await w.publish({ kinds: ["game"] });
  assert.equal(r.game.status, "refreshed");
  assert.equal(w.gameCh.sent.length, 0, "no new message");
  assert.equal(w.gameCh.edits, 1, "one edit: our own post");
  assert.ok(!("content" in w.gameCh.editLog[0]), "the ping line is not sent again");
  assert.equal(old.payload.content, ping);
  const d = old.embeds[0];
  assert.equal(d.title, "🎮 Game Update • v1.1.0");
  assert.equal(d.timestamp, POSTED_AT, "it keeps its time");
  assert.equal(d.description, `📅 <t:${T}:D>\n\n### MAIN UPDATES\n🎁 7 balanced crates\n\n${DIVIDER}\n### STAFF UPDATES\n✨ /sgenchant up to level 32767`);
  assert.equal(foreign.embeds[0].title, "🎮 Realm Update • v1.1.0", "someone else's message is never edited, even when the record names it");
  assert.deepEqual(w.store.settings.get(UPDATES_POSTED_KEY).game.last.messageIds, [old.id]);

  assert.equal((await w.publish({ kinds: ["game"] })).game.status, "up-to-date", "the next start has nothing to change");
  assert.equal(w.gameCh.edits, 1);
  await old.delete();
  assert.equal((await w.publish({ kinds: ["game"] })).game.status, "up-to-date", "deleted: not posted again on start");
  assert.equal(w.gameCh.sent.length, 0);
  const again = await w.publish({ kinds: ["game"], repost: true });
  assert.equal(again.game.status, "reposted", "/setup updates-post brings it back");
  assert.equal(w.gameCh.sent.length, 1);
  assert.equal(w.gameCh.sent[0].content, undefined, "a re-post never pings");
  assert.equal(foreign.embeds[0].title, "🎮 Realm Update • v1.1.0");
  assertSafeMentions([w.gameCh]);
});

test("an old post in two parts becomes one message: part 1 edited in place, part 2 deleted; without Embed Links nothing is touched", async () => {
  const w = world();
  const p1 = oldPost(w.discordCh, "discord", OLD_DISCORD.slice(0, 4), { part: " (part 1/2)", content: `🌐 <@&${DISCORD_PING}> a new Discord update is out!` });
  const p2 = oldPost(w.discordCh, "discord", OLD_DISCORD.slice(4), { part: " (part 2/2)" });
  w.store.settings.set(UPDATES_POSTED_KEY, { discord: { upTo: "1.1.0", last: { version: "1.1.0", channelId: DISCORD_CH, messageIds: [p1.id, p2.id] } } });
  w.discordCh.permissionsFor = () => ({ has: (f) => f !== PermissionFlagsBits.EmbedLinks });
  assert.equal((await w.publish({ kinds: ["discord"] })).discord.status, "up-to-date");
  assert.equal(w.discordCh.edits + w.discordCh.sent.length, 0, "an edit without Embed Links would drop the embed");
  w.discordCh.permissionsFor = () => ({ has: () => true });
  const r = await w.publish({ kinds: ["discord"] });
  assert.equal(r.discord.status, "refreshed");
  assert.deepEqual(w.discordCh.all().map((m) => m.id), [p1.id]);
  assert.equal(w.discordCh.sent.length, 0);
  assert.match(p1.embeds[0].title, /^🌐 Discord Update • v1\.1\.0$/);
  assert.deepEqual(w.store.settings.get(UPDATES_POSTED_KEY).discord.last.messageIds, [p1.id]);
});

test("the live server: the v1.1.0 posts already out are edited in place on start (no new message, no 2nd ping) - a restart changes nothing", async () => {
  const store = fakeStore();
  store.settings.set(UPDATES_POSTED_KEY, LIVE_RECORD);
  const discordCh = textChannel(LIVE.discordCh, NAMES.discord);
  const gameCh = textChannel(LIVE.gameCh, NAMES.game);
  const pings = { game: `🎮 <@&${REALM_PING}> a new realm update is out!`, discord: `🌐 <@&${DISCORD_PING}> a new Discord update is out!` };
  const posts = {
    game: oldPost(gameCh, "game", OLD_GAME, { msgId: LIVE.gameMsg, content: pings.game }),
    discord: oldPost(discordCh, "discord", OLD_DISCORD, { msgId: LIVE.discordMsg, content: pings.discord }),
  };
  const foreign = oldPost(gameCh, "game", ["a member's copy"], { author: "400000000000000001" });
  const chans = new Map([[LIVE.discordCh, discordCh], [LIVE.gameCh, gameCh]]);
  const roles = new Map([[GUILD, role(GUILD, "@everyone")], [DISCORD_PING, role(DISCORD_PING, "🆙・Discord Update Ping")], [REALM_PING, role(REALM_PING, "🆙・Realm Update Ping")]]);
  const guild = { id: GUILD, channels: { cache: chans }, roles: { cache: roles }, members: {} };
  const factory = () => {
    const c = new EventEmitter();
    c.user = { id: BOT_ID, tag: "PREMIUM SKYGEN#0001" };
    c.guilds = { cache: new Map([[GUILD, guild]]) };
    c.channels = { cache: chans, fetch: async () => null };
    c.login = async () => setTimeout(() => c.emit(Events.ClientReady, c), 2);
    c.destroy = async () => {};
    return c;
  };
  const config = Object.assign(Object.create(null), CONFIG);
  Object.defineProperty(config, "token", { value: "fake.token.value", enumerable: false });
  const infos = [];
  const start = async () => {
    const bot = await startDiscord({ store, bridge: fakeBridge(store), config, log: { ...silentLog, info: (m) => infos.push(String(m)) }, loginTimeoutMs: 500, clientFactory: factory });
    const report = await bot.ctx.state.updatesRun;
    await bot.stop();
    return report;
  };

  const first = await start();
  assert.deepEqual([first.discord.status, first.game.status], ["refreshed", "refreshed"]);
  for (const [kind, ch] of [["discord", discordCh], ["game", gameCh]]) {
    assert.equal(ch.sent.length, 0, `${kind}: no new message, so no new ping`);
    assert.equal(ch.edits, 1, `${kind}: the old post edited once`);
    assert.ok(!("content" in ch.editLog[0]), `${kind}: the ping line is not sent again`);
    const m = posts[kind];
    assert.equal(m.payload.content, pings[kind], `${kind}: the original ping line stays`);
    assert.equal(m.embeds[0].timestamp, POSTED_AT);
    assert.equal(versionOfPost(m, kind), "1.1.0");
    const p = partsOf(m.embeds[0].description);
    assert.match(p.main, /^### MAIN UPDATES\n/);
    assert.match(p.staff, /^### STAFF UPDATES\n/);
    assert.match(p.staff, /\/invsee/, `${kind}: the staff tools are in STAFF UPDATES`);
    assert.doesNotMatch(p.main, /\/invsee|\/sgenchant/);
  }
  assert.equal(posts.game.embeds[0].title, "🎮 Game Update • v1.1.0");
  assert.equal(posts.game.embeds[0].footer.text, "💎 PREMIUM SKYGEN • Game update v1.1.0");
  assert.match(partsOf(posts.game.embeds[0].description).staff, /\/sgenchant - any enchant up to level 32767/);
  assert.equal(foreign.embeds[0].description.includes("a member's copy"), true, "a member's message is left alone");
  assert.deepEqual(store.settings.get(UPDATES_POSTED_KEY), LIVE_RECORD, "same messages, same record");
  assert.equal(infos.filter((m) => /edited the (game|discord) update v1\.1\.0/.test(m)).length, 2);

  const second = await start(); // a restart: the posts already look right
  assert.deepEqual([second.discord.status, second.game.status], ["up-to-date", "up-to-date"]);
  assert.deepEqual([discordCh.sent.length, gameCh.sent.length, discordCh.edits, gameCh.edits], [0, 0, 1, 1]);

  await posts.game.delete(); // deleted by staff: the next start does not post it again (as before)
  const third = await start();
  assert.equal(third.game.status, "up-to-date");
  assert.deepEqual([gameCh.sent.length, gameCh.edits, discordCh.edits], [0, 1, 1]);
  assertSafeMentions([discordCh, gameCh]);
});
