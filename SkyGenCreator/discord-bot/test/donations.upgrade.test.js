// Donation items, the built-in list over time (the owner chose "a little bit of p2w"): the list is pinned (a change
// needs a new defaultsVersion), the paid classes match BP/scripts/classes/data_paid.js, the filter (perks pass;
// crate keys, random rewards, money, staff titles and staff roles never), the how-to-buy line, Discord's embed
// limits, the delivery text (checked against /give) and the upgrade of the live catalog: an untouched older
// built-in file (version 1 or 2) is replaced by version 3 and its posts edited in place; an edited file is kept and
// /setup donations-refresh add-defaults:True appends the new items and updates the unedited built-in ones (the
// owner's price stays; an unedited old help text or how-to-buy header too), while a file nobody edited is left to the
// whole-file upgrade. What version 3 sells, checked against the game, is test/donations.v3.test.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { POSTS_KEY } from "../src/donations/index.js";
import { addDefaultItems, fingerprint, loadCatalog, parseCatalog, MC_COLORS } from "../src/donations/catalog.js";
import { ADDED_IN, DEFAULT_CATALOG, DEFAULTS_VERSION, PAID_CLASSES, PREVIOUS_DEFAULTS, PREVIOUS_HEADERS, SELLABLE_PACKAGES } from "../src/donations/defaults.js";
import { buildPosts, SOLD_LINE } from "../src/donations/posts.js";
import { packLines } from "../src/donations/setup.js";
import { BRIDGE_PACKAGES_KEY } from "../src/discord/settings.js";
import * as give from "../src/commands/give.js";
import { textOf, PermissionFlagsBits } from "./commands.fakes.js";
import { ORDER, V1_FILE, V1_ORDER, V2_FILE, tmpFile, world } from "./donations.fakes.js";

/** fingerprint() of the current built-in list (version 3): see the pin test below before changing it. */
const CURRENT = "51dd586885fc4bed47acf73977ad59797af94ee0c0914ff46fc95ae56bc2a973";
const DATA_PAID = fileURLToPath(new URL("../../BP/scripts/classes/data_paid.js", import.meta.url));
const CLASS_IDS = ["class-hollowborn", "class-galeborn", "class-starwright"];
const copy = (v) => JSON.parse(JSON.stringify(v));
const cur = (id) => copy(DEFAULT_CATALOG.items.find((it) => it.id === id));
const item = (id, extra = {}) => ({ id, name: `Item ${id}`, price: "$1", perks: ["A thank-you"], ...extra });
const reasons = (res) => Object.fromEntries(res.skipped.map((s) => [s.id, s.reason]));
const embedSize = (d) => [d.title, d.description, d.footer?.text, ...(d.fields ?? []).flatMap((f) => [f.name, f.value])].reduce((n, s) => n + String(s ?? "").length, 0);
/** A world whose log lines are kept: { infos, warns }. */
function logged(w) {
  const out = { infos: [], warns: [] };
  w.ctx.log = { ...w.ctx.log, info: (m) => out.infos.push(m), warn: (m) => out.warns.push(m) };
  return out;
}
/** The live channel holding an older list's posts (posted from a copy one help line longer, so it isn't replaced yet). */
async function postedFrom(w, file, raw) {
  const old = JSON.parse(raw);
  fs.writeFileSync(file, JSON.stringify({ ...old, _help: [...old._help, "x"] }, null, 2));
  await w.d.sync();
  return Object.fromEntries(w.don.keys().map((k) => [k, w.don.byKey(k).id]));
}

test("the built-in list is pinned: changing it needs a new defaultsVersion with the old fingerprints kept", () => {
  const v1 = JSON.parse(fs.readFileSync(V1_FILE, "utf8"));
  const v2 = JSON.parse(fs.readFileSync(V2_FILE, "utf8"));
  assert.equal(PREVIOUS_DEFAULTS[fingerprint(v1)], 1, "the list the live bot wrote first (2026-10-04)");
  assert.equal(PREVIOUS_DEFAULTS[fingerprint(v2)], 2, "the perk-pass list with the paid classes");
  assert.equal(v2.defaultsVersion, 2);
  assert.ok(PREVIOUS_HEADERS.includes(fingerprint(v1.header)), "add-defaults brings the version 1 how-to-buy text up to date");
  assert.deepEqual([fingerprint(v2.header), PREVIOUS_HEADERS.includes(fingerprint(DEFAULT_CATALOG.header))], [fingerprint(DEFAULT_CATALOG.header), false], "version 2 = version 3");
  assert.equal(PREVIOUS_DEFAULTS[fingerprint(copy(DEFAULT_CATALOG))], undefined, "the current list is not an old one");
  assert.equal(
    fingerprint(copy(DEFAULT_CATALOG)),
    CURRENT,
    "the built-in list changed: add CURRENT to PREVIOUS_DEFAULTS (with DEFAULTS_VERSION), raise DEFAULTS_VERSION, list new item ids in ADDED_IN, then update CURRENT",
  );
  assert.equal(DEFAULTS_VERSION, 3);
  assert.ok(Math.max(...Object.values(PREVIOUS_DEFAULTS)) < DEFAULTS_VERSION);
  for (const [id, v] of Object.entries(ADDED_IN)) {
    assert.ok(DEFAULT_CATALOG.items.some((it) => it.id === id), id);
    assert.ok(v > 1 && v <= DEFAULTS_VERSION, id);
  }
  // key order and whitespace don't change a fingerprint; any edit does
  assert.equal(fingerprint(Object.fromEntries(Object.entries(v1).reverse())), fingerprint(v1));
  const edited = copy(v2);
  edited.items[0].price = "$5";
  assert.notEqual(fingerprint(edited), fingerprint(v2));
});

test("the paid class items match the pack's paid classes (BP/scripts/classes/data_paid.js)", { skip: !fs.existsSync(DATA_PAID) && "no ../BP next to the bot" }, async () => {
  const { PAID_CLASSES: pack } = await import(pathToFileURL(DATA_PAID).href);
  assert.deepEqual(Object.fromEntries(pack.map((c) => [c.id, c.name])), PAID_CLASSES);
  const def = parseCatalog(copy(DEFAULT_CATALOG));
  for (const c of pack) {
    const it = def.items.find((i) => i.id === `class-${c.id}`);
    assert.ok(it && c.paid, c.id);
    assert.equal(it.package, `class_${c.id}`);
    assert.equal(it.color, MC_COLORS[c.color.replace("§", "")][1], `${c.id}: the class colour`);
    // "**Name, title.**" then one or two passages word for word from the class lore
    const head = `**${c.name}, ${c.title}.** `;
    assert.ok(it.about.startsWith(head), c.id);
    const lore = c.lore.join(" ");
    const parts = it.about.slice(head.length).split("\n").map((s) => s.replace(/^\*|\*$/g, ""));
    assert.ok(parts.length >= 1 && parts.length <= 2, c.id);
    for (const p of parts) assert.ok(lore.includes(p), `${c.id}: "${p}" is in the lore`);
    // the playstyle line: the class role and its active abilities; the oath at its shrine
    assert.ok(it.perks[0].startsWith(`**${c.role}:**`), c.id);
    for (const a of c.abilities.filter((x) => x.kind === "active")) assert.ok(it.perks[0].includes(a.name), `${c.id}: ${a.name}`);
    assert.ok(it.perks.at(-1).includes(c.shrine.name), c.id);
    assert.match(it.perks.at(-1), /^\*\*Unlock the class, then swear its oath at its shrine:\*\* .+ \(or from My Class\)$/);
  }
});

test("the filter: perk passes, kits, gear, slots and classes pass; crate keys, random rewards, money, staff titles and staff roles never", () => {
  const fine = [
    item("autosell", { perks: ["**Auto-Sell** pass for 30 days", "Haste III", "Magnet II", "Sell Boost II (+25%)"] }),
    item("drops", { perks: ["Double Drops (10% chance)", "Keep Inventory pass", "+6 ender chest slots"] }),
    item("kit", { perks: ["Weekly kit: Efficiency V diamond pickaxe, Sharpness V diamond sword, 64 XP bottles"] }),
    item("class", { name: "Galeborn Class", perks: ["Unlock the class and its abilities"], package: "class_galeborn" }),
    item("booster", { name: "XP Booster", price: "$19.99", perks: ["2x gens for a week"] }),
  ];
  const bad = [
    item("crate", { perks: ["3 crate keys"] }),
    item("key", { name: "Legendary Key" }),
    item("lootbox", { about: "A loot box every week" }),
    item("mystery", { perks: ["A mystery reward"] }),
    item("random", { perks: ["5 random rewards"] }),
    item("cash", { perks: ["$50k in game"] }),
    item("coins", { perks: ["1,000 coins"] }),
    item("give-money", { staffNote: "/give money 5m" }),
    item("staff-rank", { chatRank: { name: "Mod", color: "2" } }),
    item("staff-role", { discordRole: "🛠️・TRIAL MODERATOR" }),
    item("own-package", { package: "vip_bundle" }),
  ];
  const res = parseCatalog({ items: [...fine, ...bad] });
  assert.deepEqual(res.items.map((i) => i.id), fine.map((i) => i.id));
  const why = reasons(res);
  for (const id of ["crate", "key", "lootbox", "mystery", "random"]) assert.match(why[id], /crate keys or random rewards\) - never sold for real money/, id);
  for (const id of ["cash", "coins", "give-money"]) assert.match(why[id], /in-game money/, id);
  assert.match(why["staff-rank"], /staff title/);
  assert.match(why["staff-role"], /staff role/);
  assert.match(why["own-package"], /only the pack's own packages \(donator_1, donator_2, donator_3, class_hollowborn/);

  // a role with moderator permissions is never sold, whatever its name
  const w = world();
  w.guild.roles.cache.set("200000000000000040", { id: "200000000000000040", name: "Supporter", permissions: { has: (f) => f === PermissionFlagsBits.ManageMessages } });
  const built = buildPosts(parseCatalog({ items: [item("sup", { discordRole: "Supporter" })] }), { guild: w.guild });
  assert.match(built.skipped[0].reason, /Manage Messages - a bought role must be a plain role/);
});

test("how to buy: no 'cosmetic only' any more - each item lists what you get, crate keys and in-game money are never sold", () => {
  const head = textOf(buildPosts(loadCatalog(null)).posts[0].payload);
  assert.ok(head.includes(SOLD_LINE));
  assert.match(head, /Each item below lists exactly what you get/);
  assert.match(head, /Crate keys, loot boxes and in-game money are never sold/);
  assert.doesNotMatch(head, /cosmetic/i);
  assert.match(head, /Buy again and the days are added on top/);
  assert.match(head, /Supporter kits come with the donator rank/);
});

test("embed limits: every built-in post (the price list too) fits Discord with nothing cut off", () => {
  const w = world();
  for (const pricesConfirmed of [false, true]) {
    const { posts, skipped } = buildPosts({ ...loadCatalog(null), pricesConfirmed }, { guild: w.guild });
    assert.deepEqual(skipped, []);
    for (const p of posts) {
      const e = p.payload.embeds[0].toJSON();
      assert.ok(embedSize(e) <= 6000, `${p.key}: ${embedSize(e)} characters`);
      assert.ok((e.title ?? "").length <= 256 && (e.description ?? "").length <= 4096, p.key);
      assert.ok((e.fields ?? []).length <= 25, p.key);
      for (const f of e.fields ?? []) assert.ok(f.value.length <= 1024 && f.name.length <= 256, `${p.key}: ${f.name}`);
    }
    for (const it of DEFAULT_CATALOG.items) {
      const text = textOf(posts.find((p) => p.key === it.id).payload);
      for (const line of [it.about, ...it.perks]) assert.ok(text.includes(line), `${it.id}: ${line}`);
    }
  }
});

test("upgrade: the untouched version 1 file (as the live bot wrote it) becomes version 3; posts edited in place, the classes posted at the end", async () => {
  const file = tmpFile();
  const v1 = fs.readFileSync(V1_FILE, "utf8");
  const w = world({ file });
  const log = logged(w);
  const ids = await postedFrom(w, file, v1);
  assert.deepEqual(w.don.keys(), V1_ORDER);
  fs.writeFileSync(file, v1); // then the new bot starts on the file exactly as the old one wrote it
  w.don.log.length = 0;
  const text = await w.run("donations-refresh");
  const res = w.d.last;
  assert.deepEqual(res.upgraded, { from: 1, to: 3 });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), copy(DEFAULT_CATALOG), "the file is the new built-in list");
  assert.equal(fs.readFileSync(`${file}.bak`, "utf8"), v1, "the old file is kept as .bak");
  assert.deepEqual(
    w.don.log,
    [["edit", "header"], ["edit", "donator-1"], ["edit", "donator-2"], ["edit", "donator-3"], ...CLASS_IDS.map((k) => ["send", k])],
    "edited in place (the unchanged custom tag posts aren't touched), the new items at the end, nothing removed",
  );
  assert.deepEqual([res.posted, res.edited, res.removed, res.unchanged], [3, 4, 0, 2]);
  assert.deepEqual(w.don.keys(), ORDER);
  for (const k of V1_ORDER) assert.equal(w.don.byKey(k).id, ids[k], `${k} is still the same message`);
  assert.deepEqual(w.store.settings.get(POSTS_KEY).posts.map((p) => p.key), ORDER);
  assert.match(w.don.text("donator-1"), /7-day passes/);
  assert.match(text, /it was still the built-in list you never edited, so it was replaced by the new one \(version 3\)/);
  assert.doesNotMatch(text, /New built-in items available|Newer built-in versions available/);
  assert.ok(log.infos.some((m) => /was still the built-in list version 1 \(never edited\): replaced it with the new built-in list \(version 3\)/.test(m)), "logged");

  assert.equal(await w.d.tick(), null, "the bot's own write isn't 'the owner changed the file'");
  w.don.log.length = 0;
  const again = await w.d.sync();
  assert.deepEqual([again.upgraded, again.unchanged, again.posted], [null, ORDER.length, 0]);
  assert.deepEqual(w.don.log, []);
});

test("upgrade: the untouched version 2 file becomes version 3; only the three Donator posts are edited, in place", async () => {
  const file = tmpFile();
  const v2 = fs.readFileSync(V2_FILE, "utf8");
  const w = world({ file });
  const log = logged(w);
  const ids = await postedFrom(w, file, v2);
  assert.deepEqual(w.don.keys(), ORDER, "version 2 already had every item");
  assert.match(w.don.text("donator-1"), /\+2 ender chest slots/);
  fs.writeFileSync(file, v2);
  w.don.log.length = 0;
  const text = await w.run("donations-refresh");
  const res = w.d.last;
  assert.deepEqual(res.upgraded, { from: 2, to: 3 });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), copy(DEFAULT_CATALOG));
  assert.equal(fs.readFileSync(`${file}.bak`, "utf8"), v2);
  assert.deepEqual(w.don.log, [["edit", "donator-1"], ["edit", "donator-2"], ["edit", "donator-3"]], "the same prices: the price list and the other posts stay");
  assert.deepEqual([res.posted, res.edited, res.removed, res.unchanged], [0, 3, 0, ORDER.length - 3]);
  for (const k of ORDER) assert.equal(w.don.byKey(k).id, ids[k], `${k} is still the same message`);
  assert.match(w.don.text("donator-1"), /\*\*7-day passes:\*\* \*\*Auto-Sell\*\*.*\*\*Speed I\*\*[\s\S]*\*\*\+3 ender chest slots\*\*/);
  assert.match(w.don.text("donator-3"), /\*\*1 supporter class of your choice included:\*\*/);
  assert.match(text, /replaced by the new one \(version 3\)/);
  assert.ok(log.infos.some((m) => /was still the built-in list version 2 \(never edited\): replaced it with the new built-in list \(version 3\)/.test(m)));
});

test("an edited version 1 file is kept: add-defaults appends the new items, updates the unedited built-in ones (price kept), keeps the edited one", async () => {
  const file = tmpFile();
  const data = JSON.parse(fs.readFileSync(V1_FILE, "utf8"));
  data.items[0].price = "$3"; // donator-1: only the price - still the built-in item
  data.items[1].about = "My very own words"; // donator-2: edited - never touched
  data.items = data.items.filter((it) => it.id !== "tag-change"); // taken out on purpose: never offered again
  const mine = `${JSON.stringify(data, null, 2)}\n`;
  fs.writeFileSync(file, mine);
  const w = world({ file });
  const log = logged(w);
  const text = await w.run("donations-refresh");
  assert.equal(fs.readFileSync(file, "utf8"), mine, "never overwritten");
  assert.equal(w.d.last.upgraded, null);
  assert.match(text, /New built-in items available: `class-hollowborn` Hollowborn Class, `class-galeborn` Galeborn Class, `class-starwright` Starwright Class\n`\/setup donations-refresh add-defaults:True` adds them/);
  assert.match(text, /Newer built-in versions available: `donator-1` Donator I, `donator-3` Donator III, `custom-tag` Custom Chat Tag\n/);
  assert.ok(log.infos.some((m) => /doesn't have: class-hollowborn, class-galeborn, class-starwright - \/setup donations-refresh add-defaults:True/.test(m)));
  assert.deepEqual(w.don.keys(), ["header", "donator-1", "donator-2", "donator-3", "custom-tag"]);

  w.don.log.length = 0;
  const added = await w.run("donations-refresh", { "add-defaults": true });
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(fs.readFileSync(`${file}.bak`, "utf8"), mine, "the owner's file is kept as .bak");
  assert.equal(after.defaultsVersion, DEFAULTS_VERSION);
  assert.deepEqual(after._help, DEFAULT_CATALOG._help, "the old built-in help text is brought up to date");
  assert.deepEqual([after.header, after.pricesConfirmed], [DEFAULT_CATALOG.header, false], "the unedited version 1 how-to-buy text is brought up to date");
  assert.deepEqual(after.items, [{ ...cur("donator-1"), price: "$3" }, data.items[1], cur("donator-3"), cur("custom-tag"), ...CLASS_IDS.map(cur)]);
  assert.deepEqual(w.don.log, [["edit", "header"], ["edit", "donator-1"], ["edit", "donator-3"], ...CLASS_IDS.map((k) => ["send", k])], "the new items posted at the end");
  assert.match(added, /New built-in items added: `class-hollowborn` Hollowborn Class, `class-galeborn` Galeborn Class, `class-starwright` Starwright Class - at the end of/);
  assert.match(added, /Built-in items updated: `donator-1` Donator I, `donator-3` Donator III, `custom-tag` Custom Chat Tag - to the new built-in version, with your price/);
  assert.doesNotMatch(added, /New built-in items available|Newer built-in versions available/);
  assert.ok(log.infos.some((m) => /added 3 new built-in item\(s\) to the end of/.test(m)));
  assert.match(w.don.text("donator-1"), /\$3[\s\S]*\+3 ender chest slots/);
  assert.match(w.don.text("donator-2"), /My very own words/);

  const again = await w.run("donations-refresh", { "add-defaults": true });
  assert.match(again, /^Donation items up to date/);
  assert.doesNotMatch(again, /New built-in items|Newer built-in/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), after, "nothing more to add");
});

test("an edited version 2 file is kept: the reply names the Donator items with a newer version; add-defaults updates only the unedited ones", async () => {
  const file = tmpFile();
  const data = JSON.parse(fs.readFileSync(V2_FILE, "utf8"));
  data.pricesConfirmed = true;
  data.items[0].price = "$5.99"; // donator-1: only the price
  data.items[2].perks = [...data.items[2].perks, "A shout-out in our thank-you post"]; // donator-3: the owner's own line
  const mine = `${JSON.stringify(data, null, 2)}\n`;
  fs.writeFileSync(file, mine);
  const w = world({ file });
  const text = await w.run("donations-refresh");
  assert.equal(fs.readFileSync(file, "utf8"), mine, "never overwritten");
  assert.equal(w.d.last.upgraded, null);
  assert.match(text, /Newer built-in versions available: `donator-1` Donator I, `donator-2` Donator II\n/);
  assert.doesNotMatch(text, /New built-in items available/, "version 3 adds no item");
  assert.match(w.don.text("donator-1"), /\$5\.99[\s\S]*\+2 ender chest slots/, "still the owner's file");

  w.don.log.length = 0;
  const added = await w.run("donations-refresh", { "add-defaults": true });
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual([after.defaultsVersion, after.pricesConfirmed], [3, true]);
  assert.deepEqual(after._help, DEFAULT_CATALOG._help, "the version 2 help text is brought up to date");
  assert.deepEqual(after.items, [{ ...cur("donator-1"), price: "$5.99" }, cur("donator-2"), data.items[2], ...data.items.slice(3)]);
  assert.deepEqual(w.don.log, [["edit", "donator-1"], ["edit", "donator-2"]], "the prices didn't change: the price list stays");
  assert.match(added, /Built-in items updated: `donator-1` Donator I, `donator-2` Donator II - to the new built-in version, with your price/);
  assert.match(w.don.text("donator-1"), /\$5\.99[\s\S]*\+3 ender chest slots/);
  assert.match(w.don.text("donator-3"), /A shout-out in our thank-you post/, "the owner's edit stays");
  assert.match(await w.run("donations-refresh"), /^Donation items up to date/);
});

test("add-defaults on a file nobody edited (version 1 or 2) replaces it whole, like the automatic upgrade - never patched into a mix", async () => {
  for (const [src, from] of [[V1_FILE, 1], [V2_FILE, 2]]) {
    const file = tmpFile();
    const raw = fs.readFileSync(src, "utf8");
    fs.writeFileSync(file, raw);
    assert.deepEqual(addDefaultItems(file), { ok: true, added: [], updated: [] }, `version ${from}: left to the sync`);
    assert.equal(fs.readFileSync(file, "utf8"), raw, `version ${from}: not touched by add-defaults itself`);
    assert.ok(!fs.existsSync(`${file}.bak`));
    const w = world({ file });
    const text = await w.run("donations-refresh", { "add-defaults": true }); // before the bot's first sync
    const res = w.d.last;
    assert.deepEqual([res.upgraded, res.added, res.updated], [{ from, to: DEFAULTS_VERSION }, [], []], `version ${from}`);
    const now = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.deepEqual(now, copy(DEFAULT_CATALOG), `version ${from}: exactly the new built-in list (its header too)`);
    assert.equal(fingerprint(now), CURRENT, "still a built-in list, so a later one replaces it automatically too");
    assert.equal(fs.readFileSync(`${file}.bak`, "utf8"), raw);
    assert.match(text, /replaced by the new one \(version 3\)/);
    assert.deepEqual(w.don.keys(), ORDER);
  }
});

test("add-defaults keeps a how-to-buy header the owner edited (only the unedited version 1 text is brought up to date)", () => {
  const file = tmpFile();
  const data = JSON.parse(fs.readFileSync(V1_FILE, "utf8"));
  data.header.notes = [...data.header.notes, "💳 We take PayPal only."];
  data.items[0].price = "$3";
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  const res = addDefaultItems(file);
  assert.deepEqual(res.updated.map((i) => i.id), ["donator-1", "donator-2", "donator-3", "custom-tag"]);
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(after.header, data.header, "the owner's header stays");
  assert.deepEqual(after._help, DEFAULT_CATALOG._help);
  assert.equal(after.items[0].price, "$3");
});

test("a file at the current defaultsVersion is offered nothing; add-defaults never touches a broken file", async () => {
  const file = tmpFile();
  const seeded = loadCatalog(file);
  assert.deepEqual([seeded.seeded, seeded.newDefaults, seeded.staleDefaults, seeded.upgraded], [true, [], [], null]);
  const text = fs.readFileSync(file, "utf8");
  assert.deepEqual(addDefaultItems(file), { ok: true, added: [], updated: [] });
  assert.equal(fs.readFileSync(file, "utf8"), text);
  assert.ok(!fs.existsSync(`${file}.bak`));
  const data = JSON.parse(text);
  data.items.pop(); // the owner took a class out: not offered again
  fs.writeFileSync(file, JSON.stringify(data));
  assert.deepEqual(loadCatalog(file).newDefaults, []);

  fs.writeFileSync(file, "{ not json");
  const res = addDefaultItems(file);
  assert.equal(res.ok, false);
  assert.match(res.error, /can't be read/);
  const w = world({ file });
  assert.match(await w.run("donations-refresh", { "add-defaults": true }), /^The donation catalog has a mistake\nnot valid JSON/);
  assert.equal(fs.readFileSync(file, "utf8"), "{ not json");
  assert.deepEqual(addDefaultItems(null), { ok: true, added: [], updated: [] });
});

test("delivery: the refresh reply gives each item's Discord role, the exact /give command and the /generate code (checked against /give)", async () => {
  const cmd = give.data.toJSON();
  const opts = (sub) => cmd.options.find((o) => o.name === sub).options.map((o) => o.name);
  assert.deepEqual(opts("package"), ["package", "member", "mcname"]);
  assert.deepEqual(opts("rank"), ["rank", "member", "mcname"]);
  const w = world();
  const text = await w.run("donations-refresh");
  assert.match(text, /How staff deliver: Roles: right-click the buyer > Roles\. `member:` works once they've linked \(\/connect\), else use `mcname:`/);
  ["1ST", "2ND", "3RD"].forEach((lvl, i) => {
    const n = i + 1;
    const line = `\`donator-${n}\`: role **💰・${lvl} LEVEL DONATOR** + \`/give package package:donator_${n} member:@buyer\` (or a code: \`/generate prompt:donator ${n}\`)`;
    assert.ok(text.includes(line), `donator-${n}`);
  });
  assert.match(text, /`donator-3`:.*Then give the class they picked: \/give package package:class_<id>, or a \/generate code/);
  for (const id of Object.keys(PAID_CLASSES)) {
    assert.ok(text.includes(`\`class-${id}\`: \`/give package package:class_${id} member:@buyer\` (or a code: \`/generate prompt:${id} class\`) - The package only unlocks the class`), id);
  }
  assert.match(text, /`custom-tag`: see the note - Make a chat rank/);
  assert.doesNotMatch(text, /Make these chat ranks/, "the packages bring the Donator chat ranks");

  // a chat rank without a package: made in game once, given with /give rank
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify({ defaultsVersion: DEFAULTS_VERSION, items: [item("fan", { chatRank: { name: "Fan", color: "light purple", nick: true } })] }));
  const fan = await world({ file }).run("donations-refresh");
  assert.match(fan, /Make these chat ranks in game once: Admin > Players & Staff > Chat Ranks > \+ New rank:\n\*\*Fan\*\*: light purple, \/nick on/);
  assert.match(fan, /`fan`: `\/give rank rank:Fan member:@buyer`/);
});

test("the delivery list is split into fields of at most 1024 characters within the reply's budget, and says how many didn't fit", () => {
  const lines = Array.from({ length: 30 }, (_, n) => `\`item-${n}\`: ${"x".repeat(280)}`);
  const all = packLines("How staff deliver", lines, 50_000);
  assert.equal(all.flatMap((f) => f.value.split("\n")).length, 30);
  assert.deepEqual(all.map((f) => f.name).slice(0, 3), ["How staff deliver", "How staff deliver (2)", "How staff deliver (3)"]);
  for (const f of all) assert.ok(f.value.length <= 1024);
  const some = packLines("How staff deliver", lines, 3000);
  assert.ok(some.reduce((n, f) => n + f.name.length + f.value.length, 0) <= 3000);
  const rows = some.flatMap((f) => f.value.split("\n"));
  assert.equal(rows.at(-1), `...and ${30 - (rows.length - 1)} more (see the staffNote in the file)`);
});

test("a sold package the game doesn't list (an older add-on on the server) is a heads-up in the reply", async () => {
  const w = world();
  w.store.settings.set(BRIDGE_PACKAGES_KEY, { at: Date.now(), list: [{ id: "donator_1", name: "Donator I" }, { id: "starter", name: "Starter" }] });
  const text = await w.run("donations-refresh");
  assert.match(text, /\nthe game doesn't have the packages donator_2, donator_3, class_hollowborn, class_galeborn, class_starwright yet - add them in game \(Admin > Server & Setup > Discord Link > Packages > Add Donation Presets\) or update the SkyGen add-on on the server, or \/give package can't deliver them/);
  assert.deepEqual(w.don.keys(), ORDER, "still posted: staff deliver once the add-on is updated");
  w.store.settings.set(BRIDGE_PACKAGES_KEY, { at: Date.now(), list: SELLABLE_PACKAGES.map((id) => ({ id, name: id })) });
  assert.doesNotMatch(await w.run("donations-refresh"), /doesn't have the package/);
});
