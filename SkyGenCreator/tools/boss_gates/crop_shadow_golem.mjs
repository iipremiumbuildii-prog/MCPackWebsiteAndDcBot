// tools/boss_gates/crop_shadow_golem.mjs - dev helper for the Shadow Golem gate: crops a region of a PNG and scales
// it up, to look closely at one preview panel.
// Usage: node tools/boss_gates/crop_shadow_golem.mjs <in.png> <out.png> <x> <y> <w> <h> <scale>
import { readFileSync, writeFileSync } from "node:fs";
import { decodePNG, encodePNG, blank } from "../img.mjs";

const [src, out, ...nums] = process.argv.slice(2);
const [x0, y0, w, h, k] = nums.map(Number);
const img = decodePNG(readFileSync(src));
const o = blank(w * k, h * k);
for (let y = 0; y < h * k; y++) {
    for (let x = 0; x < w * k; x++) {
        const sx = x0 + Math.floor(x / k);
        const sy = y0 + Math.floor(y / k);
        if (sx < 0 || sy < 0 || img.w <= sx || img.h <= sy) continue;
        o.px.set(img.px.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * o.w + x) * 4);
    }
}
writeFileSync(out, encodePNG(o));
console.log(`wrote ${out}`);
