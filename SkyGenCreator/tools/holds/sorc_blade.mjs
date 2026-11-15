// tools/holds/sorc_blade.mjs - first/third-person hold check for sg:sorc_blade ("Echoless") against crusader_sword
// (a published add-on whose sword holds render fine in game).
//   node tools/holds/sorc_blade.mjs                    (current animation file)
//   node tools/holds/sorc_blade.mjs --try '<json>'     (candidate first-person root bone merged over the current one,
//                                                       e.g. '{"scale":0.8}')
// Exit code 1 on FAIL.
//
// SPACE. Everything is in binding space (root bone space of an attachable bound with q.item_slot_to_bone_name, 1/16
// block units), all cube corners incl. rotations/pivots/inflate, via the shared tools/holds/bbox.mjs.
// Animation bone names are matched case-insensitively and bones the geometry lacks are dropped, as in game
// (crusader_sword's first-person animation also names "root_item", which the sword geometry does not have).
//
// CHECKS
//  1. Envelope: the blade's transformed box and convex hull vs the sword's under each hold (both use the same numbers,
//     so this is a pure geometry comparison).
//  2. Toward the camera (first person). Not from a stand-in arm rig (that rig does not reproduce the owner's clip).
//     Measured instead from the owner's report (screenshot 13.png): sorc_scythe, held with exactly the battleaxe's
//     first-person numbers, passes through the camera while every Crusader weapon renders fine. So
//       CAM        = weighted mean of the directions along which that scythe reaches furthest past the battleaxe;
//       candidates = grid points within SHELL of a scythe cube, beyond the battleaxe's reach along CAM by CLEAR,
//                    and at least CLEAR away from every Crusader weapon's first-person cubes.
//     FAIL if the blade reaches past the sword along CAM by more than TOL, or comes closer than CLEAR to any camera
//     candidate (the clearance every Crusader weapon keeps), or reaches past the sword by more than CONE_TOL anywhere
//     within CONE degrees of CAM. The cone is a proxy with a looser tolerance: the blade's rest shape is up to 0.15 px
//     deeper (z) than the sword's, which shows as a ~0.3 px tangential bulge right at the cone's edge, while the
//     blade stays ~3.7 px further from the camera than the sword does - the candidate test measures that directly.
import { loadGeo, loadAnim, points, aabb, support, compare, directions, fmt } from "./bbox.mjs";

const flag = (name, dflt) => {
    const k = process.argv.indexOf(`--${name}`);
    return k > 0 ? Number(process.argv[k + 1]) : dflt;
};
const TOL = 0.25; // px
const CONE_TOL = 0.5; // px, see CHECKS 2
const SHELL = flag("shell", 3), CLEAR = flag("clear", 2), STEP = flag("step", 1), CONE = flag("cone", 45);

const CR = "RP/models/entity/attachable/", CA = "RP/animations/attachables/";
const crusader = (w) => ({
    name: `crusader_${w}`,
    geo: loadGeo(`${CR}crusader_${w}.geo.json`, `geometry.crusader_${w}`),
    fp: loadAnim(`${CA}crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`),
    tp: loadAnim(`${CA}crusader_${w}.animation.json`, `animation.crusader_${w}.third_person_hold`),
});
const BLADE_ANIM = "RP/animations/sorc/sorc_blade.animation.json";
const BLADE = {
    name: "sorc_blade",
    geo: loadGeo("RP/models/entity/sorc/sorc_blade.geo.json", "geometry.sg_sorc_blade"),
    fp: loadAnim(BLADE_ANIM, "animation.sg_sorc_blade.first_person_hold"),
    tp: loadAnim(BLADE_ANIM, "animation.sg_sorc_blade.third_person_hold"),
};
const SWORD = crusader("sword");
const AXE = crusader("battleaxe");
const KNOWN_GOOD = [SWORD, AXE, ...["spear", "mace", "warhammer"].map(crusader)];
const SCYTHE_GEO = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json", "geometry.sg_sorc_scythe");

/** Game-like animation read: case-insensitive bone names, unknown bones dropped (and listed). */
function prep(geo, bones) {
    const names = new Map(geo.bones.map((b) => [b.name.toLowerCase(), b.name]));
    const out = {}, dropped = [];
    for (const [k, v] of Object.entries(bones)) {
        const n = names.get(k.toLowerCase());
        if (n) out[n] = v;
        else dropped.push(k);
    }
    return { anim: out, dropped };
}
const posed = (w, bones) => {
    const { anim, dropped } = prep(w.geo, bones);
    const r = points(w.geo, anim);
    return { ...r, dropped };
};
const rootName = (geo) => geo.bones.find((b) => !b.parent).name;

// candidate first-person root bone from the command line
let tryFp = null;
{
    const k = process.argv.indexOf("--try");
    if (k > 0) {
        const root = rootName(BLADE.geo);
        tryFp = { ...BLADE.fp, [root]: { ...(BLADE.fp[root] ?? {}), ...JSON.parse(process.argv[k + 1]) } };
    }
}

const dirs = directions(4000);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let bad = 0;

// ---- 0. rest pose ----------------------------------------------------------------------------------------------
{
    const c = compare(points(BLADE.geo).pts, points(SWORD.geo).pts, dirs);
    console.log("rest pose (binding space, px)");
    console.log(`  sorc_blade     lo ${fmt(c.weapon.lo)} hi ${fmt(c.weapon.hi)} size ${fmt(c.weapon.size)}`);
    console.log(`  crusader_sword lo ${fmt(c.ref.lo)} hi ${fmt(c.ref.hi)} size ${fmt(c.ref.size)}`);
    console.log(`  root bones: sorc_blade "${rootName(BLADE.geo)}" pivot ${JSON.stringify(BLADE.geo.bones[0].pivot)}, crusader_sword "${rootName(SWORD.geo)}" pivot ${JSON.stringify(SWORD.geo.bones[0].pivot)}`);
}

// ---- 2 (set-up). measured camera direction and camera candidates -----------------------------------------------
const obbs = (pts) => {
    const out = [];
    for (let k = 0; k < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]]);
        const e2 = e.map((v) => dot(v, v) || 1e-12);
        const box = pts.slice(k, k + 8);
        const lo = [0, 1, 2].map((i) => Math.min(...box.map((p) => p[i])));
        const hi = [0, 1, 2].map((i) => Math.max(...box.map((p) => p[i])));
        out.push({ c0, e, e2, lo, hi });
    }
    return out;
};
/** Distance from p to the nearest (possibly rotated) cube. */
function dist(p, boxes, cap = Infinity) {
    let best = cap;
    for (const b of boxes) {
        const dx = Math.max(b.lo[0] - p[0], 0, p[0] - b.hi[0]), dy = Math.max(b.lo[1] - p[1], 0, p[1] - b.hi[1]), dz = Math.max(b.lo[2] - p[2], 0, p[2] - b.hi[2]);
        if (Math.hypot(dx, dy, dz) >= best) continue;
        const d = [p[0] - b.c0[0], p[1] - b.c0[1], p[2] - b.c0[2]];
        const q = [...b.c0];
        for (let i = 0; i < 3; i++) {
            const t = Math.min(1, Math.max(0, dot(d, b.e[i]) / b.e2[i]));
            for (let j = 0; j < 3; j++) q[j] += t * b.e[i][j];
        }
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return best;
}
const axeFp = posed(AXE, AXE.fp);
const scyAnim = prep(SCYTHE_GEO, { root_item: AXE.fp.root_item }).anim; // the owner's case: battleaxe numbers exactly
const scyPts = points(SCYTHE_GEO, scyAnim).pts;
const excess = dirs.map((d) => ({ d, over: support(scyPts, d) - support(axeFp.pts, d) })).sort((a, b) => b.over - a.over);
const CAM = (() => {
    const top = excess.filter((e) => e.over > excess[0].over - 2);
    const s = top.reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]);
    const n = Math.hypot(...s);
    return s.map((v) => v / n);
})();
const goodBoxes = KNOWN_GOOD.map((w) => obbs(posed(w, w.fp).pts));
const candidates = [];
{
    const scyBoxes = obbs(scyPts);
    const hAxe = support(axeFp.pts, CAM);
    const all = scyBoxes.flatMap((b) => [b.lo, b.hi]);
    const lo = [0, 1, 2].map((i) => Math.floor(Math.min(...all.map((p) => p[i])) - SHELL));
    const hi = [0, 1, 2].map((i) => Math.ceil(Math.max(...all.map((p) => p[i])) + SHELL));
    for (let x = lo[0]; x <= hi[0]; x += STEP) for (let y = lo[1]; y <= hi[1]; y += STEP) for (let z = lo[2]; z <= hi[2]; z += STEP) {
        const p = [x, y, z];
        if (dot(p, CAM) < hAxe + CLEAR) continue;
        if (dist(p, scyBoxes, SHELL + 1e-9) > SHELL) continue;
        if (goodBoxes.some((bx) => dist(p, bx, CLEAR) < CLEAR)) continue;
        candidates.push(p);
    }
}
const candBox = aabb(candidates);
console.log(`\ncamera (measured from the owner's scythe report, binding space)`);
console.log(`  scythe with the battleaxe's first-person numbers reaches ${excess[0].over.toFixed(2)} px past the battleaxe; toward-camera direction CAM ${fmt(CAM)}`);
console.log(`  camera candidates: ${candidates.length} points (step ${STEP}, shell ${SHELL}, clear ${CLEAR}) lo ${fmt(candBox.lo)} hi ${fmt(candBox.hi)}`);
if (!candidates.length) (bad++, console.log("  FAIL: no camera candidates - the measurement set-up is broken"));

function cameraTest(label, pts) {
    const boxes = obbs(pts);
    let near = Infinity, within = 0;
    for (const p of candidates) {
        const d = dist(p, boxes);
        near = Math.min(near, d);
        if (d < CLEAR) within++;
    }
    return { near, within, line: `${label.padEnd(34)} nearest camera candidate ${near.toFixed(2)} px; candidates closer than ${CLEAR} px: ${within}/${candidates.length}` };
}

// ---- 1 + 2. each hold ----------------------------------------------------------------------------------------------
function hold(label, view, bladeBones) {
    const w = posed(BLADE, bladeBones);
    const r = posed(SWORD, SWORD[view]);
    const c = compare(w.pts, r.pts, dirs);
    console.log(`\n${label}`);
    for (const m of [...new Set([...w.warnings, ...r.warnings])]) console.log(`  note: ${m}`);
    if (r.dropped.length) console.log(`  note: crusader_sword animation names bone(s) ${r.dropped.join(", ")} not in its geometry (ignored in game)`);
    if (w.dropped.length) console.log(`  WARN: sorc_blade animation names bone(s) ${w.dropped.join(", ")} not in its geometry`);
    console.log(`  sorc_blade     lo ${fmt(c.weapon.lo)} hi ${fmt(c.weapon.hi)} size ${fmt(c.weapon.size)}`);
    console.log(`  crusader_sword lo ${fmt(c.ref.lo)} hi ${fmt(c.ref.hi)} size ${fmt(c.ref.size)}`);
    const axisWorst = Math.max(...c.axisOver.flatMap((o) => [o.low, o.high]));
    console.log(`  box overshoot (px, >0 = past the sword): ${c.axisOver.map((o, i) => `${"xyz"[i]} ${o.low}/${o.high}`).join("  ")}  -> worst ${axisWorst}`);
    console.log(`  hull overshoot, any direction: ${c.worst.over.toFixed(2)} px along ${fmt(c.worst.dir)}`);
    const fails = [];
    if (view === "fp") {
        let cone = { over: -Infinity, dir: null };
        for (const d of dirs) {
            if (dot(d, CAM) < Math.cos((CONE * Math.PI) / 180)) continue;
            const o = support(w.pts, d) - support(r.pts, d);
            if (o > cone.over) cone = { over: o, dir: d };
        }
        const along = support(w.pts, CAM) - support(r.pts, CAM);
        console.log(`  toward the camera: reach along CAM ${support(w.pts, CAM).toFixed(2)} vs sword ${support(r.pts, CAM).toFixed(2)} (${along.toFixed(2)}); worst past the sword within ${CONE} deg ${cone.over.toFixed(2)} along ${fmt(cone.dir)}`);
        const cb = cameraTest("sorc_blade", w.pts), cs = cameraTest("crusader_sword (reference)", r.pts);
        const cx = cameraTest("scythe, battleaxe numbers (clips)", scyPts);
        console.log(`  ${cb.line}\n  ${cs.line}\n  ${cx.line}`);
        if (along > TOL) fails.push(`${along.toFixed(2)} px past the sword along CAM`);
        if (cone.over > CONE_TOL) fails.push(`${cone.over.toFixed(2)} px past the sword within ${CONE} deg of CAM`);
        if (cb.within) fails.push(`${cb.within} camera candidates closer than ${CLEAR} px`);
    }
    for (const [bone, pts] of Object.entries(w.byBone)) {
        const b = aabb(pts);
        console.log(`    ${bone.padEnd(7)} lo ${fmt(b.lo)} hi ${fmt(b.hi)}`);
    }
    if (axisWorst > TOL) fails.push(`box face ${axisWorst} px past the sword`);
    if (fails.length) (bad++, console.log(`  FAIL: ${fails.join("; ")}`));
    else console.log("  ok: inside the crusader_sword envelope" + (view === "fp" ? " and clear of the camera" : ""));
}
hold("FIRST person (current file)", "fp", BLADE.fp);
hold("THIRD person (current file)", "tp", BLADE.tp);
if (tryFp) hold(`FIRST person (candidate ${JSON.stringify(tryFp[rootName(BLADE.geo)])})`, "fp", tryFp);
process.exit(bad ? 1 : 0);
