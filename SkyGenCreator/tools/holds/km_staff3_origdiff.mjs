// tools/holds/km_staff3_origdiff.mjs - is the ported sg:km_staff3 the same object, held the same way, as the
// original Ken Maho gu:staff3 (whose author tuned the holds in game)? Compares geometry (bones, pivots, cubes,
// description) and the first/third-person animations bone by bone, and the attachable wiring.
// Run: node tools/holds/km_staff3_origdiff.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const KM = path.join(ROOT, "../kenmaho/RP");
const strip = (s) => s.replace(/^﻿/, "");
const read = (f) => JSON.parse(strip(readFileSync(f, "utf8")));

const geoOf = (f, id) => {
    const j = read(f);
    const list = j["minecraft:geometry"] ?? Object.entries(j).filter(([k]) => k.startsWith("geometry.")).map(([k, v]) => ({ ...v, description: { identifier: k } }));
    return list.find((g) => g.description.identifier === id) ?? list[0];
};
const ours = geoOf(path.join(ROOT, "RP/models/entity/km/km_staff3.geo.json"), "geometry.km_staff3");
const orig = geoOf(path.join(KM, "models/entity/staff3.geo.json"), "geometry.gu_staff3");

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
console.log("== geometry");
const { identifier: _a, ...dOurs } = ours.description;
const { identifier: _b, ...dOrig } = orig.description;
console.log(`  description (minus identifier) identical: ${same(dOurs, dOrig)}`);
if (!same(dOurs, dOrig)) console.log(`    ours ${JSON.stringify(dOurs)}\n    orig ${JSON.stringify(dOrig)}`);
console.log(`  bones: ours ${ours.bones.length}, orig ${orig.bones.length}`);
let diffs = 0;
for (let i = 0; i < Math.max(ours.bones.length, orig.bones.length); i++) {
    const a = ours.bones[i], b = orig.bones[i];
    if (!same(a, b)) {
        diffs++;
        const keys = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => !same(a?.[k], b?.[k]));
        console.log(`  bone #${i} ${a?.name ?? "-"} / ${b?.name ?? "-"} differs in: ${keys.join(", ")}`);
        for (const k of keys.filter((k) => k !== "cubes")) console.log(`      ${k}: ours ${JSON.stringify(a?.[k])} orig ${JSON.stringify(b?.[k])}`);
    }
}
console.log(`  bones differing: ${diffs}`);
for (const b of ours.bones) console.log(`    ${b.name.padEnd(8)} parent ${String(b.parent ?? "-").padEnd(9)} pivot ${JSON.stringify(b.pivot)} rot ${JSON.stringify(b.rotation ?? null)} binding ${b.binding ?? "-"} cubes ${(b.cubes ?? []).length}`);

console.log("\n== animations");
const ourAnim = read(path.join(ROOT, "RP/animations/km/km_staff3.animation.json")).animations;
const origAnim = read(path.join(KM, "animations/gu_staff.animation (2).json")).animations;
for (const view of ["first_person", "third_person"]) {
    const a = ourAnim[`animation.km_staff3.${view}`], b = origAnim[`animation.gu_staff3.${view}`];
    const { bones: ab, ...ah } = a, { bones: bb, ...bh } = b;
    console.log(`  ${view}: header identical ${same(ah, bh)}; bone set identical ${same(Object.keys(ab).sort(), Object.keys(bb).sort())}`);
    // numbers are compared by value, so [90,70,-30] written on one line or nine lines is the same
    for (const k of new Set([...Object.keys(ab), ...Object.keys(bb)])) if (!same(ab[k], bb[k])) console.log(`    bone ${k}: ours ${JSON.stringify(ab[k])}\n              orig ${JSON.stringify(bb[k])}`);
    console.log(`    root "rightitem": ours ${JSON.stringify(ab.rightitem)} | orig ${JSON.stringify(bb.rightitem)}`);
}

console.log("\n== attachable wiring");
const ourAtt = read(path.join(ROOT, "RP/attachables/km_staff3.json"))["minecraft:attachable"].description;
const origAtt = read(path.join(KM, "attachables/staff3.json"))["minecraft:attachable"].description;
for (const k of ["scripts", "render_controllers", "materials", "geometry", "animations"]) console.log(`  ${k.padEnd(18)} ours ${JSON.stringify(ourAtt[k])}\n  ${"".padEnd(18)} orig ${JSON.stringify(origAtt[k])}`);
