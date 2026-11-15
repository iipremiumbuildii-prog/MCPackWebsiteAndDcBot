// tools/holds/sorc_bow_region.mjs - a rig-free cross-check of the Ashstring (sg:sorc_bow) first-person hold.
// Run: node tools/holds/sorc_bow_region.mjs
//
// tools/holds/sorc_bow.mjs measures against a stand-in first-person camera, and that stand-in does NOT
// reproduce the reported scythe bug (it puts the scythe on the right of the screen, 8+ units from the
// eye). So this script drops the camera and uses the bug report itself: every attachable here binds to
// the same right-item locator, so all holds live in one shared "item frame" (the locator with Bedrock's
// -24 y, before the arm). In that frame the real first-person eye must sit
//   - within ~1 unit of a sg:sorc_scythe cube (the owner saw the scythe slice the camera), and
//   - clear of every Crusader weapon (sword, battleaxe, spear render fine with their holds).
// Those grid points are the candidate eye region. The bow is safe if, in every state of its hold and
// draw, it keeps well away from all of them. Same transform code as the renderer (render_bow.mjs,
// Blockbench frame), Molang evaluated, zero-scale bones (the arrow at rest) skipped.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachablePose, holderEnv, armMatrix, bedrockR, chain, apply, T, S, I4 } from "../sorcery/render_bow.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const json = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ITEM = T(0, -24, 0);

/** Every cube of an attachable under its first-person pose, as a corner c0 plus three edge vectors. */
function cubes(attRel, geoRel, animRel, ticks) {
    const att = json(attRel);
    const geo = json(geoRel)["minecraft:geometry"][0];
    const pose = attachablePose(att, json(animRel).animations, holderEnv(ticks, true));
    const bones = new Map(geo.bones.map((b) => [b.name.toLowerCase(), b]));
    const W = new Map();
    const world = (b) => {
        const k = b.name.toLowerCase();
        if (W.has(k)) return W.get(k);
        const p = pose[k] ?? { rot: [0, 0, 0], pos: [0, 0, 0], scale: [1, 1, 1] };
        const piv = [-(b.pivot?.[0] ?? 0), b.pivot?.[1] ?? 0, b.pivot?.[2] ?? 0];
        const r = (b.rotation ?? [0, 0, 0]).map((a, i) => a + p.rot[i]);
        const pos = [-p.pos[0], p.pos[1], p.pos[2]];
        const base = b.binding ? ITEM : b.parent ? world(bones.get(b.parent.toLowerCase())) : I4();
        const m = chain(base, T(...pos), T(...piv), bedrockR(r), S(...p.scale), T(-piv[0], -piv[1], -piv[2]));
        W.set(k, m);
        return m;
    };
    const out = [];
    for (const b of geo.bones) {
        for (const c of b.cubes ?? []) {
            const inf = c.inflate ?? 0;
            const a = [-(c.origin[0] + c.size[0]) - inf, c.origin[1] - inf, c.origin[2] - inf];
            const z = [-c.origin[0] + inf, c.origin[1] + c.size[1] + inf, c.origin[2] + c.size[2] + inf];
            let m = world(b);
            if (c.rotation) {
                const cp = [-(c.pivot?.[0] ?? 0), c.pivot?.[1] ?? 0, c.pivot?.[2] ?? 0];
                m = chain(m, T(...cp), bedrockR(c.rotation), T(-cp[0], -cp[1], -cp[2]));
            }
            const c0 = apply(m, a);
            const e = [[z[0], a[1], a[2]], [a[0], z[1], a[2]], [a[0], a[1], z[2]]].map((q) => sub(apply(m, q), c0));
            if (e.every((v) => dot(v, v) < 1e-10)) continue; // scaled to nothing: not drawn
            out.push({ c0, e, bone: b.name });
        }
    }
    return out;
}

/** Distance from p to a box (edges are orthogonal: rotations and uniform scale only). */
function dist(p, { c0, e }) {
    const d = sub(p, c0);
    const q = [0, 0, 0];
    for (const v of e) {
        const L2 = dot(v, v);
        if (L2 < 1e-12) continue;
        const t = Math.min(1, Math.max(0, dot(d, v) / L2));
        q[0] += v[0] * t, q[1] += v[1] * t, q[2] += v[2] * t;
    }
    return Math.hypot(d[0] - q[0], d[1] - q[1], d[2] - q[2]);
}
const near = (p, cs) => cs.reduce((m, c) => Math.min(m, dist(p, c)), Infinity);

const r2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
const REF = (n) => [`RP/attachables/crusader_${n}.attachable.json`, `RP/models/entity/attachable/crusader_${n}.geo.json`, `RP/animations/attachables/crusader_${n}.animation.json`];
const SCY = ["RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json"];
const BOW = ["RP/attachables/sorc_bow.json", "RP/models/entity/sorc/sorc_bow.geo.json", "RP/animations/sorc/sorc_bow.animation.json"];

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const HIT = 1.0; // the scythe comes this close to the eye
    const CLEAR = 1.5; // a reference that renders fine stays at least this far
    const refs = ["sword", "battleaxe", "spear"].map((n) => cubes(...REF(n), -1)).flat();
    const scy = cubes(...SCY, -1);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of scy) for (const m of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const q = c.c0.map((v, k) => v + (m & 1 ? c.e[0][k] : 0) + (m & 2 ? c.e[1][k] : 0) + (m & 4 ? c.e[2][k] : 0));
        for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k], q[k] - 2), Math.max(hi[k], q[k] + 2)];
    }
    const STEP = 0.5;
    const cand = [];
    for (let x = lo[0]; x <= hi[0]; x += STEP) for (let y = lo[1]; y <= hi[1]; y += STEP) for (let z = lo[2]; z <= hi[2]; z += STEP) {
        const p = [x, y, z];
        if (near(p, scy) > HIT) continue;
        if (near(p, refs) < CLEAR) continue;
        cand.push(p);
    }
    const cb = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    for (const p of cand) for (let k = 0; k < 3; k++) [cb.lo[k], cb.hi[k]] = [Math.min(cb.lo[k], p[k]), Math.max(cb.hi[k], p[k])];
    console.log(`candidate eye region (item frame, Blockbench x): ${cand.length} grid points at ${STEP} spacing`);
    console.log(`  box x ${r2(cb.lo[0])}..${r2(cb.hi[0])} y ${r2(cb.lo[1])}..${r2(cb.hi[1])} z ${r2(cb.lo[2])}..${r2(cb.hi[2])}`);
    const byBone = {};
    for (const p of cand) {
        let best = null, bd = Infinity;
        for (const c of scy) { const d = dist(p, c); if (d < bd) [bd, best] = [d, c.bone]; }
        byBone[best] = (byBone[best] ?? 0) + 1;
    }
    console.log(`  nearest scythe bone: ${Object.entries(byBone).map(([b, n]) => `${b} ${n}`).join(", ")}`);
    // Where the stand-in rig (render_bow.mjs) puts its eye in this frame, with and without the right item
    // offset [0, 0, -1] that animation.player.first_person.empty_hand adds.
    const arm = armMatrix({ pos: [13.5, -10, 12], rot: [95, -45, 115] });
    for (const [label, off] of [["stand-in eye", 0], ["stand-in eye + item offset", -1]]) {
        const M = chain(arm, T(6, 15, 1), T(0, 0, off)); // world = M * itemFramePoint (ITEM already holds the -24)
        const R = [[M[0], M[1], M[2]], [M[4], M[5], M[6]], [M[8], M[9], M[10]]];
        for (const eye of [[0, 27.6, 0], [0, 25.9, 0], [0, 24, 0]]) {
            const d = sub(eye, [M[3], M[7], M[11]]);
            const p = [0, 1, 2].map((j) => R[0][j] * d[0] + R[1][j] * d[1] + R[2][j] * d[2]);
            console.log(`  ${label} [${eye}] -> item frame [${p.map(r2)}]  scythe ${r2(near(p, scy))}  refs ${r2(near(p, refs))}`);
        }
    }
    // A sign slip anywhere in a rig flips the eye across an axis of the item frame: try all eight.
    const E = [14.94, 9.27, -14.15];
    const bowIdle = cubes(...BOW, -1);
    console.log("  stand-in eye with flipped axes (item frame):");
    for (let s = 0; s < 8; s++) {
        const p = E.map((v, k) => (s >> k) & 1 ? -v : v);
        const tag = ["x", "y", "z"].filter((_, k) => (s >> k) & 1).join("") || "-";
        console.log(`    flip ${tag.padEnd(3)} [${p.map(r2)}]  scythe ${r2(near(p, scy)).padStart(6)}  refs ${r2(near(p, refs)).padStart(6)}  bow idle ${r2(near(p, bowIdle)).padStart(6)}`);
    }
    console.log("");
    console.log("sg:sorc_bow vs the candidate region (distance from the bow's nearest cube to the nearest candidate point):");
    let worst = Infinity;
    for (const [label, ticks] of [["idle", -1], ["aim 2 ticks", 2], ["aim done (4)", 4], ["half draw (10)", 10], ["full draw (20)", 20]]) {
        const bow = cubes(...BOW, ticks);
        let m = Infinity, hits = 0, at = null;
        for (const p of cand) {
            const d = near(p, bow);
            if (d < m) [m, at] = [d, p];
            if (d <= HIT) hits++;
        }
        worst = Math.min(worst, m);
        console.log(`  ${label.padEnd(16)} nearest ${r2(m)} at [${at?.map(r2)}]   candidates within ${HIT}: ${hits}`);
    }
    console.log(`\nverdict: ${worst > HIT ? "the bow never reaches where the scythe meets the camera" : "the bow reaches the region where the scythe meets the camera"} (closest ${r2(worst)})`);
}
