// tools/holds/km_staff3_rigeye.mjs - exploratory: where the stand-in first-person rig (render_axe / km_staff.mjs:
// arm rot [95,-45,115] pos [13.5,-10,12], item offset [0,0,-1], eye [0,25.9,0]) puts the eye in BINDING space, and
// how far that is from the camera region measured from the owner's scythe report (km_staff3.mjs).
// Run: node tools/holds/km_staff3_rigeye.mjs
import { euler, fmt } from "./bbox.mjs";

const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const ARM = chain(T([-5 + 13.5, 22 - 10, 0 + 12]), euler([95, -45, 115]), T([5, -22, 0]));
const BOUND = chain(ARM, T([0, 0, -1]), T([-6, 15, 1]), T([0, -24, 0]));
function invert(M) {
    const R = [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
    const t = [M[0][3], M[1][3], M[2][3]];
    const ti = R.map((row) => -(row[0] * t[0] + row[1] * t[1] + row[2] * t[2]));
    return [[...R[0], ti[0]], [...R[1], ti[1]], [...R[2], ti[2]], [0, 0, 0, 1]];
}
const apply = (M, [x, y, z]) => [0, 1, 2].map((i) => M[i][0] * x + M[i][1] * y + M[i][2] * z + M[i][3]);
const inv = invert(BOUND);
const eye = apply(inv, [0, 25.9, 0]);
const hand = apply(inv, apply(BOUND, [0, 24, 0]));
const toCam = [0, 1, 2].map((i) => inv[i][0] * 0 + inv[i][1] * 0 + inv[i][2] * -1);
console.log(`stand-in rig eye in binding space ${fmt(eye)} (hand at ${fmt(hand)}); its -Z view axis in binding space ${fmt(toCam)}`);
const dir = eye.map((v, i) => v - hand[i]);
const n = Math.hypot(...dir);
console.log(`hand -> rig eye direction ${fmt(dir.map((v) => v / n))}, distance ${n.toFixed(2)}; measured CAM (scythe report) [0.88,-0.43,-0.21], candidate region lo [-2,-1,-14] hi [17,15,0]`);
