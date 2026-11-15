// tools/review/fixart_tex.mjs - vanilla textures at 8x on three backgrounds (magenta, slot grey, dark panel).
//   node tools/review/fixart_tex.mjs <out.png> <terrain spec or item:spec> ...
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blit, copyImage, encodePNG, filled, over } from "../img.mjs";
import { loadVanilla, readItem, readTerrain } from "../genblock_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const v = loadVanilla(ROOT.replace(/skygen[\\/]?$/, "") + "vanilla/merged");
const [outFile, ...specs] = process.argv.slice(2);
const S = 8;
const bgs = [[255, 0, 255, 255], [0x8b, 0x8b, 0x8b, 255], [0x38, 0x32, 0x32, 255]];
const out = filled(bgs.length * (16 * S + 8) + 8, specs.length * (16 * S + 8) + 8, [30, 30, 36, 255]);
specs.forEach((spec, r) => {
    const img = spec.startsWith("item:") ? readItem(v, spec.slice(5)) : readTerrain(v, spec);
    if (!img) return console.log(`no ${spec}`);
    let a = 0;
    for (let i = 3; i < img.px.length; i += 4) a += img.px[i];
    console.log(`${spec}: ${img.w}x${img.h} mean alpha ${(a / (img.w * img.h)).toFixed(0)}`);
    bgs.forEach((bg, c) => {
        const tile = filled(img.w, img.h, bg);
        over(tile, copyImage(img));
        blit(out, tile, 8 + c * (16 * S + 8), 8 + r * (16 * S + 8), Math.max(1, Math.round((16 * S) / img.w)));
    });
});
writeFileSync(outFile, encodePNG(out));
