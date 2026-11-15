// tools/review/try_art_5.mjs - READ-ONLY experiment: proposed tops for slice-5 art problems, rendered next to the
// current tops (and their look-alikes) into tools/review/try_art_5.png. Writes nothing else.
//   node tools/review/try_art_5.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blank, blit, decodeImage, decodePNG, encodePNG, filled, firstFrame, over } from "../img.mjs";
import { composeTop, facesOf, loadVanilla, readTerrain, SHAPES } from "../genblock_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRATCH = ROOT.replace(/skygen[\\/]?$/, "");
const v = loadVanilla(SCRATCH + "vanilla/merged");
const machine = decodePNG(readFileSync(ROOT + "RP/textures/blocks/sg_gen/machine.png"));
const cur = (id) => decodePNG(readFileSync(ROOT + `RP/textures/blocks/sg_gen/${id}_top.png`));
const file = (p) => {
    for (const d of ["vanilla/rp/", "vanilla/merged/"]) {
        const f = SCRATCH + d + p + ".png";
        if (existsSync(f)) return firstFrame(decodeImage(readFileSync(f), f));
    }
    throw new Error(`no ${p}`);
};
function crop(img, x, y, w, h) {
    const o = blank(w, h);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) o.px.set(img.px.subarray(((y + yy) * img.w + x + xx) * 4, ((y + yy) * img.w + x + xx) * 4 + 4), (yy * w + xx) * 4);
    return o;
}
// A shulker box seen from the side (geometry.shulker: lid 16x12x16 uv 0,0 -> front at 16,16; base 16x8x16 uv 0,28
// -> front at 16,44): the lid's 12 rows over the 4 base rows that show below it.
function shulkerSide(colour) {
    const t = file(`textures/entity/shulker/shulker_${colour}`);
    const s = t.w / 64;
    const o = blank(16, 16);
    // the base (world y 0..8) first, then the lid (world y 4..16) over it: the lid's open lower half shows the base
    blit(o, crop(t, 16 * s, 44 * s, 16 * s, 8 * s), 0, 8);
    over(o, crop(t, 16 * s, 16 * s, 16 * s, 12 * s), 0, 0);
    return o;
}
// an egg silhouette for the dragon egg
SHAPES.egg = (x, y) => {
    const cx = 7.5;
    const dy = y - 8.2;
    const r = dy < 0 ? 4.6 - (dy * dy) / 40 : 5.4;
    const ry = dy < 0 ? 6.2 : 5.4;
    return y >= 2 && y <= 13 && ((x - cx) / r) ** 2 + (dy / ry) ** 2 <= 1;
};
const up = (b, face = "up") => readTerrain(v, facesOf(v, b)[face]);

// a shulker box as an object on the slot: a box silhouette with the lid seam (a dark line) 5 rows from the bottom
SHAPES.shulker = (x, y) => x >= 2 && x <= 13 && y >= 3 && y <= 13;
function shulkerIcon(colour) {
    const o = composeTop(machine, readTerrain(v, `shulker_box_top`) && up(`${colour}_shulker_box`), "shape", "shulker");
    for (let x = 2; x <= 13; x++) {
        const p = o.px.subarray((9 * 16 + x) * 4, (9 * 16 + x) * 4 + 4);
        o.px.set([p[0] * 0.45, p[1] * 0.45, p[2] * 0.45, 255].map(Math.round), (9 * 16 + x) * 4);
    }
    return o;
}
const rows = [
    ["cyan_shulker_box", composeTop(machine, shulkerSide("cyan"), "block"), shulkerIcon("cyan"), cur("cyan_concrete"), cur("cyan_wool")],
    ["black_shulker_box", composeTop(machine, shulkerSide("black"), "block"), shulkerIcon("black"), cur("black_concrete"), cur("black_wool")],
    ["red_shulker_box", composeTop(machine, shulkerSide("red"), "block"), shulkerIcon("red"), cur("red_concrete"), cur("green_shulker_box"), shulkerIcon("green")],
    ["dragon_egg", composeTop(machine, up("dragon_egg"), "shape", "egg"), cur("obsidian"), cur("black_concrete")],
    ["lodestone", composeTop(machine, up("lodestone", "north"), "block"), cur("smooth_stone")],
    ["tinted_glass", composeTop(machine, up("tinted_glass"), "block"), cur("black_stained_glass")],
];
const S = 8;
const C = 16 * S;
const cols = Math.max(...rows.map((r) => r.length - 1)) + 1;
const out = filled(cols * (C + 8) + 8, rows.length * (C + 8) + 8, [30, 30, 36, 255]);
for (const [r, [id, ...imgs]] of rows.entries()) {
    [cur(id), ...imgs].forEach((im, c) => blit(out, im, 8 + c * (C + 8), 8 + r * (C + 8), S));
}
writeFileSync(ROOT + "tools/review/try_art_5.png", encodePNG(out));
console.log("rows: current | proposed | look-alikes ->", rows.map((r) => r[0]).join(", "));
