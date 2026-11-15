// tools/holds/sorc_bow_fit.mjs - search a first-person root pose for Ashstring that passes sorc_bow_envelope.mjs
// while keeping the current look (same screen directions for the upper limb and the string side, within a few
// degrees) and the grip at the fist. Idle and drawn poses are fitted separately at a fixed uniform scale.
//   node tools/holds/sorc_bow_fit.mjs <scale> [seed]
// Prints the best idle and draw poses as a --try JSON for sorc_bow_envelope.mjs.
import { euler } from "./bbox.mjs";
import { measure, REF_EYE } from "./sorc_bow_envelope.mjs";
import { camToBinding } from "./sorc_bow_pose.mjs";

const SCALE = Number(process.argv[2] ?? 0.75);
let seed = Number(process.argv[3] ?? 1);
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(camToBinding); // camera right / up / into-the-screen, in binding space
const toCam = (v) => AX.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
const col = (rot, j) => {
    const E = euler(rot);
    return [E[0][j], E[1][j], E[2][j]];
};
const ang = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
const CUR = { idle: { rot: [130.66, 6.74, 18.98], pos: [0.16, 21.81, -2.95] }, draw: { rot: [78.84, 40.44, -58.05], pos: [-0.25, 21.81, -7.65] } };
const LOOK_TOL = 12; // degrees the upper limb / string side may turn on screen
const GRIP_MAX = 4.5; // grip centre to the rightItem pivot (crusader shafts pass 2.7 - 4.9 from it)

function cost(which, p) {
    const over = { idle: which === "idle" ? p : CUR.idle, draw: which === "draw" ? p : CUR.draw, scale: SCALE };
    const ticks = which === "idle" ? [-1] : [4, 20];
    let J = 0;
    const ms = ticks.map((t) => measure(t, over));
    for (const m of ms) {
        J += 20 * Math.max(0, m.aR + 0.25) + 20 * Math.max(0, m.aS + 0.25) + 20 * Math.max(0, REF_EYE + 0.5 - m.eye);
        J += 2 * Math.max(0, m.cR) + 2 * Math.max(0, m.cS) + 0.5 * Math.max(0, m.all);
        J += 10 * Math.max(0, m.grip - GRIP_MAX);
    }
    const ref = CUR[which].rot;
    const dy = ang(toCam(col(p.rot, 1)), toCam(col(ref, 1))), dz = ang(toCam(col(p.rot, 2)), toCam(col(ref, 2)));
    J += 3 * Math.max(0, dy - LOOK_TOL) + 3 * Math.max(0, dz - LOOK_TOL);
    return { J, ms, dy, dz };
}

function fit(which) {
    let best = { p: structuredClone(CUR[which]) };
    best.c = cost(which, best.p);
    let step = { rot: 20, pos: 4 };
    for (let it = 0; it < 900; it++) {
        const p = { rot: best.p.rot.map((v) => v + (rnd() * 2 - 1) * step.rot), pos: best.p.pos.map((v) => v + (rnd() * 2 - 1) * step.pos) };
        const c = cost(which, p);
        if (c.J < best.c.J) best = { p, c };
        if (it % 150 === 149) step = { rot: step.rot * 0.6, pos: step.pos * 0.6 };
    }
    best.p = { rot: best.p.rot.map((v) => +v.toFixed(2)), pos: best.p.pos.map((v) => +v.toFixed(2)) };
    return best;
}

const r2 = (n) => n.toFixed(2);
const out = { scale: SCALE };
for (const which of ["idle", "draw"]) {
    const b = fit(which);
    out[which] = b.p;
    const m = b.c.ms.map((x) => `aR ${r2(x.aR)} aS ${r2(x.aS)} eye ${r2(x.eye)} cR ${r2(x.cR)} cS ${r2(x.cS)} all ${r2(x.all)} grip ${r2(x.grip)}`).join(" | ");
    console.log(`${which}: J ${r2(b.c.J)}  look turn +Y ${r2(b.c.dy)} deg, +Z ${r2(b.c.dz)} deg  ${m}`);
}
console.log(JSON.stringify(out));
