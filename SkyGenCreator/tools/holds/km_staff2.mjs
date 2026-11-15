// tools/holds/km_staff2.mjs - first/third-person hold check for sg:km_staff2 (the Ken Maho "gu:staff2", ported
// unchanged - tools/holds/km_staff2_origdiff.mjs) against crusader_spear (published, its holds render fine in game).
//   node tools/holds/km_staff2.mjs                  (current animation files)
//   node tools/holds/km_staff2.mjs --try '<json>'   (candidate merged over the first-person "rightitem" bone,
//                                                   e.g. '{"scale":0.8}')
//   node tools/holds/km_staff2.mjs --scan           (uniform first-person root scales about the grip, 1.0 .. 0.5)
// Exit code 1 if the measured first-person hold (the --try candidate when given) fails under the PIVOT reading.
//
// SPACE. Everything is compared in BINDING SPACE: the root space of a bound attachable (binding =
// q.item_slot_to_bone_name), origin 24 units below the rightItem pivot (the quirk that puts the vanilla trident's
// and every Crusader weapon's grip in the fist). km_staff2 is a LEGACY attachable: root bone literally named
// "rightitem", pivot [0,12,-1], no binding. Both readings of where a name-matched bone lands are measured (same
// frames as tools/holds/km_staff.mjs and km_staff3.mjs, so the three Ken Maho staffs read alike):
//   PIVOT  (primary) root pivot on the rightItem pivot: km point p -> p + [0,12,1]
//          (the only reading under which the original author's in-game-tuned third-person holds sit in the fist)
//   ORIGIN (check)   model origin on the rightItem pivot: km point p -> p + [0,24,0]
// TOWARD THE CAMERA. The first-person stand-in arm rig of tools/sorcery/render_*.mjs keeps the owner's broken
// scythe ~22 units from the eye, so it cannot be trusted alone. Three readings are measured:
//   CAM   the owner's report: sorc_scythe held with the battleaxe's exact first-person numbers passes through the
//         camera, so the camera lies where the scythe reaches past the battleaxe. CAM = mean of the directions
//         along which the scythe's hull beats the battleaxe's by (max - 2) or more (tools/holds/km_staff3.mjs).
//   CAND  camera candidate points: within 3 units of the scythe's cubes, at least 2 units beyond the battleaxe
//         along CAM, and at least 2 units clear of all five Crusader weapons' first-person cubes. The staff must
//         come no closer than the spear to any of them.
//   RIG   the stand-in rig (vanilla first-person arm [95,-45,115] at [13.5,-10,12], eye (0,25.9,0) looking +Z):
//         nearest depth / eye distance, and the reach along the rig's grip->eye direction.
// ANIMATED SUB-BONES. bone3 (the orb, x spin) inside bone8 (y spin) turn in lock-step (12 turns each per loop:
// x = -phi, y = +phi); the rings bone5/6/7 (inside the static bone9 tilt) spin about their own y. Every keyframed
// rotation is swept over a full turn in NS steps and the union of all positions is measured; the 1st keyframe
// only (what bbox.mjs reads) would miss most of the orb's sweep.
import { loadGeo, loadAnim, points, aabb, directions, euler, apply, fmt } from "./bbox.mjs";

const NS = 72; // spin samples per turn (5 degrees)
const SHELL = 3, CLEAR = 2, STEP = 1, TOL = 0.25, CONE = 45;
const GEO = loadGeo("RP/models/entity/km/km_staff2.geo.json", "geometry.km_staff2");
const FP_FILE = ["RP/animations/km/km_staff2.b.animation.json", "animation.km_staff2.first_person"];
const TP_FILE = ["RP/animations/km/km_staff2.a.animation.json", "animation.km_staff2.third_person"];
const CR = (w) => ({
    geo: loadGeo(`RP/models/entity/attachable/crusader_${w}.geo.json`, `geometry.crusader_${w}`),
    fp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.first_person_hold`),
    tp: loadAnim(`RP/animations/attachables/crusader_${w}.animation.json`, `animation.crusader_${w}.third_person_hold`),
});
const SPEAR = CR("spear"), AXE = CR("battleaxe");
const GOOD = ["sword", "battleaxe", "spear", "mace", "warhammer"].map(CR);

const ROOT_BONE = GEO.bones.find((b) => !b.parent);
const PIV = ROOT_BONE.pivot;
const FRAMES = { PIVOT: [-PIV[0], 24 - PIV[1], -PIV[2]], ORIGIN: [0, 24, 0] };

// ---- small vector helpers (loops, not spreads: the swept clouds hold ~250k points) ----------------------------------
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const sup = (pts, d) => { let m = -Infinity; for (const p of pts) { const v = dot(p, d); if (v > m) m = v; } return m; };
const shift = (pts, s) => pts.map((p) => [p[0] + s[0], p[1] + s[1], p[2] + s[2]]);
const DIRS = directions(3000);
/** Hull extreme points along DIRS (an inner approximation of the convex hull, used for the envelope maths). */
function hullPts(pts) {
    const keep = new Set();
    for (const d of DIRS) {
        let m = -Infinity, k = -1;
        for (let i = 0; i < pts.length; i++) { const v = dot(pts[i], d); if (v > m) { m = v; k = i; } }
        keep.add(k);
    }
    return [...keep].map((i) => pts[i]);
}

// ---- oriented boxes from bbox.mjs corner order (x=1, y=2, z=4 bits), and point-to-box distance ------------------------
function obbs(pts) {
    const out = [];
    for (let k = 0; k + 7 < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]]);
        const e2 = e.map((v) => dot(v, v) || 1e-12);
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let j = k; j < k + 8; j++) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], pts[j][i]); hi[i] = Math.max(hi[i], pts[j][i]); }
        out.push({ c0, e, e2, lo, hi });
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
        for (let i = 0; i < 3; i++) {
            const t = Math.min(1, Math.max(0, dot(d, b.e[i]) / b.e2[i]));
            q[0] += t * b.e[i][0]; q[1] += t * b.e[i][1]; q[2] += t * b.e[i][2];
        }
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return best;
}

// ---- km_staff2 animation: case-insensitive bone names, keyframed rotations swept ----------------------------------------
const isKf = (v) => v && typeof v === "object" && !Array.isArray(v);
const keysOf = (v) => Object.keys(v).sort((a, b) => Number(a) - Number(b));
function prep(bones) {
    const names = new Map(GEO.bones.map((b) => [b.name.toLowerCase(), b.name]));
    const out = {}, spins = {}, dropped = [];
    for (const [k, ch] of Object.entries(bones)) {
        const n = names.get(k.toLowerCase());
        if (!n) { dropped.push(k); continue; }
        out[n] = {};
        for (const [c, v] of Object.entries(ch)) {
            if (!isKf(v)) { out[n][c] = v; continue; }
            const ks = keysOf(v), a = v[ks[0]], b = v[ks[ks.length - 1]];
            if (c !== "rotation") { out[n][c] = a; continue; } // only rotations are keyframed in these files
            out[n][c] = a;
            spins[n] = { base: a, sign: b.map((x, i) => Math.sign(x - a[i])) };
        }
    }
    return { bones: out, spins, dropped };
}
const descendants = (names) => {
    const set = new Set(names);
    let grew = true;
    while (grew) { grew = false; for (const b of GEO.bones) if (b.parent && set.has(b.parent) && !set.has(b.name)) { set.add(b.name); grew = true; } }
    return set;
};
/** Swept corners (km model space, after the km animation) + oriented boxes. rootExtra is merged over "rightitem". */
function kmCloud(anim, rootExtra = null) {
    const moving = descendants(Object.keys(anim.spins));
    const pts = [];
    for (let s = 0; s < NS; s++) {
        const phi = (360 * s) / NS;
        const a = structuredClone(anim.bones);
        for (const [n, sp] of Object.entries(anim.spins)) a[n].rotation = sp.base.map((v, i) => v + sp.sign[i] * phi);
        if (rootExtra) a[ROOT_BONE.name] = { ...(a[ROOT_BONE.name] ?? {}), ...rootExtra };
        const r = points(GEO, a);
        for (const [bone, ps] of Object.entries(r.byBone)) if (s === 0 || moving.has(bone)) pts.push(...ps);
    }
    return pts;
}

// ---- camera readings ------------------------------------------------------------------------------------------------------
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const axeRoot = AXE.geo.bones.find((b) => !b.parent).name;
const scyPts = points(scyGeo, { [scyGeo.bones.find((b) => !b.parent).name]: AXE.fp[axeRoot] }).pts;
const axePts = points(AXE.geo, AXE.fp).pts;
const excess = DIRS.map((d) => ({ d, over: sup(scyPts, d) - sup(axePts, d) })).sort((a, b) => b.over - a.over);
const CAM = unit(excess.filter((e) => e.over > excess[0].over - 2).reduce((s, e) => s.map((v, k) => v + e.d[k] * e.over), [0, 0, 0]));
const goodBoxes = obbs(GOOD.flatMap((w) => points(w.geo, w.fp).pts));
const scyBoxes = obbs(scyPts);
const candidates = [];
{
    const hAxe = sup(axePts, CAM);
    const lo = [0, 1, 2].map((i) => Math.floor(Math.min(...scyBoxes.map((b) => b.lo[i])) - SHELL));
    const hi = [0, 1, 2].map((i) => Math.ceil(Math.max(...scyBoxes.map((b) => b.hi[i])) + SHELL));
    for (let x = lo[0]; x <= hi[0]; x += STEP) for (let y = lo[1]; y <= hi[1]; y += STEP) for (let z = lo[2]; z <= hi[2]; z += STEP) {
        const p = [x, y, z];
        if (dot(p, CAM) < hAxe + CLEAR) continue;
        if (dist(p, scyBoxes, SHELL + 1e-9) > SHELL) continue;
        if (dist(p, goodBoxes, CLEAR) < CLEAR) continue;
        candidates.push(p);
    }
}
// stand-in rig: camera frame <- binding space
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const RIG = [T([-5 + 13.5, 22 - 10, 0 + 12]), euler([95, -45, 115]), T([5, -22, 0]), T([0, 0, -1]), T([-6, 15 - 24, 1])].reduce(mm);
const EYE = [0, 25.9, 0];
const RIG_INV = (() => {
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => RIG[j][i]));
    const t = [0, 1, 2].map((i) => -dot(R[i], [RIG[0][3], RIG[1][3], RIG[2][3]]));
    return [[...R[0], t[0]], [...R[1], t[1]], [...R[2], t[2]], [0, 0, 0, 1]];
})();
const EYE_B = apply(RIG_INV, EYE); // the rig's eye in binding space
const rigStats = (pts) => {
    let depth = Infinity, eye = Infinity;
    for (const p of pts) { const q = apply(RIG, p); depth = Math.min(depth, q[2] - EYE[2]); eye = Math.min(eye, Math.hypot(q[0] - EYE[0], q[1] - EYE[1], q[2] - EYE[2])); }
    return { depth, eye };
};

// ---- reference (spear) ------------------------------------------------------------------------------------------------------
const spearRoot = SPEAR.geo.bones.find((b) => !b.parent);
const SPEAR_GRIP = spearRoot.pivot.map((p, i) => p + (SPEAR.fp[spearRoot.name].position?.[i] ?? 0));
const spearFp = points(SPEAR.geo, SPEAR.fp).pts;
const spearHull = hullPts(spearFp);
const spearBoxes = obbs(spearFp);
const spearCand = candidates.map((p) => dist(p, spearBoxes));
const spearRig = rigStats(spearFp);
const RIGDIR = unit(EYE_B.map((v, i) => v - SPEAR_GRIP[i]));

// ---- reports --------------------------------------------------------------------------------------------------------------
function fpReport(label, anim, rootExtra) {
    const raw = kmCloud(anim, rootExtra);
    const root = { ...(anim.bones[ROOT_BONE.name] ?? {}), ...(rootExtra ?? {}) };
    console.log(`\n== FIRST PERSON, ${label}: rightitem ${JSON.stringify(root)}  (${raw.length / 8} swept cubes)`);
    const res = {};
    for (const [f, d] of Object.entries(FRAMES)) {
        const pts = shift(raw, d);
        const hull = hullPts(pts);
        const W = aabb(hull), R = aabb(spearHull);
        const grip = [0, 1, 2].map((i) => PIV[i] + (root.position?.[i] ?? 0) + d[i]);
        const along = sup(hull, CAM) - sup(spearHull, CAM);
        let cone = { over: -Infinity, d: null }, worst = { over: -Infinity, d: null };
        for (const u of DIRS) {
            const o = sup(hull, u) - sup(spearHull, u);
            if (o > worst.over) worst = { over: o, d: u };
            if (dot(u, CAM) >= Math.cos((CONE * Math.PI) / 180) && o > cone.over) cone = { over: o, d: u };
        }
        const rigAlong = sup(hull, RIGDIR) - sup(spearHull, RIGDIR);
        const rig = rigStats(hull);
        const boxes = obbs(pts);
        let near = Infinity, closer = 0, margin = Infinity;
        candidates.forEach((p, k) => {
            const dk = dist(p, boxes, spearCand[k] + 20);
            near = Math.min(near, dk);
            if (dk < spearCand[k]) closer++;
            margin = Math.min(margin, dk - spearCand[k]);
        });
        console.log(`  [${f}] binding space km_staff2 lo ${fmt(W.lo)} hi ${fmt(W.hi)} size ${fmt(W.size)}  grip ${fmt(grip)}`);
        console.log(`          crusader_spear      lo ${fmt(R.lo)} hi ${fmt(R.hi)} size ${fmt(R.size)}  grip ${fmt(SPEAR_GRIP)}`);
        console.log(`          AABB overshoot (>0 = staff past spear): ${[0, 1, 2].map((i) => `${"xyz"[i]} low ${(R.lo[i] - W.lo[i]).toFixed(2)} high ${(W.hi[i] - R.hi[i]).toFixed(2)}`).join(" | ")}`);
        console.log(`          CAM  reach: staff ${sup(hull, CAM).toFixed(2)} vs spear ${sup(spearHull, CAM).toFixed(2)} -> overshoot ${along.toFixed(2)}; worst within ${CONE} deg of CAM ${cone.over.toFixed(2)} along ${fmt(cone.d)}`);
        console.log(`          CAND nearest approach ${near.toFixed(2)} (spear ${Math.min(...spearCand).toFixed(2)}); closer than the spear at ${closer}/${candidates.length}; worst margin ${margin.toFixed(2)}`);
        console.log(`          RIG  reach along grip->eye: overshoot ${rigAlong.toFixed(2)}; nearest depth ${rig.depth.toFixed(2)} (spear ${spearRig.depth.toFixed(2)}), eye distance ${rig.eye.toFixed(2)} (spear ${spearRig.eye.toFixed(2)})`);
        console.log(`          worst hull overshoot any direction ${worst.over.toFixed(2)} along ${fmt(worst.d)}`);
        res[f] = { along, near, closer, rigAlong, depth: rig.depth, eye: rig.eye };
    }
    return res;
}
const fails = (r) => {
    const why = [];
    if (r.along > TOL) why.push(`CAM overshoot ${r.along.toFixed(2)}`);
    if (r.closer > 0 || r.near < CLEAR) why.push(`closer than the spear at ${r.closer} camera candidates`);
    if (r.rigAlong > TOL) why.push(`RIG overshoot ${r.rigAlong.toFixed(2)}`);
    if (r.depth < spearRig.depth - TOL) why.push(`RIG depth ${r.depth.toFixed(2)} < spear ${spearRig.depth.toFixed(2)}`);
    return why;
};

const fp = prep(loadAnim(...FP_FILE));
const tp = prep(loadAnim(...TP_FILE));
{
    const k = aabb(kmCloud({ ...fp, bones: { ...fp.bones, [ROOT_BONE.name]: {} } })), r = aabb(points(SPEAR.geo).pts);
    console.log("rest (first-person sub-bone sweep, no root transform), own model space");
    console.log(`  km_staff2 lo ${fmt(k.lo)} hi ${fmt(k.hi)} size ${fmt(k.size)}   root "${ROOT_BONE.name}" pivot ${JSON.stringify(PIV)}, binding ${ROOT_BONE.binding ?? "none"}`);
    console.log(`  spear     lo ${fmt(r.lo)} hi ${fmt(r.hi)} size ${fmt(r.size)}   root "${spearRoot.name}" pivot ${JSON.stringify(spearRoot.pivot)}, bound`);
    console.log(`animation bones not in the geometry (ignored): ${[...new Set([...fp.dropped, ...tp.dropped])].join(", ") || "none"}; swept: ${Object.keys(fp.spins).join(", ")}`);
    console.log(`\nCAM (binding space) ${fmt(CAM)}: scythe @ battleaxe numbers reaches ${excess[0].over.toFixed(2)} past the battleaxe at most`);
    const cl = aabb(candidates);
    console.log(`CAND ${candidates.length} camera candidates lo ${fmt(cl.lo)} hi ${fmt(cl.hi)}; scythe nearest ${Math.min(...candidates.map((p) => dist(p, scyBoxes))).toFixed(2)}, spear nearest ${Math.min(...spearCand).toFixed(2)}`);
    console.log(`RIG eye in binding space ${fmt(EYE_B)}, grip->eye direction ${fmt(RIGDIR)}`);
}

const scanOnly = process.argv.includes("--scan");
let verdict = null;
if (!scanOnly) verdict = fpReport("current file", fp, null);

console.log("\n== THIRD PERSON (current file), binding space, vs crusader_spear third_person_hold");
{
    const ref = aabb(points(SPEAR.geo, SPEAR.tp).pts);
    const raw = kmCloud(tp);
    const root = tp.bones[ROOT_BONE.name] ?? {};
    const tpGrip = spearRoot.pivot.map((p, i) => p + (SPEAR.tp[spearRoot.name].position?.[i] ?? 0));
    for (const [f, d] of Object.entries(FRAMES)) {
        const W = aabb(shift(raw, d));
        console.log(`  [${f}] staff lo ${fmt(W.lo)} hi ${fmt(W.hi)} size ${fmt(W.size)} grip ${fmt([0, 1, 2].map((i) => PIV[i] + (root.position?.[i] ?? 0) + d[i]))}`);
    }
    console.log(`          spear lo ${fmt(ref.lo)} hi ${fmt(ref.hi)} size ${fmt(ref.size)} grip ${fmt(tpGrip)}`);
}

const ti = process.argv.indexOf("--try");
if (ti > 0) verdict = fpReport("CANDIDATE", fp, JSON.parse(process.argv[ti + 1]));
if (scanOnly) {
    console.log("\n== SCAN: uniform first-person root scale about the grip (rotation/position unchanged), PIVOT | ORIGIN");
    const base = kmCloud(fp);
    for (const s of [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5]) {
        const raw = s === 1 ? base : kmCloud(fp, { scale: s });
        const line = Object.entries(FRAMES).map(([f, d]) => {
            const hull = hullPts(shift(raw, d));
            const boxes = obbs(shift(raw, d));
            let closer = 0, near = Infinity;
            candidates.forEach((p, k) => { const dk = dist(p, boxes, spearCand[k] + 20); near = Math.min(near, dk); if (dk < spearCand[k]) closer++; });
            const rig = rigStats(hull);
            return `${f} CAM ${(sup(hull, CAM) - sup(spearHull, CAM)).toFixed(2).padStart(6)} cand ${String(closer).padStart(4)} near ${near.toFixed(2).padStart(5)} rig ${(sup(hull, RIGDIR) - sup(spearHull, RIGDIR)).toFixed(2).padStart(6)} depth ${rig.depth.toFixed(2).padStart(6)}`;
        });
        console.log(`  scale ${s.toFixed(2)}: ${line.join("  |  ")}`);
    }
    console.log(`  (spear: CAM 0, cand 0, near ${Math.min(...spearCand).toFixed(2)}, rig 0, depth ${spearRig.depth.toFixed(2)})`);
}
if (verdict) {
    const bad = Object.entries(verdict).map(([f, r]) => [f, fails(r)]);
    for (const [f, why] of bad) console.log(`${f}: ${why.length ? "FAIL - " + why.join("; ") : "ok - inside the crusader_spear envelope toward the camera"}`);
    process.exit(bad.find(([f]) => f === "PIVOT")[1].length ? 1 : 0);
}
