// tools/holds/km_staff3_hotbar.mjs - which items sat in the owner's hotbar in the scythe screenshot: crops hotbar
// slots 1-5 (4x) next to the Ken Maho staff icons (textures/km/items/gu_staff*.png).
//   node tools/holds/km_staff3_hotbar.mjs <screenshot.png>   -> tools/holds/km_staff3_hotbar.png
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const shot = decodePNG(readFileSync(process.argv[2]));
const icons = ["gu_staff", "gu_staff2", "gu_staff3"].map((n) => decodePNG(readFileSync(path.join(ROOT, `RP/textures/km/items/${n}.png`))));
const X0 = 690, Y0 = 965, SLOT = 60, N = 5, Z = 4; // hotbar of the 1915x1029 screenshot
const img = blank(N * SLOT * Z + (N - 1) * 8, SLOT * Z * 2 + 8);
for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
for (let s = 0; s < N; s++)
    for (let y = 0; y < SLOT * Z; y++) for (let x = 0; x < SLOT * Z; x++) {
        const sx = X0 + s * SLOT + Math.floor(x / Z), sy = Y0 + Math.floor(y / Z);
        const o = (sy * shot.w + sx) * 4;
        img.px.set([shot.px[o], shot.px[o + 1], shot.px[o + 2], 255], (y * img.w + s * (SLOT * Z + 8) + x) * 4);
    }
icons.forEach((ic, k) => {
    const size = SLOT * Z;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const o = (Math.floor((y / size) * ic.h) * ic.w + Math.floor((x / size) * ic.w)) * 4;
        const a = ic.px[o + 3] / 255;
        const bg = [120, 120, 120];
        img.px.set([0, 1, 2].map((c) => ic.px[o + c] * a + bg[c] * (1 - a)).concat(255), ((size + 8 + y) * img.w + k * (size + 8) + x) * 4);
    }
});
writeFileSync(path.join(ROOT, "tools/holds/km_staff3_hotbar.png"), encodePNG(img));
console.log(`screenshot ${shot.w}x${shot.h}; wrote tools/holds/km_staff3_hotbar.png`);
