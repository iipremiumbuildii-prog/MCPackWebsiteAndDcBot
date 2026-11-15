// tools/holds/sorc_bow_axes.mjs - read-only survey for the Ashstring hold: rest-pose extents of the bow and the
// crusader weapons, and where each first-person hold sends the model origin and the model's +Y / -Y / +Z axes in
// binding space (Bedrock-native). Run: node tools/holds/sorc_bow_axes.mjs
import { loadGeo, loadAnim, points, aabb, fmt, euler, apply } from "./bbox.mjs";

const rows = [
    ...["sword", "battleaxe", "spear", "mace", "warhammer"].map((w) => {
        const geo = loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`);
        const anim = loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`);
        return [`crusader_${w}`, geo, anim];
    }),
    ["sorc_bow (idle hold)", loadGeo("RP/models/entity/sorc/sorc_bow.geo.json"), { root: { rotation: [130.66, 6.74, 18.98], position: [0.16, 21.81, -2.95] } }],
    ["sorc_bow (drawn hold)", loadGeo("RP/models/entity/sorc/sorc_bow.geo.json"), { root: { rotation: [78.84, 40.44, -58.05], position: [-0.25, 21.81, -7.65] } }],
];
for (const [name, geo, anim] of rows) {
    const rest = aabb(points(geo).pts);
    const root = geo.bones.find((b) => b.binding);
    const a = anim[root.name] ?? {};
    const R = euler(a.rotation ?? [0, 0, 0]);
    const o = a.position ?? [0, 0, 0];
    const dir = (v) => apply(R, v).map((x) => +x.toFixed(2));
    console.log(`${name.padEnd(22)} rest lo ${fmt(rest.lo)} hi ${fmt(rest.hi)}  root ${root.name} pivot ${JSON.stringify(root.pivot)}`);
    console.log(`${"".padEnd(22)} origin -> ${fmt(o)}  +Y -> ${fmt(dir([0, 1, 0]))}  -Z -> ${fmt(dir([0, 0, -1]))}  +X -> ${fmt(dir([1, 0, 0]))}`);
}
