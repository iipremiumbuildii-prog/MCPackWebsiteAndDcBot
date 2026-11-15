// tools/review/fixart_sheet.mjs - contact sheets of gen tops (read-only on the pack).
//   node tools/review/fixart_sheet.mjs <tops dir> <out prefix> [--ids a,b,c] [--cols 9] [--scale 6] [--per 72]
//   [--full <file>] [--compare <other tops dir>]
// Writes <out prefix>_p1.png ... (one page per `per` gens, in roster order unless --ids), each tile labelled with
// the gen id. --compare puts the other dir's top to the left of each tile (before | after). --full also writes
// every listed gen onto one sheet.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { blit, decodePNG, encodePNG, filled, setPixel } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : dflt;
};
const dir = args[0];
const prefix = args[1];
const ids = opt("ids") ? opt("ids").split(",") : DEFAULT_GEN_TYPES.map((t) => t.id);
const COLS = Number(opt("cols", 9));
const S = Number(opt("scale", 6));
const PER = Number(opt("per", 72));
const cmp = opt("compare");
const full = opt("full");

const GLYPHS = {
    a: "010101111101101", b: "110101110101110", c: "011100100100011", d: "110101101101110", e: "111100110100111",
    f: "111100110100100", g: "011100101101011", h: "101101111101101", i: "111010010010111", j: "001001001101010",
    k: "101101110101101", l: "100100100100111", m: "101111111101101", n: "110101101101101", o: "010101101101010",
    p: "110101110100100", q: "010101101110011", r: "110101110101101", s: "011100010001110", t: "111010010010010",
    u: "101101101101111", v: "101101101101010", w: "101101111111101", x: "101101010101101", y: "101101010010010",
    z: "111001010100111", 0: "111101101101111", 1: "010110010010111", 2: "110001010100111", 3: "110001010001110",
    4: "101101111001001", 5: "111100110001110", 6: "011100111101111", 7: "111001010010010", 8: "111101111101111",
    9: "111101111001110", _: "000000000000111", "-": "000000111000000",
};
function text(img, str, x, y, col, k = 2) {
    for (const ch of str.toLowerCase()) {
        const g = GLYPHS[ch];
        if (g) for (let i = 0; i < 15; i++) if (g[i] === "1") for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) setPixel(img, x + (i % 3) * k + a, y + Math.floor(i / 3) * k + b, col);
        x += 4 * k;
    }
}
const load = (d, id) => {
    const f = `${d}/${id}_top.png`;
    return existsSync(f) ? decodePNG(readFileSync(f)) : undefined;
};
const T = 16 * S;
const tileW = cmp ? 2 * T + 6 : T;
const CW = Math.max(tileW + 12, 20 * 8 + 8);
const CH = T + 30;
function sheet(list, cols) {
    const rows = Math.ceil(list.length / cols);
    const img = filled(CW * cols, CH * rows, [40, 40, 46, 255]);
    list.forEach((id, n) => {
        const x0 = (n % cols) * CW + 4;
        const y0 = Math.floor(n / cols) * CH + 4;
        if (cmp) {
            const b = load(cmp, id);
            if (b) blit(img, b, x0, y0, S);
        }
        const a = load(dir, id);
        if (a) blit(img, a, x0 + (cmp ? T + 6 : 0), y0, S);
        text(img, id.slice(0, 20), x0, y0 + T + 3, [235, 235, 235, 255]);
        if (id.length > 20) text(img, id.slice(20, 40), x0, y0 + T + 14, [235, 235, 235, 255]);
    });
    return img;
}
let p = 0;
for (; p * PER < ids.length; p++) writeFileSync(`${prefix}_p${p + 1}.png`, encodePNG(sheet(ids.slice(p * PER, p * PER + PER), COLS)));
if (full) writeFileSync(full, encodePNG(sheet(ids, Number(opt("fullcols", 18)))));
console.log(`${ids.length} tops -> ${p} page(s) ${prefix}_p*.png${full ? ` and ${full}` : ""}`);
