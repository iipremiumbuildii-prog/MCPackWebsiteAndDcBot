// tools/holds/sorc_scythe_shot.mjs - crop + enlarge parts of the owner's screenshot, and print colour samples.
//   node tools/holds/sorc_scythe_shot.mjs <screenshot.png> x0 y0 x1 y1 scale out.png
//   node tools/holds/sorc_scythe_shot.mjs <screenshot.png> --row y          (prints a colour run-length of one row)
//   node tools/holds/sorc_scythe_shot.mjs <screenshot.png> --col x          (same for one column)
import { readFileSync, writeFileSync } from "node:fs";
import { decodePNG, encodePNG, blank } from "../img.mjs";

const [file, a, b, c, d, e, f] = process.argv.slice(2);
const img = decodePNG(readFileSync(file));
const px = (x, y) => Array.from(img.px.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 3));
const hex = (p) => "#" + p.map((v) => v.toString(16).padStart(2, "0")).join("");

if (a === "--row" || a === "--col") {
    const k = Number(b);
    const n = a === "--row" ? img.w : img.h;
    const runs = [];
    for (let i = 0; i < n; i++) {
        const p = hex(a === "--row" ? px(i, k) : px(k, i));
        if (runs.length && runs.at(-1).c === p) runs.at(-1).n++;
        else runs.push({ at: i, c: p, n: 1 });
    }
    console.log(`${img.w}x${img.h} ${a} ${k}: ${runs.length} runs`);
    console.log(runs.map((r) => `${r.at}:${r.c}x${r.n}`).join(" "));
} else {
    const [x0, y0, x1, y1, s] = [a, b, c, d, e].map(Number);
    const out = blank((x1 - x0) * s, (y1 - y0) * s);
    for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
            const p = img.px.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4);
            for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) out.px.set(p, (((y - y0) * s + j) * out.w + (x - x0) * s + i) * 4);
        }
    writeFileSync(f, encodePNG(out));
    console.log(`wrote ${f} ${out.w}x${out.h}`);
}
