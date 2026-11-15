// tools/holds/sorc_scythe_conv.mjs - read-only: under which Euler convention does (first-person arm rotation) x
// (item hold rotation) come out axis-aligned? The owner's screenshot shows the scythe exactly axis-aligned with the
// camera, so this tests each order/sign convention on the arm [95,-45,115] composed with the battleaxe/scythe hold,
// the vanilla shield hold and the vanilla spyglass hold, and prints how far each result is from the nearest
// axis-aligned rotation (degrees).
const rad = (d) => (d * Math.PI) / 180;
const mm3 = (A, B) => A.map((r, i) => r.map((_, j) => r.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const Rx = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rz = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const AX = { x: Rx, y: Ry, z: Rz };
// order = the axis applied first ... last; signs per axis
function euler(v, order, signs) {
    const idx = { x: 0, y: 1, z: 2 };
    let M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const a of order) M = mm3(AX[a](rad(signs[idx[a]] * v[idx[a]])), M);
    return M;
}
// distance (deg) from the nearest signed permutation matrix
function offAxis(M) {
    let best = 180;
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms)
        for (let s = 0; s < 8; s++) {
            const P = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (j === p[i] ? (s >> i & 1 ? -1 : 1) : 0)));
            // angle of P^T M
            const Q = mm3(P.map((r, i) => r.map((_, j) => P[j][i])), M);
            const tr = Q[0][0] + Q[1][1] + Q[2][2];
            const ang = (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI;
            best = Math.min(best, ang);
        }
    return best;
}
const orders = ["xyz", "xzy", "yxz", "yzx", "zxy", "zyx"];
const ARM = [95, -45, 115];
const holds = { battleaxe: [83.5842, 50.03517, -79.24879], shield: [91, 65, -43], spyglass: [58, -48, -44], km_staff: [90, 67.5, -30] };
const rows = [];
for (const order of orders)
    for (let s = 0; s < 8; s++) {
        const signs = [s & 1 ? -1 : 1, s & 2 ? -1 : 1, s & 4 ? -1 : 1];
        const A = euler(ARM, order, signs);
        const r = { conv: `${order} signs ${signs.map((x) => (x > 0 ? "+" : "-")).join("")}` };
        for (const [k, h] of Object.entries(holds)) r[k] = offAxis(mm3(A, euler(h, order, signs)));
        rows.push(r);
    }
rows.sort((a, b) => a.battleaxe - b.battleaxe);
console.log("convention (first axis applied first)   off-axis deg:  battleaxe  shield  spyglass  km_staff");
for (const r of rows) console.log(`${r.conv.padEnd(40)} ${[r.battleaxe, r.shield, r.spyglass, r.km_staff].map((v) => v.toFixed(1).padStart(9)).join("")}`);
