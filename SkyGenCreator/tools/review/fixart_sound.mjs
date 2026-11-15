// tools/review/fixart_sound.mjs - sound audit (read-only): every gen's block, its vanilla blocks.json entry
// (direct key or not), the vanilla sound, and the sound RP/blocks.json gives the gen block now.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { loadVanilla } from "../genblock_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRATCH = ROOT.replace(/skygen[\\/]?$/, "");
const v = loadVanilla(SCRATCH + "vanilla/merged");
const ours = JSON.parse(readFileSync(ROOT + "RP/blocks.json", "utf8"));
const bare = (id) => String(id).replace(/^minecraft:/, "");
const keys = Object.keys(v.blocks);
const norm = (s) => s.toLowerCase().replace(/_/g, "");
const byNorm = new Map(keys.map((k) => [norm(k), k]));
const rows = { noEntry: [], noSound: [], ok: [] };
for (const t of DEFAULT_GEN_TYPES) {
    const b = bare(t.block);
    const e = v.blocks[b];
    const mine = ours[`sg:genblock_${t.id}`]?.sound;
    if (!e) {
        const alt = byNorm.get(norm(b));
        rows.noEntry.push(`${t.id} (${b}) ours=${mine}${alt ? ` altkey=${alt} sound=${v.blocks[alt].sound}` : ""}`);
    } else if (!e.sound) rows.noSound.push(`${t.id} (${b}) ours=${mine}`);
    else if (e.sound !== mine) rows.ok.push(`MISMATCH ${t.id} (${b}) vanilla=${e.sound} ours=${mine}`);
}
console.log("== no blocks.json entry by id:\n  " + rows.noEntry.join("\n  "));
console.log("== entry without sound:\n  " + rows.noSound.join("\n  "));
console.log("== mismatches:\n  " + rows.ok.join("\n  "));
console.log("== camelCase / legacy keys in vanilla blocks.json:\n  " + keys.filter((k) => /[A-Z]/.test(k)).map((k) => `${k}=${v.blocks[k].sound}`).join(", "));
const sounds = {};
for (const k of keys) if (v.blocks[k].sound) sounds[v.blocks[k].sound] = (sounds[v.blocks[k].sound] ?? 0) + 1;
console.log("== vanilla sound values:", JSON.stringify(sounds));
