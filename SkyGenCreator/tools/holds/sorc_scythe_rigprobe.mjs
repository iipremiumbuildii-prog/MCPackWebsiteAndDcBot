// tools/holds/sorc_scythe_rigprobe.mjs - sanity probe of the first-person stand-in rig (read-only).
// Where do the model axes of a bound attachable point in the stand-in camera frame (eye (0,25.9,0) looking +Z,
// screen right = +X native, up = +Y)? Checked with the vanilla main-hand shield (first-person pose from the
// vanilla shield attachable) and with the battleaxe's first-person numbers.
import { euler, apply } from "./bbox.mjs";

const rad = (d) => (d * Math.PI) / 180;
const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const EYE = [0, 25.9, 0];
const f = (v) => `[${v.map((x) => x.toFixed(2).padStart(7)).join(",")}]`;

const arm = chain(T([-5 + 13.5, 22 - 10, 12]), euler([95, -45, 115]), T([5, -22, 0]));
const P = chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]));
const dirOf = (M, d) => {
    const a = apply(M, [0, 0, 0]);
    const b = apply(M, d);
    return b.map((v, i) => v - a[i]);
};
const screen = (p) => {
    const d = p.map((v, i) => v - EYE[i]);
    return `depth ${d[2].toFixed(1)}, right ${(Math.atan2(d[0], d[2]) * 180 / Math.PI).toFixed(0)} deg, up ${(Math.atan2(d[1], d[2]) * 180 / Math.PI).toFixed(0)} deg`;
};

console.log("empty hand: shoulder pivot", screen(apply(arm, [-5, 22, 0])), "| fist (arm bottom)", screen(apply(arm, [-6, 12, 0])));
console.log("  arm +Y (fist->shoulder) in camera frame", f(dirOf(arm, [0, 1, 0])));

function show(label, pivot, rot, pos) {
    const M = chain(P, T(pivot.map((p, i) => p + pos[i])), euler(rot), T(pivot.map((p) => -p)));
    console.log(`\n${label}: rotation ${JSON.stringify(rot)} position ${JSON.stringify(pos)}`);
    for (const [n, d] of [["+X", [1, 0, 0]], ["+Y", [0, 1, 0]], ["+Z", [0, 0, 1]], ["-Z", [0, 0, -1]]]) console.log(`  model ${n} ->`, f(dirOf(M, d)));
    return M;
}
const S = show("vanilla shield, main hand first person", [1, 15.5, 3], [91, 65, -43], [5.3, 26, 0.4]);
console.log("  handle centre", screen(apply(S, [1, 28, 3])), "| plate centre", screen(apply(S, [1, 28, -0.5])));
console.log("  plate corners", [[-5, 17], [7, 17], [-5, 39], [7, 39]].map(([x, y]) => screen(apply(S, [x, y, -1]))).join(" | "));
console.log("  front (north, -Z) face normal", f(dirOf(S, [0, 0, -1])), "(camera-frame -Z = facing the camera)");
const A = show("battleaxe / scythe first person", [0, 0, 0], [83.5842, 50.03517, -79.24879], [-0.36225, 25.94407, 7.60092]);
console.log("  grip (model origin)", screen(apply(A, [0, 0, 0])));
console.log("  haft top (0,25,0)", screen(apply(A, [0, 25, 0])), "| pommel (0,-12,0)", screen(apply(A, [0, -12, 0])));
console.log("  scythe blade tip (0,14.5,-18.5)", screen(apply(A, [0, 14.5, -18.5])), "| blade crown (0,27,-11)", screen(apply(A, [0, 27, -11])));
console.log("  battleaxe bit (0,16,-7)", screen(apply(A, [0, 16, -7])));
