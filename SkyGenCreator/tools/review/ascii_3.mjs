// Review helper (slice 3): ASCII dump of a gen top next to a vanilla terrain texture (luminance / alpha).
//   node tools/review/ascii_3.mjs <genId> <terrainName>
import { readFileSync } from "node:fs";
import { decodePNG, pixel } from "../img.mjs";
import { loadVanilla, readTerrain } from "../genblock_lib.mjs";

const root = new URL("../../", import.meta.url);
const vdir = new URL("../vanilla/merged/", root);
const v = loadVanilla(decodeURIComponent(vdir.pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const [id, tname] = process.argv.slice(2);
const top = decodePNG(readFileSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)));
const van = readTerrain(v, tname);
const ch = (l) => " .:-=+*#%@"[Math.min(9, Math.floor(l / 25.6))];
for (let y = 0; y < 16; y++) {
    let a = "";
    let b = "";
    for (let x = 0; x < 16; x++) {
        const p = pixel(top, x, y);
        a += ch(0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]);
        const q = pixel(van, x, y);
        b += q[3] < 100 ? " " : ch(0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2]);
    }
    console.log(`${a} | ${b}`);
}
