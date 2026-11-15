// tools/boss_gates/ender_warlord_parts.mjs - the cube lists of the Gate of the Ender Warlord (sg:gate_ender_warlord).
// Units are model pixels (16 = one block), +Y up from the ground, the FRONT is -Z (north) and, seen from the
// front, -X is on the viewer's left. Names ending _l / _r are the viewer's left / right.
//
// The gate reads as an angry Enderman's head built into an End-city gatehouse: two end-stone-brick towers with
// carved chorus-vine panels and End-city purpur caps rise into stepped purpur spires tipped with end rods; between
// them an obsidian head with two long glowing magenta Enderman eyes under frowning brows cries crying-obsidian
// tears; its jaw hangs open into a jagged ring of obsidian lips and fangs round a deep void-violet portal (a
// scrolling void behind two counter-rotating swirls, full of tiny blinking eyes); a purpur parapet on the head
// carries a crown of five floating Eyes of Ender.
import { PORTAL } from "./ender_warlord_lib.mjs";

const [PCX, PCY] = PORTAL.c;
export const SWIRL_A_Z = -7;
export const SWIRL_B_Z = -1.5;

// tiny staring eyes in the portal: [x, y, z, w, h]
export const PORTAL_EYES = [
    [-13, 45, -9, 5, 3],
    [11, 48, -4, 5, 3],
    [-6, 24, -10, 7, 4],
    [14, 25, 1, 5, 3],
    [-18, 32, 0, 5, 3],
    [3, 38, 2.5, 7, 4],
    [18, 38, -8, 4, 3],
    [-9, 52, 1.5, 4, 3],
    [8, 17, -6, 5, 3],
];
// the crown: [x, y, size]
/** Top of the obsidian head (the purpur parapet sits on it). */
export const HEAD_TOP = 84;
// the crown, a peaked arc over the parapet: [x, y, size]
export const CROWN = [
    [0, 106, 8],
    [-13, 101, 5],
    [13, 101, 5],
    [-25, 97, 4],
    [25, 97, 4],
];
const CROWN_Z = -4;

export const BONES = [
    {
        name: "root",
        pivot: [0, 0, 0],
        locators: {
            portal_loc: [PCX, PCY, -8],
            maw_loc: [PCX, 52, -10],
            crown_loc: [0, 101, CROWN_Z],
            spire_l_loc: [-43, 114, -2],
            spire_r_loc: [43, 114, -2],
            eyes_loc: [0, 69.5, -20],
            ground_loc: [0, 1, -34],
        },
    },
    { name: "swirl_a", parent: "root", pivot: [PCX, PCY, SWIRL_A_Z] },
    { name: "swirl_b", parent: "root", pivot: [PCX, PCY, SWIRL_B_Z] },
    { name: "eye_l", parent: "root", pivot: [-18, 69.5, -18.5] },
    { name: "eye_r", parent: "root", pivot: [18, 69.5, -18.5] },
    { name: "crown", parent: "root", pivot: [0, 100, CROWN_Z] },
    ...CROWN.map(function ([x, y], i) {
        return { name: `ceye_${i}`, parent: "crown", pivot: [x, y, CROWN_Z] };
    }),
    ...PORTAL_EYES.map(function ([x, y, z], i) {
        return { name: `peye_${i}`, parent: "root", pivot: [x, y, z] };
    }),
];

// chorus relief on each tower front, in tower-local coordinates: u = |x| - 43 (0 = tower centre), v = y
export const RELIEF = {
    cx: 43,
    panel: { u: 7, v0: 15, v1: 47 },
    stems: [
        [[0, 16], [0, 45]],
        [[0, 21], [-4, 21], [-4, 29]],
        [[0, 28], [4, 28], [4, 36]],
        [[0, 35], [-3, 35], [-3, 41]],
        [[4, 32], [6, 32]],
        [[-4, 25], [-6, 25]],
    ],
    bulbs: [[-4, 31], [4, 38], [-3, 43], [0, 47]],
    window: { u: 2.5, v0: 50, v1: 57 },
};

const parts = [];
const num = function (v) {
    return Math.round(v * 100) / 100;
};
/** A solid cube from corner a to corner b (min / max), with options (look, hide, share, dens, rot, piv). */
function box(bone, name, a, b, mat, o = {}) {
    parts.push({ bone, name, o: a.map(num), s: [b[0] - a[0], b[1] - a[1], b[2] - a[2]].map(num), mat, ...o });
}
/** The same cube on both sides: as given (x > 0, viewer's right) and mirrored across x = 0 (east <-> west). */
function sym(bone, name, a, b, mat, o = {}) {
    box(bone, `${name}_r`, a, b, mat, o);
    const m = { ...o };
    if (o.hide) m.hide = o.hide.map(function (f) { return f === "east" ? "west" : f === "west" ? "east" : f; });
    if (o.rot) {
        m.rot = [o.rot[0], -o.rot[1], -o.rot[2]];
        if (o.piv) m.piv = [-o.piv[0], o.piv[1], o.piv[2]];
    }
    box(bone, `${name}_l`, [-b[0], a[1], a[2]], [-a[0], b[1], b[2]], mat, m);
}

// ------------------------------------------------------------------ plinth and steps (end stone bricks)
// the front strip of the plinth is in full view; the rest is mostly under the towers, jaw and back wall
box("root", "plinth", [-54, 0, -24], [54, 6, -14], "esb", { look: "plinth", hide: ["down", "south"] });
box("root", "plinth_core", [-54, 0, -14], [54, 6, 14], "esb", { look: "plinth", hide: ["down", "north"], fdens: { up: 0.5, south: 0.5 } });
box("root", "step1", [-30, 0, -31], [30, 2, -24], "esb", { look: "step", hide: ["down", "south"] });
box("root", "step0", [-22, 0, -36], [22, 1, -31], "esb", { look: "step", hide: ["down", "south"] });
box("root", "coping", [-55, 5, -26], [55, 7, -23], "pur", { look: "coping", hide: ["down"] });

// ------------------------------------------------------------------ towers
sym("root", "course", [33, 6, -14], [53, 14, 10], "esb", { look: "course", hide: ["down"] });
sym("root", "tower", [34, 14, -12], [52, 60, 8], "esb", { look: "tower", hide: ["down", "east"], fdens: { south: 0.5 } });
sym("root", "buttress", [52, 14, -7], [56, 34, 3], "esb", { look: "buttress", hide: ["down", "east"] });
sym("root", "buttress2", [52, 34, -6], [54.5, 46, 2], "esb", { look: "buttress", hide: ["down", "east"] });
sym("root", "corbel_a", [34, 55, -14], [37, 60, -12], "pur", { look: "corbel", hide: ["south", "up"] });
sym("root", "corbel_b", [49, 55, -14], [52, 60, -12], "pur", { look: "corbel", hide: ["south", "up"] });
sym("root", "cap", [31, 60, -15], [55, 65, 11], "pur", { look: "cap" });
// stepped purpur spire, pillar and block courses alternating, crowned by an end rod
const SPIRE = [
    [7, 65, 73, "pil"],
    [5, 73, 81, "pur"],
    [3.5, 81, 89, "pil"],
    [2, 89, 97, "pur"],
    [1, 97, 103, "pil"],
];
for (const [i, [r, y0, y1, mat]] of SPIRE.entries()) {
    sym("root", `spire${i}`, [43 - r, y0, -2 - r], [43 + r, y1, -2 + r], mat, { look: "spire", hide: ["down"] });
}
for (const [k, [dx, dz]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
    sym("root", `pinnacle${k}`, [43 + dx * 6 - 1, 73, -2 + dz * 6 - 1], [43 + dx * 6 + 1, 77, -2 + dz * 6 + 1], "pur", { look: "pinnacle", hide: ["down"] });
}
sym("root", "rod_base", [41.5, 103, -3.5], [44.5, 104, -0.5], "rod", { look: "base", hide: ["down"] });
sym("root", "rod", [42.5, 104, -2.5], [43.5, 114, -1.5], "rod", { look: "rod", hide: ["down"] });
// chorus flower bulbs at the tips of the carved stems (they stand proud of the relief)
for (const [k, [u, v]] of RELIEF.bulbs.entries()) {
    const x = RELIEF.cx + u;
    sym("root", `bulb${k}`, [x - 2, v - 2, -14], [x + 2, v + 2, -12], "chorus", { look: "bulb", hide: ["south"] });
}

// ------------------------------------------------------------------ the head, the jaw and the tunnel
box("root", "backwall", [-33, 6, 6], [33, 58, 12], "esb", { look: "back", hide: ["down", "east", "west", "north", "up"], fdens: { south: 0.5 } });
// pale end-stone jambs behind the lips, so the black ring reads against them (and the tunnel walls glow violet)
sym("root", "cheek", [26, 12, -16], [34, 58, 6], "esb", { look: "maw", hide: ["west", "south", "down", "up"] });
box("root", "jaw", [-30, 6, -20], [30, 12, 6], "obs", { look: "jaw", hide: ["down", "south"] });
box("root", "head", [-34, 58, -18], [34, HEAD_TOP, 12], "obs", { look: "head", hide: ["up"], fdens: { south: 0.5, east: 0.5, west: 0.5 } });
// frowning brows: three steps each, high at the temples, low over the nose
sym("root", "brow0", [22, 79, -20], [31, 82, -18], "obs", { look: "brow", hide: ["south"] });
sym("root", "brow1", [14, 77, -20], [22, 80, -18], "obs", { look: "brow", hide: ["south"] });
sym("root", "brow2", [6, 75, -20], [14, 78, -18], "obs", { look: "brow", hide: ["south"] });
box("eye_r", "eye_r", [8, 67, -19], [28, 72, -18], "emaw", { hide: ["south"] });
box("eye_l", "eye_l", [-28, 67, -19], [-8, 72, -18], "emaw", { hide: ["south"], look: "left" });
// purpur parapet with merlons on the head
box("root", "parapet", [-36, HEAD_TOP, -20], [36, HEAD_TOP + 3, 14], "pur", { look: "slab", fdens: { up: 0.5, down: 0.25 } });
for (const [k, c] of [-30, -15, 0, 15, 30].entries()) {
    const tall = k === 2 ? 2 : 0; // the middle merlon stands a little taller, under the crown
    box("root", `merlon_f${k}`, [c - 4, HEAD_TOP + 3, -20], [c + 4, HEAD_TOP + 9 + tall, -15], "pur", { look: "merlon", hide: ["down"] });
    box("root", `merlon_b${k}`, [c - 4, HEAD_TOP + 3, 9], [c + 4, HEAD_TOP + 9, 14], "pur", { look: "merlon", hide: ["down"] });
}

// ------------------------------------------------------------------ the maw: a jagged ring of obsidian lips
// Blocks on an ellipse round the opening at whole-pixel centres, each a different size and depth so the lips
// read as a rough, stepped bulge. Half sizes differ by 0.3 steps and the backs alternate, so no two cubes (lips,
// fangs, jambs) ever share a face plane (z-fighting).
const RING = 30;
const HALF_SIZES = [3.15, 3.45, 3.75, 4.05];
for (let i = 0; i < RING; i++) {
    const t = (i / RING) * Math.PI * 2 + 0.05;
    const rj = (((i * 5) % 3) - 1) * 1.2; // in, on or out of the ellipse: a ragged outline
    const x = Math.round((PORTAL.rx + rj) * Math.cos(t));
    const y = Math.round(PCY + (PORTAL.ry + rj) * Math.sin(t));
    const h = HALF_SIZES[(i * 3) % 4];
    const zf = -24 + ((i * 7) % 5) * 0.5;
    const zb = -15 - (i % 2) * 0.5;
    box("root", `lip${i}`, [x - h, y - h, zf], [x + h, y + h, zb], "obs", { look: "lip", hide: ["south"] });
}
/** A stepped fang of three shrinking boxes from `base` pointing `dir` (+1 / -1) along axis "x" or "y". */
function fang(name, base, axis, dir, len, wid, zj) {
    const segs = [[0, 0.45, 1], [0.45, 0.75, 0.62], [0.75, 1, 0.3]];
    const q = function (v) {
        return Math.round(v * 2) / 2 + 0.1; // .1 / .6 offsets: never on a lip (.05 .15 .25 .45 ...) or jamb plane
    };
    for (const [k, [a, b, f]] of segs.entries()) {
        const w = Math.max(1, Math.round(wid * f));
        const d0 = base[axis === "x" ? 0 : 1] + dir * len * a;
        const d1 = base[axis === "x" ? 0 : 1] + dir * len * b;
        const lo = q(Math.min(d0, d1));
        const hi = q(Math.max(d0, d1));
        const zs = [-23.2 + zj + k * 0.6, -17.75 + zj - k * 0.5];
        const look = ["fang", "fang2", "tip"][k];
        const c = base[axis === "x" ? 1 : 0] + 0.1;
        if (axis === "y") box("root", `${name}_${k}`, [c - w / 2, lo, zs[0]], [c + w / 2, hi, zs[1]], "obs", { look, hide: ["south"] });
        else box("root", `${name}_${k}`, [lo, c - w / 2, zs[0]], [hi, c + w / 2, zs[1]], "obs", { look, hide: ["south"] });
    }
}
const innerY = function (x, sign) {
    const rx = PORTAL.rx - 3.5;
    const ry = PORTAL.ry - 3.5;
    return PCY + sign * ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
};
for (const [k, [x, len]] of [[-15, 13], [-5, 18], [6, 15], [16, 11]].entries()) fang(`fang_u${k}`, [x, innerY(x, 1) + 1], "y", -1, len, 7, k * 0.07);
for (const [k, [x, len]] of [[-11, 11], [1, 8], [12, 12]].entries()) fang(`fang_d${k}`, [x, innerY(x, -1) - 2], "y", 1, len, 7, 0.3 + k * 0.07);
for (const [k, [y, sign, len]] of [[26, -1, 8], [37, -1, 6], [28, 1, 7], [36, 1, 8]].entries()) fang(`fang_s${k}`, [sign * (PORTAL.rx - 1.5), y], "x", -sign, len, 6, 0.15 + k * 0.07);

// ------------------------------------------------------------------ chorus sprouts and rubble round the plinth
box("root", "sprout_stem", [-53, 6, -20], [-51, 17, -18], "stem", { hide: ["down"] });
box("root", "sprout_arm", [-51, 12, -20], [-47, 14, -18], "stem");
box("root", "sprout_up", [-49, 14, -20], [-47, 21, -18], "stem", { hide: ["down"] });
box("root", "sprout_bulb0", [-54.25, 17, -21.25], [-49.75, 21.5, -16.75], "chorus", { look: "bulb" });
box("root", "sprout_bulb1", [-50.25, 21, -21.75], [-45.75, 25.5, -17.25], "chorus", { look: "bulb" });
box("root", "sprout2_stem", [50, 6, -21], [52, 11, -19], "stem", { hide: ["down"] });
box("root", "sprout2_bulb", [48.75, 11, -22.25], [53.25, 15.5, -17.75], "chorus", { look: "bulb" });
for (const [k, [a, b]] of [
    [[-57, 0, -21], [-54.5, 3.5, -16]],
    [[-57.5, 0, -10], [-54.5, 2, -6]],
    [[55.5, 0, -18], [57.5, 2.5, -14]],
    [[54.5, 0, 5], [57, 4, 10]],
    [[33, 0, -35], [36.5, 2, -31.5]],
    [[-37.5, 0, -33], [-34, 1.5, -29.5]],
].entries()) {
    box("root", `rubble${k}`, a, b, "esb", { look: "rubble", hide: ["down"] });
}

// ------------------------------------------------------------------ the portal's moving layers
parts.push({ bone: "swirl_a", name: "swirl_a", plane: "x", c: [PCX, PCY, SWIRL_A_Z], w: 42, h: 42, sprite: "swirl_a" });
parts.push({ bone: "swirl_b", name: "swirl_b", plane: "x", c: [PCX, PCY, SWIRL_B_Z], w: 48, h: 48, sprite: "swirl_b" });
for (const [i, [x, y, z, w, h]] of PORTAL_EYES.entries()) {
    parts.push({ bone: `peye_${i}`, name: `peye_${i}`, plane: "x", c: [x, y, z], w, h, sprite: "peye", share: `peye${w}x${h}` });
}

// ------------------------------------------------------------------ the crown of floating Eyes of Ender
for (const [i, [x, y, s]] of CROWN.entries()) {
    box(`ceye_${i}`, `ceye_${i}`, [x - s / 2, y - s / 2, CROWN_Z - s / 2], [x + s / 2, y + s / 2, CROWN_Z + s / 2], "eeye", { share: `ceye${s}` });
}

export const PARTS = parts;

// ------------------------------------------------------------------ the portal backdrop (its own geometry)
// One plane behind the swirls, a little bigger than the tunnel so its edges hide in the cheeks, jaw and head;
// it maps the WHOLE width of the tileable portal texture so the render controller's uv_anim can scroll it.
export const VOID = { c: [PCX, 33, PORTAL.back], w: 64, h: 56, tex: [64, 64] };
