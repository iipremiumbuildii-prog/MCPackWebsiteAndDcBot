// tools/holds/km_staff2_origdiff.mjs - is sg:km_staff2 byte-for-byte the published Ken Maho "gu:staff2"?
// Compares geometry (bones, pivots, rotations, parents, every cube) and both hold animations of the port with the
// original pack in scratchpad/kenmaho (a published add-on whose holds work in game). Read-only.
// Run: node tools/holds/km_staff2_origdiff.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./bbox.mjs";

const strip = (s) => s.replace(/^﻿/, "");
const rj = (p) => JSON.parse(strip(readFileSync(p, "utf8")));
const KM = path.join(ROOT, "..", "kenmaho", "RP");

const origGeo = rj(path.join(KM, "models/entity/cajadoapelao.json"))["minecraft:geometry"].find((g) => g.description.identifier === "geometry.gu_staff");
const portGeo = rj(path.join(ROOT, "RP/models/entity/km/km_staff2.geo.json"))["minecraft:geometry"].find((g) => g.description.identifier === "geometry.km_staff2");

const norm = (g) => JSON.stringify(g.bones);
console.log("geometry description orig", JSON.stringify({ ...origGeo.description, identifier: undefined }));
console.log("geometry description port", JSON.stringify({ ...portGeo.description, identifier: undefined }));
console.log("bones identical:", norm(origGeo) === norm(portGeo), ` (orig ${origGeo.bones.length} bones, port ${portGeo.bones.length})`);
if (norm(origGeo) !== norm(portGeo)) {
    for (let i = 0; i < Math.max(origGeo.bones.length, portGeo.bones.length); i++) {
        const a = JSON.stringify(origGeo.bones[i]), b = JSON.stringify(portGeo.bones[i]);
        if (a !== b) console.log(`  bone ${i} differs: ${origGeo.bones[i]?.name} vs ${portGeo.bones[i]?.name}`);
    }
}
for (const [of, on, pf, pn] of [
    ["animations/gu_staff.animation2.json", "animation.gu_staff.first_person", "RP/animations/km/km_staff2.b.animation.json", "animation.km_staff2.first_person"],
    ["animations/gu_staff.animation.json", "animation.gu_staff.third_person", "RP/animations/km/km_staff2.a.animation.json", "animation.km_staff2.third_person"],
]) {
    const a = rj(path.join(KM, of)).animations[on], b = rj(path.join(ROOT, pf)).animations[pn];
    console.log(`${pn} identical to ${on}:`, JSON.stringify(a) === JSON.stringify(b));
}
const origAtt = rj(path.join(KM, "attachables/gu_staff.json"))["minecraft:attachable"].description;
const portAtt = rj(path.join(ROOT, "RP/attachables/km_staff2.json"))["minecraft:attachable"].description;
const shape = (d) => JSON.stringify({ materials: d.materials, scripts: d.scripts, render_controllers: d.render_controllers });
console.log("attachable materials/scripts/render controllers identical:", shape(origAtt) === shape(portAtt));
console.log("root bones:", portGeo.bones.filter((b) => !b.parent).map((b) => `${b.name} pivot ${JSON.stringify(b.pivot)} binding ${b.binding ?? "none"}`).join("; "));
