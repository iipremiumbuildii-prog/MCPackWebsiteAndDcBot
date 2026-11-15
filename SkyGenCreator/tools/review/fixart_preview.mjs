// tools/review/fixart_preview.mjs - draws every gen top with the CURRENT rules into tools/review/preview_tops/
// (nothing in BP/RP is touched), then lists the tops that differ from tools/review/before_tops/.
//   node tools/review/fixart_preview.mjs
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { decodePNG, encodePNG } from "../img.mjs";
import { initArt, topOf } from "../make_genblocks.mjs";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const out = DIR + "preview_tops/";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
initArt();
const changed = [];
for (const t of DEFAULT_GEN_TYPES) {
    const { top } = topOf(t);
    writeFileSync(`${out}${t.id}_top.png`, encodePNG(top));
    const before = DIR + `before_tops/${t.id}_top.png`;
    if (!existsSync(before) || Buffer.compare(Buffer.from(decodePNG(readFileSync(before)).px), Buffer.from(top.px)) !== 0) changed.push(t.id);
}
writeFileSync(DIR + "preview_changed.txt", changed.join(",") + "\n");
console.log(`${DEFAULT_GEN_TYPES.length} tops drawn, ${changed.length} differ from before_tops (list in preview_changed.txt)`);
