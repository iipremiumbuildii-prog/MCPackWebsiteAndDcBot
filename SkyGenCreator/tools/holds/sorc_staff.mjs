// tools/holds/sorc_staff.mjs - first/third-person hold check for sg:sorc_staff (the Vesper Lamp) against crusader_spear
// (a published add-on whose spear holds render fine in game; the staff shipped with the spear's first-person numbers).
//   node tools/holds/sorc_staff.mjs                 (BEFORE = the shipped numbers, then the current file, then a scale scan)
//   node tools/holds/sorc_staff.mjs --try '<json>'  (a candidate first-person "staff" bone, e.g. '{"scale":0.75}',
//                                                    merged over the current file's staff bone)
// Exit code 1 if the current file's (or the candidate's) first-person staff fails any camera reading below.
//
// SPACE. Binding space = the root bone's parent space of a bound attachable (binding = q.item_slot_to_bone_name),
// model origin 24 units below the rightItem pivot. Every cube corner, all bones; the orbit (0..360) and star (0..-720)
// sub-bones spin about Y, so they are swept every 15 degrees (the motes reach furthest at some angles).
// The real first-person camera is not known exactly, so the staff must pass THREE readings of "toward the camera":
//   RIG  the stand-in rig of tools/sorcery/render_axe.mjs (vanilla first-person arm pose, rightItem, eye [0,25.9,0]
//        looking +Z), also over the vanilla first-person attack swing. Known weakness: it keeps the owner's broken
//        scythe ~22 units from the eye, so on its own it does not reproduce the bug.
//   CAM  measured from the owner's report, as in tools/holds/km_staff3.mjs / sorc_axe.mjs: sorc_scythe held with the
//        battleaxe's exact first-person numbers passes through the camera while every Crusader weapon renders fine,
//        so "toward the camera" = the directions along which that scythe reaches furthest past the battleaxe.
//   ZONE camera candidates: grid points within SHELL of that scythe's cubes, past the battleaxe's reach along CAM by
//        CLEAR, and at least CLEAR from every Crusader weapon's first-person cubes. The staff must stay at least CLEAR
//        from all of them (as every Crusader weapon does by construction) and reach no further along CAM than the spear.
import { loadGeo, loadAnim, points, aabb, support, compare, directions, euler, apply, fmt } from "./bbox.mjs";

const TOL = 0.25, SHELL = 3, CLEAR = 2, STEP = 1, CONE = 45;
const GEO = loadGeo("RP/models/entity/sorc/sorc_staff.geo.json", "geometry.sg_sorc_staff");
const ANIM = "RP/animations/sorc/sorc_staff.animation.json";
const FP = "animation.sg_sorc_staff.first_person_hold", TP = "animation.sg_sorc_staff.third_person_hold";
const ROOT = "staff";
const CRU = (w) => ({
    name: `crusader_${w}`,
    geo: loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`, `geometry.crusader_${w}`),
    fp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`),
    tp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.third_person_hold`),
});
const SPEAR = CRU("spear"), AXE = CRU("battleaxe");
const GOOD = ["spear", "battleaxe", "sword", "mace", "warhammer"].map(CRU);
const BEFORE = { rotation: SPEAR.fp.blade.rotation, position: SPEAR.fp.blade.position }; // as shipped: the spear's numbers

// ---- geometry sampling ---------------------------------------------------------------------------------------------
/** Staff corners (groups of 8 per cube) with orbit/star swept through their spin; static bones counted once. */
function staffPts(anim, pre) {
    const out = [];
    for (let deg = 0; deg < 360; deg += 15) {
        const a = { ...anim, orbit: { rotation: [0, deg, 0] }, star: { rotation: [0, -2 * deg, 0] } };
        const r = points(GEO, a, pre ? { pre } : {});
        for (const [bone, pts] of Object.entries(r.byBone)) if (deg === 0 || bone === "orbit" || bone === "star") out.push(...pts);
    }
    return out;
}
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
const unit = (v) => v.map((x) => x / Math.hypot(...v));

// ---- RIG: stand-in first-person rig (same numbers as render_axe.mjs / sorc_scythe.mjs), native Bedrock space ----------
const rad = (d) => (d * Math.PI) / 180;
const sin = (d) => Math.sin(rad(d));
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const EYE = [0, 25.9, 0];
/** camera frame <- binding space; a = attack time (0 = at rest), vanilla animation.player.first_person.attack_rotation */
function fpParent(a = 0) {
    const pos = [13.5, -10, 12], rot = [95, -45, 115];
    if (a > 0) {
        const f = sin((1 - a) * 180), s1 = sin(f * a * 112), s2 = sin(f * (1 - a) * (1 - a) * 280);
        pos[0] += Math.max(-7, Math.min(999, -15.5 * s1)) * s1;
        pos[1] += sin(f * (1 - a) * (1 - a) * 200) * 7.5 - f * a * 15;
        pos[2] += sin(f * a * 120) * 1.75;
        rot[0] += s2 * -60; rot[1] += s2 * 40; rot[2] += s2 * 20;
    }
    const pivot = [-5, 22, 0];
    const arm = chain(T(pivot.map((p, i) => p + pos[i])), euler(rot), T(pivot.map((p) => -p)));
    return chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]));
}
const P0 = fpParent(0);
const EYE_B = (() => { // rigid inverse
    const q = [0, 1, 2].map((i) => EYE[i] - P0[i][3]);
    return [0, 1, 2].map((i) => P0[0][i] * q[0] + P0[1][i] * q[1] + P0[2][i] * q[2]);
})();
const RIG_DIR = unit(EYE_B.map((e, i) => e - SPEAR.fp.blade.position[i])); // spear grip -> eye, binding space
const eyeDist = (pts) => Math.min(...pts.map((p) => Math.hypot(p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2])));

// ---- CAM + ZONE: the camera measured from the owner's scythe report ---------------------------------------------------
const dirs = directions(4000);
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const scyPts = points(scyGeo, { [scyGeo.bones.find((b) => !b.parent).name]: AXE.fp.root_item }).pts;
const axePts = points(AXE.geo, AXE.fp).pts;
const excess = dirs.map((d) => ({ d, over: support(scyPts, d) - support(axePts, d) })).sort((a, b) => b.over - a.over);
const CAM = (() => {
    const top = excess.filter((e) => e.over > excess[0].over - 2);
    return unit(top.reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]));
})();
const candidates = [];
{
    const goodBoxes = obbs(GOOD.flatMap((w) => points(w.geo, w.fp).pts));
    const scyBoxes = obbs(scyPts);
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
const spearZone = candidates.map((p) => dist(p, spearBoxes));
const spearZoneNear = Math.min(...spearZone);

// ---- one first-person measurement --------------------------------------------------------------------------------------
function swingNearest(ptsOf) {
    let worst = { a: 0, d: Infinity };
    for (let a = 0.02; a < 1; a += 0.04) {
        const d = eyeDist(ptsOf(fpParent(a)));
        if (d < worst.d) worst = { a, d };
    }
    return worst;
}
const spearSwing = swingNearest((P) => points(SPEAR.geo, SPEAR.fp, { pre: P }).pts);
const spearRigNear = eyeDist(points(SPEAR.geo, SPEAR.fp, { pre: P0 }).pts);

function measure(label, staffBone, verbose = true) {
    const anim = { ...loadAnim(ANIM, FP), [ROOT]: staffBone };
    const pts = staffPts(anim);
    const c = compare(pts, spearFp, dirs);
    const rig = { reach: support(pts, RIG_DIR), ref: support(spearFp, RIG_DIR), near: eyeDist(staffPts(anim, P0)) };
    const swing = swingNearest((P) => staffPts(anim, P));
    let cone = { over: -Infinity, d: null };
    for (const u of dirs) {
        if (dot(u, CAM) < Math.cos(rad(CONE))) continue;
        const o = support(pts, u) - support(spearFp, u);
        if (o > cone.over) cone = { over: o, d: u };
    }
    const along = support(pts, CAM) - support(spearFp, CAM);
    const boxes = obbs(pts);
    let near = Infinity, closer = 0;
    candidates.forEach((p, k) => {
        const d = dist(p, boxes, near + 50);
        near = Math.min(near, d);
        if (d < spearZone[k] && d < CLEAR) closer++;
    });
    // pass/fail = reach toward the camera (RIG, CAM) and the camera candidates (ZONE). The eye distance and the cone are
    // notes only: the lamp head is ~3x wider than the spear head, so sideways it always sits nearer than the thin spear
    // does, which cannot put it through a camera that is ~19 units away (RIG) or >= CLEAR from it (ZONE).
    const fails = [], notes = [];
    if (rig.reach - rig.ref > TOL) fails.push("RIG reach");
    if (rig.near < spearRigNear - TOL || swing.d < spearSwing.d - TOL) notes.push("nearer the stand-in eye than the spear (sideways girth)");
    if (along > TOL) fails.push("CAM reach");
    if (cone.over > TOL) notes.push(`reaches past the spear within ${CONE} deg of CAM (sideways girth)`);
    if (near < CLEAR - 1e-9 || near < Math.min(CLEAR, spearZoneNear)) fails.push("ZONE");
    if (verbose) {
        console.log(`\n== FIRST PERSON, ${label}: ${ROOT} ${JSON.stringify(staffBone)}`);
        console.log(`  binding space  staff lo ${fmt(c.weapon.lo)} hi ${fmt(c.weapon.hi)} size ${fmt(c.weapon.size)}`);
        console.log(`                 spear lo ${fmt(c.ref.lo)} hi ${fmt(c.ref.hi)} size ${fmt(c.ref.size)}`);
        console.log(`  AABB overshoot (>0 = past the spear): ${c.axisOver.map((o, i) => `${"xyz"[i]} low ${o.low} high ${o.high}`).join(" | ")}`);
        console.log(`  worst reach past the spear hull, any direction: ${c.worst.over.toFixed(2)} along ${fmt(c.worst.dir)}`);
        console.log(`  RIG  reach toward the stand-in eye ${fmt(RIG_DIR)}: staff ${rig.reach.toFixed(2)} vs spear ${rig.ref.toFixed(2)} -> ${(rig.reach - rig.ref).toFixed(2)}`);
        console.log(`       nearest to the eye at rest ${rig.near.toFixed(2)} (spear ${spearRigNear.toFixed(2)}); over the attack swing ${swing.d.toFixed(2)} at a=${swing.a.toFixed(2)} (spear ${spearSwing.d.toFixed(2)} at a=${spearSwing.a.toFixed(2)})`);
        console.log(`  CAM  reach along ${fmt(CAM)}: staff ${support(pts, CAM).toFixed(2)} vs spear ${support(spearFp, CAM).toFixed(2)} -> ${along.toFixed(2)}; worst within ${CONE} deg ${cone.over.toFixed(2)} along ${fmt(cone.d)}`);
        console.log(`  ZONE nearest approach to the camera candidates ${near.toFixed(2)} (spear ${spearZoneNear.toFixed(2)}, need >= ${CLEAR}); candidates within ${CLEAR} and closer than the spear: ${closer}/${candidates.length}`);
        for (const n of notes) console.log(`  note: ${n}`);
        console.log(fails.length ? `  FAIL: ${fails.join(", ")}` : "  ok: inside the crusader_spear envelope toward the camera under all three readings");
    }
    return { fails, rig, along, cone: cone.over, near, swing, hull: c.worst.over, box: c.weapon };
}

// ---- report ------------------------------------------------------------------------------------------------------------
{
    const k = aabb(points(GEO).pts), r = aabb(points(SPEAR.geo).pts);
    console.log("rest pose, own root space (spin not swept)");
    console.log(`  sorc_staff     lo ${fmt(k.lo)} hi ${fmt(k.hi)} size ${fmt(k.size)}`);
    console.log(`  crusader_spear lo ${fmt(r.lo)} hi ${fmt(r.hi)} size ${fmt(r.size)}`);
    console.log(`stand-in eye in binding space ${fmt(EYE_B)}`);
    console.log(`CAM (binding space) ${fmt(CAM)}: the scythe with the battleaxe's numbers reaches ${excess[0].over.toFixed(2)} past the battleaxe`);
    const cl = aabb(candidates);
    console.log(`ZONE ${candidates.length} camera candidates, lo ${fmt(cl.lo)} hi ${fmt(cl.hi)}`);
}
measure("BEFORE (as shipped = crusader_spear numbers)", BEFORE);
const cur = loadAnim(ANIM, FP)[ROOT];
let verdict = measure("CURRENT FILE", cur);

console.log("\n== scan: uniform root scale about the grip (root pivot = model origin), spear rotation/position");
for (const s of [1, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6]) {
    const m = measure("", { ...BEFORE, scale: s }, false);
    console.log(`  scale ${s.toFixed(2)}: RIG reach ${(m.rig.reach - m.rig.ref).toFixed(2)}, eye ${m.rig.near.toFixed(2)}/${m.swing.d.toFixed(2)} | CAM reach ${m.along.toFixed(2)}, cone ${m.cone.toFixed(2)} | ZONE near ${m.near.toFixed(2)} | hull ${m.hull.toFixed(2)} -> ${m.fails.length ? "FAIL " + m.fails.join(", ") : "ok"}`);
}

console.log("\n== THIRD PERSON (current file), binding space (camera metres away; shape and grip only)");
{
    const tp = loadAnim(ANIM, TP);
    const s = aabb(staffPts(tp)), r = aabb(points(SPEAR.geo, SPEAR.tp).pts);
    console.log(`  staff lo ${fmt(s.lo)} hi ${fmt(s.hi)}   ${ROOT} ${JSON.stringify(tp[ROOT])}`);
    console.log(`  spear lo ${fmt(r.lo)} hi ${fmt(r.hi)}   blade ${JSON.stringify(SPEAR.tp.blade)}`);
    const gs = apply(chain(T(tp[ROOT].position), euler(tp[ROOT].rotation)), [0, 0, 0]);
    console.log(`  grip (model origin) staff ${fmt(gs)} vs spear ${fmt(SPEAR.tp.blade.position)}`);
}

const i = process.argv.indexOf("--try");
if (i > 0) verdict = measure("CANDIDATE", { ...cur, ...JSON.parse(process.argv[i + 1]) });
process.exit(verdict.fails.length ? 1 : 0);
