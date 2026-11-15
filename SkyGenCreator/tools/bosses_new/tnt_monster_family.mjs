// One-off (idempotent): put the vanilla "monster" type family on every FIGHT form of the ported tnt:
// bosses, so the pack's hostile-mob rule sees them like the sg: bosses - class abilities
// (classes/abilities_safety.js canHarm -> isHostile), plot visitors (plots/protect.js) and kill
// quests (classes/quests.js) all test the "monster" family. Text edit, so the files keep their layout.
//   node tools/bosses_new/tnt_monster_family.mjs
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOSSES } from "../../BP/scripts/bosses/data.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
const fight = new Set(BOSSES.flatMap((b) => b.fight).filter((id) => id.startsWith("tnt:")));
let changed = 0;
for (const f of walk(path.join(ROOT, "BP/entities/bosses")).filter((x) => x.endsWith(".json"))) {
    const text = readFileSync(f, "utf8");
    const json = JSON.parse(text);
    const ent = json["minecraft:entity"];
    const id = ent?.description?.identifier;
    if (!fight.has(id)) continue;
    fight.delete(id);
    const fam = ent.components?.["minecraft:type_family"]?.family ?? [];
    if (fam.includes("monster")) {
        console.log(`ok    ${id} (already)`);
        continue;
    }
    const re = /("minecraft:type_family"\s*:\s*\{\s*"family"\s*:\s*\[)(\s*)/;
    const m = re.exec(text);
    if (!m) throw new Error(`${id}: no type_family block in ${f}`);
    const out = text.replace(re, `$1$2"monster",$2`);
    const check = JSON.parse(out)["minecraft:entity"].components["minecraft:type_family"].family;
    if (!check.includes("monster") || check.length !== fam.length + 1) throw new Error(`${id}: edit went wrong`);
    writeFileSync(f, out);
    changed++;
    console.log(`added ${id}: ${check.join(", ")}`);
}
if (fight.size) throw new Error(`no entity file for ${[...fight].join(", ")}`);
console.log(`${changed} file(s) changed`);
