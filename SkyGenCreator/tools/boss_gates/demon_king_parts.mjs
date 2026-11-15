// tools/boss_gates/demon_king_parts.mjs - the cube list of the Gate of the Demon King (sg:gate_demon_king).
// Units are model pixels (16 = one block), +Y up from the ground, the front is -Z (north): the side the entity
// faces. The gate is an oni temple gate: a basalt plinth; blood-red front pillars and black rear pillars with
// iron bands; a black tie beam and a studded red head beam; a black-tile roof whose eaves curve up toward the
// corners and sweep into four demon horns, hip-ridge caps, oni-gawara (demon ridge tiles) on the ridge ends; a
// black gable carrying a horned skull with one burning eye; iron chains with fire lanterns; and between the
// pillars a huge fanged maw (rounded black lips, crimson gums, ivory teeth, two fangs, two tusks) framing a
// churning lava-and-black portal.
// A part is a solid cube { bone, name, o, s, mat, look?, dens?, hide? } or a one-sided plane { plane, c, w, h,
// sprite } (see wraith_lib). `hide` lists faces that are always covered and get no texture (no uv = not drawn).

// the maw: an elliptical hole (rx, ry) round the portal centre; inner lips out to MID, outer lips out to RX/RY
export const MAW = { cy: 35, rx: 24, ry: 19, mx: 34, my: 24, RX: 46, RY: 28, z0: -12, z1: 6 };
export const PORTAL_CENTRE = [0, MAW.cy, -2];
export const DENS_BIG = 0.5; // big stone/tile surfaces: one texel per 2 px (8 per block, the reference's voxel size)
const BIG = { up: DENS_BIG, down: DENS_BIG }; // big tops and undersides coarse, the thin sides fine
const LIPD = { up: DENS_BIG, down: DENS_BIG, south: DENS_BIG, east: DENS_BIG, west: DENS_BIG }; // only the lips' faces look at you
const STONE = { up: DENS_BIG, down: DENS_BIG, north: DENS_BIG, south: DENS_BIG, east: DENS_BIG, west: DENS_BIG };
const TIER = { ...STONE }; // roof tiers: tile rows are 2 px anyway

export const BONES = [
    { name: "root", pivot: [0, 0, 0], locators: { ground_loc: [0, 8, -30] } },
    { name: "frame", parent: "root", pivot: [0, 7, 0] },
    { name: "maw", parent: "root", pivot: [0, MAW.cy, 0], locators: { maw_loc: [0, 56, -19] } },
    { name: "jaw", parent: "root", pivot: [0, 60, 0] },
    { name: "portal", parent: "root", pivot: [0, MAW.cy, 2], locators: { portal_loc: [0, MAW.cy, -6] } },
    { name: "swirl_a", parent: "portal", pivot: [0, MAW.cy, 0] },
    { name: "swirl_b", parent: "portal", pivot: [0, MAW.cy, -1.6] },
    { name: "core", parent: "portal", pivot: [0, MAW.cy, -3] },
    { name: "roof", parent: "root", pivot: [0, 70, 0], locators: { roof_loc: [0, 100, 0] } },
    { name: "crest", parent: "roof", pivot: [0, 87, -26] },
    { name: "eye", parent: "crest", pivot: [0, 86, -25.5], locators: { eye_loc: [0, 88, -29] } },
    { name: "pupil", parent: "eye", pivot: [0, 86, -27] },
    { name: "chain_p", parent: "root", pivot: [47, 62, -20], locators: { lantern_p_loc: [47, 35, -20] } },
    { name: "chain_n", parent: "root", pivot: [-47, 62, -20], locators: { lantern_n_loc: [-47, 35, -20] } },
];

const PARTS = [];
const r2 = function (v) {
    return Math.round(v * 2) / 2;
};
// Mirrored cubes of these materials share one painted rect (their paint does not depend on the side), which keeps
// the atlas inside 256 x 256; stone, lips and gums are painted in model space and never share.
const SHARE_MATS = new Set(["tooth", "horn", "iron", "chain", "lantern", "red", "black", "bone", "oni"]);
let SIDE = null;
/** A solid cube from corner a to corner b. */
function box(bone, name, a, b, mat, o = {}) {
    const lo = [0, 1, 2].map(function (i) { return Math.min(a[i], b[i]); });
    const hi = [0, 1, 2].map(function (i) { return Math.max(a[i], b[i]); });
    const extra = {};
    if (SIDE && SHARE_MATS.has(mat) && !("share" in o)) {
        const at = name.lastIndexOf(SIDE);
        extra.share = `${name.slice(0, at)}~${name.slice(at + 1)}`;
    }
    PARTS.push({ bone, name, o: lo, s: [0, 1, 2].map(function (i) { return Math.round((hi[i] - lo[i]) * 100) / 100; }), mat, ...extra, ...o });
}
/** The same cube on both sides of the gate (x mirrored); `s` is +1 / -1 inside the callback. */
function pair(fn) {
    for (const s of [1, -1]) {
        SIDE = s > 0 ? "p" : "n";
        fn(s, SIDE);
    }
    SIDE = null;
}
const X = function (s, a, b) {
    return s > 0 ? [a, b] : [-b, -a];
};
const ellipse = function (rx, ry) {
    return function (y) {
        const t = (y - MAW.cy) / ry;
        return Math.abs(t) < 1 ? rx * Math.sqrt(1 - t * t) : 0;
    };
};

// ------------------------------------------------------------------ plinth (root owns these)
box("root", "plinth", [-46, 0, -32], [46, 4, 32], "basalt", { look: "plinth", dens: STONE, hide: ["down"] });
box("root", "dais", [-40, 4, -28], [40, 7, 28], "basalt", { look: "dais", dens: STONE, hide: ["down"] });
box("root", "step", [-15, 0, -37], [15, 3, -32], "basalt", { look: "step", dens: BIG, hide: ["down", "south"] });

// ------------------------------------------------------------------ the maw: stepped elliptical rings in 4 px rows
// (they meet at the centre line, which is a row boundary): deep inner lips round the hole, shallower outer lips
// (a rounded mouth in 3/4 view), a crimson gum ring standing proud, teeth rooted in the gums. Rows from the centre
// line up belong to the jaw (it breathes); its lowest row reaches 1 px down, 0.2 px inset (no crack, no z-fight).
const hole = ellipse(MAW.rx, MAW.ry);
const ROWS = [];
function ring(kind, half, outerW, innerW, z0, z1, mat, opts) {
    for (let y = MAW.cy - half; y < MAW.cy + half; y += 4) {
        const up = MAW.cy <= y;
        const ya = y === MAW.cy ? y - 1 : y;
        const near = Math.min(Math.max(MAW.cy, y), y + 4); // the row's widest point
        const wo = Math.max(4, Math.round(outerW(near)));
        // the opening at the row's middle (rows step into it like voxels), or flush with another ring's same row
        const wi = typeof innerW === "string" ? ROWS.find(function (r) { return r.kind === innerW && r.y1 === y + 4; })?.wo ?? 0 : Math.round(innerW(y + 2));
        const bone = up ? "jaw" : "maw";
        const e = y === MAW.cy ? 0.2 : 0;
        ROWS.push({ kind, y0: ya, y1: y + 4, wi, wo });
        if (wo <= wi) continue;
        if (wi === 0) box(bone, `${kind}_${y}`, [-wo + e, ya, z0 + e], [wo - e, y + 4, z1 - e], mat, opts);
        else
            pair(function (s, k) {
                const [a, b] = X(s, wi + e, wo - e);
                box(bone, `${kind}_${y}_${k}`, [a, ya, z0 + e], [b, y + 4, z1 - e], mat, opts);
            });
    }
}
ring("lip", MAW.my, ellipse(MAW.mx, MAW.my), hole, MAW.z0, MAW.z1, "lip", { dens: LIPD });
ring("rim", MAW.RY, ellipse(MAW.RX, MAW.RY), "lip", MAW.z0 + 4, MAW.z1 - 2, "lip", { dens: LIPD });
ring("gum", MAW.ry + 5, ellipse(MAW.rx + 5, MAW.ry + 5), hole, MAW.z0 - 4, MAW.z0, "gum", { hide: ["south"] });
/** Where the stepped gum edge is above (dir -1) or below (dir +1) the centre at x. */
function gumEdge(x, dir) {
    const rows = ROWS.filter(function (r) {
        const side = dir < 0 ? MAW.cy - 1 <= r.y0 : r.y1 <= MAW.cy;
        return r.kind === "gum" && side && r.wi <= Math.abs(x) && Math.abs(x) <= r.wo;
    });
    return dir < 0 ? Math.min(...rows.map(function (r) { return r.y0; })) : Math.max(...rows.map(function (r) { return r.y1; }));
}

// teeth: three tapering cubes each (root, body, point); upper ones hang from the gums, lower ones rise. The root
// stands 0.4 px proud of the gum's face (no coplanar faces).
function tooth(bone, name, x, dir, len, wide, look = "tooth") {
    const edge = gumEdge(x, dir);
    const zc = MAW.z0 - 1.6;
    const seg = [
        [wide, len * 0.42, 5.6],
        [wide * 0.64, len * 0.34, 3.6],
        [Math.max(1.2, wide * 0.32), len * 0.24, 2],
    ];
    let y = edge - dir * 1.5; // rooted 1.5 px into the gum
    const lean = x === 0 ? 0 : -Math.sign(x) * 0.5; // points lean a touch toward the centre
    seg.forEach(function ([w, h, d], i) {
        const cx = x + lean * i;
        const y1 = y + dir * h;
        box(bone, `${name}_${i}`, [r2(cx - w / 2), r2(Math.min(y, y1)), zc - d / 2], [r2(cx + w / 2), r2(Math.max(y, y1)), zc + d / 2], "tooth", { look, t: [i / 3, (i + 1) / 3], dir, share: `${name.slice(0, 3)}${Math.abs(x)}_${i}`, hide: i === 0 ? ["south", dir < 0 ? "up" : "down"] : ["south"] });
        y = y1;
    });
}
// upper: a jagged row with two great fangs; lower: two tusks among smaller teeth
for (const [x, len, w, look] of [[0, 7, 4.5], [-5, 10, 5], [5, 10, 5], [-10.5, 8, 5], [10.5, 8, 5], [-16, 15, 6.5, "fang"], [16, 15, 6.5, "fang"], [-21, 5, 4], [21, 5, 4]]) {
    tooth("jaw", `ut_${x}`, x, -1, len, w, look);
}
for (const [x, len, w, look] of [[-3.5, 7, 5], [3.5, 7, 5], [-10, 16, 7, "tusk"], [10, 16, 7, "tusk"], [-15.5, 8, 5], [15.5, 8, 5], [-20, 5, 4], [20, 5, 4]]) {
    tooth("maw", `lt_${x}`, x, 1, len, w, look);
}
// side teeth pointing into the hole (2 cubes each)
pair(function (s, k) {
    for (const [dy, bone] of [[-7, "maw"], [7, "jaw"]]) {
        const y = MAW.cy + dy;
        const row = ROWS.find(function (r) {
            return r.kind === "gum" && r.y0 <= y && y < r.y1;
        });
        const xe = row.wi + 1.5; // rooted in the gum
        box(bone, `st_${k}${dy}_0`, [s * xe, y - 2.5, MAW.z0 - 4.4], [s * (xe - 5.5), y + 2.5, MAW.z0 + 0.5], "tooth", { look: "side", t: [0, 0.55] });
        box(bone, `st_${k}${dy}_1`, [s * (xe - 5.5), y - 1, MAW.z0 - 3.4], [s * (xe - 9), y + 1, MAW.z0 - 0.6], "tooth", { look: "side", t: [0.55, 1] });
    }
});

// ------------------------------------------------------------------ the portal: a back plate and three spinning
// layers (alpha-cut discs; the idle animation turns them against each other)
PARTS.push({ bone: "portal", name: "portal_back", plane: "x", c: [0, MAW.cy, 2], w: 52, h: 42, tw: 26, th: 21, sprite: "portal_back" });
PARTS.push({ bone: "swirl_a", name: "swirl_a", plane: "x", c: [0, MAW.cy, 0], w: 44, h: 44, sprite: "swirl_a" });
PARTS.push({ bone: "swirl_b", name: "swirl_b", plane: "x", c: [0, MAW.cy, -1.6], w: 36, h: 36, sprite: "swirl_b" });
PARTS.push({ bone: "core", name: "core", plane: "x", c: [0, MAW.cy, -3], w: 14, h: 14, sprite: "core" });

// ------------------------------------------------------------------ pillars: red lacquer in front, black behind
pair(function (s, k) {
    box("frame", `foot_f${k}`, [X(s, 30, 42)[0], 7, -26], [X(s, 30, 42)[1], 13, -14], "iron", { look: "foot", hide: ["down"] });
    box("frame", `shaft_f${k}`, [X(s, 32, 40)[0], 13, -24], [X(s, 32, 40)[1], 62, -16], "red", { look: "pillar", hide: ["up", "down"] });
    box("frame", `band_lo_f${k}`, [X(s, 31.5, 40.5)[0], 21, -24.5], [X(s, 31.5, 40.5)[1], 24, -15.5], "black", { look: "band" });
    box("frame", `band_hi_f${k}`, [X(s, 31.5, 40.5)[0], 50, -24.5], [X(s, 31.5, 40.5)[1], 54, -15.5], "black", { look: "band" });
    PARTS.push({ bone: "frame", name: `ofuda_${k}`, plane: "x", c: [s * 36, 37, -24.6], w: 5, h: 15, sprite: "ofuda", tw: 5, th: 15, flip: s < 0 });
    box("frame", `foot_b${k}`, [X(s, 30, 42)[0], 7, 14], [X(s, 30, 42)[1], 13, 26], "iron", { look: "foot", hide: ["down"], dens: 0.5 });
    box("frame", `shaft_b${k}`, [X(s, 32, 40)[0], 13, 16], [X(s, 32, 40)[1], 62, 24], "black", { look: "pillar", hide: ["up", "down"], dens: 0.5 });
    box("frame", `band_b${k}`, [X(s, 31.5, 40.5)[0], 50, 15.5], [X(s, 31.5, 40.5)[1], 54, 24.5], "red", { look: "band" });
    // side tie beams (pillar to pillar, over the maw's flanks)
    box("frame", `side_beam_${k}`, [X(s, 33, 39)[0], 57, -16], [X(s, 33, 39)[1], 62, 16], "black", { look: "beam", hide: ["up"], dens: 0.5 });
});
// the black tie beam (nuki) through the front pillars, from which the upper jaw hangs; a plain one behind
box("frame", "nuki", [-46, 58, -23], [46, 62, -17], "black", { look: "nuki", dens: BIG });
box("frame", "nuki_b", [-44, 58, 17], [44, 62, 23], "black", { look: "nuki", dens: 0.5 });
// the red head beam with upturned ends, iron studs along its face
box("frame", "beam", [-50, 62, -25], [50, 67, -15], "red", { look: "beam", dens: { ...BIG, south: DENS_BIG } });
pair(function (s, k) {
    box("frame", `beam_tip_${k}`, [X(s, 45, 52)[0], 67, -25], [X(s, 45, 52)[1], 70, -15], "red", { look: "tip", hide: ["down"] });
});
box("frame", "beam_b", [-48, 62, 15], [48, 66, 23], "black", { look: "beam", dens: 0.5 });
for (const x of [-44, -33, -22, -11, 0, 11, 22, 33, 44]) box("frame", `stud_${x}`, [x - 1, 63.5, -26], [x + 1, 65.5, -25], "iron", { look: "stud", hide: ["south"], share: "stud" });
// brackets (masugumi) carrying the roof above each pillar, front and back
pair(function (s, k) {
    box("frame", `bracket_f${k}`, [X(s, 31, 41)[0], 67, -27], [X(s, 31, 41)[1], 70, -13], "black", { look: "bracket", hide: ["up", "down"] });
    box("frame", `bracket_b${k}`, [X(s, 31, 41)[0], 66, 13], [X(s, 31, 41)[1], 70, 27], "black", { look: "bracket", hide: ["up", "down"] });
});

// ------------------------------------------------------------------ roof: the eave slab, its edges stepping up toward
// the corners (the pagoda curve), three tiers rising ever steeper, the ridge with its demon tiles, hip-ridge caps
// on every tier corner, and the eave corners sweeping up into demon horns
box("roof", "eave", [-44, 70, -28], [44, 73, 28], "tile", { look: "eave", dens: BIG });
for (const sz of [1, -1]) {
    const f = sz < 0 ? "f" : "b";
    const Z = function (a, b) {
        return sz > 0 ? [a, b] : [-b, -a];
    };
    box("roof", `eave_${f}a`, [-26, 70, Z(28, 34)[0]], [26, 73, Z(28, 34)[1]], "tile", { look: "eave", dens: BIG });
    pair(function (s, k) {
        box("roof", `eave_${f}b${k}`, [X(s, 26, 36)[0], 71.5, Z(28, 34)[0]], [X(s, 26, 36)[1], 74.5, Z(28, 34)[1]], "tile", { look: "eave", dens: BIG });
        box("roof", `eave_${f}c${k}`, [X(s, 36, 45)[0], 73, Z(28, 34)[0]], [X(s, 36, 45)[1], 76, Z(28, 34)[1]], "tile", { look: "eave", dens: BIG });
        box("roof", `eave_s${f}b${k}`, [X(s, 44, 50)[0], 71.5, Z(14, 22)[0]], [X(s, 44, 50)[1], 74.5, Z(14, 22)[1]], "tile", { look: "eave", dens: BIG });
        box("roof", `eave_s${f}c${k}`, [X(s, 44, 50)[0], 73, Z(22, 28)[0]], [X(s, 44, 50)[1], 76, Z(22, 28)[1]], "tile", { look: "eave", dens: BIG });
    });
}
pair(function (s, k) {
    box("roof", `eave_sa${k}`, [X(s, 44, 50)[0], 70, -14], [X(s, 44, 50)[1], 73, 14], "tile", { look: "eave", dens: BIG });
});
// concave: the tiers step in by about the same, but each rises higher than the one below
box("roof", "tier1", [-36, 73, -22], [36, 78, 22], "tile", { look: "tier", dens: TIER, hide: ["down"] });
box("roof", "tier2", [-28, 78, -16], [28, 85, 16], "tile", { look: "tier", dens: TIER, hide: ["down"] });
box("roof", "tier3", [-21, 85, -10], [21, 94, 10], "tile", { look: "tier", dens: TIER, hide: ["down"] });
box("roof", "ridge", [-23, 94, -4], [23, 100, 4], "black", { look: "ridge", dens: BIG, hide: ["down"] });
pair(function (s, k) {
    box("roof", `oni_${k}`, [X(s, 23, 29)[0], 93, -5.5], [X(s, 23, 29)[1], 103, 5.5], "oni", { hide: ["down"] });
    box("roof", `oni_horn_${k}`, [X(s, 26.5, 28.5)[0], 103, -1], [X(s, 26.5, 28.5)[1], 107, 1], "horn", { t: [0.55, 1] });
});
// hip-ridge caps and the eave-corner horns (they sweep out before they rise, then curl back in)
const CAPS = [[35, 21, 78, 80.5], [27, 15, 85, 87.5], [20, 9, 94, 96.5]];
const HORN = [[48, 31, 74.5, 78.5, 6], [50.5, 33.5, 77, 81, 5.5], [52.5, 35.5, 80, 85, 5], [54, 37, 84, 89.5, 4.5], [54.5, 37.5, 89, 94, 4], [54, 37, 93.5, 97.5, 3.2], [53, 36, 97, 100.5, 2.4], [51.5, 34.5, 100, 102.5, 1.6]];
for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
        const k = `${sx > 0 ? "p" : "n"}${sz > 0 ? "b" : "f"}`;
        CAPS.forEach(function ([cx, cz, y0, y1], i) {
            box("roof", `cap_${k}${i}`, [sx * cx - 2, y0, sz * cz - 2], [sx * cx + 2, y1, sz * cz + 2], "black", { look: "cap", share: "cap", hide: ["down"] });
        });
        HORN.forEach(function ([cx, cz, y0, y1, w], i) {
            const t = [i / HORN.length, (i + 1) / HORN.length];
            box("roof", `horn_${k}${i}`, [sx * cx - w / 2, y0, sz * cz - w / 2], [sx * cx + w / 2, y1, sz * cz + w / 2], i === 0 ? "tile" : "horn", i === 0 ? { look: "corner", share: "horn_corner" } : { t, share: `horn_${i}` });
        });
    }
}

// ------------------------------------------------------------------ the crest: a black gable (red-rimmed) carrying
// a horned skull with one burning eye (its slit pupil wanders, the orb throbs)
// (each gable step reaches back into the roof tier behind it, so it sits on the roof rather than floating)
for (const [y0, y1, w, z1] of [[78, 85, 26, -15], [85, 91, 21, -9], [91, 97, 15, -3], [97, 102, 8, -3]]) {
    box("crest", `gable_${y0}`, [-w, y0, -21], [w, y1, z1], "gable", { dens: { up: 0.5, down: 0.5, east: 0.5, west: 0.5, south: 0.5 } });
}
box("crest", "jaw", [-8, 76, -30], [8, 81, -21], "bone", { look: "muzzle" });
box("crest", "socket", [-5, 81, -25], [5, 91, -20], "socket", { hide: ["south"] });
box("crest", "cranium", [-13, 91, -30], [13, 98, -20], "bone", { look: "cranium" });
box("crest", "crown", [-10, 98, -29], [10, 101, -21], "bone", { look: "cranium", hide: ["down"] });
box("crest", "crown_top", [-6, 101, -28], [6, 103, -22], "bone", { look: "cranium", hide: ["down"] });
pair(function (s, k) {
    // the cheekbones taper toward the jaw
    box("crest", `cheek_${k}`, [X(s, 5, 13)[0], 85, -29], [X(s, 5, 13)[1], 91, -21], "bone", { look: "cheek" });
    box("crest", `cheek_lo_${k}`, [X(s, 5, 11)[0], 81, -29], [X(s, 5, 11)[1], 85, -21], "bone", { look: "cheek_lo" });
    box("crest", `brow_o_${k}`, [X(s, 6, 13.5)[0], 91.5, -31.5], [X(s, 6, 13.5)[1], 95, -28], "bone", { look: "brow" });
    box("crest", `brow_i_${k}`, [X(s, 0.5, 6)[0], 89.5, -31.5], [X(s, 0.5, 6)[1], 93, -28], "bone", { look: "brow" });
    for (const x of [2.5, 6]) box("crest", `fang_${k}${x}`, [s * x - 0.9, 73, -30.4], [s * x + 0.9, 76.5, -28.6], "tooth", { look: "tooth", t: [0.4, 1], dir: -1 });
    // temple horns: out, up, curling in (ivory tips)
    const H = [[15, 92, 98, 5, 6], [18.5, 95, 101, 4.5, 5], [21, 99, 104, 4, 4], [22.5, 103, 107, 3.5, 3.5], [22.5, 106, 109, 2.6, 2.6], [21.5, 108.5, 111, 1.8, 1.8]];
    H.forEach(function ([cx, y0, y1, w, d], i) {
        box("crest", `skull_horn_${k}${i}`, [s * cx - w / 2, y0, -25 - d / 2], [s * cx + w / 2, y1, -25 + d / 2], "horn", { t: [i / H.length, (i + 1) / H.length] });
    });
});
box("eye", "orb", [-4, 82, -27], [4, 90, -24], "eye");
box("pupil", "slit", [-1, 83, -27.4], [1, 89, -27], "pupil", { hide: ["south"] });

// ------------------------------------------------------------------ chains (6 links, alternating) and lanterns
pair(function (s, k) {
    const bone = `chain_${k}`;
    const cx = s * 47;
    for (let i = 0; i < 6; i++) {
        const top = 62 - 3.5 * i;
        const [w, d] = i % 2 ? [1, 3] : [3, 1];
        box(bone, `link_${k}${i}`, [cx - w / 2, top - 4.5, -20 - d / 2], [cx + w / 2, top, -20 + d / 2], "chain");
    }
    box(bone, `lamp_cap_${k}`, [cx - 3.5, 37, -23.5], [cx + 3.5, 40, -16.5], "iron", { look: "cap" });
    box(bone, `lamp_${k}`, [cx - 2.5, 30.5, -22.5], [cx + 2.5, 37, -17.5], "lantern");
    box(bone, `lamp_base_${k}`, [cx - 3, 29, -23], [cx + 3, 30.5, -17], "iron", { look: "cap" });
    box(bone, `lamp_tip_${k}`, [cx - 1, 27, -21], [cx + 1, 29, -19], "iron", { look: "stud" });
});

export { PARTS };
