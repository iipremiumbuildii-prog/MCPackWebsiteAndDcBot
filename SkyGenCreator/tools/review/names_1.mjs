// tools/review/names_1.mjs - READ-ONLY: for each gen of a slice, which vanilla lang keys carry exactly its
// name, and the vanilla names of its block / item ids. Usage: node tools/review/names_1.mjs [sliceIndex]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sliceIdx = Number(process.argv[2] ?? 0);
const slice = JSON.parse(readFileSync(join(here, "slices.json"), "utf8"))[sliceIdx];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const keysByName = new Map();
const nameByKey = new Map();
for (const line of readFileSync(join(root, "tools/usg/vanilla_en_US.lang"), "utf8").split(/\r?\n/)) {
    const m = /^((?:tile|item)\.[^=]+\.name)=(.*)$/.exec(line);
    if (!m) continue;
    const v = m[2].replace(/\t#.*$/, "").trim();
    nameByKey.set(m[1], v);
    if (!keysByName.has(v.toLowerCase())) keysByName.set(v.toLowerCase(), []);
    keysByName.get(v.toLowerCase()).push(m[1]);
}
const short = (id) => String(id).replace(/^minecraft:/, "");
for (const id of slice) {
    const t = byId.get(id);
    const item = GEN_DROPS[id]?.item;
    const keys = keysByName.get(String(t.name).toLowerCase()) ?? [];
    const bname = nameByKey.get(`tile.${short(t.block)}.name`);
    const iname = nameByKey.get(`item.${short(item)}.name`) ?? nameByKey.get(`tile.${short(item)}.name`);
    console.log(`${id.padEnd(22)} "${t.name}"  keys:[${keys.slice(0, 4).join(" ")}]  tile(block)=${bname ?? "?"}  name(item)=${iname ?? "?"}`);
}
