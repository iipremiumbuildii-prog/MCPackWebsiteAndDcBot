// tools/review/drift_5.mjs - READ-ONLY: would re-running tools/make_genblocks.mjs NOW change a gen block?
// Re-draws every gen's top in memory (make_genblocks.mjs topOf, nothing written) and recomputes the block's light,
// tool tags and hardness from the CURRENT defaults, then compares them with the files on disk. All 486 gens.
//   node tools/review/drift_5.mjs
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { toolFor } from "../../BP/scripts/gens/tools.js";
import { decodePNG } from "../img.mjs";
import { initArt, topOf } from "../make_genblocks.mjs";
import { LIGHT } from "../genblock_rules.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const slice = new Set(JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[4]);
const art = JSON.parse(readFileSync(ROOT + "tools/genblocks_art.json", "utf8"));
initArt();
const TIER_TAG = { 2: "minecraft:stone_tier_destructible", 3: "minecraft:iron_tier_destructible", 4: "minecraft:diamond_tier_destructible" };
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");
let n = 0;
for (const t of DEFAULT_GEN_TYPES) {
    const diffs = [];
    const f = ROOT + `RP/textures/blocks/sg_gen/${t.id}_top.png`;
    if (!existsSync(f)) diffs.push("no top on disk");
    else {
        let now;
        try {
            now = topOf(t);
        } catch (e) {
            diffs.push(`topOf throws: ${e.message}`);
        }
        if (now) {
            const disk = decodePNG(readFileSync(f));
            let px = 0;
            for (let i = 0; i < disk.px.length; i++) if (disk.px[i] !== now.top.px[i]) px++;
            if (px) diffs.push(`top differs (${Math.ceil(px / 4)} px): disk "${art[t.id]?.source}" vs now "${now.art.source}"`);
        }
    }
    if (art[t.id] && (art[t.id].block !== t.block || art[t.id].product !== t.product)) diffs.push(`art report made from ${art[t.id].block} -> ${art[t.id].product}, defaults now ${t.block} -> ${t.product}`);
    const bf = ROOT + `BP/blocks/genblocks/${t.id}.json`;
    if (existsSync(bf)) {
        const c = JSON.parse(readFileSync(bf, "utf8"))["minecraft:block"].components;
        const light = c["minecraft:light_emission"] ?? 0;
        const want = LIGHT[bare(t.block)] ?? 0;
        if (light !== want) diffs.push(`light on disk ${light}, regenerated ${want}`);
        const tags = Object.keys(c).filter((k) => k.startsWith("tag:")).map((k) => k.slice(4)).sort();
        const need = toolFor(t.block);
        const wantTags = need ? [`minecraft:is_${need.kind}_item_destructible`, ...(TIER_TAG[need.tier] ? [TIER_TAG[need.tier]] : [])].sort() : [];
        if (tags.join() !== wantTags.join()) diffs.push(`tags on disk ${tags.join()} vs regenerated ${wantTags.join()}`);
        const secs = c["minecraft:destructible_by_mining"]?.seconds_to_destroy;
        if (secs !== t.hardness) diffs.push(`seconds_to_destroy ${secs} vs hardness ${t.hardness}`);
    } else diffs.push("no block json");
    if (diffs.length) {
        n++;
        console.log(`${slice.has(t.id) ? "[slice5] " : ""}${t.id}: ${diffs.join(" ; ")}`);
    }
}
console.log(`${n} of ${DEFAULT_GEN_TYPES.length} gens would change on a make_genblocks re-run (or differ from their data)`);
