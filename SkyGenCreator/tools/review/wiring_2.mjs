// Wiring check for a slice: block JSON identifier + material textures, terrain_texture.json entries
// pointing at existing PNGs, lang entry, the gen item/registry references. Usage: node tools/review/wiring_2.mjs [slice]
import { readFileSync, existsSync, readdirSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 1);
const R = (p) => readFileSync(new URL(p, root), "utf8");
const strip = (s) => s.replace(/^﻿/, "").replace(/\/\/[^\n]*/g, "");
const terrain = JSON.parse(strip(R("RP/textures/terrain_texture.json"))).texture_data;
const ids = JSON.parse(R("tools/review/slices.json"))[SLICE];
const lang = R("RP/texts/en_US.lang");
// RP blocks.json may also carry entries for the custom blocks
let rpBlocks = {};
if (existsSync(new URL("RP/blocks.json", root))) rpBlocks = JSON.parse(strip(R("RP/blocks.json")));
const out = [];
for (const id of ids) {
    const p = [];
    const f = `BP/blocks/genblocks/${id}.json`;
    if (!existsSync(new URL(f, root))) {
        out.push(`${id}: NO BLOCK JSON`);
        continue;
    }
    const b = JSON.parse(R(f))["minecraft:block"];
    if (b.description.identifier !== `sg:genblock_${id}`) p.push(`identifier ${b.description.identifier}`);
    const mi = b.components["minecraft:material_instances"] ?? {};
    for (const [face, m] of Object.entries(mi)) {
        const e = terrain[m.texture];
        if (!e) p.push(`${face}: texture key ${m.texture} missing in terrain_texture.json`);
        else {
            const path = typeof e.textures === "string" ? e.textures : e.textures?.path ?? e.textures?.[0];
            if (!existsSync(new URL(`RP/${path}.png`, root))) p.push(`${face}: ${path}.png missing`);
        }
    }
    if (mi.up?.texture !== `sg_gen_${id}_top`) p.push(`up texture ${mi.up?.texture}`);
    if (!lang.includes(`tile.sg:genblock_${id}.name=`)) p.push("no lang name");
    const rb = rpBlocks[`sg:genblock_${id}`];
    if (rb) p.push(`RP blocks.json entry: ${JSON.stringify(rb)}`);
    const ver = b.description && JSON.parse(R(f)).format_version;
    if (p.length) out.push(`${id}: ${p.join("; ")}`);
}
console.log(out.join("\n") || `all ${ids.length} wired (identifier, textures, lang)`);
