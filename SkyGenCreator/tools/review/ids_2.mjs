// Checks that each gen's block and product ids of a slice exist in the installed game's blocks.json /
// item atlas / the real typings' block + item lists (when found). Usage: node tools/review/ids_2.mjs [slice]
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 1);
const VAN = "C:/Users/Jordan/AppData/Local/Temp/claude/C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang/ef4fe26d-9b3e-4894-93d5-a952e35e34b6/scratchpad/vanilla/merged";
const blocks = JSON.parse(readFileSync(join(VAN, "blocks.json"), "utf8"));
const items = JSON.parse(readFileSync(join(VAN, "item_texture.json"), "utf8")).texture_data;
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const types = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
// vanilla lang (block/item display names)
const langFile = new URL("tools/usg/vanilla_en_US.lang", root);
const lang = existsSync(langFile) ? readFileSync(langFile, "utf8") : "";
const s = (x) => String(x ?? "").replace(/^minecraft:/, "");
for (const id of ids) {
    const t = types.get(id);
    const b = s(t.block), p = s(t.product);
    const inBlocks = !!blocks[b];
    const pBlock = !!blocks[p];
    const pItem = !!items[p];
    const lb = lang.split(/\r?\n/).filter((l) => l.startsWith(`tile.${b}.`) || l.startsWith(`item.${p}.`) || l.startsWith(`tile.${p}.`)).slice(0, 3);
    console.log(`${id}: block ${b} ${inBlocks ? "ok" : "NOT IN blocks.json"} | product ${p} ${pBlock ? "block" : ""}${pItem ? " item" : ""}${!pBlock && !pItem ? " ?" : ""} | ${lb.join(" ; ")}`);
}
