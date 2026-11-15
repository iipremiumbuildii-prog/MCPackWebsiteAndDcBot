// tools/holds/sorc_staff_search.mjs - read-only search for a first-person "staff" bone that keeps the grip where the
// spear's is (same position, root pivot = model origin) and passes the RIG and CAM readings of tools/holds/sorc_staff.mjs:
// uniform scale s plus a small extra turn about the grip (binding-space axes), converted back to Bedrock Euler angles.
// Prints the best candidates (largest scale, then smallest extra turn). Verify the pick with sorc_staff.mjs --try.
// Run: node tools/holds/sorc_staff_search.mjs
import { loadGeo, loadAnim, points, support, directions, euler, fmt } from "./bbox.mjs";

// optional: node sorc_staff_search.mjs [margin] [step] [scales,comma,separated]  (pass = overshoot <= -margin, default +0.25)
const TOL = process.argv[2] !== undefined ? -Number(process.argv[2]) : 0.25;
const STEPD = Number(process.argv[3] ?? 5);
const SCALES = (process.argv[4] ?? "0.9,0.85,0.8,0.75,0.7,0.65,0.6").split(",").map(Number);
const GEO = loadGeo("RP/models/entity/sorc/sorc_staff.geo.json", "geometry.sg_sorc_staff");
const SP_GEO = loadGeo("RP/models/entity/attachable/crusader_spear.geo.json", "geometry.crusader_spear");
const SP_FP = loadAnim("RP/animations/attachables/crusader_spear.animation.json", "animation.crusader_spear.first_person_hold");
const AXE_GEO = loadGeo("RP/models/entity/attachable/crusader_battleaxe.geo.json", "geometry.crusader_battleaxe");
const AXE_FP = loadAnim("RP/animations/attachables/crusader_battleaxe.animation.json", "animation.crusader_battleaxe.first_person_hold");
const { rotation: ROT, position: POS } = SP_FP.blade;

const rad = (d) => (d * Math.PI) / 180;
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const Rx = (a) => [[1, 0, 0, 0], [0, Math.cos(a), -Math.sin(a), 0], [0, Math.sin(a), Math.cos(a), 0], [0, 0, 0, 1]];
const Ry = (a) => [[Math.cos(a), 0, Math.sin(a), 0], [0, 1, 0, 0], [-Math.sin(a), 0, Math.cos(a), 0], [0, 0, 0, 1]];
const Rz = (a) => [[Math.cos(a), -Math.sin(a), 0, 0], [Math.sin(a), Math.cos(a), 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];

/** Bedrock/bbox Euler [a,b,c] with euler([a,b,c]) = Rz(-c) Ry(b) Rx(-a) = R. */
function toEuler(R) {
    // R = Rz(g) Ry(b) Rx(h) with g = -c, h = -a:  R[2][0] = -sin b, R[2][1] = cos b sin h, R[2][2] = cos b cos h,
    // R[1][0] = sin g cos b, R[0][0] = cos g cos b
    const b = Math.asin(Math.max(-1, Math.min(1, -R[2][0])));
    const h = Math.atan2(R[2][1], R[2][2]);
    const g = Math.atan2(R[1][0], R[0][0]);
    const d = (x) => +((x * 180) / Math.PI).toFixed(3);
    return [d(-h), d(b), d(-g)];
}

// staff corners in its own root space (root at identity), orbit/star swept
const local = [];
for (let deg = 0; deg < 360; deg += 15) {
    const r = points(GEO, { orbit: { rotation: [0, deg, 0] }, star: { rotation: [0, -2 * deg, 0] } });
    for (const [bone, pts] of Object.entries(r.byBone)) if (deg === 0 || bone === "orbit" || bone === "star") local.push(...pts);
}
const xf = (M, pts) => pts.map((p) => [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2] + M[i][3]));

// the two "toward the camera" directions (same derivation as sorc_staff.mjs)
const spear = points(SP_GEO, SP_FP).pts;
const P0 = (() => {
    const arm = chain(T([-5 + 13.5, 22 - 10, 12]), euler([95, -45, 115]), T([5, -22, 0]));
    return chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]));
})();
const EYE_B = (() => {
    const q = [0, 1, 2].map((i) => [0, 25.9, 0][i] - P0[i][3]);
    return [0, 1, 2].map((i) => P0[0][i] * q[0] + P0[1][i] * q[1] + P0[2][i] * q[2]);
})();
const RIG = unit(EYE_B.map((e, i) => e - POS[i]));
const CAM = (() => {
    const dirs = directions(4000);
    const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
    const scy = points(scyGeo, { [scyGeo.bones.find((b) => !b.parent).name]: AXE_FP.root_item }).pts;
    const axe = points(AXE_GEO, AXE_FP).pts;
    const ex = dirs.map((d) => ({ d, over: support(scy, d) - support(axe, d) })).sort((a, b) => b.over - a.over);
    const top = ex.filter((e) => e.over > ex[0].over - 2);
    return unit(top.reduce((a, e) => a.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]));
})();
const refRig = support(spear, RIG), refCam = support(spear, CAM);
console.log(`RIG ${fmt(RIG)} spear reach ${refRig.toFixed(2)} | CAM ${fmt(CAM)} spear reach ${refCam.toFixed(2)}`);

const S = (s) => [[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]];
const found = [];
for (const s of SCALES) {
    for (let ax = -30; ax <= 30; ax += STEPD) for (let ay = -30; ay <= 30; ay += STEPD) for (let az = -30; az <= 30; az += STEPD) {
        const extra = chain(Rz(rad(az)), Ry(rad(ay)), Rx(rad(ax)));
        const R = mm(extra, euler(ROT));
        const pts = xf(chain(T(POS), R, S(s)), local);
        const oRig = support(pts, RIG) - refRig, oCam = support(pts, CAM) - refCam;
        if (oRig > TOL || oCam > TOL) continue;
        const turn = (Math.acos(Math.max(-1, Math.min(1, (extra[0][0] + extra[1][1] + extra[2][2] - 1) / 2))) * 180) / Math.PI;
        found.push({ s, turn, ax, ay, az, oRig, oCam, rot: toEuler(R) });
    }
}
found.sort((a, b) => b.s - a.s || a.turn - b.turn);
console.log(`${found.length} passing (scale, extra turn) combinations; smallest turns per scale:`);
const perScale = [...new Set(found.map((f) => f.s))].flatMap((s) => found.filter((f) => f.s === s).slice(0, 4));
for (const f of perScale) console.log(`  scale ${f.s.toFixed(2)} turn ${f.turn.toFixed(1).padStart(5)} deg (x ${f.ax}, y ${f.ay}, z ${f.az}) -> RIG ${f.oRig.toFixed(2)}, CAM ${f.oCam.toFixed(2)}; rotation ${JSON.stringify(f.rot)}`);
// round-trip check of the Euler conversion
const chk = toEuler(euler(ROT));
console.log(`euler round trip: ${JSON.stringify(ROT)} -> ${JSON.stringify(chk)}`);
