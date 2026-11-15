// Zoom a few gen tops (12x) side by side + list exact / near duplicate tops that involve a slice.
// Usage: node tools/review/zoom_2.mjs <sliceIndex> id1 id2 ...   -> tools/review/zoom_<n>.png
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { decodePNG, encodePNG, blit, filled } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2]);
const pick = process.argv.slice(3);
const dir = new URL("RP/textures/blocks/sg_gen/", root);
const top = (id) => decodePNG(readFileSync(new URL(`${id}_top.png`, dir)));
if (pick.length) {
    const img = filled(pick.length * 200, 200, [40, 44, 60, 255]);
    pick.forEach((id, i) => blit(img, top(id), i * 200 + 4, 4, 12));
    writeFileSync(new URL(`tools/review/zoom_${SLICE + 1}.png`, root), encodePNG(img));
}
// duplicates
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const mine = new Set(ids);
const all = readdirSync(dir).filter((f) => f.endsWith("_top.png")).map((f) => f.slice(0, -8));
const imgs = new Map(all.map((id) => [id, top(id)]));
const diff = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.px.length; i++) d += Math.abs(a.px[i] - b.px[i]);
    return d / (a.px.length);
};
const dups = [];
for (const id of ids) {
    const a = imgs.get(id);
    if (!a) {
        dups.push(`${id}: NO TOP`);
        continue;
    }
    for (const [o, b] of imgs) {
        if (o === id || b.w !== a.w || b.h !== a.h) continue;
        if (mine.has(o) && o < id) continue;
        const d = diff(a, b);
        if (d < 4) dups.push(`${id} ~ ${o}: mean abs diff ${d.toFixed(2)}`);
    }
}
console.log(dups.join("\n") || "no near-duplicates");
// sizes / blank / magenta checks
for (const id of ids) {
    const a = imgs.get(id);
    if (!a) continue;
    let mag = 0, trans = 0;
    const cols = new Set();
    for (let i = 0; i < a.px.length; i += 4) {
        const [r, g, b, al] = a.px.subarray(i, i + 4);
        if (al < 255) trans++;
        if (r > 240 && g < 20 && b > 240) mag++;
        cols.add((r << 16) | (g << 8) | b);
    }
    if (a.w !== 16 || a.h !== 16 || mag || trans || cols.size < 6) console.log(`${id}: ${a.w}x${a.h} magenta=${mag} transparent=${trans} colours=${cols.size}`);
}
