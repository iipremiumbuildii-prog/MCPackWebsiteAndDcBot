// tools/bosses_new/wraith_parts.mjs - the cube lists of the Hollow Wraith (sg:boss_wraith). Units are model
// pixels, +Y up from the mist tip, the front is -Z (north) and the entity's RIGHT side is -X (vanilla humanoid).
// The minion and the bolt live in wraith_parts_minions.mjs (re-exported here).
//
// The Wraith (about 50 px to the hood's point; the client entity scales her up): a violet-black gown flaring wide
// toward ragged, violet-glowing hems and a trail of mist, its pleats running top to bottom; a rune tabard; a torn
// bodice over a hollow chest and a blazing cyan soul-heart; a dark mantle; two great tattered shadow wings on pale
// spectral bones; a standing collar framing a deep cowl that rises to a point leaning forward; a pale two-tone
// bone mask sunk in the cowl's shadow with two slanted cyan slits; the Hollow Eclipse - one solid obsidian ring
// with a violet corona inside and evenly spaced spikes - framing her head from behind; long bell sleeves, pale
// spectral forearms and black talons with cyan points; a tattered cape; three circling souls.
// Colour rule: cyan is only the eyes, the heart (and the talon points); everything else that glows is violet.
import { rotateAbout } from "./wraith_lib.mjs";
export { SHADE_BONES, SHADE_PARTS, BOLT_BONES, BOLT_PARTS } from "./wraith_parts_minions.mjs";

export const BOSS_BONES = [
    // ground_loc: her own position, where the summon's flame ring and runes start (not the bobbing body)
    { name: "root", pivot: [0, 0, 0], locators: { ground_loc: [0, 0.5, 0] } },
    { name: "body", parent: "root", pivot: [0, 14, 0], locators: { mist_loc: [0, 4, 0], heart_loc: [0, 28.5, -5], aura_loc: [0, 20, 0] } },
    { name: "mist", parent: "body", pivot: [0, 6, 0] },
    { name: "skirt", parent: "body", pivot: [0, 17, 0] },
    { name: "hem_f", parent: "skirt", pivot: [0, 8.5, -8], rotation: [-12, 0, 0] },
    { name: "hem_b", parent: "skirt", pivot: [0, 8.5, 11], rotation: [12, 0, 0] },
    { name: "hem_r", parent: "skirt", pivot: [-10.5, 8.5, 0], rotation: [0, 0, 12] },
    { name: "hem_l", parent: "skirt", pivot: [10.5, 8.5, 0], rotation: [0, 0, -12] },
    { name: "tabard", parent: "skirt", pivot: [0, 23.5, -4.7], rotation: [-9, 0, 0] },
    { name: "torso", parent: "body", pivot: [0, 25, 0] },
    { name: "collar", parent: "torso", pivot: [0, 34, 2] },
    { name: "eclipse", parent: "torso", pivot: [0, 43, 11], locators: { eclipse_loc: [0, 43, 11] } },
    { name: "wing_r", parent: "torso", pivot: [-2.5, 33, 6], rotation: [-10, 26, 18] },
    { name: "wing_r2", parent: "wing_r", pivot: [-2.5, 33, 6] },
    { name: "wing_l", parent: "torso", pivot: [2.5, 33, 6], rotation: [-10, -26, -18] },
    { name: "wing_l2", parent: "wing_l", pivot: [2.5, 33, 6] },
    { name: "cape", parent: "torso", pivot: [0, 33.5, 5.2], rotation: [14, 0, 0] },
    { name: "head", parent: "torso", pivot: [0, 34.5, -0.5] },
    { name: "crown", parent: "head", pivot: [0, 49, 0], locators: { crown_loc: [0, 52, 0] } },
    { name: "arm_r", parent: "torso", pivot: [-8, 32, 0], rotation: [-16, 0, 15] },
    { name: "forearm_r", parent: "arm_r", pivot: [-8.5, 21, 0], rotation: [-32, 0, -8] },
    { name: "hand_r", parent: "forearm_r", pivot: [-8.5, 9.5, 0], rotation: [-14, 0, 0], locators: { hand_r_loc: [-8.5, 5, -1] } },
    { name: "arm_l", parent: "torso", pivot: [8, 32, 0], rotation: [-16, 0, -15] },
    { name: "forearm_l", parent: "arm_l", pivot: [8.5, 21, 0], rotation: [-32, 0, 8] },
    { name: "hand_l", parent: "forearm_l", pivot: [8.5, 9.5, 0], rotation: [-14, 0, 0], locators: { hand_l_loc: [8.5, 5, -1] } },
    { name: "souls", parent: "body", pivot: [0, 22, 0] },
];

const B = [];
function add(p) {
    B.push(p);
}
const r2 = function (v) {
    return Math.round(v * 100) / 100;
};

// ---- mist: three crossed glowing wisps under the gown (they spin in the idle animation)
for (const [i, ang] of [0, 60, 120].entries()) {
    add({ bone: "mist", name: `mist${i}`, plane: "x", c: [0, 6, 0], w: 17, h: 12, sprite: "mist", share: `mist${i}`, rot: [0, ang, 0], piv: [0, 6, 0] });
}

// ---- gown: five tiers flaring wide toward the hem (an A-line bell, not a column), each reaching `train` further
// back than the front; the painter runs vertical pleats on across the tiers and edges the outline in violet light
for (const [i, [y0, y1, w, d, train]] of [[7, 12, 21, 16, 3], [12, 15.5, 17, 13.5, 2.5], [15.5, 18.5, 14, 11.5, 2], [18.5, 21.5, 11.5, 10, 1.5], [21.5, 23.5, 10, 9, 1]].entries()) {
    add({ bone: "skirt", name: `skirt${i}`, o: [-w / 2, y0, -d / 2], s: [w, y1 - y0, d + train], mat: "cloth", look: i === 0 ? "hem" : "tier" });
}
add({ bone: "skirt", name: "belt", o: [-5.5, 23, -5], s: [11, 2, 11], mat: "belt" });
add({ bone: "tabard", name: "tabard", plane: "x", c: [0, 12.5, -4.75], w: 6, h: 22, sprite: "tabard" });
// ragged hems (planes a hair outside the widest tier's faces; their bones flare them outward)
add({ bone: "hem_f", name: "hem_f", plane: "x", c: [0, 4.5, -8.05], w: 21, h: 9, sprite: "tatter" });
add({ bone: "hem_b", name: "hem_b", plane: "x", c: [0, 4, 11.05], w: 21, h: 10, sprite: "tatter" });
add({ bone: "hem_r", name: "hem_r", plane: "z", c: [-10.55, 4.5, 1.5], w: 19, h: 9, sprite: "tatter" });
add({ bone: "hem_l", name: "hem_l", plane: "z", c: [10.55, 4.5, 1.5], w: 19, h: 9, sprite: "tatter" });
for (const [i, [x, z]] of [[-9.9, -7.4], [9.9, -7.4], [-9.9, 10.4], [9.9, 10.4]].entries()) {
    const ang = x * z < 0 ? 45 : -45;
    add({ bone: "skirt", name: `hem_c${i}`, plane: "x", c: [x, 4.5, z], w: 5, h: 9, sprite: "tatter", share: `hem_c${i % 2}`, rot: [z < 0 ? -10 : 10, ang, 0], piv: [x, 9, z] });
}

// ---- torso: the torn bodice with the hollow chest and the soul-heart, the mantle, capelet tatters
add({ bone: "torso", name: "chest", o: [-5, 25, -3.5], s: [10, 7, 7], mat: "cloth", look: "rift" });
add({ bone: "torso", name: "heart", o: [-1.5, 27, -4.4], s: [3, 3, 1.4], mat: "core" });
add({ bone: "torso", name: "heart_glow", plane: "x", c: [0, 28.5, -4.55], w: 9, h: 9, sprite: "coreglow" });
add({ bone: "torso", name: "mantle_low", o: [-8.5, 31, -5], s: [17, 2.5, 10], mat: "cloth", look: "mantle" });
add({ bone: "torso", name: "mantle_top", o: [-7, 33.5, -4.5], s: [14, 1.5, 9], mat: "cloth", look: "mantle_top" });
add({ bone: "torso", name: "capelet_fr", plane: "x", c: [-6, 27.5, -5.05], w: 5, h: 7, sprite: "tatter", share: "capelet_f", dim: true });
add({ bone: "torso", name: "capelet_fl", plane: "x", c: [6, 27.5, -5.05], w: 5, h: 7, sprite: "tatter", share: "capelet_f", dim: true });
add({ bone: "torso", name: "capelet_r", plane: "z", c: [-8.55, 27.5, 0], w: 10, h: 7, sprite: "tatter", share: "capelet_s", dim: true });
add({ bone: "torso", name: "capelet_l", plane: "z", c: [8.55, 27.5, 0], w: 10, h: 7, sprite: "tatter", share: "capelet_s", dim: true });

// ---- standing collar: two tall pointed panels flanking the cowl and one behind it
for (const side of [-1, 1]) {
    add({ bone: "collar", name: `collar_${side}`, plane: "z", c: [side * 5.6, 40, 1], w: 6, h: 12, sprite: "collar", share: `collar${side}`, flip: side === 1, rot: [0, side * -24, side * 14], piv: [side * 5.6, 34, 1] });
}
add({ bone: "collar", name: "collar_b", plane: "x", c: [0, 40.5, 5.2], w: 9, h: 13, sprite: "collar", share: "collar_b", rot: [-14, 0, 0], piv: [0, 34, 5.2] });

// ---- the Hollow Eclipse: one solid obsidian ring with a violet corona inside and eight evenly spaced spikes,
// big and set well back so it frames the head as a clear circle (it turns slowly)
add({ bone: "eclipse", name: "eclipse", plane: "x", c: [0, 43, 11], w: 38, h: 38, sprite: "eclipse" });

// ---- wings: a great tattered shadow wing on spectral bones per side, and a darker under-layer
for (const side of [-1, 1]) {
    const sd = side === -1 ? "r" : "l";
    add({ bone: `wing_${sd}`, name: `wing_${sd}`, plane: "x", c: [side * 15.5, 30, 6], w: 27, h: 34, sprite: "wing", share: `wing_${sd}`, flip: side === -1 });
    add({ bone: `wing_${sd}2`, name: `wing2_${sd}`, plane: "x", c: [side * 11, 30, 6.6], w: 18, h: 26, sprite: "wing_under", share: `wing2_${sd}`, flip: side === -1, rot: [0, side * -14, 0], piv: [side * 2.5, 33, 6.6] });
}

// ---- cape: a long tattered cape from the mantle to the mist
add({ bone: "cape", name: "cape", plane: "x", c: [0, 17.5, 5.3], w: 15, h: 32, sprite: "cape" });
add({ bone: "cape", name: "cape_top", o: [-7, 32, 4.9], s: [14, 1.5, 0.8], mat: "cloth", look: "mantle" });

// ---- head: a deep cowl that narrows as it rises and ends in a point leaning forward over the face (no flat top:
// each step is narrower and tipped further forward), thick rims, a low brim; the mask sits back in the shadow
add({ bone: "head", name: "hood", o: [-4.5, 34.5, -4.5], s: [9, 7, 9], mat: "hood" });
add({ bone: "head", name: "hood_up", o: [-4.2, 41, -4], s: [8.4, 2.8, 8.4], mat: "cloth", look: "peak", rot: [14, 0, 0], piv: [0, 41, 0] });
add({ bone: "head", name: "hood_peak", o: [-3, 43.3, -4.4], s: [6, 2.6, 6.6], mat: "cloth", look: "peak", rot: [26, 0, 0], piv: [0, 43.3, -0.8] });
add({ bone: "head", name: "hood_tip", o: [-1.8, 45.2, -5.6], s: [3.6, 2.8, 4.6], mat: "cloth", look: "peak", rot: [42, 0, 0], piv: [0, 45.2, -2.8] });
add({ bone: "head", name: "hood_point", o: [-0.9, 47.3, -7.2], s: [1.8, 2.6, 2.4], mat: "cloth", look: "peak", rot: [62, 0, 0], piv: [0, 47.3, -5] });
add({ bone: "head", name: "brim", o: [-4.6, 41, -7], s: [9.2, 2, 2.8], mat: "rim", look: "brim" });
// cowl drapes: the hood falls onto the shoulders in two folds (breaks up the box from the side)
for (const side of [-1, 1]) {
    add({ bone: "head", name: `cowl_${side}`, o: [side * 5.1 - 0.7, 33.2, -4.2], s: [1.4, 5.5, 8.5], mat: "cloth", share: "cowl", rot: [0, 0, side * -12], piv: [side * 5.1, 38.7, 0] });
}
add({ bone: "head", name: "rim_r", o: [-5.2, 34, -7], s: [1.7, 7.5, 2.8], mat: "rim" });
add({ bone: "head", name: "rim_l", o: [3.5, 34, -7], s: [1.7, 7.5, 2.8], mat: "rim", share: "rim_r" });
add({ bone: "head", name: "mask", o: [-3.5, 34.8, -5.2], s: [7, 7, 0.7], mat: "mask" });
add({ bone: "head", name: "chin", o: [-2, 34, -5.1], s: [4, 0.8, 0.6], mat: "mask", look: "chin" });

// (no floating crown any more: the hood's point and the Eclipse behind it are the whole head silhouette; the empty
// crown bone keeps crown_loc for the animations)

// ---- arms: shoulder, wide bell sleeve with long tatters, spectral forearm with a rune band, hand and talons
function arm(side) {
    const s = side === "r" ? -1 : 1; // entity right is -X
    const mirror = function (x0, w) {
        return s === -1 ? x0 : -x0 - w;
    };
    const armB = `arm_${side}`;
    const fore = `forearm_${side}`;
    const hand = `hand_${side}`;
    add({ bone: armB, name: `shoulder_${side}`, o: [mirror(-10.5, 5), 28, -2.5], s: [5, 5, 5], mat: "cloth", share: "shoulder" });
    add({ bone: armB, name: `sleeve_${side}`, o: [mirror(-11.5, 7), 20, -3.5], s: [7, 8, 7], mat: "cloth", look: "cuff", share: "sleeve" });
    add({ bone: armB, name: `sleeve_tf_${side}`, plane: "x", c: [s * 8, 16, -3.55], w: 7, h: 8, sprite: "tatter", share: "sleeve_t" });
    add({ bone: armB, name: `sleeve_tb_${side}`, plane: "x", c: [s * 8, 14.5, 3.55], w: 7, h: 11, sprite: "tatter", share: "sleeve_tb" });
    add({ bone: armB, name: `sleeve_to_${side}`, plane: "z", c: [s * 11.55, 15.5, 0], w: 7, h: 9, sprite: "tatter", share: "sleeve_to" });
    add({ bone: fore, name: `forearm_${side}`, o: [mirror(-9.5, 2), 9.5, -1], s: [2, 12, 2], mat: "spectral", look: "arm", share: "forearm" });
    add({ bone: fore, name: `band_${side}`, o: [mirror(-10, 3), 11, -1.5], s: [3, 1.5, 3], mat: "band", share: "band" });
    add({ bone: hand, name: `palm_${side}`, o: [mirror(-10.2, 3.4), 6.5, -1.7], s: [3.4, 3, 3.4], mat: "spectral", share: "palm" });
    const fingers = [
        { x: -9.8, z: -1.2, spread: 12, len: 3.4 },
        { x: -8.5, z: -1.4, spread: 0, len: 4 },
        { x: -7.2, z: -1.2, spread: -12, len: 3.4 },
        { x: -7.1, z: 1.0, spread: -30, len: 2.6 },
    ];
    for (const [i, f] of fingers.entries()) {
        const bx = s === -1 ? f.x : -f.x;
        const spread = s === -1 ? f.spread : -f.spread;
        const top = [bx, 6.7, f.z];
        const rot1 = [-24, 0, spread];
        add({ bone: hand, name: `finger${i}_${side}`, o: [bx - 0.35, 6.7 - f.len, f.z - 0.35], s: [0.7, f.len, 0.7], mat: "spectral", look: "finger", share: `finger${f.len}`, rot: rot1, piv: top });
        const tip = rotateAbout(top, rot1, [bx, 6.7 - f.len + 0.2, f.z]);
        const clawLen = Math.round(f.len * 1.3 * 10) / 10;
        add({ bone: hand, name: `claw${i}_${side}`, o: [tip[0] - 0.3, tip[1] - clawLen, tip[2] - 0.3], s: [0.6, clawLen, 0.6], mat: "claw", share: `claw${clawLen}`, rot: [-66, 0, spread], piv: tip });
    }
}
arm("r");
arm("l");

// ---- three soul wisps circling her (two crossed planes each)
for (const [i, [ang, y]] of [[30, 18], [150, 29], [270, 23]].entries()) {
    const r = 13.5;
    const cx = r2(Math.sin((ang * Math.PI) / 180) * r);
    const cz = r2(-Math.cos((ang * Math.PI) / 180) * r);
    add({ bone: "souls", name: `soul${i}_x`, plane: "x", c: [cx, y, cz], w: 3, h: 6, sprite: "soul" });
    add({ bone: "souls", name: `soul${i}_z`, plane: "z", c: [cx, y, cz], w: 3, h: 6, sprite: "soul" });
}

export const BOSS_PARTS = B;
