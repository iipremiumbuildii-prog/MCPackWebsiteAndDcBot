// tools/holds/km_staff3_fp.mjs - first-person decision check for sg:km_staff3 (Cinderscribe staff III) against
// crusader_spear, in two independent camera estimates, plus a scan of uniform first-person root scales.
//   node tools/holds/km_staff3_fp.mjs            (current animation file)
//   node tools/holds/km_staff3_fp.mjs --scale S  (also report the current pose with a uniform root scale S)
//
// FRAMES. km_staff3 is a LEGACY attachable (root bone literally named "rightitem", no binding, pivot [0,12,-1]);
// the spear is bound (binding = q.item_slot_to_bone_name; model origin 24 below the rightItem pivot).
//   PIVOT  (used)  the legacy root's own pivot sits on the rightItem pivot. Evidence: the Ken Maho author's
//                  in-game third-person holds put staff3 and book_caliburn in the fist only under this reading
//                  (tools/holds/km_staff3_probe.mjs), and it is the reading under which armor (bones copying the
//                  player's pivots) lines up.
//   MODEL          the legacy bone's cubes are in the player's model space (point [-6,15,1] = the hand).
//   ORIGIN         the model origin on the rightItem pivot (breaks armor; shown for sensitivity only).
// CAMERA ESTIMATES.
//   RIG  vanilla first-person pose read from the installed game (animation.player.first_person.empty_hand: right
//        arm rot [95,-45,115] pos [13.5,-10,12], rightitem [0,0,-1]; attack_rotation for the swing), eye at
//        [0,EYE_Y,0] looking +Z. "Toward the camera" = -Z (and the grip->eye line).
//   SCY  the direction along which sorc_scythe held with the battleaxe's numbers (what the owner saw pass through
//        the camera) reaches furthest past the battleaxe (same construction as tools/holds/km_staff3.mjs).
// PASS = along every toward-camera direction the staff reaches no further than the spear (+TOL), and in the rig it
//        comes no nearer the eye than the spear does, at rest and through the attack swing.
import { loadGeo, loadAnim, points, aabb, support, directions, euler, apply, fmt } from "./bbox.mjs";

const GEO = loadGeo("RP/models/entity/km/km_staff3.geo.json", "geometry.km_staff3");
const ANIM = "RP/animations/km/km_staff3.animation.json";
const SPEAR_GEO = loadGeo("RP/models/entity/attachable/crusader_spear.geo.json", "geometry.crusader_spear");
const SPEAR_FP = loadAnim("RP/animations/attachables/crusader_spear.animation.json", "animation.crusader_spear.first_person_hold");
const AXE_GEO = loadGeo("RP/models/entity/attachable/crusader_battleaxe.geo.json", "geometry.crusader_battleaxe");
const AXE_FP = loadAnim("RP/animations/attachables/crusader_battleaxe.animation.json", "animation.crusader_battleaxe.first_person_hold");
const SCY_GEO = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const TOL = 0.25;
const EYES = [25.9, 27.6]; // 1.62 blocks; tools/holds/sorc_bow_calib.mjs's shield-calibrated height

// ---- matrices --------------------------------------------------------------------------------------------------
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const sin = (d) => Math.sin((d * Math.PI) / 180);
/** Camera frame <- hand frame (origin = rightItem pivot) for attack time a (0 = at rest). */
function handFrame(a = 0) {
    const pos = [13.5, -10, 12], rot = [95, -45, 115];
    if (a > 0) {
        const f = 1; // first_person_item_rotation_factor
        const s1 = sin(f * a * 112), s2 = sin(f * (1 - a) * (1 - a) * 280);
        pos[0] += Math.min(999, Math.max(-7, -15.5 * s1)) * s1;
        pos[1] += sin(f * (1 - a) * (1 - a) * 200) * 7.5 - f * a * 15;
        pos[2] += sin(f * a * 120) * 1.75;
        rot[0] += s2 * -60; rot[1] += s2 * 40; rot[2] += s2 * 20;
    }
    const piv = [-5, 22, 0];
    const arm = chain(T(piv.map((p, i) => p + pos[i])), euler(rot), T(piv.map((p) => -p)));
    return chain(arm, T([0, 0, -1]), T([-6, 15, 1]));
}
const PIV = GEO.bones.find((b) => !b.parent).pivot; // [0,12,-1]
// hand frame <- model space, per reading
const READ = { PIVOT: T(PIV.map((v) => -v)), MODEL: T([6, -15, -1]), ORIGIN: T([0, 0, 0]) };
const BOUND = T([0, -24, 0]);
const HAND_TO_BINDING = T([0, 24, 0]);

// ---- animation ------------------------------------------------------------------------------------------------------
const first = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[Object.keys(v).sort((a, b) => a - b)[0]] : v);
function prep(bones) {
    const names = new Map(GEO.bones.map((b) => [b.name.toLowerCase(), b.name]));
    const out = {};
    for (const [k, v] of Object.entries(bones)) {
        const n = names.get(k.toLowerCase());
        if (n) out[n] = { rotation: first(v.rotation), position: first(v.position), scale: first(v.scale) };
    }
    return out; // bola's first keyframe is scale 1.0 = its largest; seal* hold no cubes
}
const FP = prep(loadAnim(ANIM, "animation.km_staff3.first_person"));
const withScale = (s) => ({ ...FP, rightitem: { ...FP.rightitem, scale: [s, s, s] } });

// staff / spear corners in the HAND frame (then anything else by a matrix)
const staffHand = (bones, reading) => points(GEO, bones, { pre: READ[reading] }).pts;
const spearHand = points(SPEAR_GEO, SPEAR_FP, { pre: BOUND }).pts;
const xf = (M, pts) => pts.map((p) => apply(M, p));

// ---- camera estimates in the HAND frame ------------------------------------------------------------------------------
function invert(M) {
    const R = [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
    const t = [M[0][3], M[1][3], M[2][3]];
    return [...R.map((row, i) => [...row, -(row[0] * t[0] + row[1] * t[1] + row[2] * t[2])]), [0, 0, 0, 1]];
}
const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const H0 = handFrame(0), H0i = invert(H0);
const rigView = unit([0, 1, 2].map((i) => -H0i[i][2])); // camera -Z seen from the hand frame
const rigEye = (y) => unit(apply(H0i, [0, y, 0])); // grip (hand origin) -> eye
const dirs = directions(4000);
const scyPts = xf(T([0, -24, 0]), points(SCY_GEO, { [SCY_GEO.bones.find((b) => !b.parent).name]: AXE_FP.root_item }).pts);
const axePts = xf(T([0, -24, 0]), points(AXE_GEO, AXE_FP).pts);
const scyCam = (() => {
    const ex = dirs.map((d) => ({ d, o: support(scyPts, d) - support(axePts, d) })).sort((a, b) => b.o - a.o);
    const s = ex.filter((e) => e.o > ex[0].o - 2).reduce((a, e) => a.map((v, k) => v + e.d[k] * e.o), [0, 0, 0]);
    return unit(s);
})();
const TOWARD = { "rig view -Z": rigView, "rig grip->eye 25.9": rigEye(25.9), "rig grip->eye 27.6": rigEye(27.6), "scythe-measured": scyCam };

// ---- metrics --------------------------------------------------------------------------------------------------------
function camStats(ptsHand, a, eyeY) {
    const P = xf(handFrame(a), ptsHand);
    let depth = Infinity, dist = Infinity;
    for (const p of P) {
        depth = Math.min(depth, p[2]);
        dist = Math.min(dist, Math.hypot(p[0], p[1] - eyeY, p[2]));
    }
    return { depth, dist };
}
const SWING = Array.from({ length: 49 }, (_, i) => 0.02 * (i + 1));
function evaluate(bones, reading, verbose) {
    const pts = staffHand(bones, reading);
    const res = { reach: {}, cam: {}, pass: true };
    for (const [k, d] of Object.entries(TOWARD)) {
        const o = support(pts, d) - support(spearHand, d);
        res.reach[k] = o;
        if (o > TOL) res.pass = false;
    }
    for (const eyeY of EYES) {
        const rest = camStats(pts, 0, eyeY), ref = camStats(spearHand, 0, eyeY);
        let worst = { m: Infinity };
        for (const a of SWING) {
            const s = camStats(pts, a, eyeY), r = camStats(spearHand, a, eyeY);
            if (s.dist - r.dist < worst.m) worst = { m: s.dist - r.dist, a, s, r };
        }
        res.cam[eyeY] = { rest, ref, worst };
        if (rest.dist < ref.dist - TOL || rest.depth < ref.depth - TOL || worst.m < -TOL) res.pass = false;
    }
    if (verbose) {
        const b = aabb(xf(HAND_TO_BINDING, pts)), r = aabb(xf(HAND_TO_BINDING, spearHand));
        console.log(`  binding space  staff3 lo ${fmt(b.lo)} hi ${fmt(b.hi)} size ${fmt(b.size)}`);
        console.log(`                 spear  lo ${fmt(r.lo)} hi ${fmt(r.hi)} size ${fmt(r.size)}`);
        for (const [k, d] of Object.entries(TOWARD))
            console.log(`  reach toward camera, ${k.padEnd(19)} ${fmt(d)}: staff3 ${support(pts, d).toFixed(2).padStart(6)} vs spear ${support(spearHand, d).toFixed(2).padStart(6)} -> overshoot ${res.reach[k].toFixed(2)}`);
        for (const eyeY of EYES) {
            const c = res.cam[eyeY];
            console.log(`  rig eye y=${eyeY}: rest nearest depth ${c.rest.depth.toFixed(2)} (spear ${c.ref.depth.toFixed(2)}), nearest eye distance ${c.rest.dist.toFixed(2)} (spear ${c.ref.dist.toFixed(2)}); swing worst a=${c.worst.a.toFixed(2)} eye distance ${c.worst.s.dist.toFixed(2)} vs spear ${c.worst.r.dist.toFixed(2)}`);
        }
    }
    return res;
}

// ---- every known-good first-person hold (the five Crusader weapons render fine in game) ------------------------------
const GOOD = ["sword", "battleaxe", "spear", "mace", "warhammer"].map((w) => ({
    w,
    pts: points(loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`, `geometry.crusader_${w}`), loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`), { pre: BOUND }).pts,
}));
function goodTable(label, pts) {
    console.log(`\n== ${label} vs every known-good Crusader hold (reach toward the camera; rig eye distance, eye y=25.9)`);
    const rows = [...GOOD, { w: "km_staff3", pts }];
    for (const g of rows) {
        const reach = Object.values(TOWARD).map((d) => support(g.pts, d).toFixed(2).padStart(6)).join(" ");
        const rest = camStats(g.pts, 0, 25.9);
        const swing = Math.min(...SWING.map((a) => camStats(g.pts, a, 25.9).dist));
        console.log(`  ${g.w.padEnd(10)} reach [${reach}]  rest depth ${rest.depth.toFixed(2).padStart(6)} eye dist ${rest.dist.toFixed(2).padStart(6)}  swing min eye dist ${swing.toFixed(2).padStart(6)}`);
    }
    const over = Object.entries(TOWARD).map(([k, d]) => [k, support(pts, d) - Math.max(...GOOD.map((g) => support(g.pts, d)))]);
    console.log(`  km_staff3 reach beyond the furthest known-good hold: ${over.map(([k, o]) => `${k} ${o.toFixed(2)}`).join("; ")}`);
}

console.log(`toward-camera directions (hand frame): ${Object.entries(TOWARD).map(([k, d]) => `${k} ${fmt(d)}`).join("; ")}`);
goodTable("CURRENT FILE, PIVOT reading", staffHand(FP, "PIVOT"));
console.log(`first-person rightitem (file): ${JSON.stringify(FP.rightitem)}`);
for (const reading of ["PIVOT", "MODEL", "ORIGIN"]) {
    console.log(`\n== CURRENT FILE, ${reading} reading${reading === "PIVOT" ? " (used)" : " (sensitivity)"}`);
    const r = evaluate(FP, reading, true);
    console.log(`  => ${r.pass ? "PASS" : "FAIL"}`);
}

console.log("\n== uniform first-person root scale (about the rightitem pivot = the grip), PIVOT reading");
let best = null;
for (let s = 1; s >= 0.5 - 1e-9; s -= 0.05) {
    const r = evaluate(withScale(+s.toFixed(2)), "PIVOT", false);
    const worstReach = Math.max(...Object.values(r.reach));
    const c = r.cam[25.9];
    console.log(`  scale ${s.toFixed(2)}: worst reach overshoot ${worstReach.toFixed(2)} | eye y=25.9 rest dist ${c.rest.dist.toFixed(2)} (spear ${c.ref.dist.toFixed(2)}) depth ${c.rest.depth.toFixed(2)} (spear ${c.ref.depth.toFixed(2)}), swing margin ${c.worst.m.toFixed(2)} | ${r.pass ? "PASS" : "fail"}`);
    if (r.pass && best === null) best = +s.toFixed(2);
}
console.log(`largest passing scale (0.05 steps): ${best}`);

const k = process.argv.indexOf("--scale");
if (k > 0) {
    const s = Number(process.argv[k + 1]);
    for (const reading of ["PIVOT", "MODEL", "ORIGIN"]) {
        console.log(`\n== CANDIDATE scale ${s}, ${reading} reading`);
        const r = evaluate(withScale(s), reading, true);
        console.log(`  => ${r.pass ? "PASS" : "FAIL"}`);
    }
}
// --fit: the spear's own first-person pose carried over to the staff (spear origin <-> staff pivot, the pairing
// both authors' third-person holds agree on: [90,0,0] at the hand), then the smallest change that keeps the staff
// inside the spear's reach toward the camera: slide the staff along its shaft (grip lower on the staff) and/or a
// uniform root scale about the grip.
if (process.argv.includes("--fit")) {
    const sp = SPEAR_FP.blade;
    const base = { rotation: sp.rotation, position: [sp.position[0], sp.position[1] - 24, sp.position[2]] };
    const axis = apply(euler(sp.rotation), [0, 1, 0]).map((v, i) => v - apply(euler(sp.rotation), [0, 0, 0])[i]);
    console.log(`\n== FIT: spear pose on the staff ${JSON.stringify(base)}; shaft axis in the hand frame ${fmt(axis)}`);
    const found = [];
    for (let s = 1; s >= 0.7 - 1e-9; s -= 0.05) {
        for (let d = 0; d <= 8 + 1e-9; d += 0.5) {
            const pos = base.position.map((v, i) => +(v + axis[i] * d).toFixed(5));
            const cand = { ...FP, rightitem: { rotation: base.rotation, position: pos, ...(s < 1 ? { scale: [+s.toFixed(2), +s.toFixed(2), +s.toFixed(2)] } : {}) } };
            const r = evaluate(cand, "PIVOT", false);
            if (r.pass) found.push({ s: +s.toFixed(2), d, pos, worst: Math.max(...Object.values(r.reach)), dist: r.cam[25.9].rest.dist });
            if (process.argv.includes("--why") && d % 2 === 0) {
                const c = r.cam[25.9];
                console.log(`    s ${s.toFixed(2)} d ${d}: reach over ${Object.values(r.reach).map((o) => o.toFixed(2)).join(" ")} | rest dist ${c.rest.dist.toFixed(2)}/${c.ref.dist.toFixed(2)} depth ${c.rest.depth.toFixed(2)}/${c.ref.depth.toFixed(2)} swing margin ${c.worst.m.toFixed(2)} (a=${c.worst.a.toFixed(2)})`);
            }
        }
        const atS = found.filter((f) => f.s === +s.toFixed(2));
        console.log(`  scale ${s.toFixed(2)}: passing slides ${atS.length ? atS.map((f) => f.d).join(",") : "none"}`);
    }
    const pick = found.sort((a, b) => b.s - a.s || a.d - b.d)[0];
    console.log(pick ? `  pick: scale ${pick.s}, slide ${pick.d} -> position ${JSON.stringify(pick.pos)} (worst reach overshoot ${pick.worst.toFixed(2)}, rest eye distance ${pick.dist.toFixed(2)})` : "  no passing candidate");
}

// --try '<json>': a candidate first-person "rightitem" channel set, replacing the file's (e.g. the spear's pose)
const t = process.argv.indexOf("--try");
if (t > 0) {
    const cand = { ...FP, rightitem: JSON.parse(process.argv[t + 1]) };
    for (const reading of ["PIVOT", "MODEL", "ORIGIN"]) {
        console.log(`\n== CANDIDATE ${JSON.stringify(cand.rightitem)}, ${reading} reading`);
        const r = evaluate(cand, reading, true);
        console.log(`  => ${r.pass ? "PASS" : "FAIL"}`);
    }
    goodTable("CANDIDATE, PIVOT reading", staffHand(cand, "PIVOT"));
}
