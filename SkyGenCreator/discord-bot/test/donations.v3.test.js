// Donation items, CONTRACT v3: the built-in Donator items say exactly what the game's donation packages hold
// (BP/scripts/discord/donor_presets_data.js: every pass by the name the Perk Shop shows - BP/scripts/perkshop/
// catalog.js - its days, the ender chest slots, the weekly kits and the chat rank), Donator III includes one
// supporter class of the buyer's choice, the paid classes sell at the game's class price ($4.99, "not final"
// until the owner confirms the prices), and the how-to-buy post carries the price list of every posted item.
// Upgrading older catalog files is test/donations.upgrade.test.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCatalog, parseCatalog } from "../src/donations/catalog.js";
import { DEFAULT_CATALOG, DEFAULTS_VERSION, PAID_CLASSES, SELLABLE_PACKAGES } from "../src/donations/defaults.js";
import { buildPosts, priceFields, DISCLAIMER, EMBED_MAX, PRICES_FIELD, SOLD_LINE } from "../src/donations/posts.js";
import { textOf } from "./commands.fakes.js";
import { world } from "./donations.fakes.js";

const GAME_DATA = fileURLToPath(new URL("../../BP/scripts/discord/donor_presets_data.js", import.meta.url));
const PERK_CATALOG = fileURLToPath(new URL("../../BP/scripts/perkshop/catalog.js", import.meta.url));
const NO_GAME = !(fs.existsSync(GAME_DATA) && fs.existsSync(PERK_CATALOG)) && "no ../BP next to the bot";
const ROMAN = ["", "I", "II", "III", "IV", "V"];
const WORDS = { 6: "six", 11: "11", 13: "13" };
const copy = (v) => JSON.parse(JSON.stringify(v));
const def = () => parseCatalog(copy(DEFAULT_CATALOG));
const byId = () => Object.fromEntries(def().items.map((i) => [i.id, i]));
const embedSize = (d) => [d.title, d.description, d.footer?.text, ...(d.fields ?? []).flatMap((f) => [f.name, f.value])].reduce((n, s) => n + String(s ?? "").length, 0);

/** perkshop/catalog.js PERKS as written: id -> { name, max }. */
function perkShop() {
  const text = fs.readFileSync(PERK_CATALOG, "utf8");
  const out = {};
  for (const m of text.matchAll(/id: "([a-z]+)",\s*name: "([^"]+)",\s*icon: "[^"]*",\s*max: (\d+),/g)) out[m[1]] = { name: m[2], max: Number(m[3]) };
  return out;
}

/** The name the game shows for a pass (perkshop/rewards.js nameOf): "Haste II", "Auto-Sell". */
const passName = (shop, perk, level) => (shop[perk].max > 1 ? `${shop[perk].name} ${ROMAN[level]}` : shop[perk].name);

/** What a catalog item's perk lines say: { days, passes: [names], slots, kits: [names] }. */
function readItem(perks) {
  const at = perks.findIndex((l) => /^\*\*\d+-day passes:\*\* /.test(l));
  assert.ok(at >= 0, "a pass line");
  const lines = [perks[at].replace(/^\*\*\d+-day passes:\*\* /, "")];
  for (let j = at + 1; j < perks.length && perks[j].startsWith("...plus **"); j++) lines.push(perks[j]);
  const bold = (l) => [...l.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]);
  const slots = perks.map((l) => /^\*\*\+(\d+) ender chest slots\*\*/.exec(l)).find(Boolean);
  return {
    days: Number(/^\*\*(\d+)-day/.exec(perks[at])[1]),
    passes: lines.flatMap(bold),
    slots: slots ? Number(slots[1]) : 0,
    kits: perks.filter((l) => /weekly \*\*/.test(l)).flatMap(bold),
  };
}

test("the built-in list: Donator I-III with their role, chat rank and package, the custom tags, then the paid classes", () => {
  const d = def();
  assert.deepEqual([d.skipped, d.defaultsVersion, d.pricesConfirmed, DEFAULTS_VERSION], [[], 3, false, 3]);
  assert.deepEqual(d.items.map((i) => i.id), ["donator-1", "donator-2", "donator-3", "custom-tag", "tag-change", "class-hollowborn", "class-galeborn", "class-starwright"]);
  const by = byId();
  assert.deepEqual(["donator-1", "donator-2", "donator-3"].map((id) => [by[id].name, by[id].price, by[id].package, by[id].discordRole]), [
    ["Donator I", "$4.99", "donator_1", "💰・1ST LEVEL DONATOR"],
    ["Donator II", "$9.99", "donator_2", "💰・2ND LEVEL DONATOR"],
    ["Donator III", "$19.99", "donator_3", "💰・3RD LEVEL DONATOR"],
  ]);
  for (const [id, name] of Object.entries(PAID_CLASSES)) {
    const it = by[`class-${id}`];
    assert.deepEqual([it.name, it.price, it.package, it.discordRole, it.chatRank], [`${name} Class`, "$4.99", `class_${id}`, null, null]);
  }
  for (const raw of DEFAULT_CATALOG.items) {
    assert.deepEqual([by[raw.id].about, by[raw.id].perks], [raw.about, raw.perks], `${raw.id}: nothing cut off`);
    if (raw.package) assert.ok(SELLABLE_PACKAGES.includes(raw.package), raw.package);
  }
});

test("each Donator item says exactly what the game's donator package holds (CONTRACT v3, read from the game's files)", { skip: NO_GAME }, async () => {
  const G = await import(pathToFileURL(GAME_DATA).href);
  const shop = perkShop();
  assert.equal(Object.keys(shop).length, 13, "the Perk Shop's 13 perks were read");
  assert.equal(G.DONOR_PRESET_VERSION, DEFAULTS_VERSION, "the game's presets and the catalog are the same contract version");
  const by = byId();
  G.DONOR_TIERS.forEach((tier, i) => {
    const item = by[`donator-${i + 1}`];
    assert.equal(item.package, tier.id);
    assert.equal(item.name, tier.name);
    const rank = G.DONOR_RANKS.find((r) => r.id === tier.ranks[0]);
    assert.deepEqual(item.chatRank, { name: rank.name, color: rank.color, bold: rank.bold, nick: rank.nick }, `${tier.id}: the chat rank`);
    const passes = tier.rewards.filter((r) => r.type === "perk");
    const said = readItem(item.perks);
    const want = passes.map((r) => passName(shop, r.perk, r.level));
    assert.deepEqual([...said.passes].sort(), [...want].sort(), `${tier.id}: the passes, by the game's names`);
    assert.equal(said.passes.length, want.length, `${tier.id}: each pass once`);
    for (const r of passes) assert.equal(r.hours, said.days * 24, `${tier.id}: ${r.perk} lasts ${said.days} days`);
    assert.equal(said.slots, tier.rewards.find((r) => r.type === "echestslots").slots, `${tier.id}: ender chest slots`);
    const kits = G.DONOR_KITS.filter((k) => k.chatRanks.includes(tier.ranks[0])).map((k) => k.name);
    assert.deepEqual([...said.kits].sort(), [...kits].sort(), `${tier.id}: the weekly kits`);
    assert.match(item.about, new RegExp(`\\b${WORDS[passes.length]} perk passes\\b`), `${tier.id}: the about counts ${passes.length} passes`);
    assert.ok(tier.rewards.every((r) => r.type === "perk" || r.type === "echestslots"), `${tier.id}: nothing else in the package`);
  });
  assert.deepEqual(G.DONOR_PACKAGES.map((p) => p.id), SELLABLE_PACKAGES, "the six packages the catalog may sell are the game's");
  assert.deepEqual(Object.fromEntries(G.CLASS_PACKAGES.map((p) => [p.id.replace(/^class_/, ""), p.name.replace(/ Class$/, "")])), PAID_CLASSES);
});

test("Donator III includes one supporter class of the buyer's choice; staff hand it over as its class package or a code", { skip: NO_GAME }, async () => {
  const G = await import(pathToFileURL(GAME_DATA).href);
  const three = byId()["donator-3"];
  const names = Object.values(PAID_CLASSES);
  const line = three.perks.find((l) => l.startsWith("**1 supporter class of your choice included:**"));
  assert.equal(line, `**1 supporter class of your choice included:** ${names.slice(0, -1).join(", ")} or ${names.at(-1)} - name it in your ticket`);
  assert.match(three.about, /a supporter class of your choice/);
  assert.match(three.staffNote, /\/give package package:class_<id>, or a \/generate code/);
  assert.ok(!byId()["donator-2"].perks.some((l) => /class of your choice/.test(l)), "Donator III only");
  const pkg = G.DONOR_TIERS.find((t) => t.id === "donator_3");
  assert.ok(!pkg.rewards.some((r) => r.type === "classunlock"), "the donator_3 package is the same for every buyer");
  assert.match(pkg.about, /\+1 class of choice/);
  assert.ok(DEFAULT_CATALOG._help.some((h) => /Donator III includes 1 supporter class.*\/generate prompt:hollowborn class/.test(h)));
});

test("the paid classes sell at the game's class price ($4.99), 'not final' until the owner confirms the prices", { skip: NO_GAME }, async () => {
  const G = await import(pathToFileURL(GAME_DATA).href);
  assert.equal(G.CLASS_PRICE, "$4.99");
  const w = world();
  const cat = loadCatalog(null);
  for (const pricesConfirmed of [false, true]) {
    const { posts } = buildPosts({ ...cat, pricesConfirmed }, { guild: w.guild });
    for (const id of Object.keys(PAID_CLASSES)) {
      const text = textOf(posts.find((p) => p.key === `class-${id}`).payload);
      assert.ok(text.includes(`💵 Price: ${G.CLASS_PRICE}${pricesConfirmed ? "\n" : " *(not final)*"}`), `${id} (${pricesConfirmed})`);
    }
  }
});

test("the how-to-buy post lists every posted item with its price and ref, '(not final)' until confirmed", () => {
  const w = world();
  const cat = loadCatalog(null);
  const head = buildPosts(cat, { guild: w.guild }).posts[0].payload.embeds[0].toJSON();
  const prices = head.fields.filter((f) => f.name.startsWith(PRICES_FIELD));
  assert.deepEqual(prices.map((f) => f.name), ["💵 Prices (not final)"]);
  assert.deepEqual(prices[0].value.split("\n"), [
    "💰 **Donator I** - $4.99 · `donator-1`",
    "💰 **Donator II** - $9.99 · `donator-2`",
    "💰 **Donator III** - $19.99 · `donator-3`",
    "🏷️ **Custom Chat Tag** - $7.99 · `custom-tag`",
    "🎨 **Custom Tag Change** - $1.99 · `tag-change`",
    "🌫️ **Hollowborn Class** - $4.99 · `class-hollowborn`",
    "🌪️ **Galeborn Class** - $4.99 · `class-galeborn`",
    "🌟 **Starwright Class** - $4.99 · `class-starwright`",
  ]);
  const final = buildPosts({ ...cat, pricesConfirmed: true }, { guild: w.guild }).posts[0].payload.embeds[0].toJSON();
  assert.deepEqual(final.fields.map((f) => f.name), [PRICES_FIELD]);

  // only what is posted: an item turned off or left out isn't in the list
  const some = parseCatalog({ items: [{ id: "a", name: "A", price: "$1", perks: ["x"] }, { id: "b", name: "B", price: "$2", perks: ["x"], enabled: false }, { id: "c", name: "C", perks: ["3 crate keys"] }] });
  const listed = buildPosts(some).posts[0].payload.embeds[0].toJSON().fields;
  assert.deepEqual(listed.map((f) => [f.name, f.value]), [["💵 Prices (not final)", "**A** - $1 · `a`"]]);
  assert.deepEqual(priceFields([], true), [], "no items, no price list");
  // a long list is split into fields of at most 1024 characters and the post still fits Discord
  const long = parseCatalog({ items: Array.from({ length: 15 }, (_, n) => ({ id: `item-${n}`, name: `${"Long Name ".repeat(7)}${n}`, emoji: "💎", price: "$1,234.99 per month", perks: ["x"] })) });
  const big = buildPosts(long).posts[0].payload.embeds[0].toJSON();
  const fields = big.fields.filter((f) => f.name.startsWith(PRICES_FIELD));
  assert.ok(fields.length >= 2, "split");
  assert.deepEqual(fields.slice(0, 2).map((f) => f.name), ["💵 Prices (not final)", "💵 Prices (not final) (2)"]);
  for (const f of fields) assert.ok(f.value.length <= 1024);
  assert.equal(fields.flatMap((f) => f.value.split("\n")).length, 15, "every item listed once");
  assert.ok(embedSize(big) <= 6000, `${embedSize(big)} characters`);
});

test("a long how-to-buy text gives way to the price list: the post stays within 6000 characters, the rule line and the disclaimer stay", () => {
  const items = Array.from({ length: 15 }, (_, n) => ({ id: `item-${n}`, name: `${"Long Name ".repeat(7)}${n}`, emoji: "💎", price: "$1,234.99 per month", perks: ["x"] }));
  const header = { title: "T".repeat(300), intro: "I".repeat(1500), steps: Array.from({ length: 8 }, () => "S".repeat(300)), notes: Array.from({ length: 5 }, () => "N".repeat(300)) };
  const head = (h) => buildPosts(parseCatalog({ header: h, items })).posts[0].payload.embeds[0].toJSON();
  const e = head(header);
  assert.ok(embedSize(e) <= EMBED_MAX, `${embedSize(e)} characters`);
  assert.ok(e.description.length <= 4096);
  assert.ok(e.description.startsWith(`${"I".repeat(1500)}\n\n**🛒 How to buy**\n1. S`), "the owner's intro and steps first");
  assert.ok(e.description.includes(`\n\n${SOLD_LINE}\n\n`) && e.description.endsWith(`\n\n${DISCLAIMER}`), "the rule line and the disclaimer stay whole");
  assert.equal(e.fields.filter((f) => f.name.startsWith(PRICES_FIELD)).flatMap((f) => f.value.split("\n")).length, 15, "the whole price list");
  // fits: exactly as written (intro, the numbered steps, the rule line, the notes, the disclaimer)
  assert.equal(head({ intro: "Hi", steps: ["a", "b"], notes: ["n1", "n2"] }).description, `Hi\n\n**🛒 How to buy**\n1. a\n2. b\n\n${SOLD_LINE}\n\nn1\nn2\n\n${DISCLAIMER}`);
  assert.equal(head({ notes: [] }).description, `${SOLD_LINE}\n\n${DISCLAIMER}`);
});
