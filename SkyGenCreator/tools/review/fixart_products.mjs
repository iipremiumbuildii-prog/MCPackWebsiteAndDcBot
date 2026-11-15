// tools/review/fixart_products.mjs - gens whose product differs from their block, with how the top is drawn now
// (tools/genblocks_art.json), read-only.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const art = JSON.parse(readFileSync(ROOT + "tools/genblocks_art.json", "utf8"));
const bare = (id) => String(id).replace(/^minecraft:/, "");
for (const t of DEFAULT_GEN_TYPES) {
    if (bare(t.block) === bare(t.product)) continue;
    if (/_double_slab$|^double_/.test(bare(t.block))) continue;
    console.log(`${t.id.padEnd(28)} block ${bare(t.block).padEnd(26)} product ${bare(t.product).padEnd(22)} top ${art[t.id]?.source}`);
}
