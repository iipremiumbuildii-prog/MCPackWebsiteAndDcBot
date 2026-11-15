// tools/review/view_tex_5.mjs - READ-ONLY: one texture (path under scratchpad/, no extension) at scale S with a
// yellow grid line every 4 texels and a red one every 16, into tools/review/view_tex_5.png.
//   node tools/review/view_tex_5.mjs vanilla/rp/textures/entity/shulker/shulker_cyan 8
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blank, blit, decodeImage, encodePNG, filled, over } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRATCH = ROOT.replace(/skygen[\\/]?$/, "");
const [p, sArg] = process.argv.slice(2);
const S = Number(sArg ?? 8);
const f = [".png", ".tga"].map((e) => SCRATCH + p + e).find((x) => existsSync(x));
const img = decodeImage(readFileSync(f), f);
const out = filled(img.w * S, img.h * S, [90, 90, 110, 255]);
const sc = blank(img.w * S, img.h * S);
blit(sc, img, 0, 0, S);
over(out, sc, 0, 0);
for (let i = 0; i <= img.w; i += 4) blit(out, filled(1, img.h * S, i % 16 ? [200, 200, 0, 255] : [255, 0, 0, 255]), Math.min(i * S, img.w * S - 1), 0);
for (let i = 0; i <= img.h; i += 4) blit(out, filled(img.w * S, 1, i % 16 ? [200, 200, 0, 255] : [255, 0, 0, 255]), 0, Math.min(i * S, img.h * S - 1));
writeFileSync(ROOT + "tools/review/view_tex_5.png", encodePNG(out));
console.log(`${img.w}x${img.h} at ${S}x`);
