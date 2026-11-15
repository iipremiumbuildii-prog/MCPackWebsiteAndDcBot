// tools/bosses_new/wraith_parts_minions.mjs - the cube lists of the Hollow Wraith's minion, the Hollow Shade
// (sg:hollow_shade, about 1.2 blocks), and of her spectral bolt (sg:wraith_bolt). Same conventions as
// wraith_parts.mjs (model pixels, front -Z, entity right -X); they share the Wraith's atlas.

// ================================================================== the Hollow Shade
export const SHADE_BONES = [
    { name: "root", pivot: [0, 0, 0] },
    { name: "body", parent: "root", pivot: [0, 8, 0], rotation: [14, 0, 0], locators: { shade_loc: [0, 4, 0] } },
    { name: "tail", parent: "body", pivot: [0, 5, 0] },
    { name: "head", parent: "body", pivot: [0, 9, 0] },
    { name: "ring", parent: "body", pivot: [0, 13, 3.4] },
    { name: "wing_r", parent: "body", pivot: [-1.5, 9, 2.2], rotation: [0, -30, -10] },
    { name: "wing_l", parent: "body", pivot: [1.5, 9, 2.2], rotation: [0, 30, 10] },
    { name: "arm_r", parent: "body", pivot: [-3.5, 8.5, 0], rotation: [-48, 0, 18] },
    { name: "arm_l", parent: "body", pivot: [3.5, 8.5, 0], rotation: [-48, 0, -18] },
];
const S = [];
S.push({ bone: "head", name: "s_hood", o: [-3, 9, -3], s: [6, 4.5, 6], mat: "hood", look: "small" });
S.push({ bone: "head", name: "s_hood_up", o: [-2, 13.5, -2.5], s: [4, 1.5, 5], mat: "cloth", look: "peak" });
S.push({ bone: "head", name: "s_brim", o: [-3.2, 13, -4.3], s: [6.4, 1.3, 1.5], mat: "rim", look: "brim" });
S.push({ bone: "head", name: "s_rim_r", o: [-3.3, 9, -4], s: [0.8, 4, 1.2], mat: "rim", share: "s_rim" });
S.push({ bone: "head", name: "s_rim_l", o: [2.5, 9, -4], s: [0.8, 4, 1.2], mat: "rim", share: "s_rim" });
S.push({ bone: "head", name: "s_mask", o: [-2.5, 9, -3.4], s: [5, 4, 0.5], mat: "mask", look: "small" });
S.push({ bone: "head", name: "s_tip", o: [-1, 14.5, -0.5], s: [2, 1.5, 4.5], mat: "cloth", look: "peak", rot: [-38, 0, 0], piv: [0, 14.5, 1] });
S.push({ bone: "body", name: "s_robe", o: [-2.5, 4, -2], s: [5, 5, 4], mat: "cloth", look: "cuff" });
S.push({ bone: "body", name: "s_mantle", o: [-3.5, 8, -2.5], s: [7, 1.5, 5], mat: "cloth", look: "mantle" });
S.push({ bone: "body", name: "s_heart", o: [-0.5, 6, -2.4], s: [1, 1.5, 0.5], mat: "core" });
S.push({ bone: "body", name: "s_heart_glow", plane: "x", c: [0, 6.75, -2.45], w: 5, h: 5, sprite: "coreglow", share: "s_coreglow" });
S.push({ bone: "tail", name: "s_hem_f", plane: "x", c: [0, 2, -2.05], w: 5, h: 6, sprite: "tatter", share: "s_hem" });
S.push({ bone: "tail", name: "s_hem_b", plane: "x", c: [0, 2, 2.05], w: 5, h: 6, sprite: "tatter", share: "s_hem" });
S.push({ bone: "tail", name: "s_hem_r", plane: "z", c: [-2.55, 2, 0], w: 4, h: 6, sprite: "tatter", share: "s_hem_s" });
S.push({ bone: "tail", name: "s_hem_l", plane: "z", c: [2.55, 2, 0], w: 4, h: 6, sprite: "tatter", share: "s_hem_s" });
S.push({ bone: "tail", name: "s_tail_x", plane: "x", c: [0, 0, 0], w: 8, h: 11, sprite: "mist", share: "s_tail" });
S.push({ bone: "tail", name: "s_tail_z", plane: "z", c: [0, 0, 0], w: 8, h: 11, sprite: "mist", share: "s_tail" });
// a small eclipse ring behind the hood: the mark of their queen
S.push({ bone: "ring", name: "s_ring", plane: "x", c: [0, 13, 3.4], w: 12, h: 12, sprite: "eclipse", share: "s_eclipse" });
S.push({ bone: "head", name: "s_shard", o: [-0.6, 17, -0.6], s: [1.2, 2.5, 1.2], mat: "crystal", share: "shard3", rot: [0, 45, 0], piv: [0, 17, 0] });
S.push({ bone: "head", name: "s_shard_tip", o: [-0.35, 19.5, -0.35], s: [0.7, 1.2, 0.7], mat: "crystal", look: "tip", share: "shard_tip", rot: [0, 45, 0], piv: [0, 17, 0] });
for (const side of ["r", "l"]) {
    const s = side === "r" ? -1 : 1;
    S.push({ bone: `arm_${side}`, name: `s_arm_${side}`, o: [s * 4 - 0.6, 2, -0.6], s: [1.2, 6.5, 1.2], mat: "spectral", look: "arm", share: "s_arm" });
    for (const [j, dx] of [-0.45, 0, 0.45].entries()) {
        S.push({ bone: `arm_${side}`, name: `s_claw${j}_${side}`, o: [s * 4 + dx - 0.2, -1.6, -0.5], s: [0.4, 3.8, 0.4], mat: "claw", share: "s_claw", rot: [-38, 0, dx * 30], piv: [s * 4 + dx, 2.2, -0.3] });
    }
    S.push({ bone: "body", name: `s_spike_${side}`, o: [s * 3.6 - 0.5, 9, 0], s: [1, 3.5, 1], mat: "crystal", share: "s_spike", rot: [-30, 0, s * -40], piv: [s * 3.6, 9, 0.5] });
    // a small ragged wing per side
    S.push({ bone: `wing_${side}`, name: `s_wing_${side}`, plane: "x", c: [s * 6, 7, 2.2], w: 9, h: 12, sprite: "wing", share: `s_wing_${side}`, flip: s === -1 });
}
export const SHADE_PARTS = S;

// ================================================================== the spectral bolt (centred 3 px up)
export const BOLT_BONES = [
    { name: "bolt", pivot: [0, 3, 0], locators: { bolt_loc: [0, 3, 0] } },
    { name: "ring", parent: "bolt", pivot: [0, 3, 0] },
];
export const BOLT_PARTS = [
    { bone: "bolt", name: "b_core", o: [-1.5, 1.5, -1.5], s: [3, 3, 3], mat: "core", look: "bolt" },
    { bone: "bolt", name: "b_flare_x", plane: "x", c: [0, 3, 0], w: 9, h: 9, sprite: "flare", share: "b_flare" },
    { bone: "bolt", name: "b_flare_z", plane: "z", c: [0, 3, 0], w: 9, h: 9, sprite: "flare", share: "b_flare" },
    { bone: "bolt", name: "b_flare_y", plane: "y", c: [0, 3, 0], w: 9, h: 9, sprite: "flare", share: "b_flare" },
    { bone: "ring", name: "b_ring", plane: "x", c: [0, 3, 0], w: 12, h: 12, sprite: "eclipse", share: "b_ring" },
];
