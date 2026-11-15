// tools/review/near_5.mjs - READ-ONLY: look-alike gen tops. For every pair of gens, the mean per-channel difference of
// their 16x16 tops (0 = identical) and of their 4x4 block means (what a top looks like from a few blocks away).
// Prints the pairs under the thresholds (slice-5 gens marked *) - all 486 gens, since a look-alike can be in any slice.
//   node tools/review/near_5.mjs [pixelThreshold=14] [blurThreshold=6]
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { decodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const slice = new Set(JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[4]);
const PT = Number(process.argv[2] ?? 14);
const BT = Number(process.argv[3] ?? 6);
const tops = [];
for (const t of DEFAULT_GEN_TYPES) {
    const f = ROOT + `RP/textures/blocks/sg_gen/${t.id}_top.png`;
    if (!existsSync(f)) continue;
    const img = decodePNG(readFileSync(f));
    const blur = [];
    for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) s += img.px[((by * 4 + y) * 16 + bx * 4 + x) * 4 + k];
        blur.push(s / 16);
    }
    tops.push({ id: t.id, px: img.px, blur });
}
const pairs = [];
for (let i = 0; i < tops.length; i++) {
    for (let j = i + 1; j < tops.length; j++) {
        const a = tops[i];
        const b = tops[j];
        let d = 0;
        for (let p = 0; p < 256; p++) for (let k = 0; k < 3; k++) d += Math.abs(a.px[p * 4 + k] - b.px[p * 4 + k]);
        d /= 768;
        let e = 0;
        for (let q = 0; q < a.blur.length; q++) e += Math.abs(a.blur[q] - b.blur[q]);
        e /= a.blur.length;
        if (d < PT || e < BT) pairs.push({ a: a.id, b: b.id, d: +d.toFixed(1), e: +e.toFixed(1), mine: slice.has(a.id) || slice.has(b.id) });
    }
}
pairs.sort((x, y) => x.e - y.e);
for (const p of pairs) console.log(`${p.mine ? "*" : " "} ${p.a.padEnd(28)} ${p.b.padEnd(28)} pixel ${String(p.d).padStart(5)}  blur ${String(p.e).padStart(5)}`);
console.log(`${pairs.length} look-alike pairs (${pairs.filter((p) => p.mine).length} with a slice-5 gen)`);
