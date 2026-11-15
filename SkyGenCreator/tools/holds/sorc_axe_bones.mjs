// tools/holds/sorc_axe_bones.mjs - read-only: bone tree (pivot, rest rotation, cube count) of the axe, the scythe and
// the battleaxe reference, so the hold numbers can be compared bone for bone.
import { loadGeo } from "./bbox.mjs";
for (const [rel] of [["RP/models/entity/sorc/sorc_axe.geo.json"], ["RP/models/entity/sorc/sorc_scythe.geo.json"], ["RP/models/entity/attachable/crusader_battleaxe.geo.json"]]) {
    const g = loadGeo(rel);
    console.log(`\n${rel}  ${g.description.identifier}  tex ${g.description.texture_width}x${g.description.texture_height}  visible_bounds ${g.description.visible_bounds_width}x${g.description.visible_bounds_height} off ${JSON.stringify(g.description.visible_bounds_offset)}`);
    for (const b of g.bones) console.log(`  ${b.name.padEnd(14)} parent ${String(b.parent ?? "-").padEnd(12)} pivot ${JSON.stringify(b.pivot)} rot ${JSON.stringify(b.rotation ?? null)} cubes ${(b.cubes ?? []).length}${b.binding ? " binding " + b.binding : ""}`);
}
