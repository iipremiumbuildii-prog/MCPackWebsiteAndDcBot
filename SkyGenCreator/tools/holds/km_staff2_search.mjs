// tools/holds/km_staff2_search.mjs - read-only search for a first-person "rightitem" transform of sg:km_staff2 that
// stays inside crusader_spear's envelope toward the camera under BOTH camera estimates at once (PIVOT frame):
//   CAM  the scythe-excess direction (tools/holds/km_staff2.mjs), and
//   RIG  the vanilla first-person arm rig (reach along its grip->eye line, and nearest depth >= the spear's).
// The two estimates disagree about moving the grip (their toward-camera directions are ~120 deg apart), so the
// search tries the original rotation +- small tweaks, grip at the original place / halfway / on the spear's grip,
// and uniform scales about the grip. The swept staff (orb + rings over a full turn) is precomputed once in model
// space with an identity root and cut down to its hull extreme points; each candidate is then an affine map.
// Run: node tools/holds/km_staff2_search.mjs
import { loadGeo, loadAnim, points, directions, euler, apply, fmt } from "./bbox.mjs";

const GEO = loadGeo("RP/models/entity/km/km_staff2.geo.json", "geometry.km_staff2");
const FP = loadAnim("RP/animations/km/km_staff2.b.animation.json", "animation.km_staff2.first_person");
const SPEAR_GEO = loadGeo("RP/models/entity/attachable/crusader_spear.geo.json", "geometry.crusader_spear");
const SPEAR_FP = loadAnim("RP/animations/attachables/crusader_spear.animation.json", "animation.crusader_spear.first_person_hold");
const AXE_GEO = loadGeo("RP/models/entity/attachable/crusader_battleaxe.geo.json", "geometry.crusader_battleaxe");
const AXE_FP = loadAnim("RP/animations/attachables/crusader_battleaxe.animation.json", "animation.crusader_battleaxe.first_person_hold");
const SCY_GEO = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const PIV = GEO.bones.find((b) => !b.parent).pivot;
const FRAME = [-PIV[0], 24 - PIV[1], -PIV[2]]; // PIVOT reading
const NS = 72;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const sup = (pts, d) => { let m = -Infinity; for (const p of pts) { const v = dot(p, d); if (v > m) m = v; } return m; };
const DIRS = directions(6000);
function hullPts(pts) {
    const keep = new Set();
    for (const d of DIRS) { let m = -Infinity, k = -1; for (let i = 0; i < pts.length; i++) { const v = dot(pts[i], d); if (v > m) { m = v; k = i; } } keep.add(k); }
    return [...keep].map((i) => pts[i]);
}

// swept staff, identity root
const isKf = (v) => v && typeof v === "object" && !Array.isArray(v);
const base = {}, spins = {};
for (const [bone, ch] of Object.entries(FP)) {
    if (bone === "rightitem") continue;
    base[bone] = {};
    for (const [c, v] of Object.entries(ch)) {
        if (!isKf(v)) { base[bone][c] = v; continue; }
        const ks = Object.keys(v).sort((a, b) => a - b), a = v[ks[0]], b = v[ks[ks.length - 1]];
        base[bone][c] = a;
        spins[bone] = { a, sign: b.map((x, i) => Math.sign(x - a[i])) };
    }
}
const all = [];
for (let s = 0; s < NS; s++) {
    const an = structuredClone(base);
    for (const [bone, sp] of Object.entries(spins)) an[bone].rotation = sp.a.map((v, i) => v + sp.sign[i] * (360 * s) / NS);
    all.push(...points(GEO, an).pts);
}
const P0 = hullPts(all);

// camera estimates (binding space)
const scyPts = points(SCY_GEO, { root_item: AXE_FP.root_item }).pts;
const axePts = points(AXE_GEO, AXE_FP).pts;
const ex = DIRS.map((d) => ({ d, o: sup(scyPts, d) - sup(axePts, d) })).sort((a, b) => b.o - a.o);
const CAM = unit(ex.filter((e) => e.o > ex[0].o - 2).reduce((s, e) => s.map((v, k) => v + e.d[k] * e.o), [0, 0, 0]));
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const S = (s) => [[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]];
const RIG = [T([-5 + 13.5, 22 - 10, 12]), euler([95, -45, 115]), T([5, -22, 0]), T([0, 0, -1]), T([-6, 15 - 24, 1])].reduce(mm);
const Rt = [0, 1, 2].map((i) => [0, 1, 2].map((j) => RIG[j][i]));
const EYE = [0, 25.9, 0];
const EYE_B = [0, 1, 2].map((i) => dot(Rt[i], [EYE[0] - RIG[0][3], EYE[1] - RIG[1][3], EYE[2] - RIG[2][3]]));
const spearPts = points(SPEAR_GEO, SPEAR_FP).pts;
const SPEAR_GRIP = SPEAR_FP.blade.position;
const RIGDIR = unit(EYE_B.map((v, i) => v - SPEAR_GRIP[i]));
const depth = (pts) => { let m = Infinity; for (const p of pts) m = Math.min(m, apply(RIG, p)[2]); return m; };
const REF = { cam: sup(spearPts, CAM), rig: sup(spearPts, RIGDIR), depth: depth(spearPts) };

const ROT0 = FP.rightitem.rotation, POS0 = FP.rightitem.position;
const POS1 = SPEAR_GRIP.map((v, i) => v - FRAME[i] - PIV[i]); // grip on the spear's grip
function evalCand(rot, pos, s) {
    const M = [T(FRAME), T(PIV.map((p, i) => p + pos[i])), euler(rot), S(s), T(PIV.map((p) => -p))].reduce(mm);
    const pts = P0.map((p) => apply(M, p));
    return { cam: sup(pts, CAM) - REF.cam, rig: sup(pts, RIGDIR) - REF.rig, depth: depth(pts) - REF.depth };
}
console.log(`CAM ${fmt(CAM)}  RIG grip->eye ${fmt(RIGDIR)}  (angle between ${(Math.acos(dot(CAM, RIGDIR)) * 180 / Math.PI).toFixed(0)} deg); hull pts ${P0.length}`);
const show = (label, rot, pos, s) => {
    const r = evalCand(rot, pos, s);
    console.log(`${label.padEnd(26)} rot ${fmt(rot)} pos ${fmt(pos)} scale ${s.toFixed(2)}: CAM over ${r.cam.toFixed(2).padStart(6)}  RIG over ${r.rig.toFixed(2).padStart(6)}  RIG depth vs spear ${r.depth.toFixed(2).padStart(6)}`);
};
show("original", ROT0, POS0, 1);
show("km_staff-style (y 67.5, 0.7)", [90, 67.5, -30], POS0, 0.7);
show("grip on spear grip, 0.7", ROT0, POS1, 0.7);

const found = [];
for (const s of [0.85, 0.8, 0.75, 0.7, 0.65, 0.6])
    for (const t of [0, 0.5, 1])
        for (let dx = -25; dx <= 25; dx += 5) for (let dy = -25; dy <= 25; dy += 5) for (let dz = -25; dz <= 25; dz += 5) {
            const rot = [ROT0[0] + dx, ROT0[1] + dy, ROT0[2] + dz];
            const pos = POS0.map((v, i) => v + (POS1[i] - v) * t);
            const r = evalCand(rot, pos, s);
            if (r.cam <= 0 && r.rig <= 0 && r.depth >= 0) found.push({ s, t, rot, pos, change: Math.hypot(dx, dy, dz), r });
        }
found.sort((a, b) => b.s - a.s || a.change - b.change || a.t - b.t);
console.log(`\n${found.length} candidates pass CAM + RIG (PIVOT); best by largest scale, then smallest rotation change:`);
for (const f of found.slice(0, 12)) show(`s ${f.s} t ${f.t} dRot ${f.change.toFixed(1)}`, f.rot, f.pos, f.s);
for (const s of [0.8, 0.75, 0.7]) {
    const g = found.filter((f) => f.s === s).sort((a, b) => a.change - b.change || a.t - b.t)[0];
    if (g) show(`smallest change at ${s}`, g.rot, g.pos, s);
}

// Second pass: shaft direction like the Crusader long weapons (spear, battleaxe, mace, warhammer: mean tip direction
// in binding space), with >= 0.5 margin on every camera test.
const tipOf = (rot) => { const R = euler(rot); return [R[0][1], R[1][1], R[2][1]]; };
const longTip = unit(["spear", "battleaxe", "mace", "warhammer"].map((w) => {
    const a = loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`);
    return tipOf(Object.values(a)[0].rotation);
}).reduce((s, v) => s.map((x, i) => x + v[i]), [0, 0, 0]));
const deg = (a, b) => (Math.acos(Math.min(1, dot(unit(a), unit(b)))) * 180) / Math.PI;
console.log(`\nCrusader long-weapon mean tip ${fmt(longTip)}; original km tip ${fmt(tipOf(ROT0))} (${deg(tipOf(ROT0), longTip).toFixed(0)} deg off)`);
const second = [];
for (const s of [0.85, 0.8, 0.75])
    for (let dx = -40; dx <= 40; dx += 5) for (let dy = -40; dy <= 40; dy += 5) for (let dz = -40; dz <= 40; dz += 5) {
        const rot = [ROT0[0] + dx, ROT0[1] + dy, ROT0[2] + dz];
        const r = evalCand(rot, POS1, s);
        if (r.cam <= -0.5 && r.rig <= -0.5 && r.depth >= 0.5) second.push({ s, rot, off: deg(tipOf(rot), longTip), change: Math.hypot(dx, dy, dz), r });
    }
// Third test on the best few: CAND - the camera candidate points of tools/holds/km_staff2.mjs (within 3 of the
// scythe's cubes, 2 past the battleaxe along CAM, 2 clear of every Crusader weapon); the staff's full swept boxes
// must come no nearer to any of them than the spear's boxes do.
function obbs(pts) {
    const out = [];
    for (let k = 0; k + 7 < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]]);
        const lo = [0, 1, 2].map((i) => Math.min(...pts.slice(k, k + 8).map((p) => p[i])));
        const hi = [0, 1, 2].map((i) => Math.max(...pts.slice(k, k + 8).map((p) => p[i])));
        out.push({ c0, e, e2: e.map((v) => dot(v, v) || 1e-12), lo, hi });
    }
    return out;
}
function dist(p, boxes, cap = Infinity) {
    let best = cap;
    for (const b of boxes) {
        const dx = Math.max(b.lo[0] - p[0], 0, p[0] - b.hi[0]), dy = Math.max(b.lo[1] - p[1], 0, p[1] - b.hi[1]), dz = Math.max(b.lo[2] - p[2], 0, p[2] - b.hi[2]);
        if (dx * dx + dy * dy + dz * dz >= best * best) continue;
        const d = [p[0] - b.c0[0], p[1] - b.c0[1], p[2] - b.c0[2]];
        const q = [...b.c0];
        for (let i = 0; i < 3; i++) { const t = Math.min(1, Math.max(0, dot(d, b.e[i]) / b.e2[i])); q[0] += t * b.e[i][0]; q[1] += t * b.e[i][1]; q[2] += t * b.e[i][2]; }
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return best;
}
const GOOD = ["sword", "battleaxe", "spear", "mace", "warhammer"].map((w) => points(
    loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`, `geometry.crusader_${w}`),
    loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`)).pts);
const goodBoxes = obbs(GOOD.flat()), scyBoxes = obbs(scyPts), spearBoxes = obbs(spearPts);
const cand = [];
{
    const hAxe = sup(axePts, CAM);
    const lo = [0, 1, 2].map((i) => Math.floor(Math.min(...scyBoxes.map((b) => b.lo[i])) - 3));
    const hi = [0, 1, 2].map((i) => Math.ceil(Math.max(...scyBoxes.map((b) => b.hi[i])) + 3));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const p = [x, y, z];
        if (dot(p, CAM) < hAxe + 2 || dist(p, scyBoxes, 3 + 1e-9) > 3 || dist(p, goodBoxes, 2) < 2) continue;
        cand.push({ p, spear: dist(p, spearBoxes) });
    }
}
function candTest(rot, pos, s) {
    const M = [T(FRAME), T(PIV.map((p, i) => p + pos[i])), euler(rot), S(s), T(PIV.map((p) => -p))].reduce(mm);
    const boxes = obbs(all.map((p) => apply(M, p)));
    let closer = 0, margin = Infinity;
    for (const c of cand) { const d = dist(c.p, boxes, c.spear + 3); if (d < c.spear) closer++; margin = Math.min(margin, d - c.spear); }
    return { closer, margin };
}
console.log(`\nCAND: ${cand.length} camera candidates`);
for (const s of [0.85, 0.8, 0.75]) {
    const best = second.filter((f) => f.s === s).sort((a, b) => a.off - b.off || a.change - b.change).slice(0, 10);
    for (const f of best) {
        const c = candTest(f.rot, POS1, s);
        show(`s ${s} tip ${f.off.toFixed(0)} deg off, dRot ${f.change.toFixed(0)}`, f.rot, POS1, s);
        console.log(`${"".padEnd(26)} CAND closer ${c.closer} margin ${c.margin.toFixed(2)}  tip binding ${fmt(tipOf(f.rot))}  rig camera ${fmt([0, 1, 2].map((i) => dot(RIG[i].slice(0, 3), tipOf(f.rot))))}`);
    }
}
