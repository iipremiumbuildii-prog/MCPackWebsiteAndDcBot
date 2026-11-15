// Review helper (slice 3): a close-up of chosen gen tops at 12x, each with its 2x and 1x size below.
//   node tools/review/zoom_3.mjs id1 id2 ...   -> tools/review/zoom_3.png
import { readFileSync, writeFileSync } from "node:fs";
import { decodePNG, encodePNG, filled, blit } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const ids = process.argv.slice(2);
const Z = 12;
const W = 16 * Z + 12;
const img = filled(ids.length * W + 12, 16 * Z + 60, [40, 40, 48, 255]);
ids.forEach((id, i) => {
    const top = decodePNG(readFileSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)));
    const x = 12 + i * W;
    blit(img, top, x, 8, Z);
    blit(img, top, x, 16 * Z + 16, 2);
    blit(img, top, x + 40, 16 * Z + 16, 1);
});
writeFileSync(new URL("tools/review/zoom_3.png", root), encodePNG(img));
console.log(ids.map((id, i) => `${i}: ${id}`).join("  "));
