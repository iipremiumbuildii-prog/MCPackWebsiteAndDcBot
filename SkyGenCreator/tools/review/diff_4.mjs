// Review slice 4: how different two gen tops are (pixels that differ, mean colour distance). Read-only.
// node tools/review/diff_4.mjs a,b c,d ...
import { readFileSync } from "node:fs";
import { decodePNG } from "../img.mjs";

const root = new URL("../../", import.meta.url);
const top = (id) => decodePNG(readFileSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)));
for (const pair of process.argv.slice(2)) {
    const [a, b] = pair.split(",").map(top);
    let n = 0, dist = 0;
    for (let i = 0; i < a.px.length; i += 4) {
        const d = Math.hypot(a.px[i] - b.px[i], a.px[i + 1] - b.px[i + 1], a.px[i + 2] - b.px[i + 2]);
        if (d > 12) n++;
        dist += d;
    }
    console.log(`${pair}: ${n}/256 px differ, mean dist ${(dist / 256).toFixed(1)}`);
}
