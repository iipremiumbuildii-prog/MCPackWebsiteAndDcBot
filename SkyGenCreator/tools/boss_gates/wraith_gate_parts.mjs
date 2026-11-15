// tools/boss_gates/wraith_gate_parts.mjs - the shapes of the Gate of the Hollow Wraith (sg:gate_wraith), in
// Bedrock model px (16 = 1 block), origin = the entity's feet, front = -Z (north). A spectral gothic portal:
//   a stepped bone-white dais; two clustered piers with violet-black capitals and tattered violet banners; a
//   pointed (drop) arch of bone voussoirs under a violet-black archivolt; a steep gable (wimperg) with dark
//   stepped coping, crockets and a finial; a cracked porcelain mask as the keystone with glowing cyan eyes;
//   below it the maw - a bramble gum lined with bone fangs - round the portal; two floating spires chained
//   to the piers, each with a glowing lancet window; a floating crown of cyan crystals over the finial.
// Curves are voxel-stepped (wraith_gate_lib.rasterRects on a 2 px grid), like a voxel sculpture.
import { rasterRects, rotateAbout } from "./wraith_gate_lib.mjs";

// ------------------------------------------------------------------ key measures (px)
export const SPRING = 48; // arch springing height (top of the impost)
export const ARC_C = 8; // each half of the pointed arch is a circle centred ARC_C px past the axis
export const R_GUM = 23; // inner edge of the bramble gum (the portal's outline)
export const R_IN = 27; // intrados of the bone arch
export const R_OUT = 35; // extrados of the bone arch
export const R_AV = 38; // outer edge of the violet-black archivolt
export const PORTAL = { w: 34, h: 68, c: [0, 42, 0], centre: [0, 40, 0] }; // plane size/centre; swirl centre
export const GABLE = function (x) {
    return 96 - (32 / 34) * Math.abs(x); // (±34, 64) -> (0, 96)
};
/** Distance to the arc that forms this half of the pointed arch. */
export function archR(x, y) {
    return Math.hypot(x - (x < 0 ? ARC_C : -ARC_C), y - SPRING);
}
/** Inside the portal opening (the bramble gum's inner outline). */
export function inOpening(x, y) {
    if (y < 12 || 15 <= Math.abs(x)) return false;
    return y < SPRING || archR(x, y) < R_GUM;
}

export const BONES = [
    { name: "root", pivot: [0, 0, 0], locators: { base_loc: [0, 3, 0], portal_loc: [0, 40, -3], burst_loc: [0, 40, -12] } },
    { name: "gate", parent: "root", pivot: [0, 0, 0] },
    { name: "maw", parent: "gate", pivot: [0, 40, 0] },
    { name: "mask", parent: "gate", pivot: [0, 85, -7] },
    { name: "eye_r", parent: "mask", pivot: [3.75, 85.5, -10.4] },
    { name: "eye_l", parent: "mask", pivot: [-3.75, 85.5, -10.4] },
    { name: "banner_r", parent: "gate", pivot: [24, 44.25, -10.5] },
    { name: "banner_l", parent: "gate", pivot: [-24, 44.25, -10.5] },
    { name: "ring_a", parent: "gate", pivot: [0, 40, 0] },
    { name: "ring_b", parent: "gate", pivot: [0, 40, 0] },
    { name: "spire_r", parent: "root", pivot: [43, 64, 0], locators: { tip_r_loc: [43, 93, 0] } },
    { name: "spire_l", parent: "root", pivot: [-43, 64, 0], locators: { tip_l_loc: [-43, 93, 0] } },
    { name: "crown", parent: "root", pivot: [0, 108, 0], locators: { crown_loc: [0, 109, 0] } },
    { name: "crown_core", parent: "crown", pivot: [0, 109.5, 0] },
];
export const STATIC_BONES = new Set(["root", "gate", "mask"]);

// ------------------------------------------------------------------ builders
const parts = [];
let seq = 0;
function box(bone, mat, look, x0, y0, z0, x1, y1, z1, extra = {}) {
    const p = { bone, name: `${bone}_${mat}_${seq++}`, mat, look, o: [x0, y0, z0], s: [x1 - x0, y1 - y0, z1 - z0], ...extra };
    parts.push(p);
    return p;
}
/** A box and its mirror image across x = 0 (the mirror goes to `boneL` when given). */
function pair(bone, mat, look, x0, y0, z0, x1, y1, z1, extra = {}, boneL = bone) {
    box(bone, mat, look, x0, y0, z0, x1, y1, z1, extra);
    box(boneL, mat, look, -x1, y0, z0, -x0, y1, z1, extra);
}
/** Extrudes rasterised rectangles between z0 and z1. */
function extrude(bone, mat, look, rects, z0, z1, extra = {}) {
    for (const r of rects) box(bone, mat, look, r.x0, r.y0, z0, r.x1, r.y1, z1, extra);
}
/** A plane { plane: "x" } (in the XY plane) at centre c. */
function plane(bone, sprite, c, w, h, extra = {}) {
    const p = { bone, name: `${bone}_${sprite}_${seq++}`, plane: "x", sprite, c, w, h, ...extra };
    parts.push(p);
    return p;
}
/** A stepped fang: segments [width, length] from the root outwards; dir: "down" | "up" | "in" (towards x = 0). */
function fang(x, y, dir, segs, tilt = 0) {
    const total = segs.reduce(function (s, [, l]) { return s + l; }, 0);
    let at = 0;
    const sx = Math.sign(x) || 1;
    for (const [w, l] of segs) {
        const h = w / 2;
        const meta = { fang: { axis: dir === "in" ? 0 : 1, root: 0, tip: 0 }, spill: "soft" };
        if (tilt) Object.assign(meta, { rot: [0, 0, tilt], piv: [x, y, 0] });
        if (dir === "down") meta.fang = { axis: 1, root: y, tip: y - total };
        if (dir === "up") meta.fang = { axis: 1, root: y, tip: y + total };
        if (dir === "in") meta.fang = { axis: 0, root: x, tip: x - sx * total };
        if (dir === "down") box("maw", "bone", "fang", x - h, y - at - l, -h, x + h, y - at, h, meta);
        else if (dir === "up") box("maw", "bone", "fang", x - h, y + at, -h, x + h, y + at + l, h, meta);
        else if (sx > 0) box("maw", "bone", "fang", x - at - l, y - h, -h, x - at, y + h, h, meta);
        else box("maw", "bone", "fang", x + at, y - h, -h, x + at + l, y + h, h, meta);
        at += l;
    }
}
/** Lean for a crystal at ring angle `deg` so its top points outwards by `tilt` degrees (solved numerically). */
function outwardRot(deg, tilt) {
    const want = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let best = [0, 0, 0];
    let bestDot = -2;
    for (let yaw = -180; yaw < 180; yaw += 1) {
        for (const t of [tilt, -tilt]) {
            const p = rotateAbout([0, 0, 0], [t, yaw, 0], [0, 10, 0]);
            const l = Math.hypot(p[0], p[2]) || 1;
            const d = (p[0] * want[0] + p[2] * want[1]) / l;
            if (bestDot < d) {
                bestDot = d;
                best = [t, yaw, 0];
            }
        }
    }
    return best;
}

// ------------------------------------------------------------------ dais (root)
box("root", "bone", "flag", -34, 0, -26, 34, 3, 26);
box("root", "bone", "step", -31, 3, -20, 31, 6, 20);
box("root", "bone", "sill", -17, 6, -8, 17, 9, 8);
// fallen bone chips and broken masonry on the dais
box("root", "bone", "rubble", -32, 3, -25, -28, 5, -22);
box("root", "bone", "rubble", 27, 3, -24.5, 30, 6, -22.5);
box("root", "bone", "rubble", 30.5, 3, 21, 33, 4.5, 24);
box("root", "bone", "rubble", -12, 6, -18, -10, 7.5, -16);
box("root", "bone", "rubble", 21, 6, -17, 23.5, 7, -15.5);

// ------------------------------------------------------------------ piers + buttresses (gate)
pair("gate", "bone", "block", 17, 6, -9, 31, 14, 9); // base
pair("gate", "dark", "plain", 17.5, 14, -8.5, 30.5, 16, 8.5); // plinth moulding
pair("gate", "bone", "shaft", 19, 16, -6, 29, 42, 6); // core shaft
for (const [x0, x1] of [[18, 20], [28, 30]]) for (const [z0, z1] of [[-7.5, -5.5], [5.5, 7.5]]) pair("gate", "bone", "shaft", x0, 16, z0, x1, 42, z1);
pair("gate", "dark", "cap", 17.5, 42, -8.5, 30.5, 46, 8.5); // capital
pair("gate", "bone", "block", 17, 46, -9, 31, 48, 9); // impost
pair("gate", "bone", "block", 27, 48, -6, 33, 64, 6); // buttress above the impost
// gable-end pinnacles: rise out of the coping's lower ends
pair("gate", "bone", "block", 28, 62, -3.5, 34, 76, 3.5);
pair("gate", "dark", "plain", 27.5, 76, -4, 34.5, 78, 4);
pair("gate", "dark", "slate", 29, 78, -2, 33, 82, 2);
pair("gate", "dark", "slate", 30, 82, -1, 32, 88, 1);
pair("gate", "crystal", "tip", 30.25, 88, -0.75, 31.75, 91, 0.75);

// ------------------------------------------------------------------ arch, archivolt, gum (gate)
const aboveSpring = function (f) {
    return function (x, y) {
        return SPRING <= y && f(archR(x, y));
    };
};
extrude("gate", "bone", "vous", rasterRects(aboveSpring(function (r) { return R_IN <= r && r < R_OUT; }), -40, 40, SPRING, 100), -7, 7);
extrude("gate", "dark", "plain", rasterRects(aboveSpring(function (r) { return R_OUT <= r && r < R_AV; }), -40, 40, SPRING, 100), -8, 8);
extrude("gate", "gum", "", rasterRects(function (x, y) {
    if (y < SPRING) return 15 <= Math.abs(x) && Math.abs(x) < 19;
    const r = archR(x, y);
    return R_GUM <= r && r < R_IN;
}, -40, 40, 12, 100), -4, 4, { spill: true });
box("gate", "gum", "", -19, 9, -4, 19, 12, 4, { spill: true }); // lower gum

// ------------------------------------------------------------------ gable wall, coping, crockets, finial (gate)
// the wall fills from the archivolt up into the coping; its hidden edges sit inside those solids
extrude("gate", "bone", "tymp", rasterRects(function (x, y) {
    return Math.abs(x) < 33 && y < GABLE(x) + 1.5 && R_OUT - 1 < archR(x, y);
}, -34, 34, SPRING, 100, 2, 4), -5, 5);
extrude("gate", "dark", "coping", rasterRects(function (x, y) {
    return Math.abs(x) < 35 && GABLE(x) <= y && y < GABLE(x) + 4.5;
}, -36, 36, 62, 102), -7, 7);
for (const x of [9, 18, 26]) {
    const y = Math.round(GABLE(x) + 3.5);
    pair("gate", "dark", "crocket", x - 1.5, y, -1.5, x + 1.5, y + 3, 1.5);
}
box("gate", "dark", "plain", -1.5, 99, -1.5, 1.5, 103, 1.5); // finial stem
box("gate", "dark", "crocket", -3.5, 100, -1, 3.5, 101.5, 1);
box("gate", "dark", "crocket", -1, 100, -3.5, 1, 101.5, 3.5);
box("gate", "bone", "knob", -1, 103, -1, 1, 105, 1);

// ------------------------------------------------------------------ the mask (keystone) and its eyes
// a stepped oval: wide cheeks, a convex centre, a pointed chin hanging over the maw
box("mask", "mask", "face", -4, 94, -9.5, 4, 96, -5);
box("mask", "mask", "face", -6, 92, -9.8, 6, 94, -5);
box("mask", "mask", "face", -7.5, 80, -9.5, 7.5, 92, -5);
box("mask", "mask", "face", -6, 77, -10.2, 6, 93, -5);
box("mask", "mask", "face", -4.5, 75, -9.8, 4.5, 77, -5);
box("mask", "mask", "face", -2.5, 73.5, -9.6, 2.5, 75, -5);
box("mask", "mask", "brow", -6.5, 88, -11, -1, 89.5, -10.2);
box("mask", "mask", "brow", 1, 88, -11, 6.5, 89.5, -10.2);
box("mask", "mask", "nose", -1, 80.5, -11.2, 1, 87, -10.2);
box("eye_r", "eye", "", 2, 84.75, -10.6, 5.5, 86.25, -10.2);
box("eye_l", "eye", "", -5.5, 84.75, -10.6, -2, 86.25, -10.2);

// ------------------------------------------------------------------ the maw: bone fangs (maw)
// upper jaw: hanging from the gum arc; roots sit 1.5 px inside the gum
const gumY = function (x) {
    return SPRING + Math.sqrt(R_GUM * R_GUM - (Math.abs(x) + ARC_C) ** 2) + 1.5;
};
fang(0, gumY(0), "down", [[5, 5], [3, 4], [1, 3]]);
fang(0, 10.5, "up", [[4, 4], [2, 3], [1, 2]], -4);
for (const s of [1, -1]) {
    fang(5 * s, gumY(5), "down", [[4, 5], [2, 4], [1, 2]], 5 * s);
    fang(9.5 * s, gumY(9.5), "down", [[4, 4], [2, 3], [1, 2]], -3 * s);
    fang(13 * s, gumY(13), "down", [[3, 3], [2, 2], [1, 2]], 6 * s);
    fang(16.5 * s, 45, "in", [[4, 3], [2, 2], [1, 2]], -8 * s);
    fang(16.5 * s, 36, "in", [[4, 4], [2, 3], [1, 2]], 4 * s);
    fang(16.5 * s, 27, "in", [[4, 3], [2, 3], [1, 2]], -5 * s);
    fang(16.5 * s, 18, "in", [[3, 3], [1, 2]], 7 * s);
    fang(4.5 * s, 10.5, "up", [[4, 5], [3, 4], [1, 3]], 3 * s);
    fang(9 * s, 10.5, "up", [[4, 4], [2, 3], [1, 2]], -5 * s);
    fang(13 * s, 10.5, "up", [[3, 3], [2, 2], [1, 1]], 6 * s);
}

// ------------------------------------------------------------------ banners (tattered violet) on the pier fronts
for (const [bone, x] of [["banner_r", 24], ["banner_l", -24]]) {
    box(bone, "iron", "rod", x - 7, 43.5, -11.2, x + 7, 45, -9.6);
    box(bone, "iron", "knob", x - 8, 43.25, -11.4, x - 6.5, 45.25, -9.4);
    box(bone, "iron", "knob", x + 6.5, 43.25, -11.4, x + 8, 45.25, -9.4);
    plane(bone, "banner", [x, 30.5, -10.5], 11, 27, { flipX: x < 0 });
}

// ------------------------------------------------------------------ rotating portal layers (front + back)
plane("ring_a", "ringA", [0, 40, -1.4], 28, 28, { share: "ringA" });
plane("ring_a", "ringA", [0, 40, 1.4], 28, 28, { share: "ringA" });
plane("ring_b", "ringB", [0, 40, -2.4], 18, 18, { share: "ringB" });
plane("ring_b", "ringB", [0, 40, 2.4], 18, 18, { share: "ringB" });

// ------------------------------------------------------------------ floating spires, chained to the piers
for (const [bone, s] of [["spire_r", 1], ["spire_l", -1]]) {
    const X = function (a, b) {
        return s > 0 ? [a, b] : [-b, -a];
    };
    const B = function (mat, look, a, y0, z0, b, y1, z1, extra) {
        const [x0, x1] = X(a, b);
        box(bone, mat, look, x0, y0, z0, x1, y1, z1, extra);
    };
    B("dark", "slate", 42, 32, -1, 44, 36, 1);
    B("dark", "slate", 41, 36, -2, 45, 40, 2);
    B("bone", "lancet", 38, 40, -5, 48, 62, 5);
    B("dark", "plain", 37, 62, -6, 49, 65, 6);
    B("bone", "arcade", 39, 65, -4, 47, 72, 4);
    B("dark", "slate", 38.5, 72, -4.5, 47.5, 74, 4.5);
    B("dark", "slate", 40, 74, -3, 46, 79, 3);
    B("dark", "slate", 41, 79, -2, 45, 84, 2);
    B("dark", "slate", 42, 84, -1, 44, 90, 1);
    for (const [a, z] of [[39.5, -3.5], [45.5, -3.5], [39.5, 2.5], [45.5, 2.5]]) B("bone", "knob", a, 78, z, a + 1, 79.5, z + 1);
    const [cx0, cx1] = X(42, 44);
    box(bone, "crystal", "tip", cx0, 90, -1, cx1, 95, 1, { rot: [0, 45, 0], piv: [43 * s, 92, 0] });
    // floating debris under the spire
    B("bone", "rubble", 42, 26, -1.5, 44.5, 29, 1);
    B("bone", "rubble", 42.5, 22, -0.5, 44, 23.5, 1);
    // chains: buttress -> spire shaft (y 56) and pier shaft -> spire point (y 37)
    for (const [a, b, y] of [[33, 38, 56], [29, 41, 37]]) {
        let n = 0;
        for (let x = a - 0.5; x < b; x += 2.2, n++) {
            const drop = Math.sin(((x - a) / (b - a)) * Math.PI) * 1.2;
            if (n % 2 === 0) B("iron", "linkA", x, y - drop - 1, -0.35, x + 3, y - drop + 1, 0.35);
            else B("iron", "linkB", x, y - drop - 0.35, -1, x + 3, y - drop + 0.35, 1);
        }
    }
}

// ------------------------------------------------------------------ floating crown of cyan crystals
box("crown_core", "crystal", "core", -1.5, 106, -1.5, 1.5, 113, 1.5, { rot: [0, 45, 0], piv: [0, 109.5, 0] });
for (let k = 0; k < 7; k++) {
    const deg = (k * 360) / 7 + 90;
    const px = Math.cos((deg * Math.PI) / 180) * 8;
    const pz = Math.sin((deg * Math.PI) / 180) * 8;
    const h = k % 2 === 0 ? 7 : 5;
    box("crown", "crystal", k % 2 === 0 ? "tall" : "short", px - 1.25, 104, pz - 1.25, px + 1.25, 104 + h, pz + 1.25, { rot: outwardRot(deg, 16), piv: [px, 104, pz] });
}
// the circlet the crystals float on: eight silver segments with cyan gems, laid along the ring's tangents
for (let k = 0; k < 8; k++) {
    const deg = k * 45 + 22.5;
    const c = [Math.cos((deg * Math.PI) / 180) * 7.6, 103.5, Math.sin((deg * Math.PI) / 180) * 7.6];
    const want = [-Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
    let yaw = 0;
    let best = -2;
    for (let a = -180; a < 180; a++) {
        const p = rotateAbout([0, 0, 0], [0, a, 0], [1, 0, 0]);
        const d = p[0] * want[0] + p[2] * want[1];
        if (best < d) [best, yaw] = [d, a];
    }
    box("crown", "iron", "circlet", c[0] - 3.2, c[1] - 0.75, c[2] - 0.5, c[0] + 3.2, c[1] + 0.75, c[2] + 0.5, { rot: [0, yaw, 0], piv: c, share: "circlet" });
}

export const GATE_PARTS = parts;

// ------------------------------------------------------------------ the portal (its own geometry + texture)
export const PORTAL_BONES = [{ name: "portal", pivot: [0, 40, 0] }];
