// tools/review/extra_1.mjs - READ-ONLY: GEN_BLOCKS mapping, RP/blocks.json sound vs the vanilla block's
// sound, map colour, for a slice. Usage: node tools/review/extra_1.mjs [sliceIndex]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_BLOCKS } from "../../BP/scripts/gens/genblocks.js";
import { blockEntry, loadVanilla } from "../genblock_lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sliceIdx = Number(process.argv[2] ?? 0);
const slice = JSON.parse(readFileSync(join(here, "slices.json"), "utf8"))[sliceIdx];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const rpBlocks = JSON.parse(readFileSync(join(root, "RP/blocks.json"), "utf8"));
const V = loadVanilla(join(root, "..", "vanilla", "merged"));
for (const id of slice) {
    const t = byId.get(id);
    const gb = GEN_BLOCKS[id];
    const snd = rpBlocks[`sg:genblock_${id}`]?.sound;
    const vs = blockEntry(V, t.block)?.sound;
    const flags = [];
    if (gb !== `sg:genblock_${id}`) flags.push(`GEN_BLOCKS=${gb}`);
    if (snd !== vs) flags.push(`SOUND ${snd} vs vanilla ${vs}`);
    console.log(`${id.padEnd(22)} sound=${snd} ${flags.join(" ")}`);
}
