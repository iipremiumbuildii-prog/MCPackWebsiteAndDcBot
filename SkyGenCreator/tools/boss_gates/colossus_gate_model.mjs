// tools/boss_gates/colossus_gate_model.mjs - the cube list of the Gate of the Seedstone Colossus (sg:gate_colossus):
// an Everforge foundry gate. A stepped plinth; a seedstone furnace house; a fanged furnace maw (a stepped ellipse of
// bronze flange and iron lip, forged steel fangs, a heated throat) round a molten portal (a static core plane and two
// counter-rotating swirl planes); a molten-filled hearth jaw at its foot; a wide stepped hammered-bronze roof whose front
// corners sweep out into forward-hooking horns; an iron gable with a turning gear round a seed-crystal eye; two chimney
// towers rising through the roof behind; chains with forge lanterns; an anvil and a seedstone ore heap.
//
// Geometry space (what the .geo.json holds): x across (the model is left/right symmetric), y up, z: FRONT = NEGATIVE.
// Units are model units; the client entity scales the model by SCALE (so 16 / SCALE units make one block).
// A part: { name, bone, mat, o (min corner), s (size) } plus optional: mirror (adds the x-mirrored twin, bone twinBone),
// faceMat ({ face: painter } overrides), seg (0..1 along a horn or fang), plane ("z": a flat front-facing quad),
// rot/piv (cube rotation), holes (painted with holes on purpose), plate ([w, h] iron plate size), shingle, flue,
// norim (no per-cube rim light: rows that form one continuous surface), vf (the face a vent's slits are on).
export const SCALE = 1.25;
export const MAW = { cy: 22, bronze: [30, 22], iron: [23.5, 18], open: [18.5, 13.5], zIron: -36, zBronze: -33, zBack: -28, row: 3 };
export const PORTAL_C = [0, 22, -29];

// bones: static structure in root/gate; moving parts in their own bones
export const BONES = [
    { name: "root", pivot: [0, 0, 0] },
    { name: "gate", parent: "root", pivot: [0, 0, 0] },
    { name: "portal", parent: "root", pivot: PORTAL_C },
    { name: "swirl_a", parent: "portal", pivot: PORTAL_C },
    { name: "swirl_b", parent: "portal", pivot: PORTAL_C },
    { name: "flare", parent: "portal", pivot: [0, 22, -31] },
    { name: "gear", parent: "gate", pivot: [0, 57, -40] },
    { name: "gear_eye", parent: "gear", pivot: [0, 57, -42] },
    { name: "chain_l", parent: "gate", pivot: [-39, 45, -40] },
    { name: "lamp_l", parent: "chain_l", pivot: [-39, 29.6, -40] },
    { name: "chain_r", parent: "gate", pivot: [39, 45, -40] },
    { name: "lamp_r", parent: "chain_r", pivot: [39, 29.6, -40] },
    { name: "cap_l", parent: "gate", pivot: [-31, 74, 6] },
    { name: "cap_r", parent: "gate", pivot: [31, 74, 6] },
];
export const STATIC_BONES = new Set(["root", "gate", "portal"]);
// particle and summon points (geometry space): the system summons the boss out of `portal`
export const LOCATORS = {
    portal: [0, 22, -31],
    maw: [0, 21, -38],
    tongue: [0, 4.5, -38],
    chimney_l: [-31, 72, 6],
    chimney_r: [31, 72, 6],
    eye: [0, 57, -43],
};

const parts = [];
function box(name, bone, mat, o, s, extra = {}) {
    const p = { name, bone, mat, o, s, ...extra };
    parts.push(p);
    return p;
}
const C = (name, bone, mat, c, s, extra) => box(name, bone, mat, c.map((v, i) => v - s[i] / 2), s, extra);
const T = { mirror: true };

// ---------------------------------------------------------------- plinth
box("base", "root", "stone", [-34, 0, -34], [68, 3, 68]);
box("deck", "root", "iron", [-31, 3, -31], [62, 2, 62], { plate: [12, 12] });
box("corner_f", "root", "iron", [-35, 0, -35], [7, 7, 7], { ...T, plate: [7, 7] });
box("corner_b", "root", "iron", [-35, 0, 28], [7, 7, 7], { ...T, plate: [7, 7] });

// ---------------------------------------------------------------- furnace house (its sides buttressed and vented)
box("house", "gate", "stone", [-22, 5, -28], [44, 39, 42]);
box("house_band", "gate", "iron", [-23, 5, -29], [46, 3, 44], { plate: [12, 3] });
box("buttress", "gate", "iron", [-24, 5, -18], [3, 39, 4], { ...T, plate: [3, 8] });
box("buttress_cap", "gate", "bronze", [-24.5, 38, -18.5], [4, 3, 5], T);
box("house_vent", "gate", "vent", [-23, 18, -10], [1, 10, 7], { ...T, vf: "east" });
// a bronze steam main along each flank, from the tower into the maw's flange, clamped to the wall
box("pipe", "gate", "bronze", [-27.5, 33, -27], [3.5, 3.5, 27.5], T);
for (const [i, z] of [-25, -13, -4].entries()) box(`pipe_ring${i}`, "gate", "iron", [-28, 32.5, z], [4.5, 4.5, 1.5], { ...T, plate: [5, 5] });
for (const [i, z] of [-21, -8].entries()) box(`pipe_clamp${i}`, "gate", "iron", [-24.5, 33.5, z], [2.5, 2.5, 1.5], { ...T, plate: [3, 3] });

// ---------------------------------------------------------------- the maw: a stepped ellipse, bronze flange round an iron lip
const half = (rx, ry, dy) => (Math.abs(dy) >= ry ? 0 : Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2)));
export const RING_ROWS = [];
for (let y0 = 0; y0 < MAW.cy * 2; y0 += MAW.row) {
    const dy = y0 + MAW.row / 2 - MAW.cy;
    const xb = half(...MAW.bronze, dy);
    const xi = Math.min(xb - 2, half(...MAW.iron, dy));
    const xo = Math.min(xi - 2, half(...MAW.open, dy));
    RING_ROWS.push({ y0, xb, xi, xo });
    const hot = dy > 0 ? { down: "heat" } : { up: "heat" };
    const H = Math.min(MAW.row, MAW.cy * 2 - y0);
    const fl = { norim: true, ar: MAW.bronze };
    if (xi <= 0) {
        box(`flange_${y0}`, "gate", "arch", [-xb, y0, MAW.zBronze], [xb * 2, H, MAW.zBack - MAW.zBronze], fl);
        continue;
    }
    box(`flange_${y0}`, "gate", "arch", [-xb, y0, MAW.zBronze], [xb - xi, H, MAW.zBack - MAW.zBronze], { ...T, ...fl });
    const lip = { plate: [9, 6], norim: true, lipEdge: inOpening };
    if (xo <= 0) box(`lip_${y0}`, "gate", "lipring", [-xi, y0, MAW.zIron], [xi * 2, H, MAW.zBack - MAW.zIron], { ...lip, faceMat: hot });
    else box(`lip_${y0}`, "gate", "lipring", [-xi, y0, MAW.zIron], [xi - xo, H, MAW.zBack - MAW.zIron], { ...T, ...lip, faceMat: { ...hot, west: "heat" } });
}
/** Is (x, y) (geometry space, on the maw's front) inside the stepped opening? */
export function inOpening(x, y) {
    const r = RING_ROWS.find((row) => y >= row.y0 && y < row.y0 + MAW.row);
    return !!r && r.xo > 0 && Math.abs(x) < r.xo;
}
// the top of the opening (upper fangs hang from it) and its bottom (lower fangs stand on it) at column x
function openEdge(x, upper) {
    const rows = RING_ROWS.filter((r) => (upper ? r.y0 + MAW.row / 2 > MAW.cy : r.y0 + MAW.row / 2 < MAW.cy));
    const covered = rows.filter((r) => r.xi > 0 && (r.xo <= 0 || Math.abs(x) >= r.xo + 0.5));
    return upper ? Math.min(...covered.map((r) => r.y0)) : Math.max(...covered.map((r) => r.y0 + MAW.row));
}

// ---------------------------------------------------------------- fangs: forged steel, 4 tapering cubes each
// [x, length, root width]; the upper row hangs from the lip, the lower row stands on it; +-x pairs are mirrored
const UPPER = [[0, 8, 3], [-4.5, 10.5, 3], [-9, 8, 3], [-13.5, 13, 4], [-17, 6, 3]];
const LOWER = [[-3.5, 6.5, 3], [-8, 8.5, 3], [-12.5, 11, 4], [-16.5, 5, 3]];
function fang(name, x, len, w, upper) {
    const root = upper ? openEdge(x, true) + 1 : openEdge(x, false) - 1;
    const segs = [[0.34, w, 3], [0.28, Math.max(1, w - 1), 2.5], [0.22, Math.max(1, w - 2), 2], [0.16, 1, 1.5]];
    let at = root;
    segs.forEach(([k, sw, sd], i) => {
        const l = Math.max(1, Math.round(len * k * 2) / 2) + (i === 0 ? 1 : 0);
        const y0 = upper ? at - l : at;
        const zf = -35.6 + (3 - sd) / 2;
        box(`${name}_${i}`, "gate", "steel", [x - sw / 2, y0, zf], [sw, l, sd], { mirror: x !== 0, seg: i / 3, root: i === 0, up: !upper });
        at = upper ? y0 : y0 + l;
    });
}
UPPER.forEach(([x, l, w], i) => fang(`fang_u${i}`, x, l, w, true));
LOWER.forEach(([x, l, w], i) => fang(`fang_d${i}`, x, l, w, false));

// ---------------------------------------------------------------- the portal (emissive planes)
const [pcx, pcy] = PORTAL_C;
box("portal_core", "portal", "core", [pcx - 19, pcy - 14, -28.4], [38, 28, 0], { plane: "z" });
box("portal_swirl_a", "swirl_a", "swirlA", [pcx - 19, pcy - 19, -29.4], [38, 38, 0], { plane: "z", holes: true });
box("portal_swirl_b", "swirl_b", "swirlB", [pcx - 19, pcy - 19, -30.3], [38, 38, 0], { plane: "z", holes: true });
box("portal_flare", "flare", "flare", [pcx - 6, pcy - 6, -31], [12, 12, 0], { plane: "z", holes: true });

// ---------------------------------------------------------------- hearth jaw at the maw's foot, brimming with molten metal
box("hearth", "root", "iron", [-15, 0, -41], [30, 3.5, 6], { plate: [10, 4] });
box("hearth_chin", "root", "iron", [-10, 0, -44], [20, 3, 3], { plate: [10, 3] });
box("hearth_pool", "root", "molten", [-11, 3.5, -40], [22, 0.6, 4.5]);

// ---------------------------------------------------------------- chimney towers, set back and rising through the roof
box("tower_foot", "gate", "stone", [-37.5, 5, -0.5], [13, 3, 13], T);
box("tower_1", "gate", "stone", [-37, 8, 0], [12, 20, 12], T);
box("tower_band1", "gate", "iron", [-38, 27, -1], [14, 3, 14], { ...T, plate: [7, 3] });
box("tower_2", "gate", "stone", [-36, 30, 1], [10, 19, 10], T);
box("tower_band2", "gate", "iron", [-37, 48, 0], [12, 3, 12], { ...T, plate: [6, 3] });
box("tower_3", "gate", "iron", [-35, 51, 2], [8, 17, 8], { ...T, plate: [4, 8] });
box("tower_vent", "gate", "vent", [-34, 55, 1], [6, 9, 1], T);
box("tower_firebox", "gate", "vent", [-34, 10, -1], [6, 8, 1], T);
box("tower_crown", "gate", "flue", [-37, 68, 0], [12, 3, 12], { ...T, flue: [-31, 6], plate: [6, 3] });
for (const [i, [x, z]] of [[-37, 0], [-27, 0], [-37, 10], [-27, 10]].entries()) {
    box(`tower_spike${i}_0`, "gate", "iron", [x, 71, z], [2, 3, 2], { ...T, plate: [2, 3] });
    box(`tower_spike${i}_1`, "gate", "iron", [x + 0.5, 74, z + 0.5], [1, 2.5, 1], { ...T, plate: [1, 3] });
}
box("tower_post0", "gate", "iron", [-34.5, 71, 2.5], [1, 3, 1], T);
box("tower_post1", "gate", "iron", [-28.5, 71, 8.5], [1, 3, 1], T);
box("cap", "cap_l", "bronze", [-35, 74, 2], [8, 1.5, 8], { ...T, twinBone: "cap_r" });
box("cap_knob", "cap_l", "bronze", [-32, 75.5, 5], [2, 1.5, 2], { ...T, twinBone: "cap_r" });

// ---------------------------------------------------------------- hammered bronze roof, stepped, with a deep front eave
box("roof_1", "gate", "bronze", [-36, 44, -41], [72, 3, 60], { shingle: true });
box("roof_2", "gate", "bronze", [-30, 47, -36], [60, 4, 50], { shingle: true });
box("roof_3", "gate", "bronze", [-23, 51, -30], [46, 4, 38], { shingle: true });
box("roof_4", "gate", "bronze", [-15, 55, -24], [30, 3, 26], { shingle: true });
box("roof_ridge", "gate", "bronze", [-8, 58, -18], [16, 3, 14]);
for (const [i, z] of [-15, -11, -7].entries()) {
    box(`crest${i}_0`, "gate", "bronze", [-1.5, 61, z - 1.5], [3, 2, 3]);
    box(`crest${i}_1`, "gate", "horn", [-0.5, 63, z - 0.5], [1, 2.5, 1], { seg: 1 });
}
// upswept back eave corners
box("eave_b0", "gate", "bronze", [-39, 45, 15], [5, 3, 5], T);
box("eave_b1", "gate", "bronze", [-41, 47.5, 17], [3, 3, 3], T);
box("eave_b2", "gate", "horn", [-42, 50, 18], [2, 3, 2], { ...T, seg: 0.9 });

// the iron gable over the maw: a stepped triangle with bronze-capped rake ends
const GABLE = [[47, 22], [50, 19], [53, 16], [56, 13], [59, 10], [62, 7], [65, 4]];
for (const [i, [y, hw]] of GABLE.entries()) {
    box(`gable_${i}`, "gate", "iron", [-hw, y, -39], [hw * 2, 3, 4], { plate: [8, 3] });
    box(`rake_${i}`, "gate", "bronze", [-hw - 1, y, -40], [2.5, 3, 4.5], T);
}

// ---------------------------------------------------------------- horns: the eave's front corners sweep out and hook forward
const HORN = [[-33, 46.5, -38.5, 8], [-37.5, 48, -39.5, 7.5], [-41, 51, -40.5, 7], [-43.5, 55, -41.5, 6.5], [-44.5, 59.5, -43, 6],
    [-44, 63.5, -45, 5.2], [-42.5, 67, -47.5, 4.5], [-40.5, 69, -50, 3.8], [-38.5, 70, -52.5, 3], [-36.5, 70.5, -54.5, 2.2]];
HORN.forEach(([x, y, z, s], i) => C(`horn_${i}`, "gate", "horn", [x, y, z], [s, s, s + 0.5], { ...T, seg: i / (HORN.length - 1) }));
C("horn_band", "gate", "bronze", [-35, 46.5, -39], [2, 8, 8], T);
C("horn_tip", "gate", "bronze", [-35.2, 70.6, -55.8], [1.2, 1.2, 1.4], T);

// ---------------------------------------------------------------- the gear with the seed-crystal eye (turns)
// a stepped voxel disc (its spokes and rim are painted on its face, so they turn with it), square teeth, a bronze hub
const [gx, gy, gz] = [0, 57, -40.5];
const GR = 8;
for (let y0 = gy - GR; y0 < gy + GR; y0 += 2) {
    const hw = Math.round(GR * Math.sqrt(1 - ((y0 + 1 - gy) / GR) ** 2) * 2) / 2;
    box(`gear_row${y0}`, "gear", "gear", [gx - hw, y0, gz - 1], [hw * 2, 2, 2], { gc: [gx, gy], norim: true });
}
for (const [i, [dx, dy]] of [[1, 0], [0, 1], [-1, 0], [0, -1], [0.72, 0.72], [-0.72, 0.72], [-0.72, -0.72], [0.72, -0.72]].entries()) {
    const d = i < 4 ? 9.2 : 8.4;
    C(`gear_tooth${i}`, "gear", "bronze", [gx + dx * d, gy + dy * d, gz], [3, 3, 1.6]);
}
box("gear_hub", "gear", "bronze", [gx - 2.5, gy - 2.5, gz - 2], [5, 5, 1.2]);
box("gear_eye", "gear_eye", "crystal", [gx - 1.5, gy - 1.5, gz - 2.8], [3, 3, 1]);
box("gear_eye_hi", "gear_eye", "crystal", [gx - 0.5, gy - 0.5, gz - 3.3], [1, 1, 0.5]);

// ---------------------------------------------------------------- chains with molten crucibles under the horns (sway)
const CH = { ...T, twinBone: "chain_r" };
const LA = { ...T, twinBone: "lamp_r" };
for (let i = 0; i < 4; i++) {
    const y = 43 - i * 3;
    if (i % 2 === 0) box(`chain${i}`, "chain_l", "chain", [-39.5, y, -41], [1, 3.2, 2], CH);
    else box(`chain${i}`, "chain_l", "chain", [-40, y, -40.5], [2, 3.2, 1], CH);
}
box("crucible_yoke", "chain_l", "iron", [-42, 33.2, -40.5], [6, 0.8, 1], { ...CH, plate: [6, 1] });
box("crucible_strap0", "chain_l", "iron", [-42, 29, -40.5], [0.7, 4.2, 1], { ...CH, plate: [1, 5] });
box("crucible_strap1", "chain_l", "iron", [-36.7, 29, -40.5], [0.7, 4.2, 1], { ...CH, plate: [1, 5] });
box("crucible", "chain_l", "iron", [-41.5, 25, -42.5], [5, 4.5, 5], { ...CH, plate: [5, 3] });
box("crucible_rim", "chain_l", "iron", [-42, 29, -43], [6, 0.8, 6], { ...CH, plate: [6, 1] });
box("crucible_melt", "lamp_l", "molten", [-41, 29.3, -42], [4, 0.7, 4], LA);
box("crucible_drip", "chain_l", "molten", [-37.2, 26.5, -41.8], [0.8, 3, 0.8], CH);

// ---------------------------------------------------------------- props on the front corner pedestals: anvil + ore heap
box("anvil_foot", "gate", "iron", [-34, 7, -33.5], [6, 2, 4], { plate: [6, 2] });
box("anvil_waist", "gate", "iron", [-32.5, 9, -32.5], [3, 2.5, 2], { plate: [3, 3] });
box("anvil_top", "gate", "iron", [-35, 11.5, -33.5], [8, 2, 4], { plate: [8, 2] });
box("anvil_horn", "gate", "iron", [-37.5, 12, -32.5], [2.5, 1.5, 2], { plate: [3, 2] });
box("hammer_head", "gate", "iron", [-31.5, 13.5, -33.2], [2, 2, 3.2], { plate: [3, 2] });
box("hammer_haft", "gate", "horn", [-30.2, 13.8, -32], [5, 1, 1], { seg: 0.6, rot: [0, -20, 0], piv: [-30.2, 14.3, -31.5] });
box("ore_0", "gate", "stone", [28.5, 7, -34.5], [5.5, 3.5, 5]);
box("ore_1", "gate", "stone", [31, 7, -30.5], [4, 2.5, 3.5]);
box("ore_2", "gate", "stone", [29.5, 10.5, -33.5], [3, 2.5, 3]);
box("ore_x0", "gate", "crystal", [29, 10.5, -35], [1.5, 4, 1.5], { rot: [-15, 0, -12], piv: [29.75, 10.5, -34.25] });
box("ore_x1", "gate", "crystal", [33, 9.5, -31], [1.2, 3.2, 1.2], { rot: [10, 0, 18], piv: [33.6, 9.5, -30.4] });
box("ore_x2", "gate", "crystal", [30.5, 13, -32.5], [1, 2.4, 1], { rot: [0, 0, 8], piv: [31, 13, -32] });

/** Every part, mirrored twins included (a twin reuses its original's painted faces, flipped). */
export function allParts() {
    const out = [];
    for (const p of parts) {
        out.push(p);
        if (!p.mirror) continue;
        const o = [-(p.o[0] + p.s[0]), p.o[1], p.o[2]];
        const twin = { ...p, name: `${p.name}_r`, bone: p.twinBone ?? p.bone, o, mirrored: p, mirror: false };
        if (p.rot) {
            twin.rot = [p.rot[0], -p.rot[1], -p.rot[2]];
            twin.piv = [-p.piv[0], p.piv[1], p.piv[2]];
        }
        out.push(twin);
    }
    return out;
}
