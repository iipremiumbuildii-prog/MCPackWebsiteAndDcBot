// Donation items, the hard cases: a Discord outage or a timed-out request is not "the post was deleted" (never
// doubled, never churned), crate keys and money are never sold (packages, prices, role names, staff notes and
// the how-to-buy text are checked too), staff and ticket roles are never sold, the how-to-buy links follow
// /setup tickets, and the /setup reply stays inside Discord's limits.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createDonations, POSTS_KEY } from "../src/donations/index.js";
import { parseCatalog, loadCatalog } from "../src/donations/catalog.js";
import { buildPosts } from "../src/donations/posts.js";
import { deliveryText, reportEmbed } from "../src/donations/setup.js";
import { DEFAULT_CATALOG } from "../src/donations/defaults.js";
import { SETTING } from "../src/discord/settings.js";
import { TICKET_KEYS } from "../src/tickets/config.js";
import { GUILD, textOf } from "./commands.fakes.js";
import { OTHER_CH, REPORT_CH, TICKETS_CH, ORDER, outage, tmpFile, editFile, world } from "./donations.fakes.js";

const item = (id, extra = {}) => ({ id, name: `Item ${id}`, price: "$1", perks: ["A thank-you"], ...extra });
const reasons = (res) => Object.fromEntries(res.skipped.map((s) => [s.id, s.reason]));

/** Every character Discord counts toward the 6000 limit of one embed. */
function embedSize(embed) {
  const d = embed.data ?? embed;
  return [d.title, d.description, d.footer?.text, d.author?.name, ...(d.fields ?? []).flatMap((f) => [f.name, f.value])].reduce((n, s) => n + String(s ?? "").length, 0);
}

test("a Discord outage while reading the channel posts nothing (no doubles); the next sync finds the posts again", async () => {
  const w = world();
  await w.d.sync();
  w.don.log.length = 0;
  const fetch = w.don.messages.fetch;
  w.don.messages.fetch = async () => {
    throw outage();
  };
  const res = await w.d.sync();
  assert.equal(res.state, "failed");
  assert.match(res.error, /Service Unavailable/);
  assert.deepEqual(w.don.log, [], "nothing posted, edited or removed");
  assert.deepEqual(w.store.settings.get(POSTS_KEY).posts.map((p) => p.key), ORDER, "the saved ids are kept");
  assert.match(textOf({ embeds: [reportEmbed(res)] }), /couldn't be updated[\s\S]*Service Unavailable[\s\S]*Nothing was posted twice/);
  w.don.messages.fetch = fetch;
  const again = await w.d.sync();
  assert.deepEqual([again.state, again.unchanged, again.posted], ["ok", ORDER.length, 0]);
  assert.deepEqual(w.don.keys(), ORDER);
});

test("an edit that fails for a reason other than 'deleted' keeps every post and tries again later", async () => {
  const file = tmpFile();
  const w = world({ file });
  await w.d.sync();
  editFile(file, (d) => {
    d.items[1].price = "$12";
  });
  w.don.log.length = 0;
  const post = w.don.byKey("donator-2");
  const edit = post.edit;
  post.edit = async () => {
    throw outage();
  };
  const res = await w.d.sync();
  assert.deepEqual([res.state, res.removed, res.posted], ["failed", 0, 0]);
  assert.deepEqual(w.don.log, [["edit", "header"]], "only the price list before it was edited: no post was removed or posted again");
  assert.deepEqual(w.store.settings.get(POSTS_KEY).posts.map((p) => p.key), ORDER);
  post.edit = edit;
  const again = await w.d.sync();
  assert.deepEqual([again.state, again.edited, again.posted, again.removed], ["ok", 1, 0, 0]);
  assert.match(w.don.text("donator-2"), /\$12/);
});

test("a remove that fails (outage) stops the run before anything is posted, so the order is never doubled", async () => {
  const w = world();
  await w.d.sync();
  await w.don.byKey("donator-2").delete();
  const three = w.don.byKey("donator-3");
  const del = three.delete;
  three.delete = async () => {
    throw outage();
  };
  w.don.log.length = 0;
  const res = await w.d.sync();
  assert.equal(res.state, "failed");
  assert.equal(w.don.log.filter((l) => l[0] === "send").length, 0);
  three.delete = del;
  await w.d.sync();
  assert.deepEqual(w.don.keys(), ORDER);
});

test("turning the posts off during an outage keeps the saved ids, so they are removed on the next try", async () => {
  const w = world();
  await w.d.sync();
  const fetch = w.don.messages.fetch;
  w.don.messages.fetch = async () => {
    throw outage();
  };
  w.store.settings.set("donations.channelId", false);
  const res = await w.d.sync();
  assert.equal(res.state, "failed");
  assert.equal(w.store.settings.get(POSTS_KEY).posts.length, ORDER.length);
  w.don.messages.fetch = fetch;
  const off = await w.d.sync();
  assert.deepEqual([off.state, off.removed], ["off", ORDER.length]);
  assert.deepEqual(w.don.keys(), []);
});

test("only the pack's own packages are sold (the bot can't see inside one made in game); crate keys or money anywhere public or in the staff note leave an item out", () => {
  const res = parseCatalog({
    header: {
      title: "Buy crate keys here",
      intro: "Support the server!",
      steps: ["Open a ticket", "Get 1,000 coins with every rank"],
      notes: ["Thanks!", "Spawners coming soon", "A mystery box with every order"],
    },
    items: [
      item("pkg", { package: "starter" }),
      item("own-pkg", { package: "Donator_1" }),
      item("price", { price: "$5 + 500 coins" }),
      item("role", { discordRole: "2x Money Booster" }),
      item("note", { staffNote: "also /give money 10000" }),
      item("emoji", { emoji: "keys" }),
      item("diamonds", { perks: ["64 diamonds"] }),
      item("homes", { perks: ["5 extra homes"] }),
      item("fine", { price: "$2.99", staffNote: "Chat rank Fan: priority 20" }),
    ],
  });
  assert.deepEqual(res.items.map((i) => i.id), ["own-pkg", "diamonds", "homes", "fine"]);
  assert.equal(res.items[0].package, "donator_1");
  const why = reasons(res);
  assert.match(why.pkg, /package "starter" can't be sold: a package made in game can hold money and crate keys/);
  for (const id of ["price", "role", "note", "emoji"]) assert.match(why[id], /never sold for real money/, id);
  assert.equal(res.header.title, "💎 Support the server", "a title that sells crate keys falls back");
  assert.deepEqual(res.header.steps, ["Open a ticket"]);
  assert.deepEqual(res.header.notes, ["Thanks!", "Spawners coming soon"]);
  assert.equal(res.warnings.filter((x) => /how-to-buy/.test(x)).length, 3);
});

test("staff titles are never sold: staff words and 🛠 in a role or chat rank name, and the bot's staff or ticket roles", () => {
  const res = parseCatalog({
    items: [
      item("tool", { discordRole: "🛠️・STAFF MEMBER" }),
      item("tickets", { discordRole: "Tickets Admin" }),
      item("support", { discordRole: "Tickets Support" }),
      item("head", { chatRank: { name: "Head Admin", color: "c" } }),
      item("ok", { discordRole: "💰・1ST LEVEL DONATOR", chatRank: { name: "Supporter", color: "a" } }),
    ],
  });
  assert.deepEqual(res.items.map((i) => i.id), ["ok"]);
  for (const id of ["tool", "tickets", "support", "head"]) assert.match(reasons(res)[id], /staff/, id);

  const w = world();
  const plain = { has: () => false };
  w.guild.roles.cache.set("200000000000000031", { id: "200000000000000031", name: "Crew", permissions: plain });
  w.guild.roles.cache.set("200000000000000032", { id: "200000000000000032", name: "Shop Team", permissions: plain });
  w.store.settings.set(SETTING.staffRole, "200000000000000031");
  w.store.settings.set(TICKET_KEYS.config, { staffRoleIds: ["200000000000000032"] });
  const cat = parseCatalog({ items: [item("crew", { discordRole: "Crew" }), item("shop", { discordRole: "Shop Team" }), item("thanks")] });
  const built = buildPosts(cat, { guild: w.guild, ctx: w.ctx });
  assert.deepEqual(built.posts.map((p) => p.key), ["header", "thanks"]);
  for (const s of built.skipped) assert.match(s.reason, /staff|tickets/, s.id);
});

test("how-to-buy links follow /setup tickets; delivery text always works with /give rank", async () => {
  const w = world();
  w.store.settings.set(TICKET_KEYS.config, { reportChannelId: OTHER_CH });
  await w.d.sync();
  const head = w.don.byKey("header");
  assert.match(w.don.text("header"), new RegExp(`<#${TICKETS_CH}> \\(or <#${OTHER_CH}>\\)`));
  const urls = head.components.flatMap((r) => (r.toJSON?.() ?? r).components.map((c) => c.url));
  assert.deepEqual(urls, [`https://discord.com/channels/${GUILD}/${TICKETS_CH}`, `https://discord.com/channels/${GUILD}/${OTHER_CH}`]);
  assert.ok(!w.don.text("header").includes(REPORT_CH));

  const give = /^[A-Za-z0-9 _\-+]+$/; // what /give rank accepts (commands/give.js)
  const text = deliveryText({ id: "fan", chatRank: { name: "Fan!", color: "a" } });
  const rank = /rank:(.+?) member:@buyer`/.exec(text)[1];
  assert.equal(rank, "Fan");
  assert.match(rank, give);
  assert.match(deliveryText({ id: "tier", chatRank: { name: "Donator II" } }), /`\/give rank rank:Donator II member:@buyer`/);
  assert.match(
    deliveryText({ id: "donator-2", chatRank: { name: "Donator II" }, package: "donator_2" }),
    /^`donator-2`: `\/give package package:donator_2 member:@buyer` \(or a code: `\/generate prompt:donator 2`\)$/,
    "the package holds the rank; a donation package can also be a /generate code",
  );
  assert.equal(deliveryText({ id: "x", package: "class_galeborn" }), "`x`: `/give package package:class_galeborn member:@buyer` (or a code: `/generate prompt:galeborn class`)");
});

test("the minute check never queues a second sync while one is running", async () => {
  const w = world();
  const d = createDonations(w.ctx, { file: null });
  let release;
  const send = w.don.send;
  w.don.send = async (p) => {
    await new Promise((r) => {
      release = r;
    });
    w.don.send = send;
    return send(p);
  };
  const first = d.tick();
  await new Promise((r) => setImmediate(r));
  assert.equal(await d.tick(), null, "a sync is already running");
  release();
  assert.equal((await first).state, "ok");
  assert.deepEqual(w.don.keys(), ORDER);
});

test("the /setup reply stays inside Discord's limits with a long catalog, and shows data/donations.json, not the full path", async () => {
  const file = tmpFile();
  const long = "x".repeat(300);
  const items = [];
  for (let n = 0; n < 15; n++) items.push(item(`item-${n}`, { staffNote: long, chatRank: { name: `Fan ${n}`, color: "a" } }));
  for (let n = 0; n < 60; n++) items.push(item(`bad-${n}`, { perks: [`${n} crate keys ${long}`] }));
  for (let n = 0; n < 60; n++) items.push(item(`off-${n}-${"y".repeat(20)}`, { enabled: false }));
  fs.writeFileSync(file, JSON.stringify({ ...DEFAULT_CATALOG, header: { ...DEFAULT_CATALOG.header, notes: Array(5).fill(`Note ${long}`) }, items }));
  const w = world({ file });
  const res = await w.d.sync();
  assert.equal(res.state, "ok");
  const embed = reportEmbed(res);
  assert.ok(embedSize(embed) <= 6000, `embed is ${embedSize(embed)} characters`);
  assert.ok((embed.data.fields ?? []).length <= 25);
  const text = textOf({ embeds: [embed] });
  assert.ok(!text.includes(file), "the full path stays out of Discord");
  assert.match(text, /`[^`]*donations\.json`/);
  assert.ok(!textOf({ embeds: [reportEmbed({ state: "bad-file", file, error: "not valid JSON" })] }).includes(path.dirname(file)));
  assert.equal(loadCatalog(file).items.length, 15);
  assert.deepEqual(w.don.keys(), ["header", ...items.slice(0, 15).map((i) => i.id)]);
});

test("moving away from a channel the bot can't read any more still moves the posts (the old ones are logged, not retried forever)", async () => {
  const w = world();
  const warned = [];
  w.ctx.log = { ...w.ctx.log, warn: (m) => warned.push(m) };
  await w.d.sync();
  w.don.messages.fetch = async () => {
    throw Object.assign(new Error("Missing Access"), { code: 50001, status: 403 });
  };
  w.store.settings.set("donations.channelId", OTHER_CH);
  const res = await w.d.sync();
  assert.deepEqual([res.state, res.posted], ["ok", ORDER.length]);
  assert.deepEqual(w.other.keys(), ORDER);
  assert.ok(warned.some((m) => /couldn't remove the old donation posts.*delete them by hand/.test(m)));
});

test("a post deleted between reading and editing is posted again in its place (not a failure)", async () => {
  const file = tmpFile();
  const w = world({ file });
  await w.d.sync();
  editFile(file, (d) => {
    d.items[2].price = "$25";
  });
  const post = w.don.byKey("donator-3");
  post.edit = async () => {
    await post.delete();
    throw Object.assign(new Error("Unknown Message"), { code: 10008, status: 404 });
  };
  const res = await w.d.sync();
  assert.equal(res.state, "ok");
  assert.deepEqual(w.don.keys(), ORDER);
  assert.match(w.don.text("donator-3"), /\$25/);
});
