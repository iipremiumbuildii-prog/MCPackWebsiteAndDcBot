// tools/holds/km_staff3.mjs - first/third-person hold check for the Cinderscribe staff III (sg:km_staff3) against
// crusader_spear (a published add-on whose spear holds render fine in game).
//   node tools/holds/km_staff3.mjs                  (current animation file)
//   node tools/holds/km_staff3.mjs --try '<json>'   (a candidate first-person "rightitem" bone, merged over the
//                                                   current one, e.g. '{"scale":0.7}')
// Exit code 1 if the first-person staff reaches past the spear toward the camera under either frame reading.
//
// SPACE. Everything is compared in BINDING SPACE: the root space of a bound attachable (binding =
// q.item_slot_to_bone_name), whose origin sits 24 units below the rightItem pivot (the -24 quirk that puts the
// vanilla trident's and every crusader weapon's grip in the fist). km_staff3 is a LEGACY attachable instead: its
// root bone is literally named "rightitem" (no binding), pivot [0,12,-1]. Where a legacy bone lands is not
// documented, so both readings are measured (translation only - both hang from the same rightItem bone):
//   ORIGIN  its model origin on the rightItem pivot           km point p -> p + [0,24,0]   (tools/holds/km_staff.mjs)
//   PIVOT   its root pivot [0,12,-1] on the rightItem pivot     km point p -> p + [0,12,1]
//           (tools/holds/km_staff3_probe.mjs: the only reading under which the original Ken Maho author's own,
//            in-game-tuned third-person holds - staff3 and book_caliburn - put the item in the fist)
// CAMERA. Not taken from a stand-in arm rig (that rig leaves the owner's broken scythe 8.8 units in front of the
// eye, so it does not reproduce the bug). Measured instead, as in tools/holds/sorc_axe.mjs: the owner saw
// sorc_scythe held with the battleaxe's exact first-person numbers pass through the camera while the crusader
// weapons render fine, so (1) "toward the camera" = the directions along which that scythe reaches furthest past the
// battleaxe, and (2) the camera lies within SHELL of the scythe's cubes, beyond the battleaxe's reach along that
// direction, and at least CLEAR from every crusader weapon's first-person cubes.
// ANIMATED SUB-BONES. seal/seal2/seal3 spin but hold no cubes; bola (the orb) pulses 0.9..1.0 - the 1.0 frame is the
// largest and is the one measured. bone3/bone5..bone9 in the animation do not exist in this geometry (ignored).
import { loadGeo, loadAnim, points, aabb, support, compare, directions, fmt } from "./bbox.mjs";

const GEO = loadGeo("RP/models/entity/km/km_staff3.geo.json", "geometry.km_staff3");
const ANIM = "RP/animations/km/km_staff3.animation.json";
const FP = "animation.km_staff3.first_person";
const TP = "animation.km_staff3.third_person";
const CRU = (w) => ({
    geo: loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`, `geometry.crusader_${w}`),
    fp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`),
    tp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.third_person_hold`),
});
const SPEAR = CRU("spear");
const AXE = CRU("battleaxe");
const KNOWN_GOOD = ["spear", "battleaxe", "sword", "mace", "warhammer"].map(CRU);

const PIV = GEO.bones.find((b) => !b.parent).pivot;
const FRAMES = { ORIGIN: [0, 24, 0], PIVOT: [-PIV[0], 24 - PIV[1], -PIV[2]] };
const shift = (pts, d) => pts.map((p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]);
const flag = (name, dflt) => {
    const k = process.argv.indexOf(`--${name}`);
    return k > 0 ? Number(process.argv[k + 1]) : dflt;
};
const SHELL = flag("shell", 3), CLEAR = flag("clear", 2), STEP = flag("step", 1), CONE = flag("cone", 45);
const TOL = 0.25;

// ---- animation handling ----------------------------------------------------------------------------------------------
const first = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[Object.keys(v).sort((a, b) => a - b)[0]] : v);
/** Bone names are case-insensitive in game; drop bones the geometry does not have; first keyframe of everything. */
function prep(geo, bones) {
    const names = new Map(geo.bones.map((b) => [b.name.toLowerCase(), b.name]));
    const out = {}, dropped = [];
    for (const [k, v] of Object.entries(bones)) {
        const n = names.get(k.toLowerCase());
        if (!n) { dropped.push(k); continue; }
        out[n] = { rotation: first(v.rotation), position: first(v.position), scale: first(v.scale) };
    }
    return { bones: out, dropped };
}

// ---- cube distance (oriented boxes from bbox.mjs corner order) ---------------------------------------------------------
function obbs(pts) {
    const out = [];
    for (let k = 0; k < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]]);
        const e2 = e.map((v) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1e-12);
        const s = pts.slice(k, k + 8);
        out.push({ c0, e, e2, lo: [0, 1, 2].map((i) => Math.min(...s.map((p) => p[i]))), hi: [0, 1, 2].map((i) => Math.max(...s.map((p) => p[i]))) });
    }
    return out;
}
function dist(p, boxes, cap = Infinity) {
    let best = cap;
    for (const b of boxes) {
        const dx = Math.max(b.lo[0] - p[0], 0, p[0] - b.hi[0]), dy = Math.max(b.lo[1] - p[1], 0, p[1] - b.hi[1]), dz = Math.max(b.lo[2] - p[2], 0, p[2] - b.hi[2]);
        if (Math.hypot(dx, dy, dz) >= best) continue;
        const d = [p[0] - b.c0[0], p[1] - b.c0[1], p[2] - b.c0[2]];
        const q = [...b.c0];
        for (let i = 0; i < 3; i++) {
            const t = Math.min(1, Math.max(0, (d[0] * b.e[i][0] + d[1] * b.e[i][1] + d[2] * b.e[i][2]) / b.e2[i]));
            q[0] += t * b.e[i][0]; q[1] += t * b.e[i][1]; q[2] += t * b.e[i][2];
        }
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return best;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---- the camera, measured from the owner's report -------------------------------------------------------------------------
const dirs = directions(4000);
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const scyPts = points(scyGeo, { [scyGeo.bones.find((b) => !b.parent).name]: AXE.fp.root_item }).pts;
const axePts = points(AXE.geo, AXE.fp).pts;
const excess = dirs.map((d) => ({ d, over: support(scyPts, d) - support(axePts, d) })).sort((a, b) => b.over - a.over);
const CAM = (() => {
    const top = excess.filter((e) => e.over > excess[0].over - 2);
    const s = top.reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]);
    return s.map((v) => v / Math.hypot(...s));
})();
const goodBoxes = obbs(KNOWN_GOOD.flatMap((w) => points(w.geo, w.fp).pts));
const scyBoxes = obbs(scyPts);
const candidates = [];
{
    const hAxe = support(axePts, CAM);
    const all = scyBoxes.flatMap((b) => [b.lo, b.hi]);
    const lo = [0, 1, 2].map((i) => Math.floor(Math.min(...all.map((p) => p[i])) - SHELL));
    const hi = [0, 1, 2].map((i) => Math.ceil(Math.max(...all.map((p) => p[i])) + SHELL));
    for (let x = lo[0]; x <= hi[0]; x += STEP) for (let y = lo[1]; y <= hi[1]; y += STEP) for (let z = lo[2]; z <= hi[2]; z += STEP) {
        const p = [x, y, z];
        if (dist(p, scyBoxes, SHELL + 1e-9) > SHELL) continue;
        if (dot(p, CAM) < hAxe + CLEAR) continue;
        if (dist(p, goodBoxes, CLEAR) < CLEAR) continue;
        candidates.push(p);
    }
}
const spearFp = points(SPEAR.geo, SPEAR.fp).pts;
const spearBoxes = obbs(spearFp);
const spearCand = candidates.map((p) => dist(p, spearBoxes));

// ---- reports ------------------------------------------------------------------------------------------------------------------
function fpReport(label, bones) {
    const res = {};
    const raw = points(GEO, bones).pts;
    console.log(`\n== FIRST PERSON, ${label}: rightitem ${JSON.stringify(bones.rightitem)}`);
    for (const [f, d] of Object.entries(FRAMES)) {
        const pts = shift(raw, d);
        const c = compare(pts, spearFp, dirs);
        let cone = { over: -Infinity };
        for (const u of dirs) {
            if (dot(u, CAM) < Math.cos((CONE * Math.PI) / 180)) continue;
            const o = support(pts, u) - support(spearFp, u);
            if (o > cone.over) cone = { over: o, d: u };
        }
        const along = support(pts, CAM) - support(spearFp, CAM);
        const boxes = obbs(pts);
        let near = Infinity, closer = 0, worst = { m: Infinity };
        candidates.forEach((p, k) => {
            const dk = dist(p, boxes);
            near = Math.min(near, dk);
            if (dk < spearCand[k]) closer++;
            if (dk - spearCand[k] < worst.m) worst = { m: dk - spearCand[k], p, dk, ds: spearCand[k] };
        });
        console.log(`  [${f}] binding space staff3 lo ${fmt(c.weapon.lo)} hi ${fmt(c.weapon.hi)} size ${fmt(c.weapon.size)}`);
        console.log(`           spear (ref)        lo ${fmt(c.ref.lo)} hi ${fmt(c.ref.hi)} size ${fmt(c.ref.size)}`);
        console.log(`         reach along CAM: staff3 ${support(pts, CAM).toFixed(2)} vs spear ${support(spearFp, CAM).toFixed(2)} -> overshoot ${along.toFixed(2)}; worst within ${CONE} deg of CAM ${cone.over.toFixed(2)} along ${fmt(cone.d)}`);
        console.log(`         camera candidates: nearest approach ${near.toFixed(2)} (spear ${Math.min(...spearCand).toFixed(2)}); closer than the spear at ${closer}/${candidates.length}; worst margin ${worst.m.toFixed(2)} at ${fmt(worst.p)}`);
        res[f] = { along, cone: cone.over, near, closer };
    }
    return res;
}
const failed = (r) => Object.entries(r).filter(([, v]) => v.along > TOL || v.closer > 0 || v.near < CLEAR).map(([f]) => f);

{
    const k = aabb(points(GEO).pts), r = aabb(points(SPEAR.geo).pts);
    console.log("rest pose, own root space");
    console.log(`  km_staff3 lo ${fmt(k.lo)} hi ${fmt(k.hi)} size ${fmt(k.size)}   root "rightitem" pivot ${JSON.stringify(PIV)}, no binding`);
    console.log(`  spear     lo ${fmt(r.lo)} hi ${fmt(r.hi)} size ${fmt(r.size)}   root pivot [0,0,0], bound`);
    console.log(`\nmeasured toward-camera direction CAM (binding space) ${fmt(CAM)}: scythe-with-battleaxe-numbers reaches ${excess[0].over.toFixed(2)} past the battleaxe at most`);
    const cl = aabb(candidates);
    console.log(`camera candidates: ${candidates.length} grid points, lo ${fmt(cl.lo)} hi ${fmt(cl.hi)} (shell ${SHELL}, clear ${CLEAR} of all 5 crusader weapons)`);
    const scyNear = Math.min(...candidates.map((p) => dist(p, scyBoxes)));
    console.log(`  check: scythe (battleaxe numbers) nearest approach ${scyNear.toFixed(2)}; spear nearest approach ${Math.min(...spearCand).toFixed(2)}`);
}

const fp = prep(GEO, loadAnim(ANIM, FP));
const tp = prep(GEO, loadAnim(ANIM, TP));
console.log(`\nanimation bones not in the geometry (ignored in game): ${[...new Set([...fp.dropped, ...tp.dropped])].join(", ")}`);
let verdict = fpReport("current file", fp.bones);

console.log("\n== THIRD PERSON (current file), binding space, vs spear");
{
    const ref = points(SPEAR.geo, SPEAR.tp).pts;
    const raw = points(GEO, tp.bones).pts;
    for (const [f, d] of Object.entries(FRAMES)) {
        const c = compare(shift(raw, d), ref, dirs);
        console.log(`  [${f}] staff3 lo ${fmt(c.weapon.lo)} hi ${fmt(c.weapon.hi)} | spear lo ${fmt(c.ref.lo)} hi ${fmt(c.ref.hi)}`);
        console.log(`         grip (root pivot) at ${fmt([0, 1, 2].map((i) => PIV[i] + (tp.bones.rightitem.position?.[i] ?? 0) + d[i]))}; spear grip at ${fmt(SPEAR.tp.blade.position)}`);
    }
}

const i = process.argv.indexOf("--try");
if (i > 0) {
    const cand = JSON.parse(process.argv[i + 1]);
    verdict = fpReport("CANDIDATE", { ...fp.bones, rightitem: { ...fp.bones.rightitem, ...cand } });
}
const bad = failed(verdict);
console.log(bad.length ? `\nFAIL under ${bad.join(", ")}: the staff reaches past crusader_spear toward the camera` : "\nok: inside the crusader_spear envelope toward the camera under both frame readings");
process.exit(bad.length ? 1 : 0);
