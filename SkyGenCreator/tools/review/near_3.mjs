// Review helper (slice 3): gen tops of the slice that look almost the same as another gen's top
// (mean per-pixel RGB distance over the 14x14 window, all gens compared). Prints the closest pairs.
//   node tools/review/near_3.mjs [sliceIndex=2] [maxDist=14]
import { readFileSync, readdirSync } from "node:fs";
import { decodePNG } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 2);
const MAX = Number(process.argv[3] ?? 14);
const slice = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const dir = new URL("RP/textures/blocks/sg_gen/", root);
const tops = new Map();
for (const f of readdirSync(dir)) if (f.endsWith("_top.png")) tops.set(f.replace(/_top\.png$/, ""), decodePNG(readFileSync(new URL(f, dir))));
function dist(a, b) {
    let s = 0;
    for (let y = 1; y < 15; y++)
        for (let x = 1; x < 15; x++) {
            const o = (y * 16 + x) * 4;
            s += Math.hypot(a.px[o] - b.px[o], a.px[o + 1] - b.px[o + 1], a.px[o + 2] - b.px[o + 2]);
        }
    return s / 196;
}
function mean(a) {
    const m = [0, 0, 0];
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) for (let k = 0; k < 3; k++) m[k] += a.px[(y * 16 + x) * 4 + k] / 196;
    return m.map(Math.round);
}
for (const id of slice) {
    const a = tops.get(id);
    const near = [];
    for (const [other, b] of tops) {
        if (other === id) continue;
        const d = dist(a, b);
        const md = Math.hypot(...mean(a).map((c, k) => c - mean(b)[k]));
        if (d < MAX || md < 6) near.push(`${other}(px ${d.toFixed(1)}, mean ${md.toFixed(1)})`);
    }
    if (near.length) console.log(`${id} mean=${mean(a)}: ${near.join(", ")}`);
}
