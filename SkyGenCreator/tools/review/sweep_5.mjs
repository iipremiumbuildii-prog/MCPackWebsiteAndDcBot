// tools/review/sweep_5.mjs - READ-ONLY roster-wide sweeps for things found in slice 5 that may hit other slices:
//  1. gens that share a `block` (art, light and sounds are looked up by block - a gen whose block is a stand-in or
//     shared gets the other gen's picture unless GEN_ART names it)
//  2. gen names equal to the English name of a DIFFERENT vanilla item/block than the one the gen gives
//     ("Honeycomb" gives honeycomb_block while minecraft:honeycomb is called Honeycomb)
//   node tools/review/sweep_5.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_ART } from "../genblock_rules.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const slice = new Set(JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[4]);
const mark = (id) => (slice.has(id) ? `${id}*` : id);

console.log("-- gens sharing a block (GEN_ART override marked +)");
const byBlock = new Map();
for (const t of DEFAULT_GEN_TYPES) {
    if (!byBlock.has(t.block)) byBlock.set(t.block, []);
    byBlock.get(t.block).push(t.id);
}
for (const [b, list] of byBlock) if (list.length > 1) console.log(`${b}: ${list.map((id) => mark(id) + (GEN_ART[id] ? "+" : "")).join(", ")}`);

console.log("\n-- gen names that are another vanilla thing's English name");
const lang = readFileSync(ROOT + "tools/usg/vanilla_en_US.lang", "utf8").split(/\r?\n/);
const nameToKeys = new Map();
for (const l of lang) {
    const m = /^(item|tile)\.([a-z0-9_.:]+)\.name=(.+)$/.exec(l);
    if (!m) continue;
    const name = m[3].trim().toLowerCase();
    if (!nameToKeys.has(name)) nameToKeys.set(name, []);
    nameToKeys.get(name).push(`${m[1]}.${m[2]}`);
}
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");
for (const t of DEFAULT_GEN_TYPES) {
    const keys = nameToKeys.get(t.name.toLowerCase());
    if (!keys) continue;
    const mine = [bare(t.product), bare(t.block)];
    const other = keys.filter((k) => !mine.some((p) => k.split(".")[1] === p || k.endsWith("." + p)));
    if (other.length && !keys.some((k) => mine.some((p) => k.split(".")[1] === p))) console.log(`${mark(t.id).padEnd(26)} "${t.name}" gives ${bare(t.product)} - but "${t.name}" is ${other.slice(0, 4).join(", ")}`);
}
