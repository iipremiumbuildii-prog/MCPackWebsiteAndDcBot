// tools/holds/sorc_scythe_eye.mjs - read-only: where is the first-person camera in the ITEM's own model space?
// Inverts the stand-in rig (tools/holds/sorc_scythe.mjs) for several hypotheses about how the bound root sits on the
// rightItem bone, and prints the eye position + view direction in model units, so they can be compared with the
// owner's screenshot (which shows the scythe's head, north face, from ~2 units away, looking along model -Z).
import { euler, apply } from "./bbox.mjs";

const mm = (A, B) => A.map((row, i) => row.map((_, j) => row.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const chain = (...ms) => ms.reduce(mm);
const inv = (M) => {
    // rigid (rotation + translation) inverse
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => M[j][i]));
    const t = [0, 1, 2].map((i) => -(R[i][0] * M[0][3] + R[i][1] * M[1][3] + R[i][2] * M[2][3]));
    return [[...R[0], t[0]], [...R[1], t[1]], [...R[2], t[2]], [0, 0, 0, 1]];
};
const f = (v) => `[${v.map((x) => x.toFixed(2).padStart(7)).join(",")}]`;
const EYE = [0, Number(process.argv[2] ?? 25.9), 0];
const FWD = [0, 0, 1];

const arm = chain(T([-5 + 13.5, 22 - 10, 12]), euler([95, -45, 115]), T([5, -22, 0]));
const item = chain(T([-0.36225, 25.94407, 7.60092]), euler([83.5842, 50.03517, -79.24879]));
const hyps = {
    "rig: origin = rightItem pivot - 24y (render_*.mjs)": chain(arm, T([0, 0, -1]), T([-6, 15 - 24, 1]), item),
    "H2: origin = player model origin (no pivot shift)": chain(arm, T([0, 0, -1]), item),
    "H3: origin = rightItem pivot": chain(arm, T([0, 0, -1]), T([-6, 15, 1]), item),
};
for (const [name, M] of Object.entries(hyps)) {
    const Mi = inv(M);
    const e = apply(Mi, EYE);
    const d = apply(Mi, EYE.map((v, i) => v + FWD[i])).map((v, i) => v - e[i]);
    console.log(`${name}\n   eye in item model space ${f(e)}   looking along ${f(d)}`);
}
