// Review slice 4: gen block sound (RP/blocks.json) vs the vanilla block's sound (merged blocks.json). Read-only.
import { readFileSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 3);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const ours = JSON.parse(readFileSync(new URL("RP/blocks.json", root), "utf8"));
const van = JSON.parse(readFileSync(new URL("../vanilla/merged/blocks.json", root), "utf8"));
for (const id of ids) {
    const b = byId.get(id).block.replace(/^minecraft:/, "");
    const o = ours[`sg:genblock_${id}`]?.sound;
    const v = van[b]?.sound;
    if (o !== v) console.log(`${id}: ours=${o} vanilla(${b})=${v}`);
}
