// tools/holds/sorc_scythe.mjs - first/third-person hold check for sg:sorc_scythe against the Crusader battleaxe.
//   node tools/holds/sorc_scythe.mjs          (reads the current animation file; read-only)
// Prints, for the scythe held with the battleaxe's own first-person numbers (the state the owner saw clip through
// the camera), the scythe held with the current file, and the battleaxe itself:
//   - the transformed AABB in the root bone's binding space (Bedrock units, after the hold animation),
//   - the same corners in the first-person stand-in camera frame used by tools/sorcery/render_axe.mjs and
//     tools/holds/sorc_axe.mjs (vanilla first-person arm pose, rightItem, model origin 24 below it, eye at
//     (0, 25.9, 0) looking +Z), where "toward the camera" is -Z: nearest depth, nearest distance to the eye,
//   - the reach along the grip->eye direction and the worst convex-hull overshoot over the battleaxe,
//   - the same over a sampled first-person attack swing (vanilla animation.player.first_person.attack_rotation),
//   - the charm bone at both ends of its sway.
// Then a small scan of uniform root scales (about the root pivot = the grip) with the battleaxe's rotation/position,
// and a check that the root-bone restructure (root_item now owns the haft cubes; the empty "haft" bone is gone)
// puts every cube corner exactly where the old two-bone layout did once bound and animated.
// What the owner actually saw is NOT explained by this rig (see sorc_scythe_fpcam.mjs / sorc_scythe_shot.mjs): the
// screenshot is the scythe drawn with neither its binding nor its root hold animation.
import { loadGeo, loadAnim, points, aabb, support, compare, directions, fmt, euler, apply } from "./bbox.mjs";

const GEO = "RP/models/entity/sorc/sorc_scythe.geo.json";
const ANIM = "RP/animations/sorc/sorc_scythe.animation.json";
const REF_GEO = "RP/models/entity/attachable/crusader_battleaxe.geo.json";
const REF_ANIM = "RP/animations/attachables/crusader_battleaxe.animation.json";

// ---- first-person stand-in rig, Bedrock-native space (same numbers as sorc_axe.mjs / render_axe.mjs) ----------
const rad = (d) => (d * Math.PI) / 180;
const sin = (d) => Math.sin(rad(d));
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const EYE = [0, 25.9, 0];
// arm pose = vanilla first_person.empty_hand (+ the attack_rotation offsets at attack time `a`, 0 = at rest)
function fpParent(a = 0) {
    const pos = [13.5, -10, 12];
    const rot = [95, -45, 115];
    if (a > 0) {
        const f = sin((1 - a) * 180);
        const s1 = sin(f * a * 112);
        const s2 = sin(f * (1 - a) * (1 - a) * 280);
        pos[0] += Math.max(-7, Math.min(999, -15.5 * s1)) * s1;
        pos[1] += sin(f * (1 - a) * (1 - a) * 200) * 7.5 - f * a * 15;
        pos[2] += sin(f * a * 120) * 1.75;
        rot[0] += s2 * -60;
        rot[1] += s2 * 40;
        rot[2] += s2 * 20;
    }
    const pivot = [-5, 22, 0];
    const arm = chain(T(pivot.map((p, i) => p + pos[i])), euler(rot), T(pivot.map((p) => -p)));
    return chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]));
}
const camStats = (pts) => {
    let minZ = Infinity, minDist = Infinity;
    for (const p of pts) {
        const d = p.map((v, i) => v - EYE[i]);
        minZ = Math.min(minZ, d[2]);
        minDist = Math.min(minDist, Math.hypot(...d));
    }
    return { minZ, minDist };
};

// ---- inputs --------------------------------------------------------------------------------------------------
const geo = loadGeo(GEO);
const refGeo = loadGeo(REF_GEO);
const refFp = loadAnim(REF_ANIM, "animation.crusader_battleaxe.first_person_hold");
const refTp = loadAnim(REF_ANIM, "animation.crusader_battleaxe.third_person_hold");
const curFp = loadAnim(ANIM, "animation.sg_sorc_scythe.first_person_hold");
const curTp = loadAnim(ANIM, "animation.sg_sorc_scythe.third_person_hold");
const before = { root_item: refFp.root_item }; // the pre-fix file: the battleaxe's first-person numbers exactly
const withCharm = (anim, cx, cz) => ({ ...anim, charm: { rotation: [cx, 0, cz] } });
// every corner the scythe can reach: the charm at the four ends of its sway (+-5 x, +-4 z)
function scythePts(anim, pre) {
    const out = [];
    const warn = new Set();
    for (const [cx, cz] of [[5, 4], [5, -4], [-5, 4], [-5, -4]]) {
        const r = points(geo, withCharm(anim, cx, cz), pre ? { pre } : {});
        out.push(...r.pts);
        r.warnings.filter((w) => !w.startsWith("charm")).forEach((w) => warn.add(w));
    }
    return { pts: out, warnings: [...warn] };
}

const dirs = directions(3000);
const grip = (anim, pre) => apply(chain(pre ?? T([0, 0, 0]), T(vec(anim.root_item?.position)), euler(vec(anim.root_item?.rotation))), [0, 0, 0]);
function vec(v) {
    return Array.isArray(v) ? v.map((x) => (typeof x === "number" ? x : Number(x) || 0)) : [0, 0, 0];
}

console.log("model space (no animation)");
console.log("  scythe lo", fmt(aabb(points(geo).pts).lo), "hi", fmt(aabb(points(geo).pts).hi));
console.log("  ref    lo", fmt(aabb(points(refGeo).pts).lo), "hi", fmt(aabb(points(refGeo).pts).hi));

function report(label, anim) {
    console.log(`\n== ${label}   root_item ${JSON.stringify(anim.root_item)}`);
    const s = scythePts(anim);
    const r = points(refGeo, refFp);
    for (const w of s.warnings) console.log("  warn:", w);
    const c = compare(s.pts, r.pts, dirs);
    console.log("  binding space  scythe lo", fmt(c.weapon.lo), "hi", fmt(c.weapon.hi));
    console.log("                 ref    lo", fmt(c.ref.lo), "hi", fmt(c.ref.hi));
    console.log("  AABB overshoot (>0 = scythe beyond ref):", c.axisOver.map((o, i) => `${"xyz"[i]} ${o.low}/${o.high}`).join("  "));
    console.log(`  worst hull overshoot ${c.worst.over.toFixed(2)} along ${fmt(c.worst.dir)}`);
    // camera frame, at rest
    const P = fpParent(0);
    const sc = scythePts(anim, P).pts;
    const rc = points(refGeo, refFp, { pre: P }).pts;
    const g = grip(refFp, P);
    const toEye = EYE.map((e, i) => e - g[i]);
    const n = Math.hypot(...toEye);
    const d = toEye.map((v) => v / n);
    const S = camStats(sc), Rr = camStats(rc);
    console.log("  camera frame   scythe lo", fmt(aabb(sc).lo), "hi", fmt(aabb(sc).hi));
    console.log("                 ref    lo", fmt(aabb(rc).lo), "hi", fmt(aabb(rc).hi));
    console.log(`  toward camera (-Z): nearest depth scythe ${S.minZ.toFixed(2)} vs ref ${Rr.minZ.toFixed(2)}; nearest eye distance ${S.minDist.toFixed(2)} vs ${Rr.minDist.toFixed(2)}`);
    console.log(`  reach along grip->eye ${fmt(d)}: scythe ${support(sc, d).toFixed(2)} vs ref ${support(rc, d).toFixed(2)} (grip->eye distance ${n.toFixed(2)})`);
    const cc = compare(sc, rc, dirs);
    console.log(`  worst hull overshoot in camera frame ${cc.worst.over.toFixed(2)} along ${fmt(cc.worst.dir)}`);
    // swing
    let worst = { a: 0, s: Infinity, r: Infinity, sd: Infinity, rd: Infinity };
    for (let a = 0.02; a < 1; a += 0.02) {
        const Pa = fpParent(a);
        const ss = camStats(scythePts(anim, Pa).pts), rr = camStats(points(refGeo, refFp, { pre: Pa }).pts);
        if (ss.minZ - rr.minZ < worst.s - worst.r || worst.s === Infinity) worst = { a, s: ss.minZ, r: rr.minZ, sd: ss.minDist, rd: rr.minDist };
    }
    console.log(`  attack swing, worst frame a=${worst.a.toFixed(2)}: nearest depth scythe ${worst.s.toFixed(2)} vs ref ${worst.r.toFixed(2)}; eye distance ${worst.sd.toFixed(2)} vs ${worst.rd.toFixed(2)}`);
    return { S, Rr, over: c.worst.over };
}

report("BEFORE: scythe with the battleaxe's first-person numbers (as shipped)", before);
report("CURRENT FILE: scythe first person", curFp);

console.log("\n== scan: battleaxe rotation/position + uniform root scale (about the grip at the root pivot)");
for (const s of [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7]) {
    const anim = { root_item: { ...refFp.root_item, scale: [s, s, s] } };
    const P = fpParent(0);
    const sc = scythePts(anim, P).pts;
    const rc = points(refGeo, refFp, { pre: P }).pts;
    const S = camStats(sc), Rr = camStats(rc);
    const c = compare(scythePts(anim).pts, points(refGeo, refFp).pts, dirs);
    let swing = Infinity, swingRef = Infinity;
    for (let a = 0.02; a < 1; a += 0.04) {
        const Pa = fpParent(a);
        swing = Math.min(swing, camStats(scythePts(anim, Pa).pts).minZ);
        swingRef = Math.min(swingRef, camStats(points(refGeo, refFp, { pre: Pa }).pts).minZ);
    }
    console.log(`  scale ${s.toFixed(2)}: nearest depth ${S.minZ.toFixed(2)} (ref ${Rr.minZ.toFixed(2)}), eye distance ${S.minDist.toFixed(2)} (ref ${Rr.minDist.toFixed(2)}), swing nearest depth ${swing.toFixed(2)} (ref ${swingRef.toFixed(2)}), hull overshoot ${c.worst.over.toFixed(2)}`);
}

{
    const OLD = "../sorc_scythe_tmp/before_rootfix/sorc_scythe.geo.json"; // backup of the pre-fix geometry
    try {
        const old = loadGeo(OLD);
        let worst = 0;
        for (const anim of [curFp, curTp]) {
            const a = points(old, withCharm(anim, 3, -2)).pts, b = points(geo, withCharm(anim, 3, -2)).pts;
            if (a.length !== b.length) throw new Error(`corner count ${a.length} vs ${b.length}`);
            a.forEach((p, i) => (worst = Math.max(worst, Math.hypot(...p.map((v, k) => v - b[i][k])))));
        }
        const emptyRoot = !(geo.bones.find((x) => x.binding)?.cubes?.length);
        console.log(`\n== root restructure: bound bone owns ${geo.bones.find((x) => x.binding)?.cubes?.length ?? 0} cube(s)${emptyRoot ? " (EMPTY - the in-game failure)" : ""}; ` +
            `largest corner move vs the old layout under both holds ${worst.toExponential(1)} units`);
    } catch (e) {
        console.log(`\n== root restructure: backup not readable (${e.message})`);
    }
}

console.log("\n== third person (binding space; the camera is metres away, so only the shape is compared)");
{
    const s = scythePts(curTp).pts, r = points(refGeo, refTp).pts;
    console.log("  scythe lo", fmt(aabb(s).lo), "hi", fmt(aabb(s).hi), `  root_item ${JSON.stringify(curTp.root_item)}`);
    console.log("  ref    lo", fmt(aabb(r).lo), "hi", fmt(aabb(r).hi), `  root_item ${JSON.stringify(refTp.root_item)}`);
}
