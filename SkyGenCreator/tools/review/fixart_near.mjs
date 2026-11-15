// tools/review/fixart_near.mjs - the closest pairs of gen tops in a folder (read-only): mean per-channel pixel
// difference over the 16x16 top (0 = identical) and over 4x4 block means ("blur", how it reads from afar).
//   node tools/review/fixart_near.mjs <tops dir> [count=30]
import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { decodePNG } from "../img.mjs";

const dir = process.argv[2];
const N = Number(process.argv[3] ?? 30);
const tops = [];
for (const t of DEFAULT_GEN_TYPES) {
    const f = `${dir}/${t.id}_top.png`;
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
        let e = 0;
        for (let q = 0; q < a.blur.length; q++) e += Math.abs(a.blur[q] - b.blur[q]);
        pairs.push({ a: a.id, b: b.id, d: d / 768, e: e / a.blur.length });
    }
}
pairs.sort((x, y) => x.d - y.d);
for (const p of pairs.slice(0, N)) console.log(`${p.a.padEnd(30)} ${p.b.padEnd(30)} pixel ${p.d.toFixed(2).padStart(6)}  blur ${p.e.toFixed(2).padStart(6)}`);
