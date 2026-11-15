// tools/holds/sorc_staff_rig.mjs - read-only probe for the sorc_staff hold check: where can the first-person camera
// be, in the rightItem binding space, given what the owner saw?
//   Evidence: sorc_scythe held with the battleaxe's first-person numbers passes through the camera, while every
//   Crusader weapon (sword, battleaxe, spear, mace, warhammer, each with its own numbers) renders fine.
//   The stand-in rig (tools/sorcery/render_axe.mjs: vanilla first-person arm pose, origin 24 below rightItem, eye
//   at [0,25.9,0] looking +Z) does NOT reproduce that - it keeps the scythe ~22 px from the eye, like the battleaxe.
//   So instead of trusting one eye point, this collects the CANDIDATE camera region = points inside the scythe's
//   cubes that are at least MARGIN px away from every Crusader weapon's cubes, and measures how close the staff
//   (spear's first-person numbers, orbit/star swept) and the spear come to that region.
// Run: node tools/holds/sorc_staff_rig.mjs [scale ...]   (optional uniform root scales to try on the staff)
import { loadGeo, loadAnim, points, aabb, fmt } from "./bbox.mjs";

const MARGIN = 2; // px a Crusader weapon must stay away from the camera to render fine (it does)
const STEP = 0.5; // px lattice spacing inside cubes

// cube corners come in groups of 8 (lo/hi bit pattern x=1, y=2, z=4); fill each box with a lattice
function fill(pts, step = STEP) {
    const out = [];
    for (let c = 0; c + 7 < pts.length; c += 8) {
        const p0 = pts[c], ex = [pts[c + 1], pts[c + 2], pts[c + 4]];
        const n = ex.map((e) => Math.max(1, Math.ceil(Math.hypot(e[0] - p0[0], e[1] - p0[1], e[2] - p0[2]) / step)));
        for (let i = 0; i <= n[0]; i++) for (let j = 0; j <= n[1]; j++) for (let k = 0; k <= n[2]; k++)
            out.push([0, 1, 2].map((d) => p0[d] + (ex[0][d] - p0[d]) * i / n[0] + (ex[1][d] - p0[d]) * j / n[1] + (ex[2][d] - p0[d]) * k / n[2]));
    }
    return out;
}
// uniform grid hash for nearest-distance queries
function index(pts, cell = 2) {
    const m = new Map();
    for (const p of pts) {
        const k = p.map((v) => Math.floor(v / cell)).join();
        (m.get(k) ?? m.set(k, []).get(k)).push(p);
    }
    return {
        near(q, r) {
            const c = q.map((v) => Math.floor(v / cell));
            const s = Math.ceil(r / cell);
            let best = Infinity;
            for (let i = -s; i <= s; i++) for (let j = -s; j <= s; j++) for (let k = -s; k <= s; k++)
                for (const p of m.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
            return best; // Infinity = nothing within ~r
        },
    };
}
const held = (geoRel, animRel, animName, override = {}) => {
    const geo = loadGeo(geoRel);
    const anim = { ...loadAnim(animRel, animName), ...override };
    const out = [];
    const spin = geo.bones.some((b) => b.name === "orbit") ? 24 : 1;
    for (let s = 0; s < spin; s++) {
        const a = { ...anim };
        if (a.orbit) a.orbit = { rotation: [0, s * 15, 0] };
        if (a.star) a.star = { rotation: [0, -s * 30, 0] };
        out.push(...fill(points(geo, a).pts));
    }
    return out;
};
const CR = "RP/models/entity/attachable/", CA = "RP/animations/attachables/";
const crusader = ["sword", "battleaxe", "spear", "mace", "warhammer"].map((w) => [w, held(`${CR}crusader_${w}.geo.json`, `${CA}crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`)]);
const scythe = held("RP/models/entity/sorc/sorc_scythe.geo.json", `${CA}crusader_battleaxe.animation.json`, "animation.crusader_battleaxe.first_person_hold");
const crusIdx = index(crusader.flatMap(([, p]) => p));
const candidates = scythe.filter((q) => crusIdx.near(q, MARGIN + 2) >= MARGIN);
const cb = aabb(candidates);
const cen = [0, 1, 2].map((i) => candidates.reduce((s, p) => s + p[i], 0) / candidates.length);
console.log(`scythe (battleaxe fp) samples ${scythe.length}; candidate camera samples (>= ${MARGIN} px from every Crusader weapon) ${candidates.length}`);
console.log(`candidate region lo ${fmt(cb.lo)} hi ${fmt(cb.hi)} centroid ${fmt(cen)}`);

const scales = process.argv.slice(2).map(Number).filter((s) => s > 0);
const staffFp = loadAnim("RP/animations/sorc/sorc_staff.animation.json", "animation.sg_sorc_staff.first_person_hold").staff;
const report = (name, pts) => {
    const idx = index(pts);
    let min = Infinity, inside = 0;
    for (const q of candidates) {
        const d = idx.near(q, 12);
        min = Math.min(min, d);
        if (d < 0.75) inside++;
    }
    console.log(`  ${name.padEnd(26)} nearest to the candidate camera region ${min === Infinity ? "> 12" : min.toFixed(2)} px; candidate samples it covers ${inside}/${candidates.length}`);
};
console.log("\ndistance of each first-person hold to the candidate camera region:");
for (const [w, p] of crusader) report(`crusader_${w}`, p);
report(`sorc_staff (file: scale ${staffFp.scale ?? 1})`, held("RP/models/entity/sorc/sorc_staff.geo.json", "RP/animations/sorc/sorc_staff.animation.json", "animation.sg_sorc_staff.first_person_hold"));
for (const s of scales) report(`sorc_staff (try scale ${s})`, held("RP/models/entity/sorc/sorc_staff.geo.json", "RP/animations/sorc/sorc_staff.animation.json", "animation.sg_sorc_staff.first_person_hold", { staff: { ...staffFp, scale: s } }));
