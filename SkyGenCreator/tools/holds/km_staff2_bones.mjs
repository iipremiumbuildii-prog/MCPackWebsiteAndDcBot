// tools/holds/km_staff2_bones.mjs - per-bone summary of geometry.km_staff2 (pivot, rest rotation, parent, cube count,
// rest-pose extents in model space). Read-only. Run: node tools/holds/km_staff2_bones.mjs
import { loadGeo, points, aabb, fmt } from "./bbox.mjs";

const geo = loadGeo("RP/models/entity/km/km_staff2.geo.json", "geometry.km_staff2");
const { byBone } = points(geo);
for (const b of geo.bones) {
    const pts = byBone[b.name];
    const box = pts ? aabb(pts) : null;
    const inflated = (b.cubes ?? []).filter((c) => c.inflate).length;
    const rotated = (b.cubes ?? []).filter((c) => c.rotation).length;
    console.log(`${b.name.padEnd(10)} parent ${String(b.parent ?? "-").padEnd(10)} pivot ${JSON.stringify(b.pivot)} rot ${JSON.stringify(b.rotation ?? null)} cubes ${(b.cubes ?? []).length} (rotated ${rotated}, inflated ${inflated})${box ? `  lo ${fmt(box.lo)} hi ${fmt(box.hi)}` : ""}`);
}
