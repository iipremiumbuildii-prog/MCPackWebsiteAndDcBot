// tools/holds/sorc_bow_crop.mjs - read-only: crop + nearest-neighbour zoom of a screenshot region, for inspection.
//   node tools/holds/sorc_bow_crop.mjs <in.png> <x> <y> <w> <h> <zoom> <out.png>
import { readFileSync, writeFileSync } from "node:fs";
import { decodePNG, encodePNG, blank } from "../img.mjs";

const [, , src, x0, y0, w, h, z, out] = process.argv;
const img = decodePNG(readFileSync(src));
const [X, Y, W, H, Z] = [x0, y0, w, h, z].map(Number);
const o = blank(W * Z, H * Z);
for (let y = 0; y < H * Z; y++) for (let x = 0; x < W * Z; x++) {
    const sx = Math.min(img.w - 1, X + Math.floor(x / Z)), sy = Math.min(img.h - 1, Y + Math.floor(y / Z));
    const i = (sy * img.w + sx) * 4;
    o.px.set([img.px[i], img.px[i + 1], img.px[i + 2], 255], (y * o.w + x) * 4);
}
writeFileSync(out, encodePNG(o));
console.log(`source ${img.w}x${img.h}; wrote ${out}`);
