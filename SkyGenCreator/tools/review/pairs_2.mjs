// Double slab vs its full block (and vs its single slab): pixel difference + a 4x pairs sheet.
// Usage: node tools/review/pairs_2.mjs  -> tools/review/pairs_2.png
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { decodePNG, encodePNG, blit, filled } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const dir = new URL("RP/textures/blocks/sg_gen/", root);
const top = (id) => (existsSync(new URL(`${id}_top.png`, dir)) ? decodePNG(readFileSync(new URL(`${id}_top.png`, dir))) : undefined);
const PAIRS = [
    ["spruce_double_slab", "spruce_planks", "spruce_slab"],
    ["birch_double_slab", "birch_planks", "birch_slab"],
    ["jungle_double_slab", "jungle_planks", "jungle_slab"],
    ["acacia_double_slab", "acacia_planks", "acacia_slab"],
    ["dark_oak_double_slab", "dark_oak_planks", "dark_oak_slab"],
    ["cobblestone_double_slab", "cobblestone", "cobblestone_slab"],
    ["sandstone_double_slab", "sandstone", "sandstone_slab"],
    ["red_sandstone_double_slab", "red_sandstone", "red_sandstone_slab"],
    ["brick_double_slab", "bricks", "brick_slab"],
    ["stone_brick_double_slab", "stone_bricks", "stone_brick_slab"],
    ["smooth_stone_double_slab", "smooth_stone", "smooth_stone_slab"],
    ["petrified_oak_double_slab", "oak_double_slab", "petrified_oak_slab"],
    ["petrified_oak_slab", "oak_slab", "oak_planks"],
];
const diff = (a, b) => {
    let d = 0, n = 0;
    for (let i = 0; i < a.px.length; i += 4) {
        const dd = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]);
        d += dd;
        if (dd > 30) n++;
    }
    return `${(d / (a.px.length / 4) / 3).toFixed(2)} (${n} px differ >30)`;
};
const img = filled(3 * 70 + 10, PAIRS.length * 70, [40, 44, 60, 255]);
PAIRS.forEach((p, r) => {
    const t = p.map(top);
    console.log(p.map((id, i) => `${id}${t[i] ? "" : "(none)"}`).join(" | "), "|", t[1] && t[0] ? "vs full " + diff(t[0], t[1]) : "", "|", t[2] && t[0] ? "vs 3rd " + diff(t[0], t[2]) : "");
    t.forEach((x, i) => x && blit(img, x, i * 70 + 4, r * 70 + 3, 4));
});
writeFileSync(new URL("tools/review/pairs_2.png", root), encodePNG(img));
