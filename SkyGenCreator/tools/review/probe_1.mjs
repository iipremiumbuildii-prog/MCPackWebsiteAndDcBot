// tools/review/probe_1.mjs - READ-ONLY: prints the distinct colours (with counts) of a vanilla terrain
// texture and of a gen top. Usage: node tools/review/probe_1.mjs <terrainShortName> <genId>
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG } from "../img.mjs";
import { loadVanilla, readTerrain } from "../genblock_lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const [tex, gen] = process.argv.slice(2);
const V = loadVanilla(join(root, "..", "vanilla", "merged"));
const hist = (img, label) => {
    const m = new Map();
    for (let i = 0; i < img.px.length; i += 4) {
        const k = [...img.px.subarray(i, i + 4)].map((c) => c.toString(16).padStart(2, "0")).join("");
        m.set(k, (m.get(k) ?? 0) + 1);
    }
    console.log(label, img.w + "x" + img.h, [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `#${k}:${n}`).join(" "));
    const row = (y) => Array.from({ length: img.w }, (_, x) => img.px[(y * img.w + x) * 4 + 3] > 0 ? "#" : ".").join("");
    for (let y = 0; y < img.h; y++) console.log("  " + row(y));
};
if (tex) hist(readTerrain(V, tex), `vanilla ${tex}`);
if (gen) hist(decodePNG(readFileSync(join(root, "RP/textures/blocks/sg_gen", `${gen}_top.png`))), `top ${gen}`);
