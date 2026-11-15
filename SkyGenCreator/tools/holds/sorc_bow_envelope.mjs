// tools/holds/sorc_bow_envelope.mjs - the lead's analytic hold check for Ashstring (sg:sorc_bow), first person.
//   node tools/holds/sorc_bow_envelope.mjs                 the current files
//   node tools/holds/sorc_bow_envelope.mjs --try '<json>'  a candidate first-person root pose instead:
//        {"idle":{"rot":[..],"pos":[..]},"draw":{"rot":[..],"pos":[..]},"scale":s}  (idle -> draw by the aim
//        fraction, as tools/sorcery/draw_bow.mjs writes it; scale is a constant uniform root scale)
// Exit code 1 when the verdict is FIX NEEDED.
//
// SPACE: binding space (the bound root bone's parent frame, Bedrock-native axes, 1/16 block), via bbox.mjs. The
// bow's Molang (pre_animation, hold, draw sub-bones) is run by tools/sorcery/render_bow.mjs for every state; bones
// scaled to nothing (the arrow at rest) are dropped.
// REFERENCE: the five Crusader weapons under their own first-person holds (published, render fine in game); the
// envelope is their union. A bow is none of them, so the whole family is the scale reference.
// TOWARD THE CAMERA, two readings (129 degrees apart, so both are gated):
//   CAM_R  from the owner's report: the direction along which sg:sorc_scythe held with the battleaxe's exact numbers
//          reaches furthest past the battleaxe (the km_staff3.mjs recipe, so all hold agents use the same one)
//   CAM_S  the stand-in first-person rig (vanilla empty_hand arm pose, rightItem [0,0,-1], eye [0,25.9,0]): the unit
//          vector from the rightItem pivot to that eye in binding space
// GATES: along CAM_R and along CAM_S the bow reaches no further than the envelope, and in the stand-in rig no cube
// comes nearer the eye than the nearest Crusader weapon does. The 45-degree cones round each reading and the plain
// all-direction hull overshoot are printed as information.
import { loadGeo, loadAnim, points, aabb, support, directions, fmt, euler, apply } from "./bbox.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachablePose, holderEnv } from "../sorcery/render_bow.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const json = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
export const CONE = 45;
export const TOL = 0.05;

// ---- references --------------------------------------------------------------------------------------------------------
export const CRU = ["sword", "battleaxe", "spear", "mace", "warhammer"].map((w) => {
    const geo = loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`);
    const fp = loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`);
    const tp = loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.third_person_hold`);
    return { w, geo, fp, tp, pts: points(geo, fp).pts, tpPts: points(geo, tp).pts };
});
const AXE = CRU.find((c) => c.w === "battleaxe");
export const envPts = CRU.flatMap((c) => c.pts);
export const envTp = CRU.flatMap((c) => c.tpPts);

// ---- camera readings ---------------------------------------------------------------------------------------------------
export const dirs = directions(4000);
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
export const scyPts = points(scyGeo, { [scyGeo.bones.find((b) => !b.parent).name]: AXE.fp.root_item }).pts;
const excess = dirs.map((d) => ({ d, over: support(scyPts, d) - support(AXE.pts, d) })).sort((a, b) => b.over - a.over);
const unit = (v) => v.map((x) => x / Math.hypot(...v));
export const CAM_R = unit(excess.filter((e) => e.over > excess[0].over - 2).reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]));
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const BOUND = [T([8.5, 12, 12]), euler([95, -45, 115]), T([5, -22, 0]), T([0, 0, -1]), T([-6, 15, 1]), T([0, -24, 0])].reduce(mm);
const inv = (M) => {
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => M[j][i]));
    const t = [M[0][3], M[1][3], M[2][3]];
    const ti = R.map((r) => -(r[0] * t[0] + r[1] * t[1] + r[2] * t[2]));
    return [[...R[0], ti[0]], [...R[1], ti[1]], [...R[2], ti[2]], [0, 0, 0, 1]];
};
export const EYE_S = apply(inv(BOUND), [0, 25.9, 0]);
export const PIVOT = [0, 24, 0]; // the rightItem pivot in binding space (the -24 quirk)
export const CAM_S = unit(EYE_S.map((v, i) => v - PIVOT[i]));

/** Exact nearest distance from p to the cubes of a bbox.mjs point list (8 corners per cube, bit order x,y,z). */
export function nearest(p, pts) {
    let best = Infinity;
    for (let k = 0; k < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => c.map((v, i) => v - c0[i]));
        const d = p.map((v, i) => v - c0[i]);
        const q = [...c0];
        for (const v of e) {
            const L2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
            if (L2 < 1e-12) continue;
            const t = Math.min(1, Math.max(0, (d[0] * v[0] + d[1] * v[1] + d[2] * v[2]) / L2));
            for (let i = 0; i < 3; i++) q[i] += v[i] * t;
        }
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return best;
}
export const REF_EYE = Math.min(...CRU.map((c) => nearest(EYE_S, c.pts)));

// ---- the bow -----------------------------------------------------------------------------------------------------------
const BOW_GEO = loadGeo("RP/models/entity/sorc/sorc_bow.geo.json");
const BOW_ATT = json("RP/attachables/sorc_bow.json");
const BOW_ANIMS = json("RP/animations/sorc/sorc_bow.animation.json").animations;
const names = new Map(BOW_GEO.bones.map((b) => [b.name.toLowerCase(), b.name]));
const aimOf = (ticks) => (ticks < 0 ? 0 : Math.min(1, Math.max(0, ticks / 4))); // sgsb_aim with frame_alpha 0

/** Points of the bow in binding space at `ticks` (-1 = not drawing); `over` replaces the first-person root pose. */
export function bowPts(ticks, fp = true, over = null) {
    const pose = attachablePose(BOW_ATT, BOW_ANIMS, holderEnv(ticks, fp));
    if (fp && over) {
        const a = aimOf(ticks);
        const lerp = (u, v) => u.map((x, i) => x + (v[i] - x) * a);
        pose.root = { rot: lerp(over.idle.rot, over.draw.rot), pos: lerp(over.idle.pos, over.draw.pos), scale: [1, 1, 1].map(() => over.scale ?? 1) };
    }
    const anim = {};
    for (const [k, p] of Object.entries(pose)) anim[names.get(k)] = { rotation: p.rot, position: p.pos, scale: p.scale };
    const zero = new Set(Object.entries(anim).filter(([, a]) => a.scale.every((s) => Math.abs(s) < 1e-9)).map(([n]) => n));
    const geo = zero.size ? { ...BOW_GEO, bones: BOW_GEO.bones.map((b) => (zero.has(b.name) ? { ...b, cubes: [] } : b)) } : BOW_GEO;
    return { pts: points(geo, anim).pts, root: anim.root };
}

// The envelope's reach per direction never changes: computed once.
const ENV_SUP = dirs.map((d) => support(envPts, d));
const ENV_R = support(envPts, CAM_R), ENV_S = support(envPts, CAM_S);
const inCone = (cam) => dirs.map((d, i) => (d[0] * cam[0] + d[1] * cam[1] + d[2] * cam[2] >= Math.cos((CONE * Math.PI) / 180) ? i : -1)).filter((i) => i >= 0);
const CONE_R = inCone(CAM_R), CONE_S = inCone(CAM_S);
const cone = (pts, idx) => idx.reduce((w, i) => Math.max(w, support(pts, dirs[i]) - ENV_SUP[i]), -Infinity);
export const STATES = [["idle", -1], ["aim 1 tick", 1], ["aim 2 ticks", 2], ["aim 3 ticks", 3], ["aim done (4)", 4], ["half draw (10)", 10], ["full draw (20)", 20]];

/** All metrics of one state. */
export function measure(ticks, over = null) {
    const { pts, root } = bowPts(ticks, true, over);
    const aR = support(pts, CAM_R) - ENV_R;
    const aS = support(pts, CAM_S) - ENV_S;
    let all = -Infinity;
    dirs.forEach((d, i) => (all = Math.max(all, support(pts, d) - ENV_SUP[i])));
    const eye = nearest(EYE_S, pts);
    return { pts, root, box: aabb(pts), aR, aS, cR: cone(pts, CONE_R), cS: cone(pts, CONE_S), all, eye, grip: Math.hypot(...root.position.map((v, i) => v - PIVOT[i])), bad: Math.max(aR, aS) > TOL || eye < REF_EYE - TOL };
}

const r2 = (n) => n.toFixed(2).padStart(6);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const k = process.argv.indexOf("--try");
    const over = k > 0 ? JSON.parse(process.argv[k + 1]) : null;
    console.log(`binding space, Bedrock-native axes. CAM_R (owner's scythe report) ${fmt(CAM_R)}   CAM_S (stand-in rig eye ${fmt(EYE_S)}) ${fmt(CAM_S)}`);
    console.log(`  angle between the two readings ${((Math.acos(CAM_R.reduce((s, v, i) => s + v * CAM_S[i], 0)) * 180) / Math.PI).toFixed(0)} deg`);
    const env = aabb(envPts);
    console.log(`crusader first-person envelope lo ${fmt(env.lo)} hi ${fmt(env.hi)}  reach CAM_R ${r2(support(envPts, CAM_R))}  CAM_S ${r2(support(envPts, CAM_S))}  nearest the rig eye ${r2(REF_EYE)}`);
    for (const c of CRU) {
        const b = aabb(c.pts);
        console.log(`  ${c.w.padEnd(10)} lo ${fmt(b.lo)} hi ${fmt(b.hi)}  reach CAM_R ${r2(support(c.pts, CAM_R))}  CAM_S ${r2(support(c.pts, CAM_S))}  rig eye ${r2(nearest(EYE_S, c.pts))}`);
    }
    {
        const b = aabb(scyPts);
        console.log(`  method check - sorc_scythe on the battleaxe numbers: lo ${fmt(b.lo)} hi ${fmt(b.hi)}  reach CAM_R ${r2(support(scyPts, CAM_R))} (past envelope ${r2(support(scyPts, CAM_R) - support(envPts, CAM_R))})  CAM_S ${r2(support(scyPts, CAM_S))}  rig eye ${r2(nearest(EYE_S, scyPts))}`);
    }
    console.log(`\nsg:sorc_bow first person${over ? ` - CANDIDATE ${JSON.stringify(over)}` : " - current files"}:`);
    let fail = false;
    for (const [label, ticks] of STATES) {
        const m = measure(ticks, over);
        fail ||= m.bad;
        console.log(`  ${label.padEnd(15)} lo ${fmt(m.box.lo)} hi ${fmt(m.box.hi)}   root rot ${fmt(m.root.rotation)} pos ${fmt(m.root.position)} scale ${m.root.scale[0].toFixed(2)}`);
        console.log(`  ${"".padEnd(15)} past envelope along CAM_R ${r2(m.aR)} | along CAM_S ${r2(m.aS)} | rig eye ${r2(m.eye)} (floor ${REF_EYE.toFixed(2)})  -> ${m.bad ? "OUTSIDE" : "inside"}`);
        console.log(`  ${"".padEnd(15)} info: 45-deg cone CAM_R ${r2(m.cR)}  cone CAM_S ${r2(m.cS)}  any direction ${r2(m.all)}  grip ${m.grip.toFixed(2)} from the rightItem pivot`);
    }
    // Third person: plain all-direction hull overshoot over the crusader third-person holds (information only).
    console.log("\nthird person (information): all-direction hull overshoot over the crusader third-person envelope");
    for (const [label, ticks] of [["idle", -1], ["full draw (20)", 20]]) {
        const { pts } = bowPts(ticks, false);
        let worst = { over: -Infinity };
        for (const d of dirs) {
            const o = support(pts, d) - support(envTp, d);
            if (o > worst.over) worst = { over: o, d };
        }
        const b = aabb(pts);
        console.log(`  ${label.padEnd(15)} lo ${fmt(b.lo)} hi ${fmt(b.hi)}  worst overshoot ${r2(worst.over)} along ${fmt(worst.d)}`);
    }
    console.log(fail ? "\nverdict: FIX NEEDED (first person reaches past the crusader envelope toward the camera)" : "\nverdict: ok (first person stays inside the crusader envelope toward the camera)");
    process.exitCode = fail ? 1 : 0;
}
