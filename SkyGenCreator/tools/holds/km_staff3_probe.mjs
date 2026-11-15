// tools/holds/km_staff3_probe.mjs - exploratory: rest-pose extents of km_staff3 and the references, per bone,
// plus a frame test on the original Ken Maho pack: where each legacy ("rightitem", no binding) item's cubes end
// up under its own third-person hold, read (a) with the model origin on the hand and (b) with the root pivot on the
// hand. The author tuned every item in game, so the reading that puts the items in the fist is the likelier one.
// Run: node tools/holds/km_staff3_probe.mjs
import { loadGeo, loadAnim, points, aabb, fmt } from "./bbox.mjs";

const show = (label, geo) => {
    const p = points(geo);
    const b = aabb(p.pts);
    const root = geo.bones.find((x) => !x.parent);
    console.log(`${label}: root "${root.name}" pivot ${JSON.stringify(root.pivot ?? [0, 0, 0])} binding ${root.binding ? "yes" : "no"}`);
    console.log(`  all      lo ${fmt(b.lo)} hi ${fmt(b.hi)} size ${fmt(b.size)}  (${p.pts.length / 8} cubes)`);
    for (const [bone, pts] of Object.entries(p.byBone)) {
        const bb = aabb(pts);
        console.log(`  ${bone.padEnd(8)} lo ${fmt(bb.lo)} hi ${fmt(bb.hi)}  (${pts.length / 8} cubes)`);
    }
};

show("km_staff3", loadGeo("RP/models/entity/km/km_staff3.geo.json", "geometry.km_staff3"));
show("crusader_spear", loadGeo("RP/models/entity/attachable/crusader_spear.geo.json", "geometry.crusader_spear"));

// ---- frame test on the original pack ------------------------------------------------------------------------------
const KM = "../kenmaho/RP";
const items = [
    ["gu_staff3", "models/entity/staff3.geo.json", "animations/gu_staff.animation (2).json", "animation.gu_staff3.third_person"],
    ["gu_book_caliburn", "models/entity/gu_book_caliburn.json", "animations/gu_book_caliburn.animation.json", "animation.gu_book_caliburn.third_person"],
];
const rekey = (geo, bones) => {
    const names = new Map(geo.bones.map((b) => [b.name.toLowerCase(), b.name]));
    return Object.fromEntries(Object.entries(bones).map(([k, v]) => [names.get(k.toLowerCase()) ?? k, v]));
};
const dist = (b) => Math.hypot(...[0, 1, 2].map((i) => Math.max(b.lo[i], 0, -b.hi[i]) * (b.lo[i] > 0 || b.hi[i] < 0 ? 1 : 0)));
console.log("\nthird-person hold, box relative to the hand, and the gap between the box and the hand point");
for (const [name, geoRel, animRel, anim] of items) {
    let geo;
    try { geo = loadGeo(`${KM}/${geoRel}`); } catch (e) { console.log(`  ${name}: ${e.message}`); continue; }
    const root = geo.bones.find((b) => !b.parent);
    const piv = root.pivot ?? [0, 0, 0];
    const a = rekey(geo, loadAnim(`${KM}/${animRel}`, anim));
    const b = aabb(points(geo, a).pts);
    const shifted = { lo: b.lo.map((v, i) => v - piv[i]), hi: b.hi.map((v, i) => v - piv[i]) };
    console.log(`  ${name} (root pivot ${JSON.stringify(piv)})`);
    console.log(`    origin on hand : lo ${fmt(b.lo)} hi ${fmt(b.hi)}  gap ${dist(b).toFixed(2)}`);
    console.log(`    pivot on hand  : lo ${fmt(shifted.lo)} hi ${fmt(shifted.hi)}  gap ${dist(shifted).toFixed(2)}`);
}
