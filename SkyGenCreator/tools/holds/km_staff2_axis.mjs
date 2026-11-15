// tools/holds/km_staff2_axis.mjs - where the staff's shaft points under a first-person root rotation, next to the
// Crusader holds (binding space, and the stand-in rig's camera frame: +x screen right?, +y up, +z away from the eye).
// Also: the staff's shaft axis in model space (cross-sections of bone "bone" at a few heights).
// Read-only. Run: node tools/holds/km_staff2_axis.mjs
import { loadGeo, loadAnim, points, euler, apply, fmt } from "./bbox.mjs";

const geo = loadGeo("RP/models/entity/km/km_staff2.geo.json", "geometry.km_staff2");
const staff = points(geo).byBone.bone;
for (const y of [-1, 4, 12, 20, 24]) {
    // corners of cubes (8 at a time) whose y range contains y
    const xs = [], zs = [];
    for (let k = 0; k < staff.length; k += 8) {
        const c = staff.slice(k, k + 8);
        const ylo = Math.min(...c.map((p) => p[1])), yhi = Math.max(...c.map((p) => p[1]));
        if (ylo <= y && y <= yhi) for (const p of c) { xs.push(p[0]); zs.push(p[2]); }
    }
    if (xs.length) console.log(`shaft cross-section at y=${y}: x ${Math.min(...xs).toFixed(2)}..${Math.max(...xs).toFixed(2)}  z ${Math.min(...zs).toFixed(2)}..${Math.max(...zs).toFixed(2)}`);
}
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const RIG = [T([-5 + 13.5, 22 - 10, 12]), euler([95, -45, 115]), T([5, -22, 0]), T([0, 0, -1]), T([-6, 15 - 24, 1])].reduce(mm);
const rot = (M, v) => [0, 1, 2].map((i) => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]);
const show = (label, r) => {
    const up = rot(euler(r), [0, 1, 0]);
    console.log(`${label.padEnd(22)} rot ${JSON.stringify(r).padEnd(34)} +y (tip) binding ${fmt(up)}  rig camera ${fmt(rot(RIG, up))}`);
};
show("km_staff2 (original)", [90, 70, -30]);
show("km_staff2 (fixed)", [100, 80, -40]);
for (const w of ["spear", "sword", "battleaxe", "mace", "warhammer"]) {
    const a = loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`);
    const root = Object.values(a)[0];
    show(`crusader_${w}`, root.rotation);
}
console.log("rig: grip of the spear in camera frame", fmt(apply(RIG, [0.17157, 25.81766, 4.24651])));
