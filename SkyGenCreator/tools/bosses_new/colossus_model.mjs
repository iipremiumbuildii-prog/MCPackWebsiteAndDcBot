// tools/bosses_new/colossus_model.mjs - the cube list of the Seedstone Colossus (sg:boss_colossus) and of the fireball
// its chest maw spits (sg:colossus_shard). Pure data, read by draw_colossus.mjs (geometry + atlas) and nothing else.
//
// Raw Bedrock geometry coordinates, 1 unit = 1/16 block, +Y up, the FRONT is the north face (-Z), raw +X is the
// entity's LEFT. Left-side parts are written once (`side(...)`) and mirrored to the right; a mirrored copy reuses the
// left copy's painted faces with the UVs flipped, so both sides share atlas space.
// Rotation signs (raw): +X tips a part's top toward the front, -X toward the back; on a left part +Z tips its top
// outward (and drops its outer edge), -Z raises its outer end.
//
// The build: a hunched forge titan about 4 blocks tall before the client scale (colossus.entity.json scales it 1.2).
// Pillar legs with spiked knees and iron claws, a belted pelvis, a barrel chest of cracked basalt seedstone with a
// FURNACE MAW in the middle - a white-hot heart behind two fanged iron jaws (bones maw_upper / maw_lower, hinged on
// the chest_maw frame) that open when it spits a molten chunk - a low skull thrust forward under a heavy V brow with
// slit eyes, an underbite jaw with tusks, charred horns that sweep out, up and hook FORWARD to ember points, gorilla
// arms under pauldrons that each bristle with a fan of stepped spikes, a blade off each bracer, spiked anvil fists
// with molten seams, a row of stepped iron spines raking back down the hump, forge chimneys at the back corners and
// one seedstone chunk circling beside each upper arm (the only teal left on it: the cool counterpoint, kept small).
// Silhouette rule: the horns are the peak; the spines and shoulder spikes stay below them.

// ---------------------------------------------------------------- bones
// `rotation` on a bone is the rest pose (the hunch); animations add to it.
export const BONES = [
    { name: "root", pivot: [0, 0, 0], locators: { ground: [0, 0.5, -16], aura: [0, 30, 0] } },
    { name: "leg_l", parent: "root", pivot: [7.5, 21, 0] },
    { name: "shin_l", parent: "leg_l", pivot: [7.5, 13, -0.5], locators: { foot_l: [7.5, 0.5, -3] } },
    { name: "waist", parent: "root", pivot: [0, 21, 0] },
    { name: "chest", parent: "waist", pivot: [0, 25, 0], rotation: [21, 0, 0], locators: { vent_l: [9, 57, 7], vent_r: [-9, 57, 7] } },
    // the heart and the furnace maw round it share one centre, [0, 38, -10] (the pivot of both bones); the maw opens
    // with maw_upper -X and maw_lower +X
    { name: "core", parent: "chest", pivot: [0, 38, -10], locators: { core: [0, 38, -14] } },
    { name: "chest_maw", parent: "chest", pivot: [0, 38, -10], locators: { maw: [0, 38, -16] } },
    { name: "maw_upper", parent: "chest_maw", pivot: [0, 43, -11.5] },
    { name: "maw_lower", parent: "chest_maw", pivot: [0, 33.5, -11.5] },
    { name: "ridge", parent: "chest", pivot: [0, 40, 9], locators: { ridge_top: [0, 58, 12] } },
    { name: "head", parent: "chest", pivot: [0, 50, -6], rotation: [-17, 0, 0], locators: { crown: [0, 63, -11] } },
    { name: "jaw", parent: "head", pivot: [0, 53, -5], rotation: [6, 0, 0], locators: { mouth: [0, 51, -17] } },
    { name: "arm_l", parent: "chest", pivot: [16, 45, -1], rotation: [-25, 0, -10] },
    { name: "pauldron_l", parent: "arm_l", pivot: [12, 47, -1], rotation: [0, 0, 22] },
    { name: "forearm_l", parent: "arm_l", pivot: [17.5, 32, -1], locators: { fist_l: [17.5, 10, -1] } },
    { name: "orbit_l", parent: "chest", pivot: [30, 40, 0] },
];

// ---------------------------------------------------------------- parts
// A cube: { bone, name, o: origin, s: size, mat, look, feat?, hidden?, rot?, piv?, side?, seg? }
//   mat: stone | iron | bronze | glow | chunk | horn  (painters in colossus_paint*.mjs)
//   look: the painter variant; faces with the same mat+look(+seg)+face+size share one atlas rect
//   feat: per-face painted features, in the face's own texel space (see colossus_paint.mjs)
//   hidden: faces that never show (inside another cube) -> one tiny shared dark rect
//   seg: [i, n] - stretch i of an n-stretch tapering limb (limb() below); shading runs root -> tip across them
// A sprite plane: { bone, name, plane: "x"|"z", c: centre, w, h, sprite } (one textured face, alpha-cut)
export const PARTS = [];
const add = (bone, name, o, s, mat, look, x = {}) => PARTS.push({ bone, name, o, s, mat, look, ...x });
const side = (bone, name, o, s, mat, look, x = {}) => add(bone, name, o, s, mat, look, { ...x, side: "l" });
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * A tapering limb along a path of points (spikes, horns, fangs, tusks): one square-section cube per stretch from
 * pts[i] to pts[i + 1], ts[i] thick, built along +Y and turned about its start so its long axis follows the stretch
 * (raw direction of +Y under rotation [rx, 0, rz] = [sin rz cos rx, cos rz cos rx, -sin rx]). Each stretch reaches
 * back into the one before by half the thickness before it, so the bends never gap, and each is thinner than the
 * last, so the limb steps down to its point - the stepped pixel-art spike.
 */
function limb(put, bone, name, pts, ts, mat, look, extra = {}) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        const d = b.map((v, k) => v - a[k]);
        const len = Math.hypot(...d);
        const [dx, dy, dz] = d.map((v) => v / len);
        const rot = [r1((-Math.asin(dz) * 180) / Math.PI), 0, r1((Math.atan2(dx, dy) * 180) / Math.PI)];
        const t = ts[i];
        const back = i ? Math.min(ts[i - 1] * 0.5, len * 0.5) : 0;
        put(bone, `${name}${i}`, [a[0] - t / 2, a[1] - back, a[2] - t / 2], [t, len + back, t], mat, look, { rot, piv: a, seg: [i, n], hidden: ["down"], share: "sides", ...extra });
    }
}
// a straight stepped spike from `root` along `dir`: lens[i] long, ts[i] thick
function spike(put, bone, name, root, dir, lens, ts, mat = "iron", look = "spike", extra = {}) {
    const l = Math.hypot(...dir);
    const pts = [root];
    for (const len of lens) pts.push(pts[pts.length - 1].map((v, k) => v + (dir[k] / l) * len));
    limb(put, bone, name, pts, ts, mat, look, extra);
}

// legs (left; mirrored): a stepped spike thrust forward off each knee plate
side("leg_l", "thigh", [3, 13, -4.5], [9, 9, 9], "stone", "thigh", { hidden: ["up", "down"], share: "pairs" });
side("leg_l", "hip_plate", [11.5, 14, -4], [2, 7, 8], "iron", "plate");
side("shin_l", "shin", [2, 4, -5.5], [11, 10, 11], "stone", "shin", { hidden: ["down"], share: "pairs" });
side("shin_l", "knee", [3.5, 11, -7], [8, 5, 3], "iron", "knee");
spike(side, "shin_l", "knee_spike", [7.5, 13.5, -8], [0.12, 0.62, -1], [3, 3, 3.5], [3, 2, 1], "iron", "hot_spike");
side("shin_l", "shin_guard", [3.5, 4.5, -6.5], [8, 6, 1], "iron", "guard", { hidden: ["south"] });
side("shin_l", "foot", [1, 0, -8], [13, 4, 15], "stone", "foot", { hidden: ["down"] });
side("shin_l", "toe_in", [1.5, 0, -10.5], [3.5, 3, 3], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "toe_mid", [5.75, 0, -11], [3.5, 3.5, 3.5], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "toe_out", [10, 0, -10.5], [3.5, 3, 3], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "heel", [5, 0, 6.5], [5, 3, 2.5], "iron", "claw", { hidden: ["down", "north"] });

// the root bone owns one small cube, buried in the pelvis and never seen (every face on the shared hidden rect): a
// root bone must own cubes
add("root", "root_anchor", [-1, 18, -1], [2, 2, 2], "stone", "anchor", { hidden: ["north", "south", "east", "west", "up", "down"] });

// pelvis: belt, buckle, layered tassets front and back
add("waist", "pelvis", [-11, 17, -6.5], [22, 9, 13], "stone", "pelvis", { hidden: ["up", "down"], share: "pairs" });
add("waist", "belt", [-12, 21, -7.5], [24, 3, 15], "iron", "belt", { hidden: ["up", "down"], share: "pairs" });
add("waist", "buckle", [-3.5, 19.5, -8.5], [7, 6, 1.5], "bronze", "buckle", { hidden: ["south"] });
side("waist", "tasset", [3, 14, -8.5], [7.5, 8, 1.5], "iron", "tasset", { rot: [-10, 0, 0], piv: [6.75, 22, -7.75] });
add("waist", "apron", [-3, 11, -8.2], [6, 9, 1], "iron", "apron", { rot: [-6, 0, 0], piv: [0, 20, -7.7], hidden: ["south"] });
add("waist", "rear_plate", [-6, 14, 6.5], [12, 8, 1.5], "iron", "tasset", { rot: [10, 0, 0], piv: [0, 22, 7.25] });

// torso: the cracks of forge light run out of the maw (colossus_paint.mjs), dimmer the further out they reach
add("chest", "abdomen", [-9, 25, -6.5], [18, 9, 13], "stone", "abdomen", { hidden: ["up", "down"] });
add("chest", "chest", [-14, 33, -9], [28, 15, 18], "stone", "chest", {
    // the furnace pit behind the maw: texel box on the north face (x from the entity's right edge), raw x -6..6, y 33..43
    feat: { north: [{ kind: "corepit", x: 8, y: 5, w: 12, h: 10 }], south: [{ kind: "vent", x: 8, y: 3, w: 12, h: 6 }] },
});
add("chest", "hump", [-11, 44, -1], [22, 7, 12], "stone", "hump", { hidden: ["down", "north"] });
add("chest", "collar", [-8, 47, -7.5], [16, 3, 12], "iron", "collar", { hidden: ["down"] });
side("chest", "chimney", [7, 45, 5], [4, 10, 4], "iron", "chimney", { hidden: ["down"] });
side("chest", "chimney_cap", [6.5, 54.5, 4.5], [5, 1.5, 5], "bronze", "cap");

// the stepped iron spines down the hump (own bone: they shudder on the slam and shatter on death): a tall one rising
// behind the head, two raking back down the spine, and one flaring out at each side of the first
spike(add, "ridge", "spine_a", [0, 50, 1], [0, 0.8, 1], [5, 4.5, 4], [4.5, 2.5, 1]);
spike(add, "ridge", "spine_b", [0, 46, 7], [0, 0.55, 1], [4.5, 3.5, 3.5], [4, 2, 1]);
spike(add, "ridge", "spine_c", [0, 40.5, 9.5], [0, 0.3, 1], [3.5, 3, 2.5], [3.5, 2, 1]);
spike(side, "ridge", "spine_side", [6, 49.5, 2], [0.45, 0.8, 1], [3.5, 3.5], [3, 1]);

// the heart (own bone: it pulses) - a molten diamond in the pit burning in rings (deep red rim, orange, yellow) round a
// small white-hot diamond-cut heart, so the maw reads as a throat going down into the fire, not a flat white emblem
add("core", "core_orb", [-3.5, 34.5, -9.5], [7, 7, 0.5], "glow", "core", { rot: [0, 0, 45], piv: [0, 38, -9.25], hidden: ["south"] });
add("core", "core_heart", [-2, 36, -10.25], [4, 4, 0.75], "glow", "heart", { rot: [0, 0, 45], piv: [0, 38, -9.875], hidden: ["south"] });

// the furnace maw round the heart, nearly flush with the chest: an angry V brow of iron over it and a sill under it
// (chest_maw), and two fanged jaws hinged under the brow and on the sill (maw_upper opens with -X, maw_lower with +X);
// closed, the fangs interlock in front of the heart (never touching: upper at x 2.5 and 5.75, lower at 0 and 4.5) and
// its light shows between them
side("chest_maw", "maw_brow", [0, 43, -12.5], [9.5, 3, 3.5], "iron", "lintel", { rot: [0, 0, -14], piv: [0, 44.5, -10.75], hidden: ["south"] });
add("chest_maw", "maw_sill", [-6.5, 31, -12], [13, 2.5, 3], "iron", "sill", { hidden: ["south"] });
add("maw_upper", "maw_top", [-6, 41.5, -12.25], [12, 1.5, 1.5], "iron", "jaw_top", { hidden: ["south"] });
spike(side, "maw_upper", "maw_fang", [2.5, 42, -11.5], [0, -1, 0], [3.5, 2.25], [2, 1.25], "iron", "fang");
spike(side, "maw_upper", "maw_tooth", [5.75, 42, -11.5], [0, -1, 0], [2.5], [1.25], "iron", "fang");
add("maw_lower", "maw_bottom", [-6, 33.5, -12.25], [12, 1.5, 1.5], "iron", "jaw_bottom", { hidden: ["south"] });
spike(side, "maw_lower", "maw_fang", [4.5, 34.5, -11.5], [0, 1, 0], [3, 1.5], [2, 1.25], "iron", "fang");
spike(add, "maw_lower", "maw_tooth", [0, 34.5, -11.5], [0, 1, 0], [2.5], [1.5], "iron", "fang");

// head: skull, a heavy V brow over slit eyes, cheek plates, charred horns that sweep out, up and hook forward to
// ember points, an underbite jaw with two tusks
add("head", "skull", [-6.5, 51, -15.5], [13, 10, 11.5], "stone", "skull", { hidden: ["south"], showDown: true });
side("head", "brow", [0, 57.5, -17.5], [7.5, 3, 5.5], "iron", "brow", { rot: [6, 0, -15], piv: [0, 59, -15] });
side("head", "eye", [1, 56.2, -16.2], [4, 1, 0.5], "glow", "eye", { rot: [0, 0, -15], piv: [0, 57, -16], hidden: ["south"] });
side("head", "cheek", [6.5, 51.5, -14.5], [1.5, 6, 8], "iron", "cheek");
limb(side, "head", "horn", [[5, 58.5, -11], [9.5, 59.5, -11], [13.5, 61.5, -11.5], [15.5, 65, -13.5], [15, 67.5, -17.5], [12.5, 68, -21.5]], [4.5, 3.75, 3, 2.25, 1.5], "horn", "horn");
add("jaw", "jaw", [-6, 47.5, -17], [12, 5.5, 11], "stone", "jaw", { hidden: ["south"] });
limb(side, "jaw", "tusk", [[4, 51, -16.5], [5.25, 53.5, -17.25], [7.25, 55, -17.75]], [2, 1.25], "horn", "tusk");

// arms (left; mirrored): a pauldron bristling with two stepped spikes, stone arm, bracer with a blade thrust out of it,
// anvil fist with molten seams between three spiked knuckles
side("pauldron_l", "pauldron", [11, 42, -8], [12, 9, 16], "iron", "pauldron", { share: "pairs" });
side("pauldron_l", "pauldron_rim", [10.5, 41, -8.5], [13, 1.5, 17], "bronze", "rim", { hidden: ["up"] });
side("pauldron_l", "pauldron_lame", [11.5, 37.5, -6.5], [11, 4, 13], "iron", "lame", { hidden: ["up"], share: "pairs" });
// a fan of three stepped spikes, each tapering in three steps to a 1-texel point with a forge-hot tip: a tall one
// flaring out, one raking forward, one raking back
spike(side, "pauldron_l", "shoulder_spike", [17, 50.5, -1], [0.35, 1, 0], [3.5, 3.5, 4.5], [4, 2.25, 1], "iron", "hot_spike");
spike(side, "pauldron_l", "shoulder_fore", [15, 50.5, -5.5], [0.25, 1, -0.6], [3, 2.5, 3], [3, 1.75, 1], "iron", "hot_spike");
spike(side, "pauldron_l", "shoulder_aft", [17.5, 50.5, 4.5], [0.35, 1, 0.65], [3, 2.5, 3], [3, 1.75, 1], "iron", "hot_spike");
side("arm_l", "upper_arm", [13, 31, -4.5], [9, 12, 9], "stone", "upper", { hidden: ["up", "down"], share: "pairs" });
side("forearm_l", "forearm", [13, 21, -4.5], [9, 11, 9], "stone", "forearm", { hidden: ["up", "down"], share: "pairs" });
side("forearm_l", "bracer", [12.5, 24, -5], [10, 6, 10], "iron", "bracer", { hidden: ["up", "down"], share: "sides" });
spike(side, "forearm_l", "blade", [21.5, 28, 0.5], [1, 1.2, 0.45], [4, 3.5, 4], [3, 2, 1], "iron", "hot_spike");
side("forearm_l", "fist", [11, 9.5, -7], [13, 11.5, 14], "stone", "fist", { showDown: true });
// three knuckles with a one-texel gap between them over the fist's seams (fist texel columns 4 and 8), each thrusting
// a short iron spike forward
for (const [i, [x, w]] of [[11.5, 3.5], [16, 3], [20, 3.5]].entries()) {
    side("forearm_l", `knuckle${i}`, [x, 11, -8.2], [w, 3.5, 1.5], "iron", "knuckle", { hidden: ["south"] });
    spike(side, "forearm_l", `knuckle_spike${i}_`, [x + w / 2, 12.75, -7.5], [0, 0.25, -1], [3], [1.25], "iron", "stud");
}
side("forearm_l", "thumb", [9.5, 13.5, -5.5], [1.5, 5, 5.5], "stone", "thumb", { hidden: ["west"] });

// one seedstone chunk circling beside each shoulder: dark seedstone split open over a teal seed core. The orbit bone
// turns about x 30, so the chunk circles 3 units round it beside the upper arm, below the shoulder line.
side("orbit_l", "shard_a", [30.5, 38, -2.5], [5, 4.5, 5], "chunk", "seed", { rot: [12, 20, 10], piv: [33, 40.25, 0] });

// ---------------------------------------------------------------- the thrown fireball (sg:colossus_shard)
// A gob of the molten heart spat out of the chest maw: three crossed slabs make a rough voxel ball 8 across (a bit
// over the 0.45-block hit box) and a cube turned corner-out through them throws off flame points, so it never reads as
// a cube while it tumbles. All forge glow (fire painter): a black-red crust breaking up over orange and white-hot
// magma, hottest in the middle of every face. No teal: the seedstone look stays on the chunks circling the boss.
export const SHARD_BONES = [{ name: "shard", pivot: [0, 3, 0], locators: { trail: [0, 3, 0] } }];
export const SHARD_PARTS = [
    { bone: "shard", name: "ball_x", o: [-4, 0.5, -2.5], s: [8, 5, 5], mat: "fire", look: "ball" },
    { bone: "shard", name: "ball_y", o: [-2.5, -1, -2.5], s: [5, 8, 5], mat: "fire", look: "ball" },
    { bone: "shard", name: "ball_z", o: [-2.5, 0.5, -4], s: [5, 5, 8], mat: "fire", look: "ball" },
    { bone: "shard", name: "flare", o: [-3, 0, -3], s: [6, 6, 6], mat: "fire", look: "flare", rot: [45, 35, 0], piv: [0, 3, 0] },
];

// ---------------------------------------------------------------- mirroring
const flipName = (n) => n.replace(/_l$/, "_r");
export function mirrorBone(b) {
    const out = { ...b, name: flipName(b.name), pivot: [-b.pivot[0], b.pivot[1], b.pivot[2]] };
    if (b.parent) out.parent = flipName(b.parent);
    if (b.rotation) out.rotation = [b.rotation[0], -b.rotation[1], -b.rotation[2]];
    if (b.locators) out.locators = Object.fromEntries(Object.entries(b.locators).map(([k, [x, y, z]]) => [flipName(k), [-x, y, z]]));
    return out;
}
export function mirrorPart(p) {
    const q = { ...p, bone: flipName(p.bone), mirrored: true };
    if (p.plane) q.c = [-p.c[0], p.c[1], p.c[2]];
    else q.o = [-(p.o[0] + p.s[0]), p.o[1], p.o[2]];
    if (p.rot) {
        q.rot = [p.rot[0], -p.rot[1], -p.rot[2]];
        q.piv = [-p.piv[0], p.piv[1], p.piv[2]];
    }
    return q;
}

/** Every bone of the colossus, left bones followed by their mirrored right twins. */
export function allBones() {
    const out = [];
    for (const b of BONES) {
        out.push(b);
        if (b.name.endsWith("_l")) out.push(mirrorBone(b));
    }
    return out;
}

/** Every part of the colossus, with the right-side copies. */
export function allParts() {
    const out = [];
    for (const p of PARTS) {
        const base = { ...p };
        delete base.side;
        out.push(base);
        if (p.side === "l") out.push(mirrorPart(base));
    }
    return out;
}
