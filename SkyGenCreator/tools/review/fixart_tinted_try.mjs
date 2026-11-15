// tools/review/fixart_tinted_try.mjs - tinted glass candidates next to its look-alikes (read-only; writes
// fixart_tinted_try.png and prints the mean difference of each candidate to each look-alike).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { blit, decodePNG, encodePNG, filled } from "../img.mjs";
import { composeTop, readTerrain, resize, solid } from "../genblock_lib.mjs";
import { initArt } from "../make_genblocks.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const { v, machine } = initArt();
const tex = readTerrain(v, "tinted_glass");
const cands = [["solid:1", solid(tex)], ["#555555", solid(tex, "#555555")], ["#707070", solid(tex, "#707070")], ["#8b8b8b", solid(tex, "#8b8b8b")]].map(([n, img]) => [n, composeTop(machine, resize(img, 14), "block")]);
const others = ["black_stained_glass", "gray_stained_glass", "black_concrete", "gray_concrete", "coal_dropper", "obsidian", "smooth_basalt"].map((id) => [id, decodePNG(readFileSync(ROOT + `RP/textures/blocks/sg_gen/${id}_top.png`))]);
const diff = (a, b) => {
    let d = 0;
    for (let p = 0; p < 1024; p += 4) for (let k = 0; k < 3; k++) d += Math.abs(a.px[p + k] - b.px[p + k]);
    return d / 768;
};
for (const [n, c] of cands) console.log(n.padEnd(9), others.map(([id, o]) => `${id} ${diff(c, o).toFixed(1)}`).join("  "));
const S = 8;
const out = filled((cands.length + others.length) * (16 * S + 6) + 6, 16 * S + 12, [30, 30, 36, 255]);
[...cands, ...others].forEach(([, img], i) => blit(out, img, 6 + i * (16 * S + 6), 6, S));
writeFileSync(ROOT + "tools/review/fixart_tinted_try.png", encodePNG(out));
