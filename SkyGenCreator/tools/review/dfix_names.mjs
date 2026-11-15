// dfix_names.mjs - every gen whose current name differs from its catalog (vanilla) name
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { LEGACY, NAME_OVERRIDE } from "../roster_data.mjs";
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const { DEFAULT_GEN_TYPES } = await import("file:///" + ROOT + "BP/scripts/gens/defaults.js");
const catalog = ["a", "b"].flatMap((h) => JSON.parse(fs.readFileSync(ROOT + `tools/usg/catalog_${h}.json`, "utf8")));
const byUsg = new Map(catalog.map((c) => [c.usg, c]));
const lang = new Map();
for (const l of fs.readFileSync(ROOT + "tools/usg/vanilla_en_US.lang", "utf8").split(/\r?\n/)) {
  const m = /^([^=#]+)=(.*?)(\t#.*)?$/.exec(l);
  if (m) lang.set(m[1], m[2].trim());
}
const legacyIds = new Set(LEGACY.map((l) => l[0]));
for (const t of DEFAULT_GEN_TYPES) {
  const c = t.usg ? byUsg.get(t.usg) : undefined;
  const b = t.block.replace("minecraft:", "");
  const vl = lang.get(`tile.${b}.name`) ?? lang.get(`item.${b}.name`) ?? "";
  const cat = c?.name ?? "";
  const tag = [];
  if (c && NAME_OVERRIDE[c.fn]) tag.push("OVR");
  if (legacyIds.has(t.id)) tag.push("LEG");
  if (t.legacy) tag.push("notsold");
  if (t.name !== cat || (vl && vl !== t.name)) {
    console.log(`${t.id.padEnd(32)} ${(c?.fn ?? "").padEnd(28)} name="${t.name}" cat="${cat}" lang="${vl}" ${tag.join(",")}`);
  }
}
