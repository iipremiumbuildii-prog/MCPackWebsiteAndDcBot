// tools/gen_roster.mjs - builds the default gen roster (BP/scripts/gens/defaults.js), the gens' drop
// rules (BP/scripts/gens/drops.js) and the sell prices of what they make (tools/out_prices.json ->
// eco/prices.js DEFAULT_PRICES via tools/sync_prices.mjs) from ONE economic model.
//
//   node tools/gen_roster.mjs            print the ladder only
//   node tools/gen_roster.mjs --write    also write defaults.js, drops.js, out_prices.json, out_ladder.json
//
// The roster is the owner's "Ultimate SkyGen Generator Pack V2": 425 gens, read from the USG
// catalog (tools/usg/catalog_a.json + catalog_b.json: each gen's block and item in modern Bedrock
// ids), in the order of tools/roster_data.mjs USG_ORDER. The 112 gens older worlds already have
// keep their ids: those whose block is a USG gen's block ARE that USG gen; the others stay as
// working but unsold `legacy: true` gens. The pack gens survival cannot get (roster_data.mjs
// UNOBTAINABLE_GENS: bedrock, command blocks...) are priced on the ladder, then hidden like legacy
// gens: the sold ladder skips them, and the products that are their own blocks lose their sell price.
//
// Model (the owner: "make it go from like 7 cents to 11 cents, make it grindy, don't have a bunch of
// $1 and a bunch of $2", "10 - 20 mins per gen"):
//   * every gen breaks into its own product (the catalog's item; ores give their mineral with the
//     vanilla count and Fortune). v = what one break is worth = item price x count.
//   * v goes up STRICTLY along the ladder: $0.07, $0.08, $0.09... a cent a gen while a cent is more
//     than G - 1, then x G (2.5%) a gen. No two different items share a price, so nothing plateaus.
//   * hard blocks are not a trap: u = v / hf is what a gen pays per second of mining (one break a
//     second at hf 1, hf = max(1, 0.11 x hardness)); v is scaled up by hf, and so is the regrow time.
//     The gens with hf > 1 are the top of the ladder, so v and u both rise all the way.
//   * egg price of rung r = u(r-1) x B(r): B = seconds of mining the gen below to afford it, rising
//     smoothly from 10 to 20 minutes. `next` links each gen to the sold gen above it (a hidden or
//     legacy gen: the sold gen it is priced like, gens/levels.js basePrice). `upgradeCost` >= max(1.1 x
//     the price difference, 20% of the next egg) is the OLD gen-into-gen Evolve price, kept as data
//     only: Evolve now keeps the gen and raises its tier (V2..V5), priced off its egg (levels.js tierCost).
//   * gens that can only give another gen's item (double slabs, the second of a pair, redstone ore)
//     give a count > 1 of it and are slotted in where that value falls.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as tools from "../BP/scripts/gens/tools.js";
import { CREATIVE_ONLY_BLOCKS, hardnessFactor, hardnessOf, LEGACY, LEGACY_FULL_NAME, NAME_OVERRIDE, oreDrop, PRODUCT_OVERRIDE, UNOBTAINABLE_GENS } from "./roster_data.mjs";
import { USG_LOCKED, USG_ORDER, VANILLA_NAME, vanillaTool } from "./roster_data.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WRITE = process.argv.includes("--write");

// ------------------------------------------------------------------------------------------ inputs
const enumIds = (file) => {
    const text = readFileSync(ROOT + file, "utf8");
    const cut = text.indexOf("Union type");
    return new Set([...(cut > 0 ? text.slice(0, cut) : text).matchAll(/= "(minecraft:[a-z0-9_]+)"/g)].map((m) => m[1]));
};
const BLOCKS = enumIds("check/node_modules/@minecraft/vanilla-data/lib/mojang-block.d.ts");
const ITEMS = enumIds("check/node_modules/@minecraft/vanilla-data/lib/mojang-item.d.ts");
const catalog = existsSync(ROOT + "tools/usg/catalog.json")
    ? JSON.parse(readFileSync(ROOT + "tools/usg/catalog.json", "utf8"))
    : ["a", "b"].flatMap((h) => JSON.parse(readFileSync(ROOT + `tools/usg/catalog_${h}.json`, "utf8")));
const byFn = new Map(catalog.map((c) => [c.fn, c]));

// ------------------------------------------------------------------------------------------ model
const FIRST_VALUE = 0.07; // $ per break of the cheapest gen
const CENT = 0.01; // the early step
const G = 1.025; // then: value growth per gen
const B_FIRST = 603; // seconds of mining the gen below to afford the next (a hair inside 600..1200,
const B_LAST = 1194; // so rounding an egg price to 3 significant figures can never leave the band)
const FIRST_PRICE = 25; // the cheapest egg (it has no gen below it)
const LEGACY_SHARE = 0.97; // a legacy gen is worth a little less than the USG gen it is priced like (`next`)
// [rarity, share of the ladder (the old 16/16/20/16/18/14/12), base regrow ticks x hf]
const TIERS = [
    ["common", 16, 60],
    ["uncommon", 16, 80],
    ["rare", 20, 100],
    ["epic", 16, 120],
    ["legendary", 18, 140],
    ["mythic", 14, 160],
    ["secret", 12, 200],
];
const V_CROSS = CENT / (G - 1); // where a G step becomes bigger than a cent ($0.40)
const R_CROSS = (V_CROSS - FIRST_VALUE) / CENT; // ... reached at gen 33
const target = (r) => (r <= R_CROSS ? FIRST_VALUE + CENT * r : V_CROSS * Math.pow(G, r - R_CROSS));

// ------------------------------------------------------------------------------------------ money
const fix = (x) => Number(x.toFixed(2));
const sigStep = (x) => Math.pow(10, Math.floor(Math.log10(x)) - 2); // 3 significant figures
// Item prices: to the cent under $10, to $0.05 under $100, then 3 significant figures.
const itemStep = (x) => (x < 10 - 1e-9 ? 0.01 : x < 100 - 1e-9 ? 0.05 : sigStep(x));
const niceItem = (x) => fix(Math.max(0.01, Math.round(x / itemStep(x)) * itemStep(x)));
const nextItem = (p) => fix(p + itemStep(p));
// Egg prices and (old, data-only) upgradeCosts: to the cent under $1, to $0.05 under $100, then 3 significant figures.
const eggStep = (x) => (x < 1 - 1e-9 ? 0.01 : x < 100 - 1e-9 ? 0.05 : sigStep(x));
const niceEgg = (x) => fix(Math.max(0.01, Math.round(x / eggStep(x)) * eggStep(x)));
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);

// ------------------------------------------------------------------------------------------ roster
const errors = [];
const fail = (msg) => errors.push(msg);
const bare = (id) => String(id).replace(/^minecraft:/, "");
const snake = (fn) => fn.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const legacyByBlock = new Map(LEGACY.map(([id, block, name, colors], i) => [`minecraft:${block}`, { id, block, name, colors, oldIndex: i }]));

const orderList = [...USG_ORDER, ...Object.keys(USG_LOCKED)];
for (const fn of orderList) if (!byFn.has(fn)) fail(`USG_ORDER names ${fn}, which the catalog does not have`);
for (const c of catalog) if (!orderList.includes(c.fn)) fail(`catalog gen ${c.fn} is not in USG_ORDER / USG_LOCKED`);
if (new Set(orderList).size !== orderList.length) fail("USG_ORDER / USG_LOCKED list a gen twice");

const taken = new Set(LEGACY.map((l) => l[0]));
const usedLegacy = new Set();
function makeUsg(fn) {
    const c = byFn.get(fn);
    // End Gateway: the original never worked and minecraft:end_gateway is no block the API knows, so
    // its egg and tool rule come from the gateway's own frame block (the gen stands as its gen block).
    const block = c.block ?? (fn === "EndGateway" ? "minecraft:end_portal_frame" : undefined);
    if (!block) fail(`${fn}: no block`);
    const legacy = legacyByBlock.get(block);
    let id;
    if (legacy && !usedLegacy.has(legacy.id)) {
        id = legacy.id;
        usedLegacy.add(id);
    } else {
        id = bare(block);
        if (taken.has(id)) id = snake(fn);
        if (taken.has(id)) fail(`${fn}: no free id (${id})`);
        taken.add(id);
    }
    // the product: the catalog's item (or its proposal for gens with no item); ores give their mineral
    const proposal = /^minecraft:[a-z0-9_]+/.exec(c.proposal ?? "")?.[0];
    let item = PRODUCT_OVERRIDE[fn] ?? c.item ?? proposal;
    let min = 1;
    let max = 1;
    let fortune;
    const ore = oreDrop(block);
    if (ore && /(_ore|debris)$/.test(bare(block))) ({ item, min, max, fortune } = ore);
    const hardness = hardnessOf(block);
    if (hardness === undefined) fail(`${fn}: no hardness for ${block}`);
    // the block's vanilla name; shortened only when it is over the 24 characters a gen name may have
    const full = VANILLA_NAME[fn] ?? String(c.name);
    const short = full.length <= 24 ? full : full.replace(/^Block of (.+)$/, "$1 Block").replace(/ Stained Glass Pane$/, " Glass Pane");
    const name = NAME_OVERRIDE[fn] ?? short;
    const fullName = full.length > 24 ? full : undefined;
    return {
        fn, id, usg: c.usg, name, fullName, block, item, min, max, fortune, hardness, hf: hardnessFactor(hardness ?? 0),
        colors: legacy ? legacy.colors : undefined, broken: c.kind === "broken", legacy: false,
    };
}
const usg = orderList.map(makeUsg);
const usgByFn = new Map(usg.map((g) => [g.fn, g]));

// legacy gens no USG gen took over: kept working, not sold
const legacyOnly = LEGACY.filter(([id]) => !usedLegacy.has(id)).map(([id, block, name, colors], oldIndex) => {
    const b = `minecraft:${block}`;
    const ore = oreDrop(b);
    const hardness = hardnessOf(b);
    if (hardness === undefined) fail(`legacy ${id}: no hardness for ${b}`);
    return {
        id, name, fullName: LEGACY_FULL_NAME[id], block: b, item: ore ? ore.item : b, min: ore?.min ?? 1, max: ore?.max ?? 1, fortune: ore?.fortune,
        hardness, hf: hardnessFactor(hardness ?? 0), colors, legacy: true, oldIndex: LEGACY.findIndex((l) => l[0] === id),
    };
});

for (const g of [...usg, ...legacyOnly]) {
    g.E = (g.min + g.max) / 2;
    if (!BLOCKS.has(g.block)) fail(`${g.id}: ${g.block} is not a vanilla block`);
    if (!ITEMS.has(g.item)) fail(`${g.id}: ${g.item} is not a vanilla item`);
    if (!/^[a-z0-9_]+$/.test(g.id) || g.id.length > 40) fail(`${g.id}: bad id`);
    if (g.name.length > 24) fail(`${g.id}: name "${g.name}" is ${g.name.length} characters (max 24)`);
    if (g.fullName !== undefined && (g.fullName === g.name || !/^[A-Z][A-Za-z .]+$/.test(g.fullName))) fail(`${g.id}: fullName "${g.fullName}"`);
}
for (const id of Object.keys(LEGACY_FULL_NAME)) if (!legacyOnly.some((g) => g.id === id)) fail(`LEGACY_FULL_NAME.${id} is no legacy-only gen`);
for (const fn of Object.keys(VANILLA_NAME)) if (!byFn.has(fn)) fail(`VANILLA_NAME.${fn} is no catalog gen`);
{
    // both the short name (buttons, lore) and the hover name (fullName ?? name) must be unique
    for (const key of ["name", "hover"]) {
        const names = new Map();
        for (const g of [...usg, ...legacyOnly]) {
            const n = key === "name" ? g.name : (g.fullName ?? g.name);
            if (names.has(n)) fail(`${key} "${n}" is used by ${names.get(n)} and ${g.id}`);
            names.set(n, g.id);
        }
    }
}

// ------------------------------------------------------------------------------------------ prices
// One walk up USG_ORDER. Each gen takes the nearest nice price to its target that keeps value per
// break AND per second strictly rising, is no other item's price, and is not the value of a locked
// gen. A locked gen (count x its base's item) becomes known once its base is priced, and is slotted
// in just before the first gen worth more than it.
const free = USG_ORDER.map((fn) => usgByFn.get(fn));
const locked = Object.entries(USG_LOCKED).map(([fn, [baseFn, count]]) => {
    const g = usgByFn.get(fn);
    const base = usgByFn.get(baseFn);
    if (!base || !USG_ORDER.includes(baseFn)) fail(`${fn}: base ${baseFn} must be in USG_ORDER`);
    if (g.item !== base?.item) fail(`${fn}: gives ${g.item}, but its base ${baseFn} gives ${base?.item}`);
    if (!/(_ore|debris)$/.test(bare(g.block))) g.min = g.max = count;
    g.E = (g.min + g.max) / 2;
    if (g.E !== count) fail(`${fn}: expected count ${count}, its drop rule gives ${g.E}`);
    return { g, base };
});
const priceOf = new Map(); // item -> price
const usedPrices = new Set();
const pkey = (p) => p.toFixed(2);
const ladder = [];
let pending = []; // locked gens whose value is known, not yet placed
free.forEach((g, r) => {
    const prev = ladder[ladder.length - 1];
    if (priceOf.has(g.item)) fail(`${g.fn}: ${g.item} is already another gen's product - list it in USG_LOCKED`);
    let p = niceItem((target(r) * g.hf) / g.E);
    const ok = (p) => {
        const v = p * g.E;
        if (usedPrices.has(pkey(p)) || pending.some((l) => Math.abs(l.v - v) < 1e-9)) return false;
        return !prev || (v > prev.v + 1e-9 && v / g.hf > prev.u + 1e-9);
    };
    while (!ok(p)) p = nextItem(p);
    priceOf.set(g.item, p);
    usedPrices.add(pkey(p));
    Object.assign(g, { price: p, v: p * g.E, u: (p * g.E) / g.hf });
    const before = pending.filter((l) => l.v < g.v).sort((a, b) => a.v - b.v);
    pending = pending.filter((l) => !before.includes(l));
    for (const l of before) if (l.u >= g.u) fail(`${l.fn}: worth less per break but more per second than ${g.fn}`);
    ladder.push(...before, g);
    for (const { g: l, base } of locked) {
        if (base !== g) continue;
        Object.assign(l, { price: g.price, v: g.price * l.E, u: (g.price * l.E) / l.hf });
        pending.push(l);
    }
});
ladder.push(...pending.sort((a, b) => a.v - b.v));
const N = ladder.length;
ladder.forEach((g, r) => (g.rung = r));

// 3. rarity, regrow, egg prices, next/upgradeCost
const shares = TIERS.map((t) => (t[1] / TIERS.reduce((s, x) => s + x[1], 0)) * N);
const sizes = shares.map(Math.floor);
shares.map((s, i) => [s - Math.floor(s), i]).sort((a, b) => b[0] - a[0]).slice(0, N - sizes.reduce((a, b) => a + b, 0)).forEach(([, i]) => sizes[i]++);
{
    let k = 0;
    TIERS.forEach(([rarity, , ticks], t) => {
        for (let n = 0; n < sizes[t]; n++, k++) Object.assign(ladder[k], { rarity, delay: Math.round(ticks * ladder[k].hf) });
    });
}
const B = (r) => B_FIRST * Math.pow(B_LAST / B_FIRST, (r - 1) / (N - 2));
ladder.forEach((g, r) => {
    g.eggPrice = r === 0 ? FIRST_PRICE : niceEgg(ladder[r - 1].u * B(r));
    g.B = r === 0 ? 0 : g.eggPrice / ladder[r - 1].u;
    if (r > 0 && !(g.B >= 600 && g.B <= 1200)) fail(`${g.id}: ${g.B.toFixed(0)} s of mining the gen below (want 600..1200)`);
});
// 3b. hide the unobtainable gens: every price above was made WITH them, so no other gen's price
// moves; the sold ladder steps over them (Breal = the real step, longer over a hidden run).
const HIDDEN = new Set(UNOBTAINABLE_GENS);
for (const id of HIDDEN) if (!ladder.some((g) => g.id === id)) fail(`UNOBTAINABLE_GENS names ${id}, which is no pack gen`);
const sold = ladder.filter((g) => !HIDDEN.has(g.id));
sold.forEach((g, i) => {
    const up = sold[i + 1];
    g.next = up?.id;
    g.upgradeCost = up ? niceEgg(Math.max(1.1 * (up.eggPrice - g.eggPrice), 0.2 * up.eggPrice)) : 0;
    g.Breal = i === 0 ? 0 : g.eggPrice / sold[i - 1].u;
});
// a hidden (or legacy) gen is priced like (next =) the first SOLD gen that pays at least as much per second
const toSold = (g) => sold.find((x) => x.u >= g.u - 1e-9) ?? sold[sold.length - 1];
for (const g of ladder.filter((x) => HIDDEN.has(x.id))) {
    const anchor = toSold(g);
    Object.assign(g, { legacy: true, unobtainable: true, next: anchor.id, upgradeCost: niceEgg(0.25 * anchor.eggPrice), eggPrice: 0 });
    g.ladderPrice = niceEgg(LEGACY_SHARE * anchor.eggPrice);
}

// 4. legacy gens: priced a little under the USG gen at the same place of the old ladder. Their `next` is
// the first sold USG gen that pays at least as much per second of mining - for a legacy gen whose
// product a USG gen already prices (crying obsidian = the Nether Portal gen's) that is its value
// twin, not its old place. Not sold, but `ladderPrice` (97% of that gen's egg) is what its Auto
// Miner, speed levels and storage are priced from (gens/levels.js).
for (const g of legacyOnly) {
    const place = ladder[Math.round((g.oldIndex / (LEGACY.length - 1)) * (N - 1))];
    if (priceOf.has(g.item)) {
        g.price = priceOf.get(g.item);
    } else {
        let p = niceItem((LEGACY_SHARE * place.u * g.hf) / g.E);
        while (usedPrices.has(pkey(p))) p = nextItem(p);
        priceOf.set(g.item, p);
        usedPrices.add(pkey(p));
        g.price = p;
    }
    g.v = g.price * g.E;
    g.u = g.v / g.hf;
    const anchor = toSold(g);
    const twin = ladder.find((x) => x.u >= g.u - 1e-9) ?? ladder[N - 1]; // rarity and regrow: as before the hiding
    Object.assign(g, { anchor, rarity: twin.rarity, next: anchor.id, upgradeCost: niceEgg(0.25 * anchor.eggPrice), eggPrice: 0 });
    g.ladderPrice = niceEgg(LEGACY_SHARE * anchor.eggPrice);
    g.delay = Math.round(TIERS.find((t) => t[0] === twin.rarity)[2] * g.hf);
}
// A legacy gen on a creative-only block is unobtainable too. A product that IS such a block (bedrock,
// farmland, petrified oak slab...) keeps its price: only items tagged by a gen sell, and a tagged item
// sells at the price of ITS gen's product (eco/sell.js priceIdOf), so creative bedrock never sells.
// UNSELLABLE is now only the check that no SOLD gen produces one of them.
const creativeOnly = new Set([...CREATIVE_ONLY_BLOCKS.map((b) => `minecraft:${b}`), ...ladder.filter((g) => g.unobtainable).map((g) => g.block)]);
for (const g of legacyOnly) if (creativeOnly.has(g.block)) g.unobtainable = true;
const UNSELLABLE = new Set([...ladder, ...legacyOnly].filter((g) => g.unobtainable && creativeOnly.has(g.item)).map((g) => g.item));
for (const g of [...sold, ...legacyOnly]) if (!g.unobtainable && UNSELLABLE.has(g.item)) fail(`${g.id} is sold, but its product ${g.item} is unobtainable`);

// 5. what Auto-Smelt turns products into (perkshop/drops.js SMELTS): ingots 1.5x raw, scrap 1.2x debris
const derived = { copper_ingot: ["raw_copper", 1.5], iron_ingot: ["raw_iron", 1.5], gold_ingot: ["raw_gold", 1.5], netherite_scrap: ["ancient_debris", 1.2] };
for (const [to, [from, k]] of Object.entries(derived)) {
    const base = priceOf.get(`minecraft:${from}`);
    if (!base) continue;
    let p = niceItem(base * k);
    while (usedPrices.has(pkey(p))) p = nextItem(p);
    priceOf.set(`minecraft:${to}`, p);
    usedPrices.add(pkey(p));
}

// ------------------------------------------------------------------------------------------ checks
for (let r = 1; r < N; r++) {
    const a = ladder[r - 1];
    const b = ladder[r];
    if (!(b.v > a.v + 1e-9)) fail(`value per break does not rise at rung ${r}: ${a.id} ${a.v} -> ${b.id} ${b.v}`);
    if (!(b.u > a.u + 1e-9)) fail(`value per second does not rise at rung ${r}: ${a.id} -> ${b.id}`);
}
if (!(ladder[0].v >= 0.05 && ladder[0].v <= 0.09)) fail(`the first gen is worth ${ladder[0].v}`);
// the tool rules the gens are mined with (gens/tools.js) must agree with vanilla for every gen
const toolText = (t) => (t ? `${t.kind} ${t.tier}${t.needed ? " needed" : ""}` : "anything");
for (const g of [...ladder, ...legacyOnly]) {
    const want = vanillaTool(g.block);
    const got = tools.toolFor(g.block);
    const need = tools.requiredTool(g.block);
    const gotText = got ? `${got.kind} ${got.tier}${need ? " needed" : ""}` : "anything";
    if (toolText(want) !== gotText) fail(`tools.js: ${bare(g.block)} gives "${gotText}", vanilla is "${toolText(want)}"`);
}

// ------------------------------------------------------------------------------------------ print
console.log("rung rarity     id                             egg price      item x count   $/break      $/s   mins of gen below");
for (const g of sold) {
    console.log(
        `${String(g.rung).padStart(4)} ${g.rarity.padEnd(10)} ${g.id.padEnd(30)} ${money(g.eggPrice).padStart(10)}   ${money(g.price).padStart(9)} x${String(g.E).padEnd(3)} ${money(g.v).padStart(9)} ${money(g.u).padStart(9)}   ${g.rung ? (g.Breal / 60).toFixed(1).padStart(5) : "    -"}`,
    );
}
const S = sold.length;
console.log(`\n${S} sold USG gens + ${N - S} hidden (unobtainable) + ${legacyOnly.length} legacy (not sold); ${priceOf.size} priced items; unobtainable products (sell only with their gen tag): ${[...UNSELLABLE].map(bare).join(" ")}`);
console.log(TIERS.map(([rarity]) => {
    const first = sold.find((g) => g.rarity === rarity);
    return `${rarity} ${sold.filter((g) => g.rarity === rarity).length} from ${money(first.eggPrice)}`;
}).join(" | "));
const top = sold[S - 1];
console.log(`top: ${top.name} egg ${money(top.eggPrice)}, ${money(top.v)} a break, ${money(top.u)}/s; hf-1 top ${money(Math.max(...sold.filter((g) => g.hf === 1).map((g) => g.v)))} a break`);
const gaps = sold.filter((g, i) => i && g.rung - sold[i - 1].rung > 1).sort((a, b) => b.Breal - a.Breal);
console.log(`steps over a hidden run (mins of the sold gen below): ${gaps.map((g) => `${g.id} ${(g.Breal / 60).toFixed(1)}`).join(", ")}`);
// gen skipping: how long gen i must be mined to afford gen i+k outright, vs climbing one gen at a time
for (const mid of [60, 200]) {
    const row = [1, 5, 10, 20, 40, 60].map((k) => {
        const to = sold[Math.min(S - 1, mid + k)];
        const direct = to.eggPrice / sold[mid].u / 60;
        const stepped = sold.slice(mid + 1, mid + k + 1).reduce((s, g) => s + g.Breal / 60, 0);
        return `+${k}: ${direct.toFixed(0)} vs ${stepped.toFixed(0)} min`;
    });
    console.log(`skip from rung ${mid}: ${row.join("  ")}`);
}
if (errors.length) {
    console.error(`\n${errors.length} problem(s):\n  ${errors.join("\n  ")}`);
    process.exit(1);
}
if (!WRITE) process.exit(0);

// ------------------------------------------------------------------------------------------ write
const num = (x) => String(Number(x.toFixed(6)));
function line(g) {
    const f = [
        `id: "${g.id}"`,
        `name: "${g.name}"`,
        g.fullName ? `fullName: "${g.fullName}"` : undefined,
        `rarity: "${g.rarity}"`,
        `mode: "block"`,
        `block: "${g.block}"`,
        `product: "${g.item}"`,
        g.E !== 1 ? `productAmount: ${num(g.E)}` : undefined, // the AVERAGE count (lapis 6.5): what the Auto Miner banks
        `delay: ${g.delay}`,
        `price: ${g.eggPrice}`,
        g.legacy ? `ladderPrice: ${g.ladderPrice}` : undefined,
        g.next ? `next: "${g.next}"` : undefined,
        g.next ? `upgradeCost: ${g.upgradeCost}` : undefined,
        `hardness: ${g.hardness}`,
        `valuePerBreak: ${num(g.v)}`,
        g.legacy ? "legacy: true" : undefined,
        g.unobtainable ? "unobtainable: true" : undefined,
        g.rung !== undefined ? `rung: ${g.rung}` : undefined,
        g.usg ? `usg: "${g.usg}"` : undefined,
        g.broken ? "usgBroken: true" : undefined,
        buildable(g) ? "buildable: true" : undefined,
        g.colors ? `colors: ${JSON.stringify(g.colors)}` : undefined,
    ].filter(Boolean);
    return `    { ${f.join(", ")} },`;
}
// Decorative gens stay buyable in Shop > Blocks. Not: ores and storage blocks (a cheap route to
// diamonds and ingots), op / technical blocks, and rare functional blocks.
function buildable(g) {
    const b = bare(g.block);
    if (/(_ore|debris)$|^raw_|^(coal|iron|gold|diamond|emerald|lapis|redstone|netherite)_block$|^waxed_(exposed_|weathered_|oxidized_)?copper$/.test(b)) return false;
    if (g.unobtainable || /^infested_|_shulker_box$|command_block$/.test(b)) return false;
    const special =
        "obsidian crying_obsidian lodestone respawn_anchor conduit heavy_core beacon bedrock barrier structure_block structure_void " +
        "end_portal_frame mob_spawner dragon_egg tnt frosted_ice air fire water flowing_water lava flowing_lava portal end_portal " +
        "end_gateway ender_chest enchanting_table anvil brewing_stand";
    return !special.split(" ").includes(b);
}
const sections = [];
let current;
for (const g of ladder) {
    if (g.rarity !== current) {
        current = g.rarity;
        sections.push(`    // --- ${current} ${"-".repeat(Math.max(3, 90 - current.length))}`);
    }
    sections.push(line(g));
}
const GENERATED = "GENERATED by tools/gen_roster.mjs (read its header before changing a number by hand; regenerate instead). Data only.";
// Two data files (each under the 500-line limit) and the one module everything imports.
writeFileSync(
    ROOT + "BP/scripts/gens/defaults_usg.js",
    `// The ${N} gens of the owner's "Ultimate SkyGen Generator Pack V2", cheapest first; ${N - S} of them are
// unobtainable in survival and hidden (\`legacy: true, unobtainable: true\`, not sold) - ${GENERATED}
// Field meanings: gens/defaults.js.
export const USG_GEN_TYPES = [
${sections.join("\n")}
];
`,
);
writeFileSync(
    ROOT + "BP/scripts/gens/defaults_legacy.js",
    `// Older worlds' gens that no pack gen replaced: they keep working (placed ones mine, regrow, auto-mine,
// pick up, Evolve to V2..V5), but are not sold (price 0); \`next\` is the sold gen they are priced like. ${GENERATED}
// Field meanings: gens/defaults.js.
export const LEGACY_GEN_TYPES = [
${legacyOnly.map(line).join("\n")}
];
`,
);
writeFileSync(
    ROOT + "BP/scripts/gens/defaults.js",
    `// The gen types every world has - GENERATED by tools/gen_roster.mjs; the data is in defaults_usg.js
// (the ${N} gens of the owner's "Ultimate SkyGen Generator Pack V2", in ladder order) and
// defaults_legacy.js (older gens no pack gen replaced: \`legacy: true\`, not sold). An id must never be
// renamed: gen records and eggs carry it, and the \`sg:gen_<id>\` items in BP/items exist for the 25 oldest.
//
//   name:          the block's vanilla name, at most 24 characters (buttons, the lore of every product).
//   fullName:      only when \`name\` is not the full vanilla name (shortened to fit, or a waxed copper
//                  block named by its look): the gen block's hover name - use \`fullName ?? name\`.
//   rarity:        the Gen Shop section (gens/rarity.js).
//   block:         what the gen stands for; product/productAmount: what one break gives, on AVERAGE
//                  (lapis 4-9 = 6.5) - the Auto Miner banks that, carrying the fraction (gens/levels.js);
//                  the full drop rule, count range and Fortune, is gens/drops.js.
//   delay:         regrow ticks. price: egg price (0 = not sold). next: the sold gen above (unsold types are priced like it); upgradeCost: unused (old gen-into-gen Evolve).
//   unobtainable:  a pack gen whose block survival cannot get (tools/roster_data.mjs UNOBTAINABLE_GENS):
//                  also \`legacy: true\`, not sold; keeps its \`rung\` and ladder valuePerBreak for reference.
//   ladderPrice:   legacy only - what the egg would cost on the ladder (97% of \`next\`'s); what its
//                  Auto Miner, speed levels and storage are priced from while price is 0.
//   hardness:      the vanilla destroy time (a stand-in for blocks survival cannot mine).
//   valuePerBreak: sell price x expected count; rises strictly with \`rung\` (0 = cheapest).
//   usg:           the pack's block id this gen comes from (usgBroken: the original never worked).
//   buildable:     the block stays buyable in Shop > Blocks.
//   colors:        [shell, spots] of the legacy egg icon (tools/make_assets.mjs), oldest 25 only.
import { LEGACY_GEN_TYPES } from "./defaults_legacy.js";
import { USG_GEN_TYPES } from "./defaults_usg.js";

export const DEFAULT_GEN_TYPES = [...USG_GEN_TYPES, ...LEGACY_GEN_TYPES];
`,
);

const drops = [...ladder, ...legacyOnly].map((g) => {
    const f = [`block: "${g.block}"`, `item: "${g.item}"`, `min: ${g.min}`, `max: ${g.max}`, g.fortune ? `fortune: "${g.fortune}"` : undefined].filter(Boolean);
    return `    ${/^[a-z_][a-z0-9_]*$/.test(g.id) ? g.id : JSON.stringify(g.id)}: { ${f.join(", ")} },`;
});
writeFileSync(
    ROOT + "BP/scripts/gens/drops.js",
    `// What one break of each gen gives - GENERATED by tools/gen_roster.mjs, data only.
// Every gen breaks into its own product (gens/defaults.js \`product\`), with the vanilla tool rule
// (gens/tools.js: the right tool / pickaxe tier, or nothing). Ore gens give their mineral with the
// vanilla count and Fortune; a gen whose item another gen also makes gives a count of 2.
//   GEN_DROPS[genId] = { block, item, min, max, fortune }
//     item      namespaced item id (= the gen's product)
//     min, max  count range per break, no Fortune
//     fortune   "ore": the vanilla ore multiplier (Fortune I-III: x1..x(level+1), weighted to x1)
//               "add": +0..level extra (redstone ore)
//               absent: Fortune changes nothing
export const GEN_DROPS = {
${drops.join("\n")}
};
`,
);

const prices = Object.fromEntries([...priceOf.entries()]);
writeFileSync(ROOT + "tools/out_prices.json", JSON.stringify(prices, null, 2) + "\n");
writeFileSync(
    ROOT + "tools/out_ladder.json",
    JSON.stringify(
        sold.map((g) => ({ id: g.id, rung: g.rung, product: g.item, E: g.E, hf: g.hf, v: Number(g.v.toFixed(6)), u: Number(g.u.toFixed(6)), price: g.eggPrice, B: Number(g.Breal.toFixed(3)) })),
        null,
        1,
    ) + "\n",
);
console.log(`\nwrote gens/defaults.js (${N + legacyOnly.length} gens), gens/drops.js, tools/out_prices.json (${priceOf.size} prices), tools/out_ladder.json`);
