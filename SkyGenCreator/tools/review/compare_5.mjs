// tools/review/compare_5.mjs - READ-ONLY: renders gen tops (by gen id) and vanilla textures (vt:<path under merged/>)
// side by side at 8x, one row per "|"-separated group, into tools/review/compare_5_<name>.png.
//   node tools/review/compare_5.mjs <name> "id id vt:textures/blocks/x | id id"
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG, filled, over, firstFrame, decodeImage } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRATCH = ROOT.replace(/skygen[\\/]?$/, "");
const [name, spec] = process.argv.slice(2);
const rows = spec.split("|").map((r) => r.trim().split(/\s+/).filter(Boolean));
const S = 8;
const C = 16 * S;
const cols = Math.max(...rows.map((r) => r.length));
const img = filled(cols * (C + 8) + 8, rows.length * (C + 8) + 8, [30, 30, 36, 255]);
function load(tok) {
    if (tok.startsWith("vt:")) {
        const base = SCRATCH + "vanilla/merged/" + tok.slice(3);
        for (const f of [base, base + ".png", base + ".tga", SCRATCH + "vanilla/rp/" + tok.slice(3) + ".png"]) if (existsSync(f) && /\.(png|tga)$/.test(f)) return firstFrame(decodeImage(readFileSync(f), f));
        return undefined;
    }
    const f = ROOT + `RP/textures/blocks/sg_gen/${tok}_top.png`;
    return existsSync(f) ? decodePNG(readFileSync(f)) : undefined;
}
for (const [r, row] of rows.entries()) {
    for (const [c, tok] of row.entries()) {
        const x = 8 + c * (C + 8);
        const y = 8 + r * (C + 8);
        const bg = blank(C, C);
        for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) blit(bg, filled(S, S, (xx + yy) % 2 ? [70, 70, 90, 255] : [110, 110, 130, 255]), xx * S, yy * S);
        const im = load(tok);
        if (im) {
            const k = Math.max(1, Math.floor(C / Math.max(im.w, im.h)));
            const sc = blank(im.w * k, im.h * k);
            blit(sc, im, 0, 0, k);
            over(bg, sc, 0, 0);
        } else console.log(`missing ${tok}`);
        blit(img, bg, x, y);
    }
}
writeFileSync(ROOT + `tools/review/compare_5_${name}.png`, encodePNG(img));
console.log(`compare_5_${name}.png ${rows.map((r) => r.join(" ")).join(" | ")}`);
