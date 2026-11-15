// tools/review/fixart_glass_try.mjs - prototypes for the glass family tops (read-only; writes fixart_glass_try.png).
// Rows: glasses; columns: current | A dark window | C slot bevel + dark inner | D slot + glass on panel, light cross
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blit, copyImage, decodePNG, encodePNG, filled, over, pixel, setPixel } from "../img.mjs";
import { loadVanilla, readTerrain } from "../genblock_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const v = loadVanilla(ROOT.replace(/skygen[\\/]?$/, "") + "vanilla/merged");
const machine = decodePNG(readFileSync(ROOT + "RP/textures/blocks/sg_gen/machine.png"));
const cur = (id) => decodePNG(readFileSync(ROOT + `tools/review/before_tops/${id}_top.png`));
const RING = [0x38, 0x32, 0x32, 255];
const SLOT = [0x8b, 0x8b, 0x8b, 255];
const OUTLINE = [0x1c, 0x19, 0x19, 255];
function frame(img) {
    for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) setPixel(img, x, y, pixel(machine, x, y));
    return img;
}
function resize(img, n) {
    const o = { w: n, h: n, px: new Uint8Array(n * n * 4) };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o.px.set(pixel(img, Math.floor(((x + 0.5) * img.w) / n), Math.floor(((y + 0.5) * img.h) / n)), (y * n + x) * 4);
    return o;
}
const boost = (img, f = 1.7) => {
    const g = copyImage(img);
    for (let i = 3; i < g.px.length; i += 4) if (g.px[i] > 0 && g.px[i] < 255) g.px[i] = Math.min(255, Math.round(g.px[i] * f));
    return g;
};
function shade(img, x, y, f) {
    const c = pixel(img, x, y);
    setPixel(img, x, y, [c[0] * f, c[1] * f, c[2] * f].map((q) => Math.max(0, Math.min(255, Math.round(q)))).concat(255));
}
const lumOf = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
// the glass's edge colour: mean of its outer ring (the frame), opaque
function edgeColour(img) {
    const s = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) {
        const c = pixel(img, x, y);
        for (let k = 0; k < 3; k++) s[k] += c[k];
        n++;
    }
    return s.map((q) => Math.round(q / n)).concat(255);
}
function cross(o, col, lo = 2, hi = 13) {
    for (let i = lo; i <= hi; i++) {
        setPixel(o, i, 7, col);
        setPixel(o, i, 8, col);
        setPixel(o, 7, i, col);
        setPixel(o, 8, i, col);
    }
}
// A: the machine window (1..14) with the glass (scaled to 14, frame kept) over the dark panel
function optA(img, pane) {
    const o = filled(16, 16, RING);
    over(o, boost(resize(img, 14)), 1, 1);
    for (let i = 1; i < 15; i++) {
        shade(o, i, 1, 0.8);
        if (i > 1) shade(o, 1, i, 0.8);
    }
    if (pane) cross(o, edgeColour(img), 1, 14);
    return frame(o);
}
// C: slot plate bevel ring, inner 2..13 dark panel under the glass (12x12, frame kept)
function slot() {
    const o = filled(16, 16, SLOT);
    for (let i = 1; i < 15; i++) {
        setPixel(o, i, 1, [0x37, 0x37, 0x37, 255]);
        setPixel(o, 1, i, [0x37, 0x37, 0x37, 255]);
        setPixel(o, i, 14, [255, 255, 255, 255]);
        setPixel(o, 14, i, [255, 255, 255, 255]);
    }
    return frame(o);
}
function optC(img, pane) {
    const o = slot();
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) setPixel(o, x, y, RING);
    over(o, boost(resize(img, 12)), 2, 2);
    if (pane) cross(o, edgeColour(img));
    return o;
}
// D: slot plate, glass 12x12 over the slot grey, but a grey glass (close to the slot) gets the dark panel;
// outline ring around the glass square
function optD(img, pane) {
    const o = slot();
    const g = boost(resize(img, 12));
    let s = 0;
    for (let i = 0; i < g.px.length; i += 4) s += lumOf(g.px.subarray(i, i + 3));
    const close = Math.abs(s / 144 - lumOf(SLOT)) < 0.15;
    if (close) for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) setPixel(o, x, y, RING);
    over(o, g, 2, 2);
    if (pane) cross(o, OUTLINE);
    return o;
}
const rows = [
    ["glass", "glass"], ["glass_pane", "glass", 1], ["white_stained_glass", "stained_glass#0"], ["white_stained_glass_pane", "stained_glass#0", 1],
    ["light_gray_stained_glass", "stained_glass#8"], ["light_gray_stained_glass_pane", "stained_glass#8", 1], ["gray_stained_glass", "stained_glass#7"],
    ["black_stained_glass", "stained_glass#15"], ["black_stained_glass_pane", "stained_glass#15", 1], ["red_stained_glass", "stained_glass#14"],
    ["light_blue_stained_glass", "stained_glass#3"], ["ice", "ice"], ["frosted_ice", "frosted_ice#3"], ["tinted_glass", "tinted_glass"],
];
const S = 6;
const C = 16 * S + 6;
const out = filled(5 * C + 6, rows.length * C + 6, [30, 30, 36, 255]);
rows.forEach(([id, spec, pane], r) => {
    const img = readTerrain(v, spec);
    [cur(id), optA(img, pane), optC(img, pane), optD(img, pane), cur(r % 2 ? "air" : "light_gray_concrete")].forEach((t, c) => blit(out, t, 6 + c * C, 6 + r * C, S));
});
writeFileSync(ROOT + "tools/review/fixart_glass_try.png", encodePNG(out));
