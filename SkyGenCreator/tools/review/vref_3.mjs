// Review helper (slice 3): vanilla terrain/item textures at 12x on a dark and on a slot-grey background.
//   node tools/review/vref_3.mjs terrain:web item:string ...   -> tools/review/vref_3.png
import { writeFileSync } from "node:fs";
import { encodePNG, filled, over, blank, blit } from "../img.mjs";
import { loadVanilla, readTerrain, readItem } from "../genblock_lib.mjs";

const root = new URL("../../", import.meta.url);
const vdir = new URL("../vanilla/merged/", root);
const v = loadVanilla(decodeURIComponent(vdir.pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const specs = process.argv.slice(2);
const Z = 12;
const W = 16 * Z + 12;
const img = filled(specs.length * W + 12, 2 * 16 * Z + 24, [40, 40, 48, 255]);
specs.forEach((s, i) => {
    const [kind, name] = s.split(":");
    const t = kind === "item" ? readItem(v, name) : readTerrain(v, name);
    if (!t) return console.log(`${s}: not found`);
    for (const [row, bg] of [[0, [20, 20, 24, 255]], [1, [139, 139, 139, 255]]]) {
        const cell = filled(t.w, t.h, bg);
        over(cell, t);
        blit(img, cell, 12 + i * W, 8 + row * (16 * Z + 8), Math.max(1, Math.floor((16 * Z) / t.w)));
    }
    console.log(`${i}: ${s} ${t.w}x${t.h}`);
});
writeFileSync(new URL("tools/review/vref_3.png", root), encodePNG(img));
