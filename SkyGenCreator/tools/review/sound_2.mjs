// Compares each gen block's RP/blocks.json sound with the vanilla block's own blocks.json sound.
// Usage: node tools/review/sound_2.mjs [slice]
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 1);
const VAN = "C:/Users/Jordan/AppData/Local/Temp/claude/C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang/ef4fe26d-9b3e-4894-93d5-a952e35e34b6/scratchpad/vanilla/merged/blocks.json";
const strip = (s) => s.replace(/^\uFEFF/, "");
const van = JSON.parse(strip(readFileSync(VAN, "utf8")));
const rp = JSON.parse(strip(readFileSync(new URL("RP/blocks.json", root), "utf8")));
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const types = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const KEY = { grass_block: "grass" };
let n = 0;
for (const id of ids) {
    const b = types.get(id).block.replace(/^minecraft:/, "");
    const v = van[b] ?? van[KEY[b]];
    const mine = rp[`sg:genblock_${id}`]?.sound;
    if (!v) console.log(`${id}: vanilla ${b} has no blocks.json entry (ours ${mine})`);
    else if ((v.sound ?? undefined) !== mine) {
        n++;
        console.log(`${id}: ours ${mine} vs vanilla ${b} ${v.sound}`);
    }
}
console.log(`${n} sound mismatches`);
