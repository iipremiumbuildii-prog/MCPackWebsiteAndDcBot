// tools/review/sheet_1.mjs - READ-ONLY contact sheets for a review slice: per gen, its top at 6x, then
// the vanilla up face, side face and item icon (4x) of what it represents, with the slice index drawn
// as a label. Writes tools/review/sheet_<n>_<part>.png (20 gens per part).
// Usage: node tools/review/sheet_1.mjs [sliceIndex]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { decodePNG, encodePNG } from "../img.mjs";
import { facesOf, loadVanilla, readItem, readTerrain } from "../genblock_lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sliceIdx = Number(process.argv[2] ?? 0);
const slice = JSON.parse(readFileSync(join(here, "slices.json"), "utf8"))[sliceIdx];
const V = loadVanilla(join(root, "..", "vanilla", "merged"));
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));

// item_texture keys that differ from the item id
const ITEM_ALIAS = {
    sugar_cane: "reeds",
    wheat_seeds: "seeds_wheat",
    beetroot_seeds: "seeds_beetroot",
    pumpkin_seeds: "seeds_pumpkin",
    melon_seeds: "seeds_melon",
    melon_seeds2: "seeds_melon",
    cocoa_beans: "dye_powder#3",
    fence_gate: "fence_gate",
};

const FONT = {
    0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001",
    5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111",
};
function text(img, str, x, y, s, rgba) {
    for (const ch of String(str)) {
        const g = FONT[ch];
        if (g) {
            for (let i = 0; i < 15; i++) {
                if (g[i] !== "1") continue;
                const gx = i % 3;
                const gy = Math.floor(i / 3);
                for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) put(img, x + gx * s + a, y + gy * s + b, rgba);
            }
        }
        x += 4 * s;
    }
}
function put(img, x, y, [r, g, b, a = 255]) {
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
    const d = (y * img.w + x) * 4;
    const k = a / 255;
    img.px[d] = Math.round(r * k + img.px[d] * (1 - k));
    img.px[d + 1] = Math.round(g * k + img.px[d + 1] * (1 - k));
    img.px[d + 2] = Math.round(b * k + img.px[d + 2] * (1 - k));
    img.px[d + 3] = 255;
}
// scaled, alpha-composited copy (a 16x16 of anything bigger is sampled down to 16 first)
function paste(dst, src, x, y, size) {
    if (!src) {
        for (let i = 0; i < size; i++) {
            put(dst, x + i, y + i, [255, 0, 0]);
            put(dst, x + size - 1 - i, y + i, [255, 0, 0]);
        }
        return;
    }
    for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
            const sx = Math.floor((dx * src.w) / size);
            const sy = Math.floor((dy * src.h) / size);
            const s = (sy * src.w + sx) * 4;
            put(dst, x + dx, y + dy, [src.px[s], src.px[s + 1], src.px[s + 2], src.px[s + 3]]);
        }
    }
}
function fill(img, x, y, w, h, rgba) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(img, x + i, y + j, rgba);
}
function checker(img, x, y, w, h) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(img, x + i, y + j, ((i >> 3) + (j >> 3)) & 1 ? [120, 120, 130] : [95, 95, 105]);
}

const COLS = 4;
const PER = 20;
const CELL_W = 18 + 96 + 6 + 64 * 3 + 6 * 2 + 10;
const CELL_H = 96 + 14;
for (let part = 0; part * PER < slice.length; part++) {
    const ids = slice.slice(part * PER, (part + 1) * PER);
    const rows = Math.ceil(ids.length / COLS);
    const img = { w: COLS * CELL_W + 8, h: rows * CELL_H + 8, px: new Uint8Array((COLS * CELL_W + 8) * (rows * CELL_H + 8) * 4) };
    fill(img, 0, 0, img.w, img.h, [40, 40, 48]);
    ids.forEach((id, k) => {
        const i = part * PER + k;
        const t = byId.get(id);
        const cx = 4 + (k % COLS) * CELL_W;
        const cy = 4 + Math.floor(k / COLS) * CELL_H;
        text(img, i, cx, cy + 2, 2, [255, 255, 120]);
        const f = join(root, "RP/textures/blocks/sg_gen", `${id}_top.png`);
        const top = existsSync(f) ? decodePNG(readFileSync(f)) : undefined;
        let x = cx + 18;
        paste(img, top, x, cy, 96);
        x += 96 + 6;
        const faces = facesOf(V, t.block);
        const refs = [];
        refs.push(faces ? readTerrain(V, faces.up) : undefined);
        refs.push(faces ? readTerrain(V, faces.north) : undefined);
        const item = String(GEN_DROPS[id]?.item ?? t.product).replace(/^minecraft:/, "");
        refs.push(readItem(V, ITEM_ALIAS[item] ?? item));
        for (const r of refs) {
            checker(img, x, cy, 64, 64);
            paste(img, r, x, cy, 64);
            x += 64 + 6;
        }
    });
    const file = join(here, `sheet_${sliceIdx + 1}_${String.fromCharCode(97 + part)}.png`);
    writeFileSync(file, encodePNG(img));
    console.log(file, img.w, img.h);
}
