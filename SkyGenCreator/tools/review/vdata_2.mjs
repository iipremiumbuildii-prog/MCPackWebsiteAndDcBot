// Checks a slice's block ids / product item ids against @minecraft/vanilla-data 1.26.51 (the real
// game's block and item lists). Usage: node tools/review/vdata_2.mjs [slice]
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 1);
const src = readFileSync(new URL("check/node_modules/@minecraft/vanilla-data/lib/index.js", root), "utf8");
const grab = (name) => new Set([...src.matchAll(new RegExp(`${name}2\\["[^"]+"\\]="([^"]+)"`, "g"))].map((m) => m[1]));
const items = grab("MinecraftItemTypes");
const blocks = grab("MinecraftBlockTypes");
console.log(`vanilla-data: ${items.size} items, ${blocks.size} blocks`);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { GEN_DROPS } = await import("../../BP/scripts/gens/drops.js");
const types = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
let bad = 0;
for (const id of ids) {
    const t = types.get(id);
    const d = GEN_DROPS[id];
    const probs = [];
    if (!blocks.has(t.block)) probs.push(`block ${t.block} not a vanilla block`);
    if (!items.has(t.product)) probs.push(`product ${t.product} not a vanilla item`);
    if (!d) probs.push("no GEN_DROPS entry");
    else {
        if (d.item !== t.product) probs.push(`drop item ${d.item} != product ${t.product}`);
        if (d.block !== t.block) probs.push(`drop block ${d.block} != block ${t.block}`);
        if (!items.has(d.item)) probs.push(`drop ${d.item} not a vanilla item`);
    }
    if (probs.length) {
        bad++;
        console.log(id, "->", probs.join("; "));
    }
}
console.log(bad ? `${bad} with problems` : "all block/product/drop ids valid");
