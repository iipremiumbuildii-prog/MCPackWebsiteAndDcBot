// tools/holds/sorc_bow_pose.mjs - solve a first-person root pose for Ashstring from how it should look in the
// stand-in first-person camera (vanilla empty_hand arm, rightItem [0,0,-1], eye [0,25.9,0] looking +Z).
//   node tools/holds/sorc_bow_pose.mjs '<json>'
//   json: { "up": [x,y,z], "back": [x,y,z], "grip": [x,y,z] }   (camera frame: +x screen right, +y up, +z into
//         the screen; "up" = where the bow's upper limb (model +Y) points, "back" = where the string side (model +Z)
//         points, "grip" = where the grip centre (model origin) sits, in binding space)
// Prints the Bedrock rotation/position for the root bone (native convention of bbox.mjs) and checks it round-trips.
import { euler, apply, fmt } from "./bbox.mjs";

const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
// Binding space -> stand-in world (Bedrock-native model space of the player, eye at [0,25.9,0]).
export const BOUND = [T([8.5, 12, 12]), euler([95, -45, 115]), T([5, -22, 0]), T([0, 0, -1]), T([-6, 15, 1]), T([0, -24, 0])].reduce(mm);
// Camera axes in world (native): looking +Z; screen right is native +X (render_bow.mjs: right = fwd x up in the Blockbench frame = native +X).
const CAM = { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1] };
const R3 = (M) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => M[i][j]));
const tr = (A) => A[0].map((_, j) => A.map((r) => r[j]));
const mv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** camera-frame vector -> binding-space vector */
export function camToBinding(v) {
    const w = [0, 1, 2].map((k) => CAM.right[k] * v[0] + CAM.up[k] * v[1] + CAM.fwd[k] * v[2]);
    return mv(tr(R3(BOUND)), w);
}
/** Bedrock rotation [a,b,c] (native: Rz(-c) Ry(b) Rx(-a)) for a rotation matrix. */
export function eulerOf(R) {
    // R = Rz(g) Ry(b) Rx(h) with g = -c, h = -a:  R[2][0] = -sin b, R[2][1] = cos b sin h, R[2][2] = cos b cos h,
    // R[1][0] = sin g cos b, R[0][0] = cos g cos b.
    const b = Math.asin(Math.max(-1, Math.min(1, -R[2][0])));
    const h = Math.atan2(R[2][1], R[2][2]);
    const g = Math.atan2(R[1][0], R[0][0]);
    const d = (x) => (x * 180) / Math.PI;
    return [-d(h), d(b), -d(g)];
}

/** Root pose from desired model axes (binding space) and grip point (binding space). Root pivot is [0,0,0]. */
export function solve(upB, backB, grip) {
    const y = unit(upB);
    const z = unit(backB.map((v, i) => v - dot(backB, y) * y[i])); // make "back" orthogonal to "up"
    const x = cross(y, z);
    const R = [0, 1, 2].map((i) => [x[i], y[i], z[i]]); // columns = images of model x, y, z
    const rot = eulerOf(R);
    const E = euler(rot);
    const err = Math.max(...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => Math.abs(E[i][j] - R[i][j]))));
    return { rotation: rot.map((v) => +v.toFixed(2)), position: grip.map((v) => +v.toFixed(2)), err };
}

const isMain = process.argv[1] && process.argv[1].endsWith("sorc_bow_pose.mjs");
if (isMain) {
    const eye = apply([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], [0, 25.9, 0]);
    console.log("stand-in camera axes in binding space:");
    for (const [n, v] of [["screen right", [1, 0, 0]], ["screen up", [0, 1, 0]], ["into the screen", [0, 0, 1]]]) console.log(`  ${n.padEnd(16)} ${fmt(camToBinding(v))}`);
    if (process.argv[2]) {
        const q = JSON.parse(process.argv[2]);
        const s = solve(camToBinding(q.up), camToBinding(q.back), q.grip);
        console.log(`root rotation ${JSON.stringify(s.rotation)} position ${JSON.stringify(s.position)}  (round-trip error ${s.err.toExponential(1)})`);
    }
    void eye;
}
