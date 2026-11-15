// Donation items (src/donations/): the catalog file (written once, checked: no crate keys or money), the posts (how
// to buy + one per item), and keeping them in the channel: edit instead of re-post, found again after a restart,
// posted again when deleted, order kept, never doubled, never touching anyone else's messages. /setup donations-*.
// The fakes are in test/donations.fakes.js; outages, bought staff roles and the other review fixes are in
// test/donations.review.test.js; the donator perks, paid classes and the upgrade of an old catalog file in
// test/donations.upgrade.test.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createDonations, wireDonations, CHANNEL_KEY, POSTS_KEY } from "../src/donations/index.js";
import { loadCatalog, parseCatalog, notForSale, seedCatalog } from "../src/donations/catalog.js";
import { DEFAULT_CATALOG } from "../src/donations/defaults.js";
import { buildPosts, markerKey, SOLD_LINE } from "../src/donations/posts.js";
import { setup, textOf, BOT_ID, GUILD, PermissionFlagsBits } from "./commands.fakes.js";
import { DON_CH, OTHER_CH, TICKETS_CH, REPORT_CH, ROLE2, STRANGER, ORDER, textChannel, tmpFile, editFile, world } from "./donations.fakes.js";

const N = ORDER.length; // posts of the built-in list: how to buy + every item

test("the default catalog is valid and sells no crate keys or money; it is written to the data folder once and never overwritten", () => {
  const def = parseCatalog(JSON.parse(JSON.stringify(DEFAULT_CATALOG)));
  assert.equal(def.ok, true);
  assert.deepEqual(def.items.map((i) => i.id), ORDER.slice(1));
  assert.deepEqual(def.skipped, []);
  assert.equal(def.pricesConfirmed, false, "the suggested prices are marked as not final");
  for (const it of def.items) assert.equal(notForSale([it.name, it.about, ...it.perks, it.staffNote].join("\n")), null, it.id);
  assert.deepEqual(def.items.filter((i) => i.chatRank).map((i) => [i.discordRole, i.chatRank.name, i.chatRank.nick, i.package]), [
    ["💰・1ST LEVEL DONATOR", "Donator I", false, "donator_1"],
    ["💰・2ND LEVEL DONATOR", "Donator II", true, "donator_2"],
    ["💰・3RD LEVEL DONATOR", "Donator III", true, "donator_3"],
  ]);

  const file = tmpFile();
  const first = loadCatalog(file);
  assert.equal(first.ok && first.seeded, true);
  assert.match(fs.readFileSync(file, "utf8"), /"pricesConfirmed": false/);
  editFile(file, (d) => {
    d.items[0].price = "$3";
  });
  assert.equal(seedCatalog(file), false, "an existing file is never overwritten");
  const again = loadCatalog(file);
  assert.equal(again.seeded, false);
  assert.equal(again.items[0].price, "$3");
});

test("a broken file names the line; a bad item is left out with the reason and the others stay", () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{\n  "items": [\n    { "id": "a" }\n    { "id": "b" }\n  ]\n}\n');
  const broken = loadCatalog(file);
  assert.equal(broken.ok, false);
  assert.match(broken.error, /not valid JSON.*line 4/);
  assert.equal(parseCatalog({ header: {} }).ok, false, '"items" must be a list');

  const item = (id, extra = {}) => ({ id, name: `Item ${id}`, price: "$1", perks: ["A thank-you"], ...extra });
  const res = parseCatalog({
    items: [
      item("good"),
      item("good"),
      item("header"),
      item("Bad Id"),
      item("long-rank", { chatRank: { name: "Way Too Long Rank Name", color: "a" } }),
      item("staff", { chatRank: { name: "Admin", color: "c" } }),
      item("colour", { chatRank: { name: "Nice", color: "rainbow" } }),
      item("coins", { perks: ["1,000 coins every week"] }),
      item("keys", { about: "Three crate keys" }),
      item("boost", { name: "XP Booster" }),
      { id: "empty", name: "Nothing" },
      item("hidden", { enabled: false }),
      item("named-colour", { chatRank: { name: "Fan", color: "Light Purple", nick: true } }),
    ],
  });
  assert.deepEqual(res.items.map((i) => i.id), ["good", "boost", "named-colour"], "boosts are perks now: only keys, random rewards and money are refused");
  assert.deepEqual(res.items[2].chatRank, { name: "Fan", color: "d", bold: false, nick: true });
  assert.deepEqual(res.off, ["hidden"]);
  const why = Object.fromEntries(res.skipped.map((s) => [s.id, s.reason]));
  assert.match(why.good, /used twice/);
  assert.match(why.header, /reserved/);
  assert.match(why["Bad Id"], /a-z, 0-9/);
  assert.match(why["long-rank"], /1-16 letters/);
  assert.match(why.staff, /staff title/);
  assert.match(why.colour, /not a Minecraft colour/);
  assert.match(why.coins, /in-game money.*never sold for real money/);
  assert.match(why.keys, /crate keys/);
  assert.match(why.empty, /gives nothing/);
});

test("posts: how to buy with ticket links + what is never sold, then one post per item with price, ref and perks", () => {
  const w = world();
  const cat = loadCatalog(null);
  const { posts, skipped } = buildPosts(cat, { guild: w.guild, serverName: "PREMIUM SKYGEN" });
  assert.deepEqual(skipped, []);
  assert.deepEqual(posts.map((p) => p.key), ORDER);
  for (const p of posts) assert.equal(markerKey({ embeds: p.payload.embeds.map((e) => e.toJSON()) }), p.key);
  const head = posts[0].payload;
  const headText = textOf(head);
  assert.match(headText, new RegExp(`<#${TICKETS_CH}> \\(or <#${REPORT_CH}>\\) with the \\*\\*💲 Purchase / Donation\\*\\* button`));
  assert.ok(headText.includes(SOLD_LINE));
  assert.doesNotMatch(headText, /cosmetic only/i);
  assert.match(headText, /Not an official Minecraft product/);
  const urls = head.components.flatMap((r) => r.toJSON().components.map((c) => c.url));
  assert.deepEqual(urls, [`https://discord.com/channels/${GUILD}/${TICKETS_CH}`, `https://discord.com/channels/${GUILD}/${REPORT_CH}`]);

  const two = textOf(posts[2].payload);
  assert.match(two, /^💰 Donator II/);
  assert.match(two, /\*\*14-day passes:\*\* \*\*Auto-Sell\*\*, \*\*Auto-Smelt\*\*, \*\*Haste II\*\*, \*\*Speed I\*\*, \*\*Magnet I\*\*/);
  assert.match(two, /\*\*\+6 ender chest slots\*\*/);
  assert.match(two, /💵 Price: \$9\.99 \*\(not final\)\*/);
  assert.match(two, /🧾 Ref: `donator-2`/);
  assert.match(two, new RegExp(`The <@&${ROLE2}> role on Discord`));
  assert.match(two, /\*\*\[Donator II\]\*\* chat tag in aqua/);
  assert.match(two, /\*\*\/nick\*\*/);
  assert.match(textOf(posts[1].payload), /The \*\*💰・1ST LEVEL DONATOR\*\* role/, "a role that isn't there is shown as text");
  assert.doesNotMatch(textOf(posts[1].payload), /\/nick/);

  const final = buildPosts({ ...cat, pricesConfirmed: true }, { guild: w.guild });
  assert.doesNotMatch(textOf(final.posts[2].payload), /not final/);
  w.guild.roles.cache.get(ROLE2).permissions = { has: (f) => f === PermissionFlagsBits.BanMembers };
  const power = buildPosts(cat, { guild: w.guild });
  assert.match(power.skipped.find((s) => s.id === "donator-2").reason, /Ban Members - a bought role must be a plain role/);
});

test("the first sync posts everything in order and saves the ids; the next one touches nothing", async () => {
  const w = world();
  const res = await w.d.sync();
  assert.equal(res.state, "ok");
  assert.equal(res.posted, N);
  assert.deepEqual(w.don.keys(), ORDER);
  const saved = w.store.settings.get(POSTS_KEY);
  assert.equal(saved.channelId, DON_CH);
  assert.deepEqual(saved.posts.map((p) => p.key), ORDER);
  const before = w.don.log.length;
  const again = await w.d.sync();
  assert.deepEqual([again.posted, again.edited, again.removed, again.unchanged], [0, 0, 0, N]);
  assert.equal(w.don.log.length, before, "no Discord edits when nothing changed");
});

test("file changes: a new price edits only that post (and the price list), a new item is added at the end, a removed item loses only its post", async () => {
  const file = tmpFile();
  const w = world({ file });
  await w.d.sync();
  w.don.log.length = 0;
  editFile(file, (d) => {
    d.items[1].price = "$12";
  });
  const edited = await w.d.sync();
  assert.equal(edited.edited, 2);
  assert.deepEqual(w.don.log, [["edit", "header"], ["edit", "donator-2"]], "the how-to-buy price list and the item");
  assert.match(w.don.text("donator-2"), /\$12/);
  assert.match(w.don.text("header"), /\*\*Donator II\*\* - \$12 · `donator-2`/);

  w.don.log.length = 0;
  editFile(file, (d) => {
    d.items.push({ id: "thanks", name: "Thank-you Shout-out", price: "$1", perks: ["Your name in our thank-you post"] });
  });
  await w.d.sync();
  assert.deepEqual(w.don.log, [["edit", "header"], ["send", "thanks"]]);

  w.don.log.length = 0;
  editFile(file, (d) => {
    d.items = d.items.filter((i) => i.id !== "custom-tag");
  });
  const removed = await w.d.sync();
  assert.deepEqual(w.don.log, [["delete", "custom-tag"], ["edit", "header"]]);
  assert.equal(removed.removed, 1);
  assert.doesNotMatch(w.don.text("header"), /custom-tag/);
  assert.deepEqual(w.don.keys(), [...ORDER.filter((k) => k !== "custom-tag"), "thanks"]);
});

test("a post someone deleted comes back in its place; nothing is ever doubled", async () => {
  const w = world();
  await w.d.sync();
  await w.don.byKey("donator-2").delete();
  const res = await w.d.sync();
  assert.deepEqual(w.don.keys(), ORDER);
  assert.equal(res.posted, N - 2, "donator-2 and the posts after it are posted again");
  assert.equal(res.removed, N - 3);
  assert.deepEqual(w.store.settings.get(POSTS_KEY).posts.map((p) => p.key), ORDER);
});

test("lost ids (new data folder): the bot finds its own posts by their marker instead of posting again", async () => {
  const w = world();
  await w.d.sync();
  const fake = w.don.mk({ embeds: [{ title: "copy", footer: { text: "PREMIUM SKYGEN • Donation items • ref donator-1" } }] }, STRANGER);
  w.store.settings.set(POSTS_KEY, null);
  const res = await w.d.sync();
  assert.deepEqual([res.posted, res.removed, res.edited], [0, 0, N]);
  assert.deepEqual(w.don.keys(), [...ORDER, "donator-1"], "someone else's message with the marker is left alone");
  assert.equal(w.don.byKey("donator-1").author.id, BOT_ID);
  assert.ok(fake);
  const again = await w.d.sync();
  assert.equal(again.unchanged, N);
});

test("/setup donations-channel moves the posts, enabled:False removes them, empty finds #donation-items again", async () => {
  const w = world();
  const userMsg = w.don.mk({ embeds: [] }, STRANGER);
  await w.d.sync();
  const moved = await w.run("donations-channel", { channel: w.other });
  assert.match(moved, /^Donation items updated/);
  assert.deepEqual(w.other.keys(), ORDER);
  assert.deepEqual(w.don.keys(), [`other:${STRANGER}`], "only the bot's own posts were removed");
  assert.equal(w.store.settings.get(CHANNEL_KEY), OTHER_CH);

  const off = await w.run("donations-channel", { enabled: false });
  assert.match(off, new RegExp(`^Donation items off\\nThe bot removed its ${N} donation post`));
  assert.deepEqual(w.other.keys(), []);
  assert.equal(w.store.settings.get(CHANNEL_KEY), false);
  assert.equal((await w.d.sync()).state, "off");
  assert.match(await w.run("view"), /Donation items: Off/);

  await w.run("donations-channel", {});
  assert.equal(w.store.settings.get(CHANNEL_KEY), undefined, "empty = found by name");
  assert.deepEqual(w.don.keys(), [`other:${STRANGER}`, ...ORDER]);
  assert.match(await w.run("view"), new RegExp(`Donation items: <#${DON_CH}> \\(found by name\\) - ${N} posts`));
  assert.ok(userMsg);
});

test("missing permissions and a broken file are reported, and the posts stay as they are", async () => {
  const w = world();
  const locked = textChannel("300000000000000029", "locked", { missing: [PermissionFlagsBits.EmbedLinks] });
  const denied = await w.run("donations-channel", { channel: locked });
  assert.match(denied, /^Missing permissions\n.*Embed Links/);
  assert.equal(w.store.settings.get(CHANNEL_KEY), undefined);

  const file = tmpFile();
  const f = world({ file });
  await f.d.sync();
  f.don.log.length = 0;
  fs.writeFileSync(file, "{ not json");
  const text = await f.run("donations-refresh");
  assert.match(text, /^The donation catalog has a mistake\nnot valid JSON[\s\S]*posts were left as they are/);
  assert.deepEqual(f.don.log, [], "no post was edited or removed");

  const noPerm = world({ missing: [PermissionFlagsBits.ReadMessageHistory] });
  const res = await noPerm.d.sync();
  assert.equal(res.state, "no-permission");
  assert.deepEqual(noPerm.don.keys(), []);
});

test("/setup donations-refresh repost:True posts everything again in order; the reply says how to deliver each item", async () => {
  const w = world();
  await w.d.sync();
  const text = await w.run("donations-refresh", { repost: true });
  assert.deepEqual(w.don.keys(), ORDER);
  assert.equal(w.don.log.filter((l) => l[0] === "delete").length, N);
  assert.match(text, new RegExp(`^Donation items updated\\n.*\\*\\*${N}\\*\\* posted, \\*\\*0\\*\\* edited, \\*\\*${N}\\*\\* removed`));
  assert.match(text, /suggested placeholders/);
  assert.doesNotMatch(text, /Make these chat ranks/, "the pack's packages bring the Donator chat ranks");
  assert.match(text, /`donator-2`: role \*\*💰・2ND LEVEL DONATOR\*\* \+ `\/give package package:donator_2 member:@buyer`/);
});

test("a post that fails stops the run (order kept); the rest follow 5 minutes later, not every minute", async () => {
  const w = world();
  const clock = { t: Date.now() };
  const d = createDonations(w.ctx, { file: null, now: () => clock.t });
  const send = w.don.send;
  let calls = 0;
  w.don.send = async (p) => {
    if (++calls === 3) throw new Error("Service Unavailable");
    return send(p);
  };
  const res = await d.tick();
  assert.equal(res.state, "failed");
  assert.deepEqual([res.posted, res.failed], [2, N - 2]);
  assert.deepEqual(w.don.keys(), ORDER.slice(0, 2));
  clock.t += 60_000;
  assert.equal(await d.tick(), null, "not again after one minute");
  clock.t += 4 * 60_000;
  const again = await d.tick();
  assert.deepEqual([again.state, again.posted, again.unchanged], ["ok", N - 2, 2]);
  assert.deepEqual(w.don.keys(), ORDER);
});

test("the minute check: syncs when never synced, when the file changed or after 30 minutes; detach stops it", async () => {
  const file = tmpFile();
  const w = world({ file });
  const clock = { t: Date.now() };
  const d = createDonations(w.ctx, { file, now: () => clock.t });
  assert.equal((await d.tick()).state, "ok", "first check syncs (and writes the file)");
  assert.ok(fs.existsSync(file));
  assert.equal(await d.tick(), null, "nothing changed");
  editFile(file, (x) => {
    x.pricesConfirmed = true;
  });
  const changed = await d.tick();
  assert.equal(changed.edited, N, "every item and the price list lose their 'not final'");
  clock.t += 30 * 60_000;
  await w.don.byKey(ORDER.at(-1)).delete();
  assert.equal((await d.tick()).posted, 1, "after 30 minutes a deleted post is put back");

  const ctx = setup().ctx;
  const detach = wireDonations(ctx, { file: null, startDelayMs: 60_000 });
  assert.ok(ctx.donations);
  ctx.donations.start();
  detach();
  assert.equal(ctx.donations, null);
  assert.equal((await d.sync()).state, "ok");
  d.stop();
  assert.equal((await d.sync()).state, "stopped");
});
