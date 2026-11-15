// Review slice 4: mechanical checks per gen (read-only). Prints one line per finding.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { decodePNG } from "../img.mjs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";

const root = new URL("../../", import.meta.url);
const rd = (p) => readFileSync(new URL(p, root), "utf8");
const SLICE = Number(process.argv[2] ?? 3);
const ids = JSON.parse(rd("tools/review/slices.json"))[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const enumIds = (file) => {
    const text = rd(file);
    const cut = text.indexOf("Union type");
    return new Set([...(cut > 0 ? text.slice(0, cut) : text).matchAll(/= "(minecraft:[a-z0-9_]+)"/g)].map((m) => m[1]));
};
const BLOCKS = enumIds("check/node_modules/@minecraft/vanilla-data/lib/mojang-block.d.ts");
const ITEMS = enumIds("check/node_modules/@minecraft/vanilla-data/lib/mojang-item.d.ts");
const terrain = JSON.parse(rd("RP/textures/terrain_texture.json")).texture_data;
const rpBlocks = JSON.parse(rd("RP/blocks.json"));

// hash every top in the pack
const topDir = new URL("RP/textures/blocks/sg_gen/", root);
const hashes = new Map();
for (const f of readdirSync(topDir)) {
    if (!f.endsWith("_top.png")) continue;
    const img = decodePNG(readFileSync(new URL(f, topDir)));
    const h = createHash("md5").update(img.px).digest("hex");
    if (!hashes.has(h)) hashes.set(h, []);
    hashes.get(h).push(f.replace(/_top\.png$/, ""));
}
const itemUsers = new Map();
for (const [gid, d] of Object.entries(GEN_DROPS)) {
    if (!itemUsers.has(d.item)) itemUsers.set(d.item, []);
    itemUsers.get(d.item).push(`${gid}x${d.min}`);
}
const out = [];
for (const id of ids) {
    const t = byId.get(id);
    const f = [];
    if (!t) { out.push(`${id}: NOT IN DEFAULT_GEN_TYPES`); continue; }
    if (!BLOCKS.has(t.block)) f.push(`block ${t.block} not a 1.26.51 block`);
    if (!ITEMS.has(t.product)) f.push(`product ${t.product} not a 1.26.51 item`);
    const d = GEN_DROPS[id];
    if (!d) f.push("no GEN_DROPS entry");
    else {
        if (d.item !== t.product) f.push(`drop item ${d.item} != product ${t.product}`);
        if (d.block !== t.block) f.push(`drop block ${d.block} != block ${t.block}`);
        const users = itemUsers.get(d.item);
        if (users.length > 1) f.push(`item shared: ${users.join(", ")}`);
    }
    const sell = DEFAULT_PRICES[t.product];
    if (sell === undefined) f.push(`no sell price for ${t.product}`);
    else {
        const E = d ? (d.min + d.max) / 2 : 1;
        if (Math.abs(sell * E - t.valuePerBreak) > Math.max(0.011, t.valuePerBreak * 0.02)) f.push(`vpb ${t.valuePerBreak} != sell ${sell} x E ${E}`);
    }
    // block json
    const bp = new URL(`BP/blocks/genblocks/${id}.json`, root);
    if (!existsSync(bp)) f.push("no block json");
    else {
        const bj = JSON.parse(readFileSync(bp, "utf8"))["minecraft:block"];
        if (bj.description.identifier !== `sg:genblock_${id}`) f.push(`identifier ${bj.description.identifier}`);
        const c = bj.components;
        const secs = c["minecraft:destructible_by_mining"]?.seconds_to_destroy;
        if (secs !== t.hardness) f.push(`seconds_to_destroy ${secs} != hardness ${t.hardness}`);
        const mi = c["minecraft:material_instances"] ?? {};
        const up = mi.up?.texture;
        if (up !== `sg_gen_${id}_top`) f.push(`up texture ${up}`);
        if (mi["*"]?.texture !== "sg_gen_machine") f.push(`side texture ${mi["*"]?.texture}`);
        for (const [k, v] of Object.entries(mi)) if (v.render_method && v.render_method !== "opaque") f.push(`render_method ${k}=${v.render_method}`);
        if (up && !terrain[up]) f.push(`terrain_texture has no ${up}`);
        else if (up) {
            const p = terrain[up].textures;
            if (p !== `textures/blocks/sg_gen/${id}_top`) f.push(`terrain path ${p}`);
        }
        const extra = Object.keys(c).filter((k) => !["minecraft:destructible_by_mining", "minecraft:destructible_by_explosion", "minecraft:loot", "minecraft:map_color", "minecraft:material_instances", "minecraft:light_emission"].includes(k) && !k.startsWith("tag:"));
        if (extra.length) f.push(`extra components ${extra.join(",")}`);
        if (c["minecraft:light_emission"] !== undefined) f.push(`LIGHT ${c["minecraft:light_emission"]}`);
    }
    if (!rpBlocks[`sg:genblock_${id}`]) f.push("no RP blocks.json entry");
    else f.push(`sound=${rpBlocks[`sg:genblock_${id}`].sound}`);
    // top
    const tp = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
    if (!existsSync(tp)) f.push("NO TOP PNG");
    else {
        const img = decodePNG(readFileSync(tp));
        if (img.w !== 16 || img.h !== 16) f.push(`top ${img.w}x${img.h}`);
        let transparent = 0, magenta = 0, lum = 0;
        const cols = new Set();
        for (let i = 0; i < img.px.length; i += 4) {
            const [r, g, b, a] = img.px.subarray(i, i + 4);
            if (a < 255) transparent++;
            if (r > 200 && b > 200 && g < 60) magenta++;
            lum += 0.299 * r + 0.587 * g + 0.114 * b;
            cols.add((r << 16) | (g << 8) | b);
        }
        if (transparent) f.push(`top has ${transparent} non-opaque px`);
        if (magenta > 8) f.push(`top has ${magenta} magenta px`);
        // inner 14x14 unique colours
        f.push(`colors=${cols.size} lum=${(lum / 256).toFixed(0)}`);
        const h = createHash("md5").update(img.px).digest("hex");
        const same = hashes.get(h).filter((x) => x !== id);
        if (same.length) f.push(`TOP IDENTICAL TO ${same.join(",")}`);
    }
    out.push(`${id}: ${f.join(" | ")}`);
}
console.log(out.join("\n"));
