// tools/boss_gates/shadow_golem_parts.mjs - the Gate of the Shadow Golem as bones + parts (model px, 16 = 1 block;
// Bedrock file coords, the FRONT is -Z like every mob's face). An ancient golem head gate half swallowed by the
// ground: two weathered stone pillars (the right one cracked, sunk and leaning), a lintel carved into the golem's
// face (frowning brow, glowing rune eyes, blocky nose, cheekbones, an upswept horn on the left and a snapped one on
// the right, a floating rebirth crystal), a stepped stone ring of lips round a smoky black-teal portal, pointed upper
// fangs, a horseshoe lower jaw of stone teeth sunk in the ground in front, heavy broken chains, moss, vines, rubble,
// and the earth piled up behind and beside it. The footprint is about 5 x 5 blocks, to match the collision box.
// Painters: shadow_golem_paint.mjs (cubes), shadow_golem_sprites.mjs (planes).
import { rotateAbout } from "../bosses_new/wraith_lib.mjs";

export const PORTAL = { c: [0, 32], a: 25, b: 28, z: -3 }; // centre (x, y), inner half axes of the lips, void plane z
const LT = 2.2; // lintel sag towards the sunk right pillar (deg about z; + drops the +x end)
export const BONES = [
    { name: "root", pivot: [0, 0, 0], locators: { base_loc: [0, 1, -22] } },
    { name: "pillar_l", parent: "root", pivot: [-36, 0, 0] },
    { name: "pillar_r", parent: "root", pivot: [36, 0, 0], rotation: [0, 0, 2.5] },
    { name: "lintel", parent: "root", pivot: [-36, 60, 0], rotation: [0, 0, LT], locators: { lintel_loc: [0, 58, -8] } },
    { name: "eye_l", parent: "lintel", pivot: [-15, 68.5, -15.5], locators: { eye_l_loc: [-15, 68.5, -17] } },
    { name: "eye_r", parent: "lintel", pivot: [15, 68.5, -15.5], locators: { eye_r_loc: [15, 68.5, -17] } },
    { name: "jaw_top", parent: "lintel", pivot: [0, 58, -12] },
    { name: "chain_l", parent: "lintel", pivot: [-43.5, 59, -13] },
    { name: "chain_r", parent: "lintel", pivot: [42.5, 59, -13] },
    { name: "vine_1", parent: "lintel", pivot: [-48, 60, -14.6] },
    { name: "vine_2", parent: "lintel", pivot: [29, 60, -14.6] },
    { name: "vine_3", parent: "lintel", pivot: [-29, 75, -22.5] },
    { name: "maw", parent: "root", pivot: [0, 32, -8] },
    { name: "jaw", parent: "root", pivot: [0, 0, -12] },
    { name: "portal", parent: "root", pivot: [0, 32, -3], locators: { portal_loc: [0, 32, -8] } },
    { name: "swirl_b", parent: "portal", pivot: [0, 32, -4.5] },
    { name: "swirl_a", parent: "portal", pivot: [0, 32, -6] },
    { name: "core", parent: "portal", pivot: [0, 32, -7] },
    { name: "rune_ring", parent: "portal", pivot: [0, 32, -8.5] },
    { name: "crystal", parent: "root", pivot: [0, 104, -11], locators: { crystal_loc: [0, 104, -11] } },
    { name: "crystal_orbit", parent: "crystal", pivot: [0, 104, -11] },
    { name: "pebble_a", parent: "root", pivot: [-23, 52, -19] },
    { name: "pebble_b", parent: "root", pivot: [24, 24, -19] },
    { name: "pebble_c", parent: "root", pivot: [-19, 16, -21] },
];

export const PARTS = [];
function add(bone, name, o, s, mat, look, opts = {}) {
    const p = { bone, name, o, s, mat, look, ...opts };
    PARTS.push(p);
    return p;
}
/** A left part and its mirror (x -> -x) sharing one paint; `dy` shifts the mirror (the sunk right side). */
function pair(boneL, boneR, name, o, s, mat, look, opts = {}, dy = 0) {
    const share = opts.share ?? name;
    add(boneL, `${name}_l`, o, s, mat, look, { ...opts, share });
    const m = { ...opts, share, side: "r" };
    if (opts.rot) m.rot = [opts.rot[0], -opts.rot[1], -opts.rot[2]];
    if (opts.piv) m.piv = [-opts.piv[0], opts.piv[1] + dy, opts.piv[2]];
    const hid = opts.hidden?.map(function (f) { return f === "east" ? "west" : f === "west" ? "east" : f; });
    if (hid) m.hidden = hid;
    add(boneR, `${name}_r`, [-(o[0] + s[0]), o[1] + dy, o[2]], s, mat, look, m);
}
function plane(bone, name, axis, c, w, h, sprite, opts = {}) {
    PARTS.push({ bone, name, plane: axis, c, w, h, sprite, ...opts });
}
/** The y rotation that turns a cube's +x edge along the direction (dx, dz), checked against the renderer maths. */
function yRot(dx, dz) {
    const a = (Math.atan2(dz, dx) * 180) / Math.PI;
    for (const r of [a, -a]) {
        const q = rotateAbout([0, 0, 0], [0, r, 0], [1, 0, 0]);
        if (Math.abs(q[0] - dx / Math.hypot(dx, dz)) < 1e-6 && Math.abs(q[2] - dz / Math.hypot(dx, dz)) < 1e-6) return r;
    }
    throw new Error("yRot");
}
/** A chain of blocks, each standing on the rotated top of the one before: segs [w, h, d, rz]. */
function limb(bone, name, start, segs, look, opts = {}) {
    let b = start;
    segs.forEach(function ([w, h, d, rz], k) {
        const rot = [0, 0, rz];
        add(bone, `${name}_${k}`, [b[0] - w / 2, b[1], b[2] - d / 2], [w, h, d], "stone", look, { rot, piv: [...b], hidden: k ? ["down"] : [], ...opts, share: `${name}_${k}` });
        b = rotateAbout(b, rot, [b[0], b[1] + h - 1, b[2]]);
    });
}
/** A pointed stone tooth of three tiers (base, middle, tip) hanging down (dir -1) or standing up (dir 1). */
function fang(bone, name, x, y, z, w, len, dir, extra = {}) {
    const tiers = [[w, Math.max(2, Math.round(len * 0.45)), 5], [Math.max(2, w - 2), Math.max(2, Math.round(len * 0.33)), 4], [Math.max(1, w - 4), Math.max(1, len - Math.round(len * 0.45) - Math.round(len * 0.33)), 3]];
    let at = y;
    tiers.forEach(function ([tw, th, td], k) {
        const o = [x - tw / 2, dir < 0 ? at - th : at, z - td / 2];
        const look = `${dir < 0 ? "down" : "up"}${k}`;
        add(bone, `${name}_${k}`, o, [tw, th, td], "tooth", look, { hidden: [dir < 0 ? "up" : "down"], share: `${look}_${tw}x${th}`, ...extra });
        at += dir * th;
    });
}
const LOW = { down: 0.5, south: 0.5 };

// ------------------------------------------------------------------ ground: earth piled behind and beside the gate
const MOUND = { hidden: ["down"], dens: 0.5 };
add("root", "mound_back_1", [-46, 0, 9], [92, 5, 31], "stone", "rubble", MOUND);
add("root", "mound_back_2", [-42, 5, 9], [66, 8, 25], "stone", "rubble", MOUND);
add("root", "mound_back_2b", [20, 5, 9], [24, 11, 21], "stone", "rubble", MOUND);
add("root", "mound_back_3", [-35, 13, 9], [46, 10, 16], "stone", "rubble", MOUND);
add("root", "mound_back_3b", [8, 16, 9], [26, 12, 14], "stone", "rubble", MOUND);
add("root", "mound_back_4", [-26, 23, 9], [28, 13, 10], "stone", "rubble", MOUND);
add("root", "mound_back_4b", [2, 28, 9], [22, 11, 7], "stone", "rubble", MOUND);
add("root", "mound_side_l1", [-58, 0, -15], [12, 5, 32], "stone", "rubble", MOUND);
add("root", "mound_side_l2", [-54, 5, -10], [8, 5, 22], "stone", "rubble", MOUND);
add("root", "mound_side_r1", [46, 0, -15], [13, 7, 32], "stone", "rubble", MOUND);
add("root", "mound_side_r2", [46, 7, -11], [9, 6, 24], "stone", "rubble", MOUND);
add("root", "horn_fallen", [43, 0, -33], [9, 7, 10], "stone", "block", { rot: [0, 25, 9], piv: [47.5, 3.5, -28], hidden: ["down"] });
add("root", "horn_fallen_tip", [45, 1, -40], [5, 5, 6], "stone", "block", { rot: [0, 40, 20], piv: [47.5, 3.5, -37], hidden: ["down"] });
const RUBBLE = [[-53, -28, 5, 4, 5, 20], [-37, -33, 4, 3, 4, 50], [31, -43, 3, 2, 3, 10], [53, 20, 6, 4, 6, 35], [-60, 20, 5, 3, 5, 5], [-44, -42, 3, 2, 3, 40], [22, -48, 3, 3, 3, 25], [-50, 42, 4, 3, 4, 70], [44, 40, 5, 3, 5, 15]];
RUBBLE.forEach(function ([x, z, sx, sy, sz, ry], i) {
    add("root", `rubble_${i}`, [x, 0, z], [sx, sy, sz], "stone", "rubble", { rot: [0, ry, 0], piv: [x + sx / 2, 0, z + sz / 2], hidden: ["down"], share: `rubble${sx}${sy}` });
});
// the golem tongue: a stepped threshold floor inside the lower jaw, cracked and lit by the portal
add("root", "floor_a", [-24, 0, -20], [48, 1.5, 10], "stone", "floor", { hidden: ["down", "south"] });
add("root", "floor_b", [-19, 0, -28], [38, 1.25, 8], "stone", "floor", { hidden: ["down", "south"] });
add("root", "floor_c", [-12, 0, -34], [24, 1, 6], "stone", "floor", { hidden: ["down", "south"] });
// the back of the head: a wall closing the maw from behind
add("root", "back_wall", [-28, 0, -2], [56, 60, 11], "stone", "brick", { hidden: ["north", "down"], dens: 0.5 });

// ------------------------------------------------------------------ pillars (left; the right one mirrored, sunk 3 px)
const PILLAR = [
    ["plinth", [-46, 0, -11], [20, 7, 22], "block"],
    ["plinth_cap", [-45, 7, -10], [18, 3, 20], "block"],
    ["shaft_a", [-44, 10, -9], [16, 15, 18], "brick"],
    ["shaft_b", [-43.5, 25, -8.5], [15, 15, 17], "brick"],
    ["shaft_c", [-44, 40, -9], [16, 13, 18], "brick"],
    ["capital_a", [-45, 53, -10], [18, 3, 20], "block"],
    ["capital_b", [-46, 56, -11], [20, 4, 22], "block"],
];
for (const [n, o, s, look] of PILLAR) pair("pillar_l", "pillar_r", n, o, s, "stone", look, { hidden: n === "capital_b" ? [] : ["down"], fd: LOW }, -3);
pair("pillar_l", "pillar_r", "rune_plate", [-39.5, 14, -10], [7, 33, 1], "runeplate", "", { hidden: ["south"] }, -3);
pair("pillar_l", "pillar_r", "plinth_moss", [-46.5, 9.5, -11.5], [8, 1.5, 21], "moss", "", { hidden: ["down"] }, -3);
// the cracked right pillar: a chunk broken off the capital corner
add("pillar_r", "capital_chip", [42, 47, -12], [4, 5, 5], "stone", "block", { rot: [0, 0, -18], piv: [44, 47, -9.5] });

// ------------------------------------------------------------------ lintel: the golem's face
add("lintel", "lintel", [-50, 60, -14], [84, 24, 28], "stone", "face", { fd: { south: 0.5, down: 0.5, up: 0.75 } });
add("lintel", "lintel_break_a", [34, 60, -14], [9, 19, 28], "stone", "face", { hidden: ["east"], fd: LOW });
add("lintel", "lintel_break_b", [43, 60, -12], [5, 11, 24], "stone", "face", { hidden: ["east"], fd: LOW });
// stepped corbels where the lintel meets the pillars (jaw hinges), and a stepped top edge
add("lintel", "corbel_l1", [-51, 56, -15], [9, 4, 22], "stone", "block", { hidden: ["up"], fd: LOW });
add("lintel", "corbel_l2", [-51, 52, -14.5], [5, 4, 18], "stone", "block", { hidden: ["up"], fd: LOW });
add("lintel", "corbel_r1", [33, 56, -15], [9, 4, 22], "stone", "block", { hidden: ["up"], fd: LOW });
add("lintel", "corbel_r2", [37, 52, -14.5], [5, 4, 18], "stone", "block", { hidden: ["up"], fd: LOW });
add("lintel", "brow_ledge", [-49, 82, -15], [22, 2, 3], "stone", "carved", { hidden: ["south"] });
add("lintel", "brow_ledge_r", [26, 80, -15], [8, 2, 3], "stone", "carved", { hidden: ["south"] });
add("lintel", "cornice", [-48, 84, -12], [76, 4, 24], "stone", "brick", { hidden: ["down"], fd: LOW });
add("lintel", "cornice_break", [28, 84, -11], [6, 2, 20], "stone", "brick", { hidden: ["down"] });
pair("lintel", "lintel", "brow", [-30, 74, -22], [27, 6, 8], "stone", "carved", { rot: [0, 0, 10], piv: [-3, 77, -18], hidden: ["south"] });
add("lintel", "glabella", [-5, 72, -21], [10, 6, 7], "stone", "carved", { hidden: ["south"] });
pair("lintel", "lintel", "socket", [-25, 63, -14.5], [20, 11, 0.5], "socket", "", { hidden: ["south"] });
add("eye_l", "eye_l", [-21.5, 66, -16], [13, 5, 1.5], "eye", "", { hidden: ["south"], share: "eye" });
add("eye_r", "eye_r", [8.5, 66, -16], [13, 5, 1.5], "eye", "", { hidden: ["south"], share: "eye", side: "r" });
add("lintel", "nose_bridge", [-4, 63, -20], [8, 10, 6], "stone", "carved", { hidden: ["south"] });
add("lintel", "nose_tip", [-7, 60, -23], [14, 5, 9], "stone", "nose", { hidden: ["south"] });
pair("lintel", "lintel", "cheek", [-38, 61, -18], [12, 7, 4], "stone", "carved", { hidden: ["south"] });
pair("lintel", "lintel", "anchor", [-47, 59, -15.5], [7, 7, 1.5], "iron", "plate", { hidden: ["south"] });
// crown: keystone socket of the crystal, an upswept horn on the left, a snapped one on the right, a little moss
add("lintel", "keystone", [-8, 88, -16], [16, 6, 10], "stone", "key", { hidden: ["down"] });
add("lintel", "horn_l_base", [-51, 88, -10], [16, 5, 18], "stone", "block", { hidden: ["down"] });
limb("lintel", "horn_l", [-43, 92, -1], [[13, 8, 14, -12], [11, 7, 12, -26], [9, 6, 10, -42], [7, 5, 8, -58], [5, 4, 6, -74], [3, 3, 4, -88]], "block");
add("lintel", "horn_r_base", [14, 88, -10], [16, 5, 18], "stone", "block", { hidden: ["down"] });
limb("lintel", "horn_r", [22, 92, -1], [[13, 8, 14, 12], [11, 5, 12, 26], [8, 3, 9, 40]], "block");
add("lintel", "moss_top_a", [-40, 88, -11], [14, 1.5, 12], "moss", "", { hidden: ["down"] });
add("lintel", "moss_top_b", [6, 88, -5], [10, 1.5, 10], "moss", "", { hidden: ["down"] });
add("lintel", "moss_brim", [-36, 83, -14.8], [22, 2, 1], "moss", "brim", { hidden: ["south", "down"] });
add("lintel", "moss_horn", [-51.5, 93, -10.5], [9, 1.5, 13], "moss", "", { hidden: ["down"] });

// ------------------------------------------------------------------ the maw: a stepped stone ring of lips
const [PX, PY] = PORTAL.c;
for (let y0 = 0; y0 < 60; y0 += 4) {
    const t = (y0 + 2 - PY) / PORTAL.b;
    const wi = Math.round(PORTAL.a * Math.sqrt(Math.max(0, 1 - t * t)));
    if (28 <= wi) continue;
    pair("maw", "maw", `lip_${y0}`, [-28, y0, -14], [28 - wi, 4, 12], "stone", "lip", { hidden: ["south", "east"], fd: { up: 0.5, down: 0.5 } });
}
// pointed upper fangs hanging from the lip, in front of the portal (x, width, length, lean)
const UPPER = [[-20, 6, 9, -6], [-13, 7, 14, 4], [-6.5, 5, 8, -3], [0, 4, 5, 0], [6.5, 6, 11, 5], [13, 7, 14, -4], [20, 5, 8, 7]];
UPPER.forEach(function ([x, w, len, lean], i) {
    const t = x / PORTAL.a;
    const top = PY + PORTAL.b * Math.sqrt(1 - t * t) + 1.5;
    fang("jaw_top", `fang_${i}`, x, top, -12.5, w, len, -1, { rot: [0, 0, lean], piv: [x, top, -12.5] });
});
// the lower jaw: a horseshoe of stone sunk in the ground, pointed stone teeth rising from it
const JAW = { ax: 27, az: 24, zc: -12, n: 9 };
const LOWER = [10, 15, 11, 17, 8, 16, 12, 15, 10];
for (let k = 0; k < JAW.n; k++) {
    const t = Math.PI + (Math.PI * (k + 0.5)) / JAW.n;
    const cx = JAW.ax * Math.cos(t);
    const cz = JAW.zc + JAW.az * Math.sin(t);
    const ry = yRot(-JAW.ax * Math.sin(t), JAW.az * Math.cos(t));
    add("jaw", `jaw_${k}`, [cx - 5, 0, cz - 4], [10, 5, 8], "stone", "jawbone", { rot: [0, ry, 0], piv: [cx, 0, cz], hidden: ["down"], share: "jawbone" });
    fang("jaw", `tooth_${k}`, cx, 5, cz, k % 2 ? 6 : 7, LOWER[k], 1, { rot: [0, ry, 0], piv: [cx, 5, cz] });
}

// ------------------------------------------------------------------ the portal: void, two counter-turning smoke swirls, a
// pulsing core and a slowly drifting ring of runes (planes, glowing)
plane("portal", "void", "x", [PX, PY, PORTAL.z], 54, 60, "void");
plane("swirl_b", "swirl_b", "x", [PX, PY, -4.5], 50, 50, "swirl_b");
plane("swirl_a", "swirl_a", "x", [PX, PY, -6], 48, 48, "swirl_a");
plane("core", "core", "x", [PX, PY, -7], 18, 18, "core");
plane("rune_ring", "rune_ring", "x", [PX, PY, -8.5], 50, 50, "rune_ring");

// ------------------------------------------------------------------ heavy broken chains, vines
plane("chain_l", "chain_l_a", "x", [-43.5, 37, -13], 7, 44, "chain", { rot: [0, 45, 0], piv: [-43.5, 37, -13], share: "chain44" });
plane("chain_l", "chain_l_b", "x", [-43.5, 37, -13], 7, 44, "chain", { rot: [0, -45, 0], piv: [-43.5, 37, -13], share: "chain44" });
add("chain_l", "shackle_l", [-45.5, 11, -15], [4, 4, 4], "iron", "shackle");
plane("chain_r", "chain_r_a", "x", [42.5, 45, -13], 7, 28, "chain_broken", { rot: [0, 45, 0], piv: [42.5, 45, -13], share: "chain28" });
plane("chain_r", "chain_r_b", "x", [42.5, 45, -13], 7, 28, "chain_broken", { rot: [0, -45, 0], piv: [42.5, 45, -13], share: "chain28" });
plane("root", "chain_ground", "y", [34, 0.3, -26], 7, 22, "chain", { rot: [0, 35, 0], piv: [34, 0.3, -26], share: "chainflat" });
plane("vine_1", "vine_1", "x", [-48, 50, -14.6], 6, 20, "vine", { share: "vine20" });
plane("vine_2", "vine_2", "x", [29, 53, -14.6], 5, 14, "vine", { share: "vine14" });
plane("vine_3", "vine_3", "x", [-29, 69, -22.5], 4, 12, "vine", { share: "vine12" });

// ------------------------------------------------------------------ the floating rebirth crystal, drifting rubble
add("crystal", "crystal_core", [-3.5, 99, -14.5], [7, 11, 7], "crystal", "core", { rot: [0, 45, 0], piv: [0, 104, -11] });
add("crystal", "crystal_top", [-2, 110, -13], [4, 4, 4], "crystal", "tip", { rot: [0, 45, 0], piv: [0, 112, -11] });
add("crystal", "crystal_bottom", [-2, 96, -13], [4, 3, 4], "crystal", "tip", { rot: [0, 45, 0], piv: [0, 97.5, -11] });
add("crystal_orbit", "shard_a", [8, 102, -12], [2, 4, 2], "crystal", "shard", { rot: [0, 30, 15], piv: [9, 104, -11] });
add("crystal_orbit", "shard_b", [-11, 104, -10], [2, 3, 2], "crystal", "shard", { rot: [0, 10, -20], piv: [-10, 105.5, -9] });
add("crystal_orbit", "shard_c", [1, 100, -1], [2, 3, 2], "crystal", "shard", { rot: [20, 0, 10], piv: [2, 101.5, 0], share: "shard_b" });
add("pebble_a", "pebble_a", [-24.5, 50.5, -20.5], [3, 3, 3], "stone", "pebble", { rot: [20, 30, 10], piv: [-23, 52, -19] });
add("pebble_b", "pebble_b", [22, 22, -21], [4, 4, 4], "stone", "pebble", { rot: [-15, 20, 25], piv: [24, 24, -19] });
add("pebble_c", "pebble_c", [-20.25, 14.75, -22.25], [2.5, 2.5, 2.5], "stone", "pebble", { rot: [30, 45, 0], piv: [-19, 16, -21] });
