// tools/holds/sorc_bow.mjs - first-person hold check for Ashstring (sg:sorc_bow) against the Crusader
// weapons, whose holds are known to render fine in game. Run: node tools/holds/sorc_bow.mjs
//
// Every cube (bone hierarchy, cube pivots/rotations, inflate) goes through the real attachable: its
// pre_animation Molang and the animate list (hold pose + the bow's draw sub-bones), then the bound
// bone's -24 y, the right item locator and the vanilla first-person arm guide pose ([95, -45, 115] at
// [13.5, -10, 12], the Blockbench/wiki guide). Transform code and rig are tools/sorcery/render_bow.mjs
// (Blockbench frame: Bedrock with X mirrored, Euler ZYX with (-rx, -ry, rz)). The first-person eye is
// at [0, 27.6, 0] looking +Z.
//
// Per state it prints:
//   item   the axis-aligned box in the item locator's frame (after the hold animation, before the arm)
//   depth  nearest / farthest point along the view direction (camera z, 1/16 block)
//   eye    exact nearest distance from the eye to any face
//   near   faces with a corner closer than 2 units in depth (these are the ones that slice the camera)
// and the verdict: depth.min and eye must not fall below the smallest value among the references.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachablePose, geoTriangles, armMatrix, handAttach, holderEnv, chain, T, I4 } from "../sorcery/render_bow.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const json = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));

const EYE = [0, 27.6, 0];
const FP_ARM = armMatrix({ pos: [13.5, -10, 12], rot: [95, -45, 115] });
const NEAR = 2;

// Camera frame for forward +Z, up +Y: right = -X.
const toCam = (p) => [-(p[0] - EYE[0]), p[1] - EYE[1], p[2] - EYE[2]];

function closestOnTri(p, a, b, c) {
    const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const add = (u, v, s) => [u[0] + v[0] * s, u[1] + v[1] * s, u[2] + v[2] * s];
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) return a;
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3));
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return c;
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
    const den = 1 / (va + vb + vc);
    return add(add(a, ab, vb * den), ac, vc * den);
}

/** Loads an attachable + its geometry + animations; returns tris(ticks, fp, attach). */
function weapon(attRel, geoRel, animRel) {
    const att = json(attRel);
    const geo = json(geoRel)["minecraft:geometry"][0];
    const anims = json(animRel).animations;
    return (ticks, fp, attach) => {
        const pose = attachablePose(att, anims, holderEnv(ticks, fp));
        const out = [];
        geoTriangles(geo, null, pose, I4(), attach, out);
        return { out, root: pose.root ?? pose.root_item ?? pose.blade };
    };
}

const r2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
const box = (pts) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k], p[k]), Math.max(hi[k], p[k])];
    return { lo, hi };
};
const fmtBox = ({ lo, hi }) => `x ${r2(lo[0])}..${r2(hi[0])} y ${r2(lo[1])}..${r2(hi[1])} z ${r2(lo[2])}..${r2(hi[2])}`;

export function measure(w, ticks) {
    const inItem = w(ticks, true, T(0, -24, 0)).out.flatMap((t) => t.p);
    const { out, root } = w(ticks, true, handAttach(FP_ARM));
    const cams = out.map((t) => t.p.map(toCam));
    const depths = cams.flat().map((c) => c[2]);
    let eye = Infinity;
    for (const t of out) {
        const [a, b, c] = t.p;
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const area = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
        if (area < 1e-9) continue; // the edge-on faces of zero-thickness planes
        const q = closestOnTri(EYE, a, b, c);
        eye = Math.min(eye, Math.hypot(q[0] - EYE[0], q[1] - EYE[1], q[2] - EYE[2]));
    }
    const near = cams.filter((c) => c.some((q) => q[2] < NEAR)).length;
    // Screen extent of what is in front (half-angles in degrees, +x right, +y up).
    const front = cams.flat().filter((c) => c[2] > 0.5);
    const ax = front.map((c) => (Math.atan2(c[0], c[2]) * 180) / Math.PI);
    const ay = front.map((c) => (Math.atan2(c[1], c[2]) * 180) / Math.PI);
    return {
        item: box(inItem),
        cam: box(cams.flat()),
        depthMin: Math.min(...depths),
        depthMax: Math.max(...depths),
        eye,
        near,
        tris: out.length,
        screen: [Math.min(...ax), Math.max(...ax), Math.min(...ay), Math.max(...ay)],
        root,
    };
}

export function report(label, m) {
    console.log(`${label.padEnd(28)} depth ${r2(m.depthMin).padStart(6)}..${r2(m.depthMax).padStart(6)}  eye ${r2(m.eye).padStart(6)}  near ${String(m.near).padStart(3)}/${m.tris}  screen x ${r2(m.screen[0])}..${r2(m.screen[1])} y ${r2(m.screen[2])}..${r2(m.screen[3])}`);
    console.log(`${"".padEnd(28)} item ${fmtBox(m.item)}   cam ${fmtBox(m.cam)}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const refs = ["sword", "battleaxe", "spear"].map((n) => [
        `crusader_${n}`,
        weapon(`RP/attachables/crusader_${n}.attachable.json`, `RP/models/entity/attachable/crusader_${n}.geo.json`, `RP/animations/attachables/crusader_${n}.animation.json`),
    ]);
    const bow = weapon("RP/attachables/sorc_bow.json", "RP/models/entity/sorc/sorc_bow.geo.json", "RP/animations/sorc/sorc_bow.animation.json");
    console.log("references (first person, idle):");
    let floorDepth = Infinity, floorEye = Infinity;
    for (const [name, w] of refs) {
        const m = measure(w, -1);
        report(name, m);
        floorDepth = Math.min(floorDepth, m.depthMin);
        floorEye = Math.min(floorEye, m.eye);
    }
    console.log(`reference envelope: nearest depth ${r2(floorDepth)}, nearest eye distance ${r2(floorEye)}\n`);
    // Method check (read only): the reported scythe, which copies the battleaxe hold on a longer model,
    // must come out closer than the envelope here, or this rig does not reproduce the bug.
    const scythe = weapon("RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json");
    report("method check: sorc_scythe", measure(scythe, -1));
    console.log("");
    console.log("sg:sorc_bow (first person):");
    let ok = true;
    for (const [label, ticks] of [["idle", -1], ["aim 1 tick", 1], ["aim 2 ticks", 2], ["aim done (4 ticks)", 4], ["half draw (10)", 10], ["full draw (20)", 20], ["held (40)", 40]]) {
        const m = measure(bow, ticks);
        report(label, m);
        const pass = m.depthMin >= floorDepth - 1e-6 && m.eye >= floorEye - 1e-6;
        if (!pass) ok = false;
        console.log(`${"".padEnd(28)} ${pass ? "inside the reference envelope" : "CLOSER TO THE CAMERA THAN ANY REFERENCE"}  root rot ${m.root.rot.map(r2).join(", ")} pos ${m.root.pos.map(r2).join(", ")} scale ${m.root.scale.map(r2).join(", ")}`);
    }
    console.log(ok ? "\nverdict: ok" : "\nverdict: FIX NEEDED");
}
