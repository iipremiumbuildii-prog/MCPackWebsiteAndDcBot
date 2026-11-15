// Review slice 4: preview of the proposed art fixes (read-only; writes tools/review/proposal_4.png).
// Rows: [current top | proposed top | the gen it was confused with].
import { readFileSync, writeFileSync } from "node:fs";
import { decodePNG, encodePNG, blit, filled } from "../img.mjs";
import { loadVanilla, readTerrain, composeTop } from "../genblock_lib.mjs";

const root = new URL("../../", import.meta.url);
const v = loadVanilla(decodeURIComponent(new URL("../vanilla/merged/", root).pathname).replace(/^\/([A-Za-z]:)/, "$1"));
const top = (id) => decodePNG(readFileSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)));
const machine = decodePNG(readFileSync(new URL("RP/textures/blocks/sg_gen/machine.png", root)));
const wool = (c) => readTerrain(v, "wool#" + c);
const rows = [
    ["light_gray_stained_glass", composeTop(machine, readTerrain(v, "stained_glass#8") ?? readTerrain(v, "stained_glass"), "block"), "glass"],
    ["frosted_ice", composeTop(machine, readTerrain(v, "frosted_ice#3"), "glass"), "ice"],
];
const S = 8, C = 16 * S + 8;
const out = filled(3 * C + 8, rows.length * C + 8, [30, 30, 38, 255]);
rows.forEach(([id, prop, other], r) => {
    blit(out, top(id), 8, 8 + r * C, S);
    blit(out, prop, 8 + C, 8 + r * C, S);
    blit(out, top(other), 8 + 2 * C, 8 + r * C, S);
});
writeFileSync(new URL("tools/review/proposal_4.png", root), encodePNG(out));
console.log(JSON.stringify(v.terrain.stained_glass?.textures?.slice?.(0, 16)));
