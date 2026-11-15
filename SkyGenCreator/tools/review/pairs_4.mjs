// Review slice 4: look-alike check. Each row = gen tops side by side at x8 (ids from argv groups "a,b,c").
// node tools/review/pairs_4.mjs out.png "chest,trapped_chest" "ice,frosted_ice,packed_ice" ...
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { decodePNG, encodePNG, blit, filled } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const [outName, ...groups] = process.argv.slice(2);
const rows = groups.map((g) => g.split(","));
const cols = Math.max(...rows.map((r) => r.length));
const S = 8, C = 16 * S + 8;
const img = filled(cols * C + 8, rows.length * C + 8, [30, 30, 38, 255]);
rows.forEach((r, y) => r.forEach((id, x) => {
    const f = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
    if (existsSync(f)) blit(img, decodePNG(readFileSync(f)), 8 + x * C, 8 + y * C, S);
    else console.log(`missing ${id}`);
}));
writeFileSync(new URL(`tools/review/${outName}`, root), encodePNG(img));
console.log(rows.map((r, i) => `row ${i + 1}: ${r.join(" | ")}`).join("\n"));
