// tools/holds/sorc_scythe_tex.mjs - dump the scythe texture as a hex grid (read-only), plus an enlarged copy.
//   node tools/holds/sorc_scythe_tex.mjs [x0 y0 x1 y1]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodePNG, encodePNG, blank } from "../img.mjs";
import { ROOT } from "./bbox.mjs";

const tex = decodePNG(readFileSync(path.join(ROOT, "RP/textures/sorc/sorc_scythe.png")));
const [x0, y0, x1, y1] = process.argv.length > 5 ? process.argv.slice(2).map(Number) : [0, 0, tex.w, tex.h];
console.log(`texture ${tex.w}x${tex.h}`);
for (let y = y0; y < y1; y++) {
    const row = [];
    for (let x = x0; x < x1; x++) {
        const i = (y * tex.w + x) * 4;
        const p = tex.px;
        row.push(p[i + 3] < 128 ? "......" : [p[i], p[i + 1], p[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join(""));
    }
    console.log(String(y).padStart(2), row.join(" "));
}
const s = 8;
const out = blank(tex.w * s, tex.h * s);
for (let y = 0; y < tex.h; y++)
    for (let x = 0; x < tex.w; x++)
        for (let j = 0; j < s; j++)
            for (let i = 0; i < s; i++) {
                const q = ((y * s + j) * out.w + x * s + i) * 4;
                const a = tex.px.subarray((y * tex.w + x) * 4, (y * tex.w + x) * 4 + 4);
                const chk = ((x + y) & 1) ? 200 : 230;
                if (a[3] < 128) out.px.set([chk, chk, chk, 255], q);
                else out.px.set([a[0], a[1], a[2], 255], q);
            }
writeFileSync(path.join(ROOT, "tools/holds/sorc_scythe_tex_x8.png"), encodePNG(out));
