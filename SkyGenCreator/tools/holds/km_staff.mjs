// tools/holds/km_staff.mjs - first/third-person hold check for the Ken Maho staff (sg:km_staff) against crusader_spear.
//   node tools/holds/km_staff.mjs             BEFORE (the Ken Maho original numbers) vs the CURRENT file vs the spear
//   node tools/holds/km_staff.mjs --preview   also renders both first-person holds (tools/sorcery/render_axe.mjs) into
//                                             tools/holds/km_staff_fp_before.png / km_staff_fp_after.png
// Frames (all compared in the HAND frame = the player's rightItem pivot and orientation, and in the stand-in camera):
//  * km_staff is a LEGACY attachable like the vanilla bow: root bone literally named "rightitem", no "binding". It is
//    placed with its own pivot [0,12,-1] on the hand ("LP"): the Ken Maho originals' third-person holds all sit on the
//    hand that way (scratchpad/kmhold_frames.mjs). "L0" (model origin on the hand) is also reported as a hedge.
//  * crusader_spear is bound with q.item_slot_to_bone_name: model origin 24 below the rightItem pivot (render_*.mjs).
//  * stand-in first-person rig = tools/sorcery/render_axe.mjs (vanilla first_person.empty_hand arm + attack_rotation
//    for the swing, item offset [0,0,-1]); eye (0,25.9,0) looking +Z, so "toward the camera" = -Z.
// The magic circles (bone2/bone3: 16x16 planes spinning in their own plane about the centre) are measured as their
// visible disc (radius 8, the texture is a ring); scale-0 bones are skipped.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ROOT, loadGeo, loadAnim, points, aabb, support, compare, directions, euler, fmt } from "./bbox.mjs";

const KM_ORIG = path.join(ROOT, "../kenmaho/RP");
const rd = (p) => JSON.parse(readFileSync(p, "utf8"));
const GEO = loadGeo("RP/models/entity/km/km_staff.geo.json", "geometry.km_staff");
const FP_FILE = ["RP/animations/km/km_staff.b.animation.json", "animation.km_staff.first_person"];
const TP_FILE = ["RP/animations/km/km_staff.a.animation.json", "animation.km_staff.third_person"];
const ORIG_FP = rd(path.join(KM_ORIG, "animations/wand.animation2.json")).animations["animation.gu_wand.first_person"].bones;
const ORIG_TP = rd(path.join(KM_ORIG, "animations/wand.animation.json")).animations["animation.gu_wand.third_person"].bones;
const REF_GEO = loadGeo("RP/models/entity/attachable/crusader_spear.geo.json", "geometry.crusader_spear");
const REF_ANIM = "RP/animations/attachables/crusader_spear.animation.json";
const REF_FP = loadAnim(REF_ANIM, "animation.crusader_spear.first_person_hold");
const REF_TP = loadAnim(REF_ANIM, "animation.crusader_spear.third_person_hold");

// ---- provenance: is the port still the published Ken Maho wand? -------------------------------------------------
{
    const norm = (v) => JSON.stringify(v, (_k, x) => (typeof x === "number" ? +x.toFixed(5) : x));
    const og = rd(path.join(KM_ORIG, "models/entity/cajado.json"))["minecraft:geometry"][0];
    const oa = rd(path.join(KM_ORIG, "attachables/gu_wand.json"))["minecraft:attachable"].description;
    const pa = rd(path.join(ROOT, "RP/attachables/km_staff.json"))["minecraft:attachable"].description;
    const same = (a, b) => (norm(a) === norm(b) ? "same" : "DIFFERENT");
    console.log(`provenance vs Ken Maho gu_wand: geometry bones ${same(og.bones, GEO.bones)}, attachable scripts ${same(oa.scripts, pa.scripts)}, ` +
        `first person ${same(ORIG_FP, loadAnim(...FP_FILE))}, third person ${same(ORIG_TP, loadAnim(...TP_FILE))}`);
}

// ---- matrices / rig ---------------------------------------------------------------------------------------------
const rad = (d) => (d * Math.PI) / 180;
const sin = (d) => Math.sin(rad(d));
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const apply = (M, [x, y, z]) => [0, 1, 2].map((i) => M[i][0] * x + M[i][1] * y + M[i][2] * z + M[i][3]);
const EYE = [0, 25.9, 0];
/** camera frame <- hand frame, at attack time a (0 = at rest); vanilla first_person.empty_hand + attack_rotation */
function hand(a = 0) {
    const pos = [13.5, -10, 12], rot = [95, -45, 115];
    if (a > 0) {
        const f = sin((1 - a) * 180), s1 = sin(f * a * 112), s2 = sin(f * (1 - a) * (1 - a) * 280);
        pos[0] += Math.max(-7, -15.5 * s1) * s1;
        pos[1] += sin(f * (1 - a) * (1 - a) * 200) * 7.5 - f * a * 15;
        pos[2] += sin(f * a * 120) * 1.75;
        rot[0] += s2 * -60; rot[1] += s2 * 40; rot[2] += s2 * 20;
    }
    const pv = [-5, 22, 0];
    return chain(T(pv.map((p, i) => p + pos[i])), euler(rot), T(pv.map((p) => -p)), T([0, 0, -1]), T([-6, 15, 1]));
}
const PIVOT = GEO.bones.find((b) => b.name === "rightitem").pivot; // [0,12,-1]
const FRAME = { LP: T(PIVOT.map((v) => -v)), L0: T([0, 0, 0]), BOUND: T([0, -24, 0]) }; // hand <- model
function invertRigid(M) {
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => M[j][i]));
    const t = [0, 1, 2].map((i) => -(R[i][0] * M[0][3] + R[i][1] * M[1][3] + R[i][2] * M[2][3]));
    return [[...R[0], t[0]], [...R[1], t[1]], [...R[2], t[2]], [0, 0, 0, 1]];
}

// ---- point clouds -----------------------------------------------------------------------------------------------
const lowerKeys = (bones) => {
    const names = new Map(GEO.bones.map((b) => [b.name.toLowerCase(), b.name]));
    return Object.fromEntries(Object.entries(bones).map(([k, v]) => [names.get(k.toLowerCase()) ?? k, v]));
};
const firstKf = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[Object.keys(v).sort((a, b) => a - b)[0]] : v);
const atRest = (bones) => Object.fromEntries(Object.entries(bones).map(([k, v]) => [k, { rotation: firstKf(v.rotation), position: firstKf(v.position), scale: firstKf(v.scale) }]));
// circles as their visible disc: 32 points of radius 8 round the plane's centre (the bone pivot)
const DISC_GEO = {
    ...GEO,
    bones: GEO.bones.map((b) => {
        if (!/^bone[23]$/.test(b.name)) return b;
        const c = b.cubes[0], cy = c.origin[1] + 8, cz = c.origin[2] + 8;
        const cubes = Array.from({ length: 32 }, (_, i) => ({ origin: [c.origin[0], cy + 8 * Math.cos((i * Math.PI) / 16), cz + 8 * Math.sin((i * Math.PI) / 16)], size: [0, 0, 0] }));
        return { ...b, cubes };
    }),
};
const hidden = (bones, name) => {
    const s = bones[name]?.scale;
    return s === 0 || (Array.isArray(s) && s.some((v) => v === 0));
};
/** km corners in the camera frame (frame = LP | L0), grouped by bone. */
function kmCloud(bones, a = 0, frame = "LP") {
    const anim = lowerKeys(atRest(bones));
    const r = points(DISC_GEO, anim, { pre: chain(hand(a), FRAME[frame]) });
    const byBone = Object.fromEntries(Object.entries(r.byBone).filter(([n]) => !hidden(anim, n)));
    return { pts: Object.values(byBone).flat(), byBone, warnings: r.warnings };
}
const refCloud = (bones, a = 0) => points(REF_GEO, bones, { pre: chain(hand(a), FRAME.BOUND) }).pts;

// ---- metrics ----------------------------------------------------------------------------------------------------
function cam(pts) {
    let minZ = Infinity, minDist = Infinity, behind = 0;
    for (const p of pts) {
        const d = p.map((v, i) => v - EYE[i]);
        minZ = Math.min(minZ, d[2]);
        minDist = Math.min(minDist, Math.hypot(...d));
        if (d[2] <= 0) behind++;
    }
    return { minZ, minDist, behind, n: pts.length };
}
const H0 = hand(0), H0inv = invertRigid(H0);
const gripCam = apply(H0, [0, 0, 0]);
const toEye = (() => {
    const d = EYE.map((e, i) => e - gripCam[i]), n = Math.hypot(...d);
    return d.map((v) => v / n);
})();
const toHand = (pts) => pts.map((p) => apply(H0inv, p));
const dirs = directions(4000);
/** Over the attack swing: the worst same-frame overshoot, and the whole-swing envelopes (nearest depth, eye distance). */
function swingWorst(kmBones, frame = "LP") {
    let w = { a: 0, km: Infinity, ref: Infinity, over: -Infinity, kmMin: Infinity, refMin: Infinity, kmDist: Infinity, refDist: Infinity };
    for (let a = 0.02; a < 1; a += 0.02) {
        const kc = cam(kmCloud(kmBones, a, frame).pts), rc = cam(refCloud(REF_FP, a));
        if (rc.minZ - kc.minZ > w.over) Object.assign(w, { a, km: kc.minZ, ref: rc.minZ, over: rc.minZ - kc.minZ });
        w.kmMin = Math.min(w.kmMin, kc.minZ); w.refMin = Math.min(w.refMin, rc.minZ);
        w.kmDist = Math.min(w.kmDist, kc.minDist); w.refDist = Math.min(w.refDist, rc.minDist);
    }
    w.envOver = w.refMin - w.kmMin;
    return w;
}

function reportFP(label, kmBones) {
    const k = kmCloud(kmBones), r = refCloud(REF_FP);
    for (const wn of k.warnings) console.log("  warn:", wn);
    const c = compare(toHand(k.pts), toHand(r), dirs);
    const kc = cam(k.pts), rc = cam(r);
    console.log(`\n== ${label}\n   rightitem ${JSON.stringify(lowerKeys(kmBones).rightitem)}`);
    console.log("  hand frame   km_staff lo", fmt(c.weapon.lo), "hi", fmt(c.weapon.hi), "size", fmt(c.weapon.size));
    console.log("               spear    lo", fmt(c.ref.lo), "hi", fmt(c.ref.hi), "size", fmt(c.ref.size));
    console.log("  camera frame km_staff lo", fmt(aabb(k.pts).lo), "hi", fmt(aabb(k.pts).hi));
    console.log("               spear    lo", fmt(aabb(r).lo), "hi", fmt(aabb(r).hi));
    const over = rc.minZ - kc.minZ;
    console.log(`  toward the camera (-Z): nearest depth km ${kc.minZ.toFixed(2)} vs spear ${rc.minZ.toFixed(2)} -> overshoot ${over.toFixed(2)} (<= 0 = inside the spear's envelope)`);
    const ks = support(k.pts, toEye) - support([gripCam], toEye), rs = support(r, toEye) - support([gripCam], toEye);
    console.log(`  along grip->eye ${fmt(toEye)}: km reaches ${ks.toFixed(2)} vs spear ${rs.toFixed(2)} (the eye is at ${Math.hypot(...EYE.map((e, i) => e - gripCam[i])).toFixed(2)})`);
    console.log(`  nearest distance to the eye km ${kc.minDist.toFixed(2)} vs spear ${rc.minDist.toFixed(2)}; corners behind the eye km ${kc.behind}/${kc.n}, spear ${rc.behind}/${rc.n}`);
    const nearBone = Object.entries(k.byBone).map(([n, ps]) => [n, cam(ps).minZ]).sort((a, b) => a[1] - b[1])[0];
    console.log(`  nearest km part: ${nearBone[0]} at depth ${nearBone[1].toFixed(2)}`);
    const sw = swingWorst(kmBones);
    console.log(`  attack swing: same-frame worst (a=${sw.a.toFixed(2)}) depth km ${sw.km.toFixed(2)} vs spear ${sw.ref.toFixed(2)} (${sw.over.toFixed(2)}); ` +
        `whole-swing nearest depth km ${sw.kmMin.toFixed(2)} vs spear ${sw.refMin.toFixed(2)} -> overshoot ${sw.envOver.toFixed(2)}; eye distance km ${sw.kmDist.toFixed(2)} vs spear ${sw.refDist.toFixed(2)}`);
    const l0 = cam(kmCloud(kmBones, 0, "L0").pts), l0s = swingWorst(kmBones, "L0");
    console.log(`  hedge, L0 frame (origin on the hand): nearest depth ${l0.minZ.toFixed(2)}, eye distance ${l0.minDist.toFixed(2)}, corners behind the eye ${l0.behind}; swing worst depth ${l0s.km.toFixed(2)}`);
    return { over, swingOver: sw.envOver };
}

const before = reportFP("FIRST PERSON, BEFORE (Ken Maho original numbers)", ORIG_FP);
const now = reportFP("FIRST PERSON, CURRENT FILE", loadAnim(...FP_FILE));

console.log("\n== scan: original rotation/position + uniform rightitem scale (about its pivot = the grip)");
for (const s of [1, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6]) {
    const b = structuredClone(ORIG_FP);
    b.rightitem.scale = s;
    const kc = cam(kmCloud(b).pts), rc = cam(refCloud(REF_FP)), sw = swingWorst(b), l0 = cam(kmCloud(b, 0, "L0").pts);
    const hb = aabb(toHand(kmCloud(b).pts));
    console.log(`  scale ${s.toFixed(2)}: overshoot at rest ${(rc.minZ - kc.minZ).toFixed(2).padStart(6)}, whole swing ${sw.envOver.toFixed(2).padStart(6)} (same-frame ${sw.over.toFixed(2)}), ` +
        `eye distance ${kc.minDist.toFixed(2)}, hand-frame size ${fmt(hb.size)} | L0 behind-eye corners ${l0.behind}`);
}

console.log("\n== THIRD PERSON (hand frame; the camera is metres away, so only placement/shape are compared)");
{
    const tpk = points(DISC_GEO, lowerKeys(atRest(loadAnim(...TP_FILE))), { pre: FRAME.LP }).pts;
    const tpr = points(REF_GEO, REF_TP, { pre: FRAME.BOUND }).pts;
    const c = compare(tpk, tpr, dirs);
    console.log("  km_staff lo", fmt(c.weapon.lo), "hi", fmt(c.weapon.hi), "size", fmt(c.weapon.size));
    console.log("  spear    lo", fmt(c.ref.lo), "hi", fmt(c.ref.hi), "size", fmt(c.ref.size));
    console.log(`  both lie along the hand's z axis (spear z ${c.ref.lo[2].toFixed(1)}..${c.ref.hi[2].toFixed(1)}, km z ${c.weapon.lo[2].toFixed(1)}..${c.weapon.hi[2].toFixed(1)}); the extra km y/x is the spinning circle disc`);
}

console.log(`\nVERDICT: before overshoot ${before.over.toFixed(2)} (swing ${before.swingOver.toFixed(2)}), current ${now.over.toFixed(2)} (swing ${now.swingOver.toFixed(2)}): ` +
    `${now.over <= 0 && now.swingOver <= 0 ? "inside" : "BEYOND"} the spear's envelope toward the camera`);

// ---- optional preview through the shared renderer -----------------------------------------------------------------
if (process.argv.includes("--preview")) {
    const tmp = path.join(ROOT, "../kmhold_tmp");
    mkdirSync(tmp, { recursive: true });
    // the renderer puts the model origin 24 below the hand; LP needs the model shifted by [0,24,0] - pivot = [0,12,1]
    const shift = [0, 24, 0].map((v, i) => v - PIVOT[i]);
    const toRenderer = (bones) => {
        const b = structuredClone(atRest(bones));
        b.rightitem ??= b.Rightitem;
        delete b.Rightitem;
        b.rightitem.position = (b.rightitem.position ?? [0, 0, 0]).map((v, i) => v + shift[i]);
        return b;
    };
    for (const [tag, fp] of [["before", ORIG_FP], ["after", loadAnim(...FP_FILE)]]) {
        const anim = path.join(tmp, `km_staff_${tag}.anim.json`);
        writeFileSync(anim, JSON.stringify({ format_version: "1.8.0", animations: {
            "animation.kmprev.first_person_hold": { bones: toRenderer(fp) },
            "animation.kmprev.third_person_hold": { bones: toRenderer(loadAnim(...TP_FILE)) },
        } }, null, 1));
        const out = path.join(ROOT, `tools/holds/km_staff_fp_${tag}.png`);
        execFileSync(process.execPath, [path.join(ROOT, "tools/sorcery/render_axe.mjs"), "--geo", path.join(ROOT, "RP/models/entity/km/km_staff.geo.json"),
            "--tex", path.join(ROOT, "RP/textures/km/entity/gu_wand.png"), "--anim", anim, "--prefix", "animation.kmprev",
            "--icon", path.join(ROOT, "RP/textures/km/items/gu_staff.png"), "--out", out], { stdio: "inherit" });
        console.log(`preview ${tag}: ${out}`);
    }
}
