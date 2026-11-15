// tools/holds/sorc_axe.mjs - first/third-person hold check for sg:sorc_axe against the Crusader battleaxe.
//   node tools/holds/sorc_axe.mjs            (reads the current animation file)
// Prints, in the root bone's binding space (Bedrock units), the transformed AABB of both weapons, the worst reach of
// the axe beyond the battleaxe's convex envelope, and the same measured in the render tools' first-person stand-in
// camera frame (camera at EYE looking +Z), which names the direction "toward the camera".
import { loadGeo, loadAnim, points, aabb, support, compare, directions, fmt } from "./bbox.mjs";

const AXE_GEO = "RP/models/entity/sorc/sorc_axe.geo.json";
const AXE_ANIM = "RP/animations/sorc/sorc_axe.animation.json";
const REF_GEO = "RP/models/entity/attachable/crusader_battleaxe.geo.json";
const REF_ANIM = "RP/animations/attachables/crusader_battleaxe.animation.json";

// ---- first-person stand-in rig of tools/sorcery/render_*.mjs, in Bedrock-native space --------------------------
// (the render tools work in display space = X mirrored; mirroring their rig gives the same rig in native space)
const rad = (d) => (d * Math.PI) / 180;
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const Rx = (a) => [[1, 0, 0, 0], [0, Math.cos(a), -Math.sin(a), 0], [0, Math.sin(a), Math.cos(a), 0], [0, 0, 0, 1]];
const Ry = (a) => [[Math.cos(a), 0, Math.sin(a), 0], [0, 1, 0, 0], [-Math.sin(a), 0, Math.cos(a), 0], [0, 0, 0, 1]];
const Rz = (a) => [[Math.cos(a), -Math.sin(a), 0, 0], [Math.sin(a), Math.cos(a), 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
const euler = ([a, b, c]) => mm(Rz(rad(-c)), mm(Ry(rad(b)), Rx(rad(-a))));
const chain = (...ms) => ms.reduce(mm);
// arm: pivot (-5,22,0) native, anim rot [95,-45,115], pos [13.5,-10,12] (vanilla first_person.empty_hand, which
// also moves rightitem by [0,0,-1]); rightItem pivot (-6,15,1), model origin 24 below it. `a` = attack time: the
// vanilla first_person.attack_rotation offsets on the arm (0 = at rest), with the vanilla
// v.first_person_item_rotation_factor = sin((1 - attack_time) * 180).
function fpParent(a = 0) {
    const pos = [13.5, -10, 12], rot = [95, -45, 115];
    if (a > 0) {
        const sd = (d) => Math.sin(rad(d));
        const f = sd((1 - a) * 180);
        const s1 = sd(f * a * 112), s2 = sd(f * (1 - a) * (1 - a) * 280);
        pos[0] += Math.min(999, Math.max(-7, -15.5 * s1)) * s1;
        pos[1] += sd(f * (1 - a) * (1 - a) * 200) * 7.5 - f * a * 15;
        pos[2] += sd(f * a * 120) * 1.75;
        rot[0] += s2 * -60;
        rot[1] += s2 * 40;
        rot[2] += s2 * 20;
    }
    const arm = chain(T([-5 + pos[0], 22 + pos[1], 0 + pos[2]]), euler(rot), T([5, -22, 0]));
    return chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]));
}
const FP_PARENT = fpParent(0);
const EYE = [0, 25.9, 0];
const camStats = (pts) => {
    let minZ = Infinity, minDist = Infinity, near = 0;
    for (const p of pts) {
        const d = [p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]];
        minZ = Math.min(minZ, d[2]);
        minDist = Math.min(minDist, Math.hypot(...d));
        if (d[2] < 2) near++;
    }
    return `nearest depth ${minZ.toFixed(2)}, nearest distance ${minDist.toFixed(2)}, corners closer than 2 units ${near}/${pts.length}`;
};

// ---- measure -------------------------------------------------------------------------------------------------
const axeGeo = loadGeo(AXE_GEO);
const refGeo = loadGeo(REF_GEO);
const refFp = loadAnim(REF_ANIM, "animation.crusader_battleaxe.first_person_hold");
const refTp = loadAnim(REF_ANIM, "animation.crusader_battleaxe.third_person_hold");
const axeFp = loadAnim(AXE_ANIM, "animation.sg_sorc_axe.first_person_hold");
const axeTp = loadAnim(AXE_ANIM, "animation.sg_sorc_axe.third_person_hold");

console.log("bones:", axeGeo.bones.map((b) => `${b.name}${b.parent ? "<" + b.parent : ""}(${(b.cubes ?? []).length})`).join(" "));
console.log("model-space extents  axe", fmt(aabb(points(axeGeo).pts).lo), fmt(aabb(points(axeGeo).pts).hi));
console.log("model-space extents  ref", fmt(aabb(points(refGeo).pts).lo), fmt(aabb(points(refGeo).pts).hi));

const dirs = directions(4000);
function report(label, axeAnim, refAnim, extra = {}) {
    const a = points(axeGeo, axeAnim);
    const r = points(refGeo, refAnim);
    for (const w of [...a.warnings, ...r.warnings]) console.log("  warn:", w);
    const c = compare(a.pts, r.pts, dirs);
    console.log(`\n== ${label}`);
    console.log("  binding space  axe lo", fmt(c.weapon.lo), "hi", fmt(c.weapon.hi), "size", fmt(c.weapon.size));
    console.log("                 ref lo", fmt(c.ref.lo), "hi", fmt(c.ref.hi), "size", fmt(c.ref.size));
    console.log("  AABB overshoot per axis (>0 = axe beyond ref):", c.axisOver.map((o, i) => `${"xyz"[i]} low ${o.low} high ${o.high}`).join(" | "));
    console.log(`  worst hull overshoot ${c.worst.over.toFixed(2)} along ${fmt(c.worst.dir)}`);
    if (extra.fp) {
        const ac = points(axeGeo, axeAnim, { pre: FP_PARENT });
        const rc = points(refGeo, refAnim, { pre: FP_PARENT });
        // "toward the camera" = direction from the grip area to the eye, in the stand-in camera frame
        const toCam = [0, 0, -1];
        const cc = compare(ac.pts, rc.pts, dirs);
        console.log("  stand-in camera frame axe lo", fmt(cc.weapon.lo), "hi", fmt(cc.weapon.hi));
        console.log("                        ref lo", fmt(cc.ref.lo), "hi", fmt(cc.ref.hi));
        console.log(`  reach toward camera (-Z): axe ${support(ac.pts, toCam).toFixed(2)} vs ref ${support(rc.pts, toCam).toFixed(2)} (larger = closer to the eye plane at z=0)`);
        console.log(`  worst hull overshoot in camera frame ${cc.worst.over.toFixed(2)} along ${fmt(cc.worst.dir)}`);
        console.log("  axe:", camStats(ac.pts));
        console.log("  ref:", camStats(rc.pts));
    }
    return c;
}
// rig sanity check (read-only): the scythe held with the battleaxe's first-person numbers is the case the owner saw
// clip through the camera; the stand-in rig should agree (reference far from the eye, scythe at/behind it)
{
    const scy = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
    const s = points(scy, { root_item: refFp.root_item }, { pre: FP_PARENT });
    const r = points(refGeo, refFp, { pre: FP_PARENT });
    console.log("\n== rig check, stand-in camera, battleaxe first-person numbers");
    console.log("  scythe:", camStats(s.pts), " camera-frame lo", fmt(aabb(s.pts).lo), "hi", fmt(aabb(s.pts).hi));
    console.log("  ref   :", camStats(r.pts));
}
report("FIRST PERSON (current file)", axeFp, refFp, { fp: true });
report("THIRD PERSON (current file)", axeTp, refTp);

// ---- stand-in rig, read back into binding space: toward-camera directions + a cone around them, and the swing ----
const inv = (M) => {
    const Rt = [0, 1, 2].map((i) => [0, 1, 2].map((j) => M[j][i]));
    const t = [0, 1, 2].map((i) => -(Rt[i][0] * M[0][3] + Rt[i][1] * M[1][3] + Rt[i][2] * M[2][3]));
    return [[...Rt[0], t[0]], [...Rt[1], t[1]], [...Rt[2], t[2]], [0, 0, 0, 1]];
};
const ap = (M, p) => [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2] + M[i][3]);
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const dirsSI = directions(4000);
function coneAround(label, weaponPts, refPts, dir, deg) {
    let worst = { over: -Infinity };
    for (const d of [dir, ...dirsSI]) {
        if (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2] < Math.cos(rad(deg)) - 1e-9) continue;
        const over = support(weaponPts, d) - support(refPts, d);
        if (over > worst.over) worst = { over, d };
    }
    const along = support(weaponPts, dir) - support(refPts, dir);
    console.log(`  ${label}: reach along it ${along >= 0 ? "+" : ""}${along.toFixed(2)} vs battleaxe; worst within ${deg} deg ${worst.over >= 0 ? "+" : ""}${worst.over.toFixed(2)} along ${fmt(worst.d)}`);
}
{
    const IB = inv(FP_PARENT);
    const eyeB = ap(IB, EYE);
    const gripB = ap(IB, ap(FP_PARENT, [0, 24, 0]));
    const viewB = unit([0, 1, 2].map((i) => -IB[i][2])); // camera-frame -Z (toward the camera plane)
    const eyeDirB = unit(eyeB.map((v, i) => v - gripB[i]));
    console.log(`\n== stand-in rig in binding space: eye ${fmt(eyeB)}, toward-camera axis ${fmt(viewB)}, hand->eye ${fmt(eyeDirB)}`);
    const ap_ = points(axeGeo, axeFp).pts, rp_ = points(refGeo, refFp).pts;
    for (const deg of [0, 20, 45]) {
        coneAround(`axe (current) toward-camera axis, cone ${deg}`, ap_, rp_, viewB, deg);
        coneAround(`axe (current) hand->eye,          cone ${deg}`, ap_, rp_, eyeDirB, deg);
    }
    // attack swing: the parent moves, the item does not; nearest depth / eye distance per frame
    let worst = null, refMin = Infinity, marginMin = Infinity;
    for (let a = 0; a <= 1.0001; a += 0.02) {
        const P = fpParent(a);
        const ac = points(axeGeo, axeFp, { pre: P }).pts, rc = points(refGeo, refFp, { pre: P }).pts;
        const dz = (pts) => Math.min(...pts.map((p) => p[2] - EYE[2]));
        const de = (pts) => Math.min(...pts.map((p) => Math.hypot(p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2])));
        const f = { a, az: dz(ac), rz: dz(rc), ae: de(ac), re: de(rc) };
        if (!worst || f.az < worst.az) worst = f;
        refMin = Math.min(refMin, f.rz);
        marginMin = Math.min(marginMin, f.az - f.rz);
    }
    console.log(`  attack swing, frame with the axe nearest the camera plane a=${worst.a.toFixed(2)}: depth axe ${worst.az.toFixed(2)} vs battleaxe ${worst.rz.toFixed(2)}; eye distance axe ${worst.ae.toFixed(2)} vs ${worst.re.toFixed(2)}`);
    console.log(`  attack swing, whole swing: axe nearest depth ${worst.az.toFixed(2)}, battleaxe nearest depth ${refMin.toFixed(2)}; smallest per-frame (axe - battleaxe) depth ${marginMin.toFixed(2)}`);
}

// ---- camera-candidate test (independent of the stand-in rig) ------------------------------------------------
// The owner saw the scythe, held with exactly the battleaxe's first-person numbers, pass through the camera, while
// the battleaxe itself renders fine. So the real camera, in binding space, lies within a few units of the scythe
// geometry AND clear of the battleaxe geometry. Candidates = grid points within SHELL of a scythe cube and at least
// CLEAR from every battleaxe cube. For each candidate: distance to the nearest weapon cube vs to the nearest
// battleaxe cube. If the weapon is never closer than the battleaxe, it is at least as safe as the reference.
const flag = (name, dflt) => {
    const k = process.argv.indexOf(`--${name}`);
    return k > 0 ? Number(process.argv[k + 1]) : dflt;
};
const SHELL = flag("shell", 3), CLEAR = flag("clear", 2), STEP = flag("step", 1), CONE = flag("cone", 45);
const obbs = (pts) => {
    const out = [];
    for (let k = 0; k < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]]);
        const e2 = e.map((v) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1e-12);
        const lo = [0, 1, 2].map((i) => Math.min(...pts.slice(k, k + 8).map((p) => p[i])));
        const hi = [0, 1, 2].map((i) => Math.max(...pts.slice(k, k + 8).map((p) => p[i])));
        out.push({ c0, e, e2, lo, hi });
    }
    return out;
};
function dist(p, boxes, cap = Infinity) {
    let best = cap;
    for (const b of boxes) {
        // cheap reject on the world AABB
        let dx = Math.max(b.lo[0] - p[0], 0, p[0] - b.hi[0]), dy = Math.max(b.lo[1] - p[1], 0, p[1] - b.hi[1]), dz = Math.max(b.lo[2] - p[2], 0, p[2] - b.hi[2]);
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
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const scyPts = points(scyGeo, { root_item: refFp.root_item }).pts;
const refPts = points(refGeo, refFp).pts;
const scyBoxes = obbs(scyPts);
const refBoxes = obbs(refPts);
// the camera direction, measured: where the scythe (battleaxe numbers) reaches past the battleaxe the most
const excess = dirs.map((d) => ({ d, over: support(scyPts, d) - support(refPts, d) })).sort((a, b) => b.over - a.over);
const top = excess.filter((e) => e.over > excess[0].over - 2);
const CAM = (() => {
    const k = process.argv.indexOf("--cam"); // --cam x,y,z overrides the measured direction
    if (k > 0) {
        const v = process.argv[k + 1].split(",").map(Number);
        return v.map((x) => x / Math.hypot(...v));
    }
    const s = top.reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]);
    const n = Math.hypot(...s);
    return s.map((v) => v / n);
})();
const cosd = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
console.log(`\n== toward-camera direction (binding space): scythe overshoots the battleaxe by ${excess[0].over.toFixed(2)} at most; weighted mean of the top directions ${fmt(CAM)} (sorc_blade agent: [0.79,-0.53,-0.32] normalised ${fmt([0.79, -0.53, -0.32].map((v) => v / Math.hypot(0.79, 0.53, 0.32)))})`);
function coneTest(label, anim, deg = CONE) {
    const p = points(axeGeo, anim).pts;
    let worst = { over: -Infinity };
    for (const d of dirs) {
        if (cosd(d, CAM) < Math.cos((deg * Math.PI) / 180)) continue;
        const over = support(p, d) - support(refPts, d);
        if (over > worst.over) worst = { over, d };
    }
    const along = support(p, CAM) - support(refPts, CAM);
    console.log(`  ${label}: reach along CAM ${support(p, CAM).toFixed(2)} vs battleaxe ${support(refPts, CAM).toFixed(2)} (diff ${along.toFixed(2)}); worst overshoot within ${deg} deg of CAM ${worst.over.toFixed(2)} along ${fmt(worst.d)}`);
    return worst.over;
}
coneTest("axe, current first person", axeFp);
coneTest("axe, battleaxe numbers only (no scale, no haft turn)", { sorc_axe: refFp.root_item });
coneTest("axe, battleaxe numbers + haft turn, no scale", { sorc_axe: refFp.root_item, haft: axeFp.haft });
console.log(`  (scythe with battleaxe numbers, for scale: reach along CAM ${support(scyPts, CAM).toFixed(2)})`);
const candidates = [];
const hRef = support(refPts, CAM);
{
    const all = scyBoxes.flatMap((b) => [b.lo, b.hi]);
    const lo = [0, 1, 2].map((i) => Math.floor(Math.min(...all.map((p) => p[i])) - SHELL));
    const hi = [0, 1, 2].map((i) => Math.ceil(Math.max(...all.map((p) => p[i])) + SHELL));
    for (let x = lo[0]; x <= hi[0]; x += STEP) for (let y = lo[1]; y <= hi[1]; y += STEP) for (let z = lo[2]; z <= hi[2]; z += STEP) {
        const p = [x, y, z];
        if (dist(p, scyBoxes, SHELL + 1e-9) > SHELL) continue;
        // the camera is beyond the battleaxe's reach toward the camera (else the battleaxe would clip too)
        if (cosd(p, CAM) < hRef + CLEAR) continue;
        const dr = dist(p, refBoxes);
        if (dr < CLEAR) continue;
        candidates.push({ p, dr });
    }
    const cl = aabb(candidates.map((c) => c.p));
    console.log(`\n== camera candidates (binding space): ${candidates.length} points, lo ${fmt(cl.lo)} hi ${fmt(cl.hi)}`);
}
function cameraTest(label, anim) {
    const boxes = obbs(points(axeGeo, anim).pts);
    let worst = { margin: Infinity }, minAxe = Infinity, closer = 0;
    for (const c of candidates) {
        const da = dist(c.p, boxes);
        minAxe = Math.min(minAxe, da);
        const margin = da - c.dr;
        if (margin < 0) closer++;
        if (margin < worst.margin) worst = { margin, p: c.p, da, dr: c.dr };
    }
    console.log(`  ${label}: nearest approach to any candidate ${minAxe.toFixed(2)}; candidates where the axe is closer than the battleaxe ${closer}/${candidates.length}; worst margin ${worst.margin.toFixed(2)} at ${fmt(worst.p)} (axe ${worst.da.toFixed(2)} vs ref ${worst.dr.toFixed(2)})`);
}
cameraTest("axe, current first person", axeFp);
cameraTest("axe, battleaxe numbers only (no scale, no haft turn)", { sorc_axe: refFp.root_item });
cameraTest("axe, battleaxe numbers + haft turn, no scale", { sorc_axe: refFp.root_item, haft: axeFp.haft });

// candidates passed on the command line as JSON: node sorc_axe.mjs --try '{"sorc_axe":{...},"haft":{...}}'
const i = process.argv.indexOf("--try");
if (i > 0) {
    const cand = JSON.parse(process.argv[i + 1]);
    report("FIRST PERSON (candidate)", cand, refFp, { fp: true });
    coneTest("axe, candidate", cand);
    cameraTest("axe, candidate", cand);
}
