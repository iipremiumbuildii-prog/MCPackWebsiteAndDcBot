// Review slice 4 contact sheet: per gen [our top x6] [vanilla block up face x3 / vanilla item icon x3], numbered 1..N
// (numbers = order in slices.json[3]). Writes tools/review/sheet_4.png and parts sheet_4_p<k>.png (25 gens each).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { decodePNG, encodePNG, blank, blit, filled, over } from "../img.mjs";
import { loadVanilla, facesOf, readTerrain, readItem } from "../genblock_lib.mjs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 3);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const VAN = new URL("../vanilla/merged/", root);
const v = loadVanilla(decodeURIComponent(VAN.pathname).replace(/^\/([A-Za-z]:)/, "$1"));

// 3x5 digits
const FONT = {
    0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001",
    5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111",
};
function text(img, s, x, y, scale = 2, rgba = [255, 255, 0, 255]) {
    for (const ch of String(s)) {
        const g = FONT[ch];
        if (g) for (let i = 0; i < 15; i++) if (g[i] === "1") for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) {
            const px = x + (i % 3) * scale + a, py = y + Math.floor(i / 3) * scale + b;
            if (px < img.w && py < img.h) img.px.set(rgba, (py * img.w + px) * 4);
        }
        x += 4 * scale;
    }
}
function to16(img) {
    if (!img) return undefined;
    if (img.w === 16 && img.h === 16) return img;
    // nearest-neighbour to 16x16 (keeps the first square frame)
    const s = Math.min(img.w, img.h);
    const out = blank(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const sx = Math.floor((x * s) / 16), sy = Math.floor((y * s) / 16);
        out.px.set(img.px.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * 16 + x) * 4);
    }
    return out;
}
const checker = (w, h) => {
    const img = blank(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.px.set(((x >> 3) + (y >> 3)) & 1 ? [90, 90, 90, 255] : [60, 60, 60, 255], (y * w + x) * 4);
    return img;
};
function vanillaRefs(t) {
    const blk = String(t.block).replace(/^minecraft:/, "");
    const prod = String(t.product ?? t.block).replace(/^minecraft:/, "");
    const f = facesOf(v, blk);
    let face;
    try { face = f && readTerrain(v, f.up); } catch {}
    let item;
    for (const n of [prod, blk]) {
        try { item = readItem(v, n); } catch {}
        if (item) break;
    }
    return { face: to16(face), item: to16(item) };
}

const CW = 96 + 4 + 48 + 10, CH = 96 + 16;
function sheet(list, offset, cols) {
    const rows = Math.ceil(list.length / cols);
    const img = filled(cols * CW + 8, rows * CH + 8, [30, 30, 38, 255]);
    list.forEach((id, i) => {
        const t = byId.get(id);
        const x = 8 + (i % cols) * CW, y = 8 + Math.floor(i / cols) * CH;
        text(img, offset + i + 1, x, y, 2);
        const topFile = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
        const cellY = y + 12;
        over(img, checker(96, 96), x, cellY);
        if (existsSync(topFile)) blit(img, decodePNG(readFileSync(topFile)), x, cellY, 6);
        else text(img, "0000", x + 10, cellY + 40, 4, [255, 0, 0, 255]);
        const { face, item } = vanillaRefs(t);
        over(img, checker(48, 48), x + 100, cellY);
        over(img, checker(48, 48), x + 100, cellY + 48);
        if (face) blit(img, face, x + 100, cellY, 3);
        if (item) blit(img, item, x + 100, cellY + 48, 3);
    });
    return img;
}
const full = sheet(ids, 0, 7);
writeFileSync(new URL(`tools/review/sheet_${SLICE + 1}.png`, root), encodePNG(full));
for (let k = 0; k * 25 < ids.length; k++) {
    writeFileSync(new URL(`tools/review/sheet_${SLICE + 1}_p${k + 1}.png`, root), encodePNG(sheet(ids.slice(k * 25, k * 25 + 25), k * 25, 5)));
}
console.log(`sheet: ${ids.length} gens`);
