// tools/review/gather_5.mjs - READ-ONLY: collects everything about the gens of review slice 5 (index 4)
// into tools/review/data_5.json and prints a compact table plus automatic checks.
//   node tools/review/gather_5.mjs
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { requiredTool, toolFor } from "../../BP/scripts/gens/tools.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";
import { decodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SLICE = Number(process.argv[2] ?? 4);
const slices = JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"));
const ids = slices[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const art = JSON.parse(readFileSync(ROOT + "tools/genblocks_art.json", "utf8"));
const catalog = ["a", "b"].flatMap((h) => JSON.parse(readFileSync(ROOT + `tools/usg/catalog_${h}.json`, "utf8")));
const catByUsg = new Map(catalog.map((c) => [c.usg, c]));
const lang = readFileSync(ROOT + "RP/texts/en_US.lang", "utf8").replace(/\r\n/g, "\n").split("\n");
const langMap = new Map(lang.filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const terrain = JSON.parse(readFileSync(ROOT + "RP/textures/terrain_texture.json", "utf8")).texture_data;
const ladder = JSON.parse(readFileSync(ROOT + "tools/out_ladder.json", "utf8"));
const ladderById = new Map(ladder.map((l) => [l.id, l]));

// every gen's item, to find items more than one gen gives
const givers = new Map();
for (const t of DEFAULT_GEN_TYPES) {
    const item = GEN_DROPS[t.id]?.item ?? t.product;
    if (!givers.has(item)) givers.set(item, []);
    givers.get(item).push(t.id);
}
// every gen's top hash, to find identical pictures across ALL gens
const topHash = new Map();
const hashOwners = new Map();
for (const t of DEFAULT_GEN_TYPES) {
    const f = ROOT + `RP/textures/blocks/sg_gen/${t.id}_top.png`;
    if (!existsSync(f)) continue;
    const h = createHash("sha1").update(decodePNG(readFileSync(f)).px).digest("hex");
    topHash.set(t.id, h);
    if (!hashOwners.has(h)) hashOwners.set(h, []);
    hashOwners.get(h).push(t.id);
}

const TIER_TAG = { 2: "minecraft:stone_tier_destructible", 3: "minecraft:iron_tier_destructible", 4: "minecraft:diamond_tier_destructible" };
const out = [];
const lines = [];
for (const [i, id] of ids.entries()) {
    const t = byId.get(id);
    const auto = [];
    if (!t) {
        out.push({ i, id, auto: ["NOT IN DEFAULT_GEN_TYPES"] });
        continue;
    }
    const d = GEN_DROPS[id];
    const blockFile = ROOT + `BP/blocks/genblocks/${id}.json`;
    const bj = existsSync(blockFile) ? JSON.parse(readFileSync(blockFile, "utf8")) : undefined;
    const comp = bj?.["minecraft:block"]?.components ?? {};
    const secs = comp["minecraft:destructible_by_mining"]?.seconds_to_destroy;
    const light = comp["minecraft:light_emission"] ?? 0;
    const tags = Object.keys(comp).filter((k) => k.startsWith("tag:")).map((k) => k.slice(4));
    const need = toolFor(t.block);
    const req = requiredTool(t.block);
    const topFile = ROOT + `RP/textures/blocks/sg_gen/${id}_top.png`;
    let topInfo;
    if (existsSync(topFile)) {
        const img = decodePNG(readFileSync(topFile));
        let magenta = 0;
        let transparent = 0;
        const colours = new Set();
        for (let p = 0; p < img.px.length; p += 4) {
            const [r, g, b, a] = img.px.subarray(p, p + 4);
            if (a < 255) transparent++;
            if (r > 240 && g < 20 && b > 240) magenta++;
            colours.add((r << 16) | (g << 8) | b);
        }
        topInfo = { w: img.w, h: img.h, magenta, transparent, colours: colours.size, sameAs: hashOwners.get(topHash.get(id)).filter((x) => x !== id) };
        if (img.w !== 16 || img.h !== 16) auto.push(`top is ${img.w}x${img.h}`);
        if (magenta) auto.push(`top has ${magenta} magenta px`);
        if (colours.size < 6) auto.push(`top has only ${colours.size} colours`);
        if (topInfo.sameAs.length) auto.push(`top identical to ${topInfo.sameAs.join(",")}`);
    } else auto.push("top png missing");
    const topKey = comp["minecraft:material_instances"]?.up?.texture;
    if (topKey !== `sg_gen_${id}_top`) auto.push(`up texture key ${topKey}`);
    if (!terrain[topKey]) auto.push(`terrain_texture has no ${topKey}`);
    if (comp["minecraft:material_instances"]?.["*"]?.texture !== "sg_gen_machine") auto.push("sides not sg_gen_machine");
    if (!bj) auto.push("block json missing");
    else if (bj["minecraft:block"].description.identifier !== `sg:genblock_${id}`) auto.push("identifier mismatch");
    if (secs !== t.hardness) auto.push(`seconds_to_destroy ${secs} != hardness ${t.hardness}`);
    const wantTags = need ? [`minecraft:is_${need.kind}_item_destructible`, ...(TIER_TAG[need.tier] ? [TIER_TAG[need.tier]] : [])] : [];
    if (JSON.stringify([...tags].sort()) !== JSON.stringify([...wantTags].sort())) auto.push(`tags ${tags.join(",")} != ${wantTags.join(",")}`);
    const langKey = `tile.sg:genblock_${id}.name`;
    const langVal = langMap.get(langKey);
    if (langVal !== `${t.name} Generator`) auto.push(`lang "${langVal}" != "${t.name} Generator"`);
    if (!d) auto.push("no GEN_DROPS entry");
    else {
        if (d.item !== t.product) auto.push(`drop item ${d.item} != product ${t.product}`);
        if (d.block !== t.block) auto.push(`drop block ${d.block} != block ${t.block}`);
        const pa = t.productAmount ?? 1;
        if (!d.fortune && (d.min !== pa || d.max !== pa)) auto.push(`drop count ${d.min}-${d.max} != productAmount ${pa}`);
    }
    const item = d?.item ?? t.product;
    const price = DEFAULT_PRICES[item];
    if (!(price > 0)) auto.push(`no sell price for ${item}`);
    const shared = (givers.get(item) ?? []).filter((x) => x !== id);
    if (shared.length) auto.push(`item shared with ${shared.join(",")}`);
    const cat = t.usg ? catByUsg.get(t.usg) : undefined;
    if (t.usg && !cat) auto.push(`usg ${t.usg} not in catalog`);
    let nextInfo;
    if (t.legacy) {
        const n = byId.get(t.next);
        if (!n) auto.push(`next ${t.next} missing`);
        else {
            nextInfo = { id: n.id, legacy: !!n.legacy, price: n.price, vpb: n.valuePerBreak, ratio: +(n.valuePerBreak / t.valuePerBreak).toFixed(3), priceRatio: +((t.ladderPrice ?? 0) / n.price).toFixed(3), rarity: n.rarity };
            if (n.legacy || !(n.price > 0)) auto.push(`next ${n.id} is not sold`);
            if (nextInfo.ratio < 0.9 || nextInfo.ratio > 1.15) auto.push(`next value ratio ${nextInfo.ratio}`);
        }
        if (t.price !== 0) auto.push("legacy with price");
    } else {
        const n = t.next ? byId.get(t.next) : undefined;
        if (n) nextInfo = { id: n.id, legacy: !!n.legacy, price: n.price, vpb: n.valuePerBreak, ratio: +(n.valuePerBreak / t.valuePerBreak).toFixed(3) };
        if (t.next && (!n || n.legacy)) auto.push(`next ${t.next} not a sold gen`);
    }
    const row = {
        i, id, name: t.name, rarity: t.rarity, block: t.block, product: t.product, productAmount: t.productAmount ?? 1, hardness: t.hardness,
        price: t.price, ladderPrice: t.ladderPrice, valuePerBreak: t.valuePerBreak, rung: t.rung, legacy: !!t.legacy, usg: t.usg, next: t.next, upgradeCost: t.upgradeCost, delay: t.delay,
        drop: d, itemPrice: price, tool: need, required: req, block_json: { secs, light, tags, map_color: comp["minecraft:map_color"] },
        lang: langVal, art: art[id], top: topInfo, catalog: cat && { fn: cat.fn, name: cat.name, block: cat.block, item: cat.item, command: cat.command, notes: cat.notes },
        nextInfo, ladder: ladderById.get(id), auto,
    };
    out.push(row);
    const tool = need ? `${need.kind}${need.tier > 1 ? need.tier : ""}${req ? "!" : ""}` : "-";
    lines.push(
        `${String(i).padStart(2)} ${id.padEnd(24)} "${t.name}" ${t.block.replace("minecraft:", "")} -> ${item.replace("minecraft:", "")} ${d ? `${d.min}-${d.max}${d.fortune ? " F:" + d.fortune : ""}` : "?"} | h${t.hardness}/${secs} ${tool} L${light} | $${price} vpb ${t.valuePerBreak} ${t.legacy ? `LEG lp ${t.ladderPrice} next ${t.next} x${nextInfo?.ratio}` : `p ${t.price} next ${t.next ?? "-"}`} | cat: ${cat ? `${cat.name} [${cat.block}/${cat.item}]` : "-"} | art: ${art[id]?.source}${auto.length ? "\n      !! " + auto.join(" ; ") : ""}`,
    );
}
writeFileSync(ROOT + `tools/review/data_${SLICE + 1}.json`, JSON.stringify(out, null, 1) + "\n");
console.log(lines.join("\n"));
