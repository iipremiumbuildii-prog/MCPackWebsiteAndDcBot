// The generated gen roster (tools/gen_roster.mjs -> gens/defaults*.js, gens/drops.js, eco/price_table.js)
// checked as data, plus what ships with it: gens/tools.js against the vanilla tool table, the V5 price
// migration, and the Gen Shop's pages. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.roster.test.mjs
// NOT covered: whether the vanilla facts in tools/roster_data.mjs (hardness, tools, ore counts) are
// right - they are hand-kept from the game's own values; this only proves the pack agrees with them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { ActionFormData, __uiHarness as ui } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
const { setMoney } = await import("../../BP/scripts/core/money.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { GEN_DROPS } = await import("../../BP/scripts/gens/drops.js");
const tools = await import("../../BP/scripts/gens/tools.js");
const prices = await import("../../BP/scripts/eco/prices.js");
const shop = await import("../../BP/scripts/eco/genshop.js");
const { hardnessFactor, vanillaTool } = await import("../../tools/roster_data.mjs");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

const ITEMS = new Set(
    [...readFileSync(new URL("../../check/node_modules/@minecraft/vanilla-data/lib/mojang-item.d.ts", import.meta.url), "utf8").matchAll(/= "(minecraft:[a-z0-9_]+)"/g)].map((m) => m[1]),
);
const ORE_MINERALS = new Set(["coal", "raw_iron", "raw_copper", "raw_gold", "redstone", "lapis_lazuli", "diamond", "emerald", "quartz", "gold_nugget"].map((x) => `minecraft:${x}`));
const usg = DEFAULT_GEN_TYPES.filter((t) => t.legacy !== true).sort((a, b) => a.rung - b.rung);
// the 29 pack gens survival cannot get: priced on the ladder, then hidden (legacy-like, not sold)
const hidden = DEFAULT_GEN_TYPES.filter((t) => t.unobtainable === true);
const full = [...usg, ...hidden].sort((a, b) => a.rung - b.rung);
const count = (t) => (GEN_DROPS[t.id].min + GEN_DROPS[t.id].max) / 2;

test("drops.js: every gen has a rule for its own block and product, vanilla items, sane counts, Fortune only on ore minerals", () => {
    assert.equal(Object.keys(GEN_DROPS).length, DEFAULT_GEN_TYPES.length, "one rule per gen, none for a gen that does not exist");
    for (const t of DEFAULT_GEN_TYPES) {
        const r = GEN_DROPS[t.id];
        assert.ok(r, `${t.id} has a drop rule`);
        assert.equal(r.block, t.block, `${t.id}: the rule is for its block`);
        assert.equal(r.item, t.product, `${t.id}: it drops its product (what the Auto Miner banks)`);
        assert.ok(ITEMS.has(r.item), `${t.id}: ${r.item} is a vanilla item`);
        assert.ok(Number.isInteger(r.min) && Number.isInteger(r.max) && r.min >= 1 && r.max >= r.min && r.max <= 9, `${t.id}: ${r.min}-${r.max}`);
        assert.equal(t.productAmount ?? 1, count(t), `${t.id}: productAmount is the rule's average count (what the Auto Miner banks)`);
        assert.equal("silk" in r, false, `${t.id}: no silk-touch special case`);
        if (r.fortune !== undefined) {
            assert.ok(["ore", "add"].includes(r.fortune), `${t.id}: fortune ${r.fortune}`);
            assert.ok(ORE_MINERALS.has(r.item) && /_ore$/.test(t.block), `${t.id}: Fortune only for an ore's mineral`);
        }
        if (r.cap !== undefined) assert.equal(r.fortune, "add", `${t.id}: a cap only limits "add"`);
    }
    assert.deepEqual(GEN_DROPS.lapis, { block: "minecraft:lapis_ore", item: "minecraft:lapis_lazuli", min: 4, max: 9, fortune: "ore" });
    assert.deepEqual(GEN_DROPS.redstone, { block: "minecraft:redstone_ore", item: "minecraft:redstone", min: 4, max: 5, fortune: "add" });
    assert.equal(GEN_DROPS.stone.item, "minecraft:stone", "a Stone gen gives stone, not cobblestone");
});

// The gen review (tools/review/review_1..5): vanilla Bedrock names, Bedrock hardness, crop products,
// and the precious gens above the rare items.
test("review fixes: vanilla names (fullName when shortened), Bedrock hardness, crops give the crop, diamonds above cakes", () => {
    const g = (id) => DEFAULT_GEN_TYPES.find((t) => t.id === id);
    const names = {
        coal: "Coal Ore", iron: "Iron Ore", gold: "Gold Ore", lapis: "Lapis Lazuli Ore", redstone: "Redstone Ore", diamond: "Diamond Ore",
        emerald: "Emerald Ore", quartz: "Nether Quartz Ore", copper: "Copper Ore", nether_gold: "Nether Gold Ore",
        coal_dropper: "Block of Coal", iron_dropper: "Block of Iron", gold_dropper: "Block of Gold", quartz_block: "Block of Quartz",
        daylight_detector: "Daylight Detector", bed: "White Bed", standing_banner: "Black Banner", wall_banner: "Black Wall Banner",
        dried_kelp: "Dried Kelp Block", honeycomb_block: "Honeycomb Block", oxidized_cut_copper: "Oxidized Cut Copper",
        copper_grate: "Oxidized Copper Grate", chiseled_copper: "Oxidized Chiseled Copper", resin_bricks: "Chiseled Resin Bricks",
        cyan_stained_glass_pane: "Cyan Stained Glass Pane", purple_stained_glass_pane: "Purple Glass Pane",
    };
    for (const [id, name] of Object.entries(names)) assert.equal(g(id).name, name, id);
    assert.equal(g("purple_stained_glass_pane").fullName, "Purple Stained Glass Pane", "shortened: the full vanilla name rides along");
    assert.equal(g("daylight_detector_inverted").fullName, "Daylight Detector Inverted");
    assert.equal(g("infested_mossy_stone_bricks").fullName, "Infested Mossy Stone Brick", "Bedrock's own wording");
    assert.equal(g("copper_grate").fullName, "Waxed Oxidized Copper Grate");
    const hover = new Set();
    for (const t of DEFAULT_GEN_TYPES) {
        assert.ok(t.name.length <= 24, `${t.id}: "${t.name}" fits 24 characters`);
        if (t.fullName !== undefined) assert.ok(t.fullName !== t.name && (t.fullName.length > 24 || /^Waxed /.test(t.fullName)), `${t.id}: fullName only when name is not it`);
        const h = t.fullName ?? t.name;
        assert.ok(!hover.has(h), `hover name "${h}" is unique`);
        hover.add(h);
    }
    for (const [id, h] of Object.entries({ piston: 1.5, sticky_piston: 1.5, end_bricks: 0.8, infested_cobblestone: 0.75, infested_stone: 0.75 })) {
        assert.equal(g(id).hardness, h, `${id}: Bedrock destroy time ${h}`);
    }
    for (const t of DEFAULT_GEN_TYPES.filter((x) => /^minecraft:infested_/.test(x.block))) assert.equal(t.hardness, 0.75, t.id);
    assert.equal(g("wheat").product, "minecraft:wheat");
    assert.equal(g("beetroot").product, "minecraft:beetroot");
    assert.ok(!DEFAULT_GEN_TYPES.some((t) => /_seeds$/.test(t.product) && /^minecraft:(wheat|beetroot)$/.test(t.block)), "no crop gen gives seeds");
    for (const rich of ["gold_dropper", "diamond", "emerald"]) {
        for (const cheap of ["flower_pot", "cake", "tnt", "skeleton_skull", "standing_banner", "black_shulker_box"]) {
            assert.ok(g(rich).rung > g(cheap).rung && g(rich).valuePerBreak > g(cheap).valuePerBreak, `${rich} is worth more than ${cheap}`);
        }
    }
    assert.equal(g("diamond").next, "emerald");
    assert.ok(g("emerald_dropper").rung > g("diamond_dropper").rung && g("diamond_dropper").rung > g("emerald").rung);
});

test("the ladder: 396 sold pack gens (+29 hidden), value per break and per second rise strictly, every egg is 10-20 minutes of the gen below", () => {
    assert.equal(usg.length, 396);
    assert.equal(hidden.length, 29);
    assert.deepEqual(full.map((t) => t.rung), full.map((_, i) => i), "sold + hidden rungs 0..424, each once");
    assert.equal(usg[0].valuePerBreak, 0.07, "the first gen sells for 7 cents");
    usg.forEach((t, r) => {
        const v = prices.DEFAULT_PRICES[t.product] * count(t);
        assert.ok(Math.abs(v - t.valuePerBreak) < 1e-6, `${t.id}: valuePerBreak ${t.valuePerBreak} = ${v}`);
        assert.ok(t.price > 0 && Math.abs(t.price * 100 - Math.round(t.price * 100)) < 1e-6, `${t.id}: egg price $${t.price} in cents`);
        if (!r) return;
        const prev = usg[r - 1];
        const uPrev = prev.valuePerBreak / hardnessFactor(prev.hardness);
        assert.ok(t.valuePerBreak > prev.valuePerBreak, `${prev.id} -> ${t.id}: worth more per break`);
        assert.ok(t.valuePerBreak / hardnessFactor(t.hardness) > uPrev, `${prev.id} -> ${t.id}: worth more per second of mining`);
        const secs = t.price / uPrev;
        const over = t.rung - prev.rung > 1; // a hidden run between: the step is longer (at most 25 min)
        assert.ok(secs >= 600 && secs <= (over ? 1500 : 1200), `${t.id}: ${Math.round(secs)} s of mining ${prev.id} (want 600..1200)`);
        // `next` links the ladder (an unsold gen is priced like its next); gens no longer turn into
        // their next - Evolve raises a gen's tier instead (scenario.gentiers) - and upgradeCost is data only.
        assert.equal(prev.next, t.id, `${prev.id}: next is the gen one up`);
    });
});

test("prices: whole cents, and no two different items share a price; legacy gens are unsold but priced", () => {
    const seen = new Map();
    for (const [item, p] of Object.entries(prices.DEFAULT_PRICES)) {
        assert.ok(p > 0 && Math.abs(p * 100 - Math.round(p * 100)) < 1e-6, `${item}: $${p}`);
        assert.ok(!seen.has(p.toFixed(2)), `${item} and ${seen.get(p.toFixed(2))} both sell for $${p}`);
        seen.set(p.toFixed(2), item);
    }
    const legacy = DEFAULT_GEN_TYPES.filter((t) => t.legacy === true);
    assert.ok(legacy.length > 0);
    const perSecond = (t) => t.valuePerBreak / hardnessFactor(t.hardness);
    for (const t of legacy) {
        assert.equal(t.price, 0, `${t.id} is not sold`);
        const unsellable = t.unobtainable === true && prices.DEFAULT_PRICES[t.product] === undefined; // bedrock & co.
        if (!unsellable) assert.ok(prices.DEFAULT_PRICES[t.product] > 0, `${t.id}: its product sells`);
        if (!unsellable) assert.ok(Math.abs(prices.DEFAULT_PRICES[t.product] * count(t) - t.valuePerBreak) < 1e-6, `${t.id}: valuePerBreak`);
        // priced like (next =) the FIRST sold gen that pays at least as much per second of mining
        const twin = usg.find((u) => perSecond(u) >= perSecond(t) - 1e-9) ?? usg[usg.length - 1];
        assert.equal(t.next, twin.id, `${t.id} ($${perSecond(t).toFixed(2)}/s) is priced like ${twin.id}`);
        // rarity (and regrow) as on the full ladder: a hidden gen keeps its own, a legacy one its twin's there
        const place = t.unobtainable ? t : (full.find((u) => perSecond(u) >= perSecond(t) - 1e-9) ?? full[full.length - 1]);
        assert.equal(t.rarity, place.rarity, `${t.id}: shown in its twin's rarity`);
        const ladder = Math.round(0.97 * twin.price * 100) / 100;
        assert.ok(Math.abs(t.ladderPrice - ladder) <= Math.max(0.05, ladder * 0.006), `${t.id}: ladderPrice ${t.ladderPrice} ~ 97% of ${twin.id}'s egg`);
    }
    assert.equal(DEFAULT_GEN_TYPES.find((t) => t.id === "crying_obsidian").next, "obsidian", "crying obsidian is priced like the top sold gen (its twin, the Nether Portal gen, is hidden)");
});

test("gens/tools.js agrees with the vanilla tool table for every gen's block", () => {
    const text = (t, needed) => (t ? `${t.kind} ${t.tier}${needed ? " needed" : ""}` : "anything");
    for (const t of DEFAULT_GEN_TYPES) {
        const want = vanillaTool(t.block);
        assert.equal(text(tools.toolFor(t.block), !!tools.requiredTool(t.block)), text(want, want?.needed), t.block);
    }
    assert.equal(tools.toolText(tools.requiredTool("minecraft:oak_leaves")), "shears", "leaves drop themselves only to shears");
    assert.equal(tools.toolText(tools.requiredTool("minecraft:snow")), "a shovel");
    assert.equal(tools.toolText(tools.requiredTool("minecraft:iron_door")), "a pickaxe");
    assert.equal(tools.toolText(tools.requiredTool("minecraft:bedrock")), "a diamond pickaxe or better", "stand-in: mined like obsidian");
    assert.equal(tools.requiredTool("minecraft:oak_door"), undefined, "a wooden door drops by hand");
    assert.equal(tools.toolFor("minecraft:melon_stem"), undefined, "a stem is a plant, not a log");
});

test("economy v5+: untouched V4 / V3 / V1 defaults move to the new prices, an admin's price is kept, once per world", () => {
    setSetting("econV6Migrated", false);
    const V4 = prices.OLD_DEFAULT_PRICES_V4;
    const V3 = prices.OLD_DEFAULT_PRICES_V3;
    const D = prices.DEFAULT_PRICES;
    // the review fixes: the crop gens' produce and the moved gold block / diamond / emerald
    for (const id of ["minecraft:wheat", "minecraft:beetroot"]) assert.ok(D[id] > 0 && V4[id] === undefined, `${id} is priced now`);
    for (const id of ["minecraft:gold_block", "minecraft:diamond", "minecraft:emerald"]) assert.ok(D[id] > V4[id], `${id} moved up the ladder`);
    const changed = Object.keys(V4).filter((k) => D[k] !== undefined && V4[k] !== D[k]);
    assert.ok(changed.length >= 2, "some prices changed between V4 and V5");
    const [moved, kept] = changed;
    const v3Id = Object.keys(V3).find((k) => D[k] !== undefined && V3[k] !== D[k] && V3[k] !== V4[k] && k !== moved && k !== kept);
    prices.setPrice(moved, V4[moved]);
    prices.setPrice(kept, 123.45);
    if (v3Id) prices.setPrice(v3Id, V3[v3Id]);
    prices.setPrice("minecraft:coal", prices.OLD_DEFAULT_PRICES_V1["minecraft:coal"]);
    prices.setPrice("minecraft:wheat", 0); // a product no older ladder had
    const n = prices.migrateEconomy();
    assert.ok(n >= 3, `moved ${n}`);
    assert.equal(prices.getPrice(moved), D[moved], "a V4 default moves to V5");
    if (v3Id) assert.equal(prices.getPrice(v3Id), D[v3Id], "a V3 default moves too");
    assert.equal(prices.getPrice("minecraft:coal"), D["minecraft:coal"], "a V1 default moves too");
    assert.equal(prices.getPrice(kept), 123.45, "an admin-set price is never overwritten");
    assert.equal(prices.getPrice("minecraft:wheat"), D["minecraft:wheat"], "new products are priced");
    assert.equal(settings().econV6Migrated, true);
    assert.equal(prices.migrateEconomy(), 0, "once per world");
    prices.setPrice(kept, D[kept]);
});

test("Gen Shop: every section pages its gens (at most PAGE_SIZE a page) with Previous/Next; every line fits 24 characters", async () => {
    const log = [];
    const realShow = ActionFormData.prototype.show;
    ActionFormData.prototype.show = function (player) {
        log.push({ title: String(this._title ?? ""), buttons: this._buttons.map((b) => String(b.text ?? "")) });
        return realShow.call(this, player);
    };
    const plain = (s) => String(s).replace(/§./g, "");
    const p = __harness.addPlayer({ name: "PageTurner" });
    setMoney(p, 1e12);
    async function formAfter(taps) {
        ui.clear();
        log.length = 0;
        for (const i of taps) ui.respond(p, { selection: i });
        ui.respond(p, { canceled: true });
        await shop.openGenShop(p);
        ui.takeUnansweredFailure();
        ui.clear();
        return log[taps.length];
    }
    try {
        const source = readFileSync(new URL("../../BP/scripts/eco/genshop.js", import.meta.url), "utf8");
        assert.ok(!/§[08]/.test(source), "no §0 / §8 in the Gen Shop's text (the forms are dark)");
        const sections = shop.genShopSections();
        assert.equal(sections.reduce((n, s) => n + s.types.length, 0), 396, "the shop sells exactly the 396 obtainable pack gens");
        for (const [i, s] of sections.entries()) {
            const pages = Math.ceil(s.types.length / shop.PAGE_SIZE);
            const listed = [];
            let taps = [i];
            for (let page = 0; page < pages; page++) {
                const form = await formAfter(taps);
                assert.ok(form, `${s.rarity.name} page ${page + 1} opened`);
                if (pages > 1) assert.match(plain(form.title), new RegExp(`${page + 1}/${pages}$`));
                for (const b of form.buttons) for (const line of b.split("\n")) assert.ok(plain(line).length <= 24, `too long: "${plain(line)}"`);
                const gens = form.buttons.filter((b) => !/Previous page|Next page|Back/.test(plain(b)));
                assert.ok(gens.length <= shop.PAGE_SIZE, `${gens.length} gens on one page`);
                listed.push(...gens.map((b) => plain(b).split("\n")[0]));
                const prev = form.buttons.findIndex((b) => /Previous page/.test(plain(b)));
                const next = form.buttons.findIndex((b) => /Next page/.test(plain(b)));
                assert.equal(prev >= 0, page > 0, "Previous on every page but the first");
                assert.equal(next >= 0, page < pages - 1, "Next on every page but the last");
                if (page === 1) assert.deepEqual((await formAfter([...taps, prev])).buttons, (await formAfter(taps.slice(0, -1))).buttons, "Previous goes back a page");
                taps = [...taps, next];
            }
            assert.deepEqual(listed, s.types.map((t) => t.name), `${s.rarity.name}: every gen listed once, cheapest first`);
        }
    } finally {
        ActionFormData.prototype.show = realShow;
    }
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
