// tools/review/zoom_1.mjs - READ-ONLY: the listed gens' tops at 16x side by side (+ the vanilla up face
// of the gen's block at 16x under each). Usage: node tools/review/zoom_1.mjs out_name id id id...
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { decodePNG, encodePNG } from "../img.mjs";
import { facesOf, loadVanilla, readTerrain } from "../genblock_lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const [outName, ...ids] = process.argv.slice(2);
const V = loadVanilla(join(root, "..", "vanilla", "merged"));
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const S = 16;
const W = ids.length * (16 * S + 12) + 12;
const H = 2 * (16 * S + 12) + 12;
const img = { w: W, h: H, px: new Uint8Array(W * H * 4) };
const put = (x, y, r, g, b, a) => {
    const d = (y * W + x) * 4;
    const k = a / 255;
    img.px[d] = Math.round(r * k + img.px[d] * (1 - k));
    img.px[d + 1] = Math.round(g * k + img.px[d + 1] * (1 - k));
    img.px[d + 2] = Math.round(b * k + img.px[d + 2] * (1 - k));
    img.px[d + 3] = 255;
};
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, ((x >> 4) + (y >> 4)) & 1 ? 70 : 50, 60, 70, 255);
const draw = (src, ox, oy) => {
    if (!src) return;
    for (let y = 0; y < 16 * S; y++)
        for (let x = 0; x < 16 * S; x++) {
            const sx = Math.floor((x * src.w) / (16 * S));
            const sy = Math.floor((y * src.h) / (16 * S));
            const s = (sy * src.w + sx) * 4;
            put(ox + x, oy + y, src.px[s], src.px[s + 1], src.px[s + 2], src.px[s + 3]);
        }
};
ids.forEach((id, i) => {
    const f = join(root, "RP/textures/blocks/sg_gen", `${id}_top.png`);
    const ox = 12 + i * (16 * S + 12);
    draw(existsSync(f) ? decodePNG(readFileSync(f)) : undefined, ox, 12);
    const faces = facesOf(V, byId.get(id)?.block ?? id);
    draw(faces ? readTerrain(V, faces.up) : undefined, ox, 24 + 16 * S);
});
writeFileSync(join(here, `${outName}.png`), encodePNG(img));
console.log(W, H);
