// tools/bosses_new/wraith_parts.mjs - the cube lists of the Hollow Wraith (sg:boss_wraith), its Hollow Shade
// minion (sg:hollow_shade) and its spectral bolt (sg:wraith_bolt). Units are model pixels, +Y up from the feet,
// the front is -Z (north) and the entity's RIGHT side is -X (the vanilla humanoid convention).
//
// The Wraith (about 46 px = 2.9 blocks to the top of the hood): a violet-black gown that flares into ragged
// hems and trails off into glowing mist, a rune tabard down the front; a torn bodice showing the hollow chest
// and a cyan soul-heart; a shoulder mantle with a fan of collar blades behind the head (the queen's standing
// collar); a deep cowl over a pale cracked mask with cyan eyes and a glowing tear; a crown of hovering
// obsidian crystals on a spinning halo; long bell sleeves with pale spectral forearms and hooked black claws;
// a long tattered cape with the sigil of the Hollow; three soul wisps circling her.
import { rotateAbout } from "./wraith_lib.mjs";

// ================================================================== the Wraith
export const BOSS_BONES = [
    { name: "root", pivot: [0, 0, 0] },
    { name: "body", parent: "root", pivot: [0, 14, 0], locators: { mist_loc: [0, 3, 0], heart_loc: [0, 28.5, -5] } },
    { name: "mist", parent: "body", pivot: [0, 6, 0] },
    { name: "skirt", parent: "body", pivot: [0, 17, 0] },
    { name: "hem_f", parent: "skirt", pivot: [0, 9.5, -6.5], rotation: [-12, 0, 0] },
    { name: "hem_b", parent: "skirt", pivot: [0, 9.5, 9.5], rotation: [12, 0, 0] },
    { name: "hem_r", parent: "skirt", pivot: [-8, 9.5, 0], rotation: [0, 0, 12] },
    { name: "hem_l", parent: "skirt", pivot: [8, 9.5, 0], rotation: [0, 0, -12] },
    { name: "tabard", parent: "skirt", pivot: [0, 23.5, -4.7], rotation: [-9, 0, 0] },
    { name: "torso", parent: "body", pivot: [0, 25, 0] },
    { name: "collar", parent: "torso", pivot: [0, 34, 4.9] },
    { name: "cape", parent: "torso", pivot: [0, 33.5, 5.2], rotation: [16, 0, 0] },
    { name: "head", parent: "torso", pivot: [0, 34.5, -0.5] },
    { name: "crown", parent: "head", pivot: [0, 48, 0], locators: { crown_loc: [0, 51, 0] } },
    { name: "arm_r", parent: "torso", pivot: [-8, 32, 0], rotation: [-16, 0, 15] },
    { name: "forearm_r", parent: "arm_r", pivot: [-8.5, 22, 0], rotation: [-32, 0, -8] },
    { name: "hand_r", parent: "forearm_r", pivot: [-8.5, 10.5, 0], rotation: [-14, 0, 0], locators: { hand_r_loc: [-8.5, 6, -1] } },
    { name: "arm_l", parent: "torso", pivot: [8, 32, 0], rotation: [-16, 0, -15] },
    { name: "forearm_l", parent: "arm_l", pivot: [8.5, 22, 0], rotation: [-32, 0, 8] },
    { name: "hand_l", parent: "forearm_l", pivot: [8.5, 10.5, 0], rotation: [-14, 0, 0], locators: { hand_l_loc: [8.5, 6, -1] } },
    { name: "souls", parent: "body", pivot: [0, 22, 0] },
];

const B = [];
function add(p) {
    B.push(p);
}

// ---- mist: three crossed glowing wisps under the gown (they spin in the idle animation)
for (const [i, ang] of [0, 60, 120].entries()) {
    add({ bone: "mist", name: `mist${i}`, plane: "x", c: [0, 5.5, 0], w: 15, h: 11, sprite: "mist", share: `mist${i}`, rot: [0, ang, 0], piv: [0, 5.5, 0] });
}

// ---- gown: three stepped tiers flaring out, the rune belt, the tabard
// five tiers, each a little narrower, so the gown reads as one A-line and not a stack of boxes; each reaches
// `train` further back than its front, so from the side she is a full bell with a trailing train, not a panel
for (const [i, [y0, y1, w, d, train]] of [[9, 13, 16, 13, 3], [13, 16, 14.5, 12, 2.5], [16, 19, 13, 11, 2], [19, 21.5, 11.5, 10, 1.5], [21.5, 23.5, 10, 9, 1]].entries()) {
    add({ bone: "skirt", name: `skirt${i}`, o: [-w / 2, y0, -d / 2], s: [w, y1 - y0, d + train], mat: "cloth", look: i === 0 ? "hem" : "tier" });
}
add({ bone: "skirt", name: "belt", o: [-5.5, 23, -5], s: [11, 2, 11], mat: "belt" });
add({ bone: "tabard", name: "tabard", plane: "x", c: [0, 13, -4.75], w: 6, h: 21, sprite: "tabard" });
// ragged hems (planes a hair outside the skirt faces; their bones flare them outward)
add({ bone: "hem_f", name: "hem_f", plane: "x", c: [0, 5, -6.55], w: 16, h: 10, sprite: "tatter" });
add({ bone: "hem_b", name: "hem_b", plane: "x", c: [0, 4.5, 9.55], w: 16, h: 11, sprite: "tatter" });
add({ bone: "hem_r", name: "hem_r", plane: "z", c: [-8.05, 5, 1.5], w: 16, h: 10, sprite: "tatter" });
add({ bone: "hem_l", name: "hem_l", plane: "z", c: [8.05, 5, 1.5], w: 16, h: 10, sprite: "tatter" });
// corner tatters close the gaps between the four hems
for (const [i, [x, z]] of [[-7.4, -5.9], [7.4, -5.9], [-7.4, 8.9], [7.4, 8.9]].entries()) {
    const ang = x * z < 0 ? 45 : -45;
    add({ bone: "skirt", name: `hem_c${i}`, plane: "x", c: [x, 5.5, z], w: 5, h: 9, sprite: "tatter", share: `hem_c${i % 2}`, rot: [z < 0 ? -10 : 10, ang, 0], piv: [x, 10, z] });
}

// ---- torso: the torn bodice with the hollow chest and the soul-heart
add({ bone: "torso", name: "chest", o: [-5, 25, -3.5], s: [10, 7, 7], mat: "cloth", look: "rift" });
add({ bone: "torso", name: "heart", o: [-1, 27, -4.3], s: [2, 3, 1.2], mat: "core" });
add({ bone: "torso", name: "heart_glow", plane: "x", c: [0, 28.5, -4.45], w: 6, h: 7, sprite: "coreglow" });
add({ bone: "torso", name: "mantle_low", o: [-8.5, 31, -5], s: [17, 2.5, 10], mat: "cloth", look: "mantle" });
add({ bone: "torso", name: "mantle_top", o: [-7, 33.5, -4.5], s: [14, 1.5, 9], mat: "cloth", look: "mantle_top" });
add({ bone: "torso", name: "brooch", o: [-1, 32, -5.4], s: [2, 2, 0.6], mat: "gem" });
// capelet tatters hanging off the mantle (the front middle stays open for the chest)
add({ bone: "torso", name: "capelet_fr", plane: "x", c: [-6, 27.5, -5.05], w: 5, h: 7, sprite: "tatter", share: "capelet_f" });
add({ bone: "torso", name: "capelet_fl", plane: "x", c: [6, 27.5, -5.05], w: 5, h: 7, sprite: "tatter", share: "capelet_f" });
add({ bone: "torso", name: "capelet_r", plane: "z", c: [-8.55, 27.5, 0], w: 10, h: 7, sprite: "tatter", share: "capelet_s" });
add({ bone: "torso", name: "capelet_l", plane: "z", c: [8.55, 27.5, 0], w: 10, h: 7, sprite: "tatter", share: "capelet_s" });

// ---- collar: five blades fanning out behind the hood (the queen's standing collar)
for (const [i, [ang, h]] of [[-72, 12], [-40, 15], [0, 13], [40, 15], [72, 12]].entries()) {
    add({ bone: "collar", name: `blade${i}`, plane: "x", c: [0, 34 + h / 2, 5], w: 4, h, sprite: "blade", share: `blade_h${h}`, rot: [-30, 0, ang], piv: [0, 34, 5] });
}
// obsidian shards growing out of the mantle, like the crown's (two per shoulder, leaning outward)
for (const side of [-1, 1]) {
    for (const [j, [x, z, h, lean]] of [[6.5, -1.5, 4, 38], [5, 1.8, 3, 24]].entries()) {
        const base = [side * x, 33.5, z];
        const rot = [-12, 0, side * -lean];
        add({ bone: "torso", name: `shard${j}_${side}`, o: [base[0] - 0.6, 33.5, z - 0.6], s: [1.2, h, 1.2], mat: "crystal", share: `shard${h}`, rot, piv: base });
        add({ bone: "torso", name: `shard_tip${j}_${side}`, o: [base[0] - 0.35, 33.5 + h, z - 0.35], s: [0.7, 1.2, 0.7], mat: "crystal", look: "tip", share: "shard_tip", rot, piv: base });
    }
}

// ---- cape: a long tattered cape from the mantle to the mist
add({ bone: "cape", name: "cape", plane: "x", c: [0, 18, 5.3], w: 15, h: 31, sprite: "cape" });
add({ bone: "cape", name: "cape_top", o: [-7, 32, 4.9], s: [14, 1.5, 0.8], mat: "cloth", look: "mantle" });

// ---- head: a deep cowl (two tiers and a folded-back peak), thick rims, an overhanging brim, the cracked mask
add({ bone: "head", name: "hood", o: [-4.5, 34.5, -4.5], s: [9, 6.5, 9], mat: "hood" });
add({ bone: "head", name: "hood_up", o: [-4, 41, -4.2], s: [8, 3.5, 8.5], mat: "cloth", look: "peak" });
add({ bone: "head", name: "hood_peak", o: [-2.5, 44.5, -2.5], s: [5, 2, 6], mat: "cloth", look: "peak" });
add({ bone: "head", name: "hood_tip", o: [-1.5, 46, 0], s: [3, 2.5, 3.5], mat: "cloth", look: "peak", rot: [-32, 0, 0], piv: [0, 46, 1.5] });
add({ bone: "head", name: "brim", o: [-5.2, 41.5, -7.3], s: [10.4, 2.5, 3.1], mat: "rim", look: "brim" });
add({ bone: "head", name: "rim_r", o: [-5.2, 34, -6.8], s: [1.7, 7.5, 2.6], mat: "rim" });
add({ bone: "head", name: "rim_l", o: [3.5, 34, -6.8], s: [1.7, 7.5, 2.6], mat: "rim", share: "rim_r" });
add({ bone: "head", name: "mask", o: [-3.5, 35, -5.6], s: [7, 7, 0.8], mat: "mask" });
add({ bone: "head", name: "chin", o: [-2, 34, -5.5], s: [4, 1, 0.7], mat: "mask", look: "chin" });

// ---- crown: six obsidian crystals leaning out of a glowing halo; the crown bone spins
add({ bone: "crown", name: "halo", plane: "y", c: [0, 48.1, 0], w: 13, h: 13, sprite: "halo" });
for (let i = 0; i < 6; i++) {
    const alpha = i * 60;
    const r = 5.2;
    const tall = i % 2 === 0;
    const h = tall ? 5.5 : 3.5;
    const base = [Math.round(r * Math.sin((alpha * Math.PI) / 180) * 100) / 100, 48.5, Math.round(-r * Math.cos((alpha * Math.PI) / 180) * 100) / 100];
    const rot = [tall ? 14 : 24, -alpha, 0];
    add({ bone: "crown", name: `crystal${i}`, o: [base[0] - 0.8, base[1], base[2] - 0.8], s: [1.6, h, 1.6], mat: "crystal", share: tall ? "crystal_t" : "crystal_s", rot, piv: base });
    add({ bone: "crown", name: `crystal_tip${i}`, o: [base[0] - 0.45, base[1] + h, base[2] - 0.45], s: [0.9, 1.5, 0.9], mat: "crystal", look: "tip", share: "crystal_tip", rot, piv: base });
}

// ---- arms: shoulder, bell sleeve with tatters, long spectral forearm with a rune band, hand and claws
function arm(side) {
    const s = side === "r" ? -1 : 1; // entity right is -X
    const mirror = function (x0, w) {
        return s === -1 ? x0 : -x0 - w;
    };
    const arm = `arm_${side}`;
    const fore = `forearm_${side}`;
    const hand = `hand_${side}`;
    add({ bone: arm, name: `shoulder_${side}`, o: [mirror(-10.5, 5), 28, -2.5], s: [5, 5, 5], mat: "cloth", share: "shoulder" });
    add({ bone: arm, name: `sleeve_${side}`, o: [mirror(-11, 6), 21, -3], s: [6, 7, 6], mat: "cloth", look: "cuff", share: "sleeve" });
    add({ bone: arm, name: `sleeve_tf_${side}`, plane: "x", c: [s * 8, 17.5, -3.05], w: 6, h: 7, sprite: "tatter", share: "sleeve_t" });
    add({ bone: arm, name: `sleeve_tb_${side}`, plane: "x", c: [s * 8, 16.5, 3.05], w: 6, h: 9, sprite: "tatter", share: "sleeve_tb" });
    add({ bone: arm, name: `sleeve_to_${side}`, plane: "z", c: [s * 11.05, 17.5, 0], w: 6, h: 7, sprite: "tatter", share: "sleeve_t" });
    add({ bone: fore, name: `forearm_${side}`, o: [mirror(-9.5, 2), 10.5, -1], s: [2, 12, 2], mat: "spectral", look: "arm", share: "forearm" });
    add({ bone: fore, name: `band_${side}`, o: [mirror(-10, 3), 12, -1.5], s: [3, 1.5, 3], mat: "band", share: "band" });
    add({ bone: hand, name: `palm_${side}`, o: [mirror(-10.2, 3.4), 7.5, -1.7], s: [3.4, 3, 3.4], mat: "spectral", share: "palm" });
    // three hooked fingers along the front of the palm and a thumb on the inside
    const fingers = [
        { x: -9.8, z: -1.2, spread: 12, len: 3.4 },
        { x: -8.5, z: -1.4, spread: 0, len: 4 },
        { x: -7.2, z: -1.2, spread: -12, len: 3.4 },
        { x: -7.1, z: 1.0, spread: -30, len: 2.6 },
    ];
    for (const [i, f] of fingers.entries()) {
        const bx = s === -1 ? f.x : -f.x;
        const spread = s === -1 ? f.spread : -f.spread;
        const top = [bx, 7.7, f.z];
        const rot1 = [-24, 0, spread];
        add({ bone: hand, name: `finger${i}_${side}`, o: [bx - 0.35, 7.7 - f.len, f.z - 0.35], s: [0.7, f.len, 0.7], mat: "spectral", look: "finger", share: `finger${f.len}`, rot: rot1, piv: top });
        const tip = rotateAbout(top, rot1, [bx, 7.7 - f.len + 0.2, f.z]);
        const clawLen = Math.round(f.len * 1.25 * 10) / 10;
        add({ bone: hand, name: `claw${i}_${side}`, o: [tip[0] - 0.3, tip[1] - clawLen, tip[2] - 0.3], s: [0.6, clawLen, 0.6], mat: "claw", share: `claw${clawLen}`, rot: [-66, 0, spread], piv: tip });
    }
}
arm("r");
arm("l");

// ---- three soul wisps circling her (two crossed planes each)
for (const [i, [ang, y]] of [[30, 19], [150, 28], [270, 23]].entries()) {
    const r = 12.5;
    const cx = Math.round(Math.sin((ang * Math.PI) / 180) * r * 100) / 100;
    const cz = Math.round(-Math.cos((ang * Math.PI) / 180) * r * 100) / 100;
    add({ bone: "souls", name: `soul${i}_x`, plane: "x", c: [cx, y, cz], w: 3, h: 5, sprite: "soul" });
    add({ bone: "souls", name: `soul${i}_z`, plane: "z", c: [cx, y, cz], w: 3, h: 5, sprite: "soul" });
}

export const BOSS_PARTS = B;

// ================================================================== the Hollow Shade (about 1 block)
export const SHADE_BONES = [
    { name: "root", pivot: [0, 0, 0] },
    { name: "body", parent: "root", pivot: [0, 8, 0], rotation: [14, 0, 0] },
    { name: "tail", parent: "body", pivot: [0, 5, 0] },
    { name: "head", parent: "body", pivot: [0, 9, 0] },
    { name: "arm_r", parent: "body", pivot: [-3.5, 8.5, 0], rotation: [-48, 0, 18] },
    { name: "arm_l", parent: "body", pivot: [3.5, 8.5, 0], rotation: [-48, 0, -18] },
];
const S = [];
S.push({ bone: "head", name: "s_hood", o: [-3, 9, -3], s: [6, 4.5, 6], mat: "hood", look: "small" });
S.push({ bone: "head", name: "s_hood_up", o: [-2, 13.5, -2.5], s: [4, 1.5, 5], mat: "cloth", look: "peak" });
S.push({ bone: "head", name: "s_brim", o: [-3.2, 13, -4.1], s: [6.4, 1.3, 1.3], mat: "rim", look: "brim" });
S.push({ bone: "head", name: "s_rim_r", o: [-3.3, 9, -3.8], s: [0.8, 4, 1], mat: "rim", share: "s_rim" });
S.push({ bone: "head", name: "s_rim_l", o: [2.5, 9, -3.8], s: [0.8, 4, 1], mat: "rim", share: "s_rim" });
S.push({ bone: "head", name: "s_mask", o: [-2.5, 9, -3.45], s: [5, 4, 0.6], mat: "mask", look: "small" });
S.push({ bone: "head", name: "s_tip", o: [-1, 14.5, -0.5], s: [2, 1.5, 4.5], mat: "cloth", look: "peak", rot: [-38, 0, 0], piv: [0, 14.5, 1] });
S.push({ bone: "body", name: "s_robe", o: [-2.5, 4, -2], s: [5, 5, 4], mat: "cloth", look: "cuff" });
S.push({ bone: "body", name: "s_mantle", o: [-3.5, 8, -2.5], s: [7, 1.5, 5], mat: "cloth", look: "mantle" });
S.push({ bone: "body", name: "s_heart", o: [-0.5, 6, -2.4], s: [1, 1.5, 0.5], mat: "core" });
S.push({ bone: "tail", name: "s_hem_f", plane: "x", c: [0, 2, -2.05], w: 5, h: 5, sprite: "tatter", share: "s_hem" });
S.push({ bone: "tail", name: "s_hem_b", plane: "x", c: [0, 2, 2.05], w: 5, h: 5, sprite: "tatter", share: "s_hem" });
S.push({ bone: "tail", name: "s_hem_r", plane: "z", c: [-2.55, 2, 0], w: 4, h: 5, sprite: "tatter", share: "s_hem_s" });
S.push({ bone: "tail", name: "s_hem_l", plane: "z", c: [2.55, 2, 0], w: 4, h: 5, sprite: "tatter", share: "s_hem_s" });
S.push({ bone: "tail", name: "s_tail_x", plane: "x", c: [0, 1, 0], w: 7, h: 9, sprite: "mist", share: "s_tail" });
S.push({ bone: "tail", name: "s_tail_z", plane: "z", c: [0, 1, 0], w: 7, h: 9, sprite: "mist", share: "s_tail" });
// a single obsidian shard hovering over the hood, a sliver of their queen's crown
S.push({ bone: "head", name: "s_shard", o: [-0.6, 17, -0.6], s: [1.2, 2.5, 1.2], mat: "crystal", share: "shard3", rot: [0, 45, 0], piv: [0, 17, 0] });
S.push({ bone: "head", name: "s_shard_tip", o: [-0.35, 19.5, -0.35], s: [0.7, 1.2, 0.7], mat: "crystal", look: "tip", share: "shard_tip", rot: [0, 45, 0], piv: [0, 17, 0] });
for (const side of ["r", "l"]) {
    const s = side === "r" ? -1 : 1;
    S.push({ bone: `arm_${side}`, name: `s_arm_${side}`, o: [s * 4 - 0.6, 2, -0.6], s: [1.2, 6.5, 1.2], mat: "spectral", look: "arm", share: "s_arm" });
    for (const [j, dx] of [-0.45, 0, 0.45].entries()) {
        S.push({ bone: `arm_${side}`, name: `s_claw${j}_${side}`, o: [s * 4 + dx - 0.2, -1.6, -0.5], s: [0.4, 3.8, 0.4], mat: "claw", share: "s_claw", rot: [-38, 0, dx * 30], piv: [s * 4 + dx, 2.2, -0.3] });
    }
    // an obsidian spike on each shoulder, leaning out and back
    S.push({ bone: "body", name: `s_spike_${side}`, o: [s * 3.6 - 0.5, 9, 0], s: [1, 3.5, 1], mat: "crystal", share: "s_spike", rot: [-30, 0, s * -40], piv: [s * 3.6, 9, 0.5] });
}
export const SHADE_PARTS = S;

// ================================================================== the spectral bolt (centred 3 px up)
export const BOLT_BONES = [{ name: "bolt", pivot: [0, 3, 0] }];
export const BOLT_PARTS = [
    { bone: "bolt", name: "b_core", o: [-1.5, 1.5, -1.5], s: [3, 3, 3], mat: "core", look: "bolt" },
    { bone: "bolt", name: "b_flare_x", plane: "x", c: [0, 3, 0], w: 8, h: 8, sprite: "flare", share: "b_flare" },
    { bone: "bolt", name: "b_flare_z", plane: "z", c: [0, 3, 0], w: 8, h: 8, sprite: "flare", share: "b_flare" },
    { bone: "bolt", name: "b_flare_y", plane: "y", c: [0, 3, 0], w: 8, h: 8, sprite: "flare", share: "b_flare" },
];
