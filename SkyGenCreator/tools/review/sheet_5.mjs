// tools/review/sheet_5.mjs - READ-ONLY contact sheets of review slice 5 (index 4):
// per gen, [slice index] [our top x6] [vanilla block top x6] [vanilla block side x6] [product item icon x6 or product block].
// Writes tools/review/sheet_5_<part>.png (PER gens per part) and tools/review/sheet_5_small.png (every top at 1x and 2x).
//   node tools/review/sheet_5.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { blank, blit, decodePNG, encodePNG, filled, over } from "../img.mjs";
import { facesOf, loadVanilla, readItem, readTerrain } from "../genblock_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRATCH = ROOT.replace(/skygen[\\/]?$/, "");
const SLICE = 4;
const ids = JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const v = loadVanilla(SCRATCH + "vanilla/merged");
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");

// item atlas names that differ from the item id
const ITEM_ALIAS = {
    glass_bottle: ["potion_bottle_empty", "glass_bottle"], water_bucket: ["bucket_water"], lava_bucket: ["bucket_lava"],
    fire_charge: ["fireball", "fire_charge"], ender_eye: ["ender_eye", "eye_of_ender"], banner: ["banner"],
    raw_copper: ["raw_copper"], gold_nugget: ["gold_nugget"], purpur_slab: [],
};

const DIGITS = {
    0: ["111", "101", "101", "101", "111"], 1: ["010", "110", "010", "010", "111"], 2: ["111", "001", "111", "100", "111"],
    3: ["111", "001", "111", "001", "111"], 4: ["101", "101", "111", "001", "001"], 5: ["111", "100", "111", "001", "111"],
    6: ["111", "100", "111", "101", "111"], 7: ["111", "001", "010", "010", "010"], 8: ["111", "101", "111", "101", "111"],
    9: ["111", "101", "111", "001", "111"],
};
function text(img, s, x, y, scale, rgba = [255, 255, 255, 255]) {
    for (const [k, ch] of [...String(s)].entries()) {
        const g = DIGITS[ch];
        if (!g) continue;
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === "1") blit(img, filled(scale, scale, rgba), x + (k * 4 + c) * scale, y + r * scale);
    }
}
function scaled(src, s) {
    const o = blank(src.w * s, src.h * s);
    blit(o, src, 0, 0, s);
    return o;
}
// a 16x16 cell: checker background (to show transparency) + the image composited on it
function cell(img, S = 6) {
    const bg = blank(16 * S, 16 * S);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) blit(bg, filled(S, S, (x + y) % 2 ? [70, 70, 90, 255] : [110, 110, 130, 255]), x * S, y * S);
    if (!img) {
        // a red X = nothing found
        for (let i = 0; i < 16 * S; i++) {
            blit(bg, filled(2, 2, [220, 40, 40, 255]), i, i);
            blit(bg, filled(2, 2, [220, 40, 40, 255]), 16 * S - 1 - i, i);
        }
        return bg;
    }
    let src = img;
    if (img.w !== 16 || img.h !== 16) {
        // nearest resample to 16x16 for the reference
        src = blank(16, 16);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const s = (Math.floor((y * img.h) / 16) * img.w + Math.floor((x * img.w) / 16)) * 4;
            src.px.set(img.px.subarray(s, s + 4), (y * 16 + x) * 4);
        }
    }
    over(bg, scaled(src, S), 0, 0);
    return bg;
}
function itemIcon(product) {
    const p = bare(product);
    for (const n of [...(ITEM_ALIAS[p] ?? []), p]) {
        const img = n && readItem(v, n);
        if (img) return img;
    }
    const f = facesOf(v, p);
    return f ? readTerrain(v, f.north ?? f.up) : undefined;
}

const S = 6;
const CW = 16 * S; // 96
const LABEL = 30;
const GAP = 6;
const ROW_W = LABEL + 4 * (CW + 4) + GAP;
const COLS = 3;
const PER = 24;
const parts = Math.ceil(ids.length / PER);
for (let p = 0; p < parts; p++) {
    const list = ids.slice(p * PER, (p + 1) * PER);
    const rows = Math.ceil(list.length / COLS);
    const img = filled(COLS * ROW_W + GAP, rows * (CW + GAP) + GAP, [30, 30, 36, 255]);
    for (const [k, id] of list.entries()) {
        const i = p * PER + k;
        const t = byId.get(id);
        const x0 = GAP + (k % COLS) * ROW_W;
        const y0 = GAP + Math.floor(k / COLS) * (CW + GAP);
        text(img, i, x0, y0 + 4, 3, [255, 230, 90, 255]);
        const topFile = ROOT + `RP/textures/blocks/sg_gen/${id}_top.png`;
        const top = existsSync(topFile) ? decodePNG(readFileSync(topFile)) : undefined;
        const f = facesOf(v, bare(t.block));
        const up = f && readTerrain(v, f.up);
        const side = f && readTerrain(v, f.north);
        const icon = itemIcon(t.product);
        [top, up, side, icon].forEach((im, c) => blit(img, cell(im, S), x0 + LABEL + c * (CW + 4), y0));
    }
    writeFileSync(ROOT + `tools/review/sheet_5_${p + 1}.png`, encodePNG(img));
    console.log(`sheet_5_${p + 1}.png: ${list.length} gens (${p * PER}..${p * PER + list.length - 1})`);
}

// all tops at 1x and 2x (how they read small), 12 per row with the index under each
const N = 12;
const W2 = 32 + 16 + 12;
const small = filled(N * W2 + 8, Math.ceil(ids.length / N) * 48 + 8, [30, 30, 36, 255]);
for (const [i, id] of ids.entries()) {
    const topFile = ROOT + `RP/textures/blocks/sg_gen/${id}_top.png`;
    if (!existsSync(topFile)) continue;
    const top = decodePNG(readFileSync(topFile));
    const x = 8 + (i % N) * W2;
    const y = 8 + Math.floor(i / N) * 48;
    blit(small, top, x, y, 2);
    blit(small, top, x + 36, y, 1);
    text(small, i, x, y + 35, 2, [255, 230, 90, 255]);
}
writeFileSync(ROOT + "tools/review/sheet_5_small.png", encodePNG(small));
console.log("sheet_5_small.png");
