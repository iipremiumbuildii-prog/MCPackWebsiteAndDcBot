// tools/bosses_new/colossus_model.mjs - the cube list of the Seedstone Colossus (sg:boss_colossus) and of its thrown
// seedstone chunk (sg:colossus_shard). Pure data, read by draw_colossus.mjs (geometry + atlas) and nothing else.
//
// Raw Bedrock geometry coordinates, 1 unit = 1/16 block, +Y up, the FRONT is the north face (-Z), raw +X is the
// entity's LEFT. Left-side parts are written once (`side(...)`) and mirrored to the right; a mirrored copy reuses the
// left copy's painted faces with the UVs flipped, so both sides share atlas space.
// Rotation signs (raw): +X tips a part's top toward the front, -X toward the back; on a left part +Z tips its top
// outward (and drops its outer edge), -Z raises its outer end.
//
// The build: a hunched forge titan about 4 blocks tall before the client scale (colossus.entity.json scales it 1.2).
// Pillar legs with iron claws, a belted pelvis, a barrel chest of cracked basalt seedstone split open over a white-hot
// heart, a horned head raised clear of the shoulders (heavy brow, underbite jaw with tusks, thick bronze bull horns
// that sweep out and curl up to a hot point), gorilla arms under stepped pauldrons ending in anvil
// fists with molten seams between the knuckles, a ridge of teal seed crystals raking back low along the spine, forge
// chimneys at the back corners and one seedstone chunk circling beside each upper arm.
// Silhouette rule: the horns are the peak; nothing on the back or shoulders rises above the brow.

// ---------------------------------------------------------------- bones
// `rotation` on a bone is the rest pose (the hunch); animations add to it.
export const BONES = [
    { name: "root", pivot: [0, 0, 0], locators: { ground: [0, 0.5, -16], aura: [0, 30, 0] } },
    { name: "leg_l", parent: "root", pivot: [7.5, 21, 0] },
    { name: "shin_l", parent: "leg_l", pivot: [7.5, 13, -0.5], locators: { foot_l: [7.5, 0.5, -3] } },
    { name: "waist", parent: "root", pivot: [0, 21, 0] },
    { name: "chest", parent: "waist", pivot: [0, 25, 0], rotation: [12, 0, 0], locators: { vent_l: [9, 57, 7], vent_r: [-9, 57, 7] } },
    { name: "core", parent: "chest", pivot: [0, 38, -10], locators: { core: [0, 38, -14] } },
    { name: "ridge", parent: "chest", pivot: [0, 40, 9], locators: { ridge_top: [0, 47, 16] } },
    { name: "head", parent: "chest", pivot: [0, 50, -6], rotation: [-8, 0, 0], locators: { crown: [0, 62.5, -10] } },
    { name: "jaw", parent: "head", pivot: [0, 53, -5], locators: { mouth: [0, 51, -17] } },
    { name: "arm_l", parent: "chest", pivot: [16, 45, -1], rotation: [-16, 0, -10] },
    { name: "pauldron_l", parent: "arm_l", pivot: [12, 47, -1], rotation: [0, 0, 22] },
    { name: "forearm_l", parent: "arm_l", pivot: [17.5, 32, -1], locators: { fist_l: [17.5, 10, -1] } },
    { name: "orbit_l", parent: "chest", pivot: [30, 40, 0] },
];

// ---------------------------------------------------------------- parts
// A cube: { bone, name, o: origin, s: size, mat, look, feat?, hidden?, rot?, piv?, side? }
//   mat: stone | iron | bronze | glow | chunk  (painters in colossus_paint.mjs)
//   look: the painter variant; faces with the same mat+look+face+size share one atlas rect
//   feat: per-face painted features, in the face's own texel space (see colossus_paint.mjs)
//   hidden: faces that never show (inside another cube) -> one tiny shared dark rect
// A sprite plane: { bone, name, plane: "x"|"z", c: centre, w, h, sprite } (one textured face, alpha-cut)
export const PARTS = [];
const add = (bone, name, o, s, mat, look, x = {}) => PARTS.push({ bone, name, o, s, mat, look, ...x });
const side = (bone, name, o, s, mat, look, x = {}) => add(bone, name, o, s, mat, look, { ...x, side: "l" });

// A crystal growing out of `root` [x, y, z]: a w x h x w shaft and a narrower stepped tip, sharing one tilt about the
// root so the pair never comes apart. look "seed" = teal seed crystal, "crystal" = orange forge crystal.
function crystal(put, bone, name, root, w, h, rot, look = "seed") {
    const [x, y, z] = root;
    const t = Math.max(1, w - 1.5);
    put(bone, name, [x - w / 2, y, z - w / 2], [w, h, w], "glow", look, { rot, piv: root, hidden: ["down"] });
    put(bone, `${name}_tip`, [x - t / 2, y + h, z - t / 2], [t, Math.max(2, Math.round(w)), t], "glow", `${look}_tip`, { rot, piv: root, hidden: ["down"] });
}

// legs (left; mirrored)
side("leg_l", "thigh", [3, 13, -4.5], [9, 9, 9], "stone", "thigh", { hidden: ["up", "down"], share: "pairs" });
side("leg_l", "hip_plate", [11.5, 14, -4], [2, 7, 8], "iron", "plate");
side("leg_l", "hip_seed", [13.5, 15.5, -1.5], [0.5, 3, 3], "iron", "gen", { hidden: ["east"] });
side("shin_l", "shin", [2, 4, -5.5], [11, 10, 11], "stone", "shin", { hidden: ["down"], share: "pairs" });
side("shin_l", "knee", [3.5, 11, -7], [8, 5, 3], "iron", "knee");
side("shin_l", "shin_guard", [3.5, 4.5, -6.5], [8, 6, 1], "iron", "guard", { hidden: ["south"] });
side("shin_l", "foot", [1, 0, -8], [13, 4, 15], "stone", "foot", { hidden: ["down"] });
side("shin_l", "toe_in", [1.5, 0, -10.5], [3.5, 3, 3], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "toe_mid", [5.75, 0, -11], [3.5, 3.5, 3.5], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "toe_out", [10, 0, -10.5], [3.5, 3, 3], "iron", "claw", { hidden: ["down", "south"] });
side("shin_l", "heel", [5, 0, 6.5], [5, 3, 2.5], "iron", "claw", { hidden: ["down", "north"] });

// pelvis: belt, buckle, layered tassets front and back
add("waist", "pelvis", [-11, 17, -6.5], [22, 9, 13], "stone", "pelvis", { hidden: ["up", "down"], share: "pairs" });
add("waist", "belt", [-12, 21, -7.5], [24, 3, 15], "iron", "belt", { hidden: ["up", "down"], share: "pairs" });
add("waist", "buckle", [-3.5, 19.5, -8.5], [7, 6, 1.5], "bronze", "buckle", { hidden: ["south"] });
side("waist", "tasset", [3, 14, -8.5], [7.5, 8, 1.5], "iron", "tasset", { rot: [-10, 0, 0], piv: [6.75, 22, -7.75] });
add("waist", "apron", [-3, 11, -8.2], [6, 9, 1], "iron", "apron", { rot: [-6, 0, 0], piv: [0, 20, -7.7], hidden: ["south"] });
add("waist", "rear_plate", [-6, 14, 6.5], [12, 8, 1.5], "iron", "tasset", { rot: [10, 0, 0], piv: [0, 22, 7.25] });

// torso: the cracks of forge light run out of the heart (colossus_paint.mjs), dimmer the further out they reach
add("chest", "abdomen", [-9, 25, -6.5], [18, 9, 13], "stone", "abdomen", { hidden: ["up", "down"] });
add("chest", "chest", [-14, 33, -9], [28, 15, 18], "stone", "chest", {
    // the core pit sits behind the iron frame: texel box on the north face (x from the entity's right edge)
    feat: { north: [{ kind: "corepit", x: 10, y: 6, w: 8, h: 8 }], south: [{ kind: "vent", x: 8, y: 3, w: 12, h: 6 }] },
});
add("chest", "hump", [-11, 44, -1], [22, 7, 12], "stone", "hump", { hidden: ["down", "north"] });
add("chest", "frame_top", [-6, 42, -10.5], [12, 2, 2], "bronze", "frame_h", { hidden: ["south"] });
add("chest", "frame_bottom", [-6, 32, -10.5], [12, 2, 2], "bronze", "frame_h", { hidden: ["south"] });
side("chest", "frame_side", [4, 34, -10.5], [2, 8, 2], "bronze", "frame_v", { hidden: ["south"] });
add("chest", "collar", [-8, 47, -7.5], [16, 3, 12], "iron", "collar", { hidden: ["down"] });
side("chest", "chimney", [7, 45, 5], [4, 10, 4], "iron", "chimney", { hidden: ["down"] });
side("chest", "chimney_cap", [6.5, 54.5, 4.5], [5, 1.5, 5], "bronze", "cap");
side("arm_l", "arm_seed", [22, 36, -2], [0.5, 4, 4], "iron", "gen", { hidden: ["east"] });

// the seed-crystal ridge raking back low along the spine (own bone: it shudders on the slam and shatters on death)
crystal(add, "ridge", "spire", [0, 43, 9], 5, 9, [-62, 0, 0]);
crystal(side, "ridge", "spire_flank", [4.5, 40, 9], 3.5, 7, [-52, 10, 24]);
crystal(side, "ridge", "spire_back", [3.5, 35.5, 9.5], 3, 5, [-70, 0, 14]);
crystal(add, "ridge", "spire_rear", [0, 34, 9.5], 2.5, 5, [-78, 0, 0]);

// white-hot heart (own bone: it pulses) - a molten orb with a diamond-cut crystal set in front of it
add("core", "core_orb", [-3, 35, -11.5], [6, 6, 3], "glow", "core");
add("core", "core_heart", [-1.75, 36.25, -13], [3.5, 3.5, 1.5], "glow", "heart", { rot: [0, 0, 45], piv: [0, 38, -12.25], hidden: ["south"] });

// head: skull, brow, eyes, cheeks, thick bronze bull horns that taper as they sweep out and curl up to a hot point,
// an underbite jaw with two tusks
add("head", "skull", [-6.5, 51, -15.5], [13, 10, 11.5], "stone", "skull", { hidden: ["south"], showDown: true });
add("head", "brow", [-7.5, 58, -16.5], [15, 3, 4.5], "iron", "brow");
side("head", "eye", [1.5, 55.75, -15.9], [4, 2, 0.5], "glow", "eye", { hidden: ["south"] });
side("head", "cheek", [6.5, 51.5, -14.5], [1.5, 6, 8], "iron", "cheek");
side("head", "horn_base", [6, 56, -14.5], [4.5, 4.5, 5], "bronze", "horn_base");
side("head", "horn_mid", [10, 57.25, -13.75], [6, 3.5, 3.5], "bronze", "horn", { rot: [0, 6, -30], piv: [10, 59, -12] });
side("head", "horn_up", [13.75, 60.5, -13.5], [3, 4.5, 3], "bronze", "horn_up", { rot: [6, 0, 10], piv: [15.25, 60.5, -12] });
side("head", "horn_tip", [14.25, 64.5, -13], [2, 3.5, 2], "bronze", "horn_tip", { rot: [12, 0, -12], piv: [15.25, 64.5, -12] });
side("head", "horn_point", [14.75, 67.5, -12.5], [1, 2.5, 1], "bronze", "horn_point", { rot: [18, 0, -26], piv: [15.25, 67.5, -12] });
add("jaw", "jaw", [-5.5, 48, -16.5], [11, 5, 10.5], "stone", "jaw", { hidden: ["south"] });
side("jaw", "tusk", [3, 52.5, -16.25], [1.5, 3, 1.5], "bronze", "tusk", { rot: [-8, 0, 8], piv: [3.75, 52.5, -15.5], hidden: ["down"] });

// arms (left; mirrored): a stepped pauldron with a teal seed-crystal spike on top, stone arm, bracer with a broken
// forge channel, anvil fist with molten seams between three knuckles
side("pauldron_l", "pauldron", [11, 42, -8], [12, 9, 16], "iron", "pauldron", { share: "pairs" });
side("pauldron_l", "pauldron_step", [12, 51, -7], [10, 1.5, 14], "iron", "step", { hidden: ["down"] });
side("pauldron_l", "pauldron_ridge", [13.5, 52.5, -5.5], [7, 2, 11], "iron", "ridge", { hidden: ["down"] });
side("pauldron_l", "pauldron_rim", [10.5, 41, -8.5], [13, 1.5, 17], "bronze", "rim", { hidden: ["up"] });
side("pauldron_l", "pauldron_lame", [11.5, 37.5, -6.5], [11, 4, 13], "iron", "lame", { hidden: ["up"], share: "pairs" });
crystal(side, "pauldron_l", "shoulder_spike", [17.5, 53.5, 1.5], 3, 5, [-20, 0, 30]);
side("arm_l", "upper_arm", [13, 31, -4.5], [9, 12, 9], "stone", "upper", { hidden: ["up", "down"], share: "pairs" });
side("forearm_l", "forearm", [13, 21, -4.5], [9, 11, 9], "stone", "forearm", { hidden: ["up", "down"], share: "pairs" });
side("forearm_l", "bracer", [12.5, 24, -5], [10, 6, 10], "iron", "bracer", { hidden: ["up", "down"], share: "sides" });
side("forearm_l", "fist", [11, 9.5, -7], [13, 11.5, 14], "stone", "fist", { showDown: true });
// three knuckles with a one-texel gap between them over the fist's seams (fist texel columns 4 and 8)
for (const [i, [x, w]] of [[11.5, 3.5], [16, 3], [20, 3.5]].entries()) side("forearm_l", `knuckle${i}`, [x, 11, -8.2], [w, 3.5, 1.5], "iron", "knuckle", { hidden: ["south"] });
side("forearm_l", "thumb", [9.5, 13.5, -5.5], [1.5, 5, 5.5], "stone", "thumb", { hidden: ["west"] });

// one seedstone chunk circling beside each shoulder: dark seedstone round a teal seed core, a teal crystal growing
// out of it (the crystal shares the chunk's tilt, so it stays rooted while the orbit spins)
const shard = (name, o, s, [gw, gh], rot) => {
    const piv = [o[0] + s[0] / 2, o[1] + s[1] / 2, o[2] + s[2] / 2];
    side("orbit_l", name, o, s, "chunk", "seed", { rot, piv });
    const y = o[1] + s[1] - 0.5;
    side("orbit_l", `${name}_gem`, [piv[0] - gw / 2, y, piv[2] - gw / 2], [gw, gh, gw], "glow", "seed", { rot, piv, hidden: ["down"] });
    side("orbit_l", `${name}_gem_tip`, [piv[0] - 0.75, y + gh, piv[2] - 0.75], [1.5, 2, 1.5], "glow", "seed_tip", { rot, piv, hidden: ["down"] });
};
// the orbit bone turns about x 30, so the chunk circles 3 units round it beside the upper arm, below the shoulder line
shard("shard_a", [30.5, 38, -2.5], [5, 4.5, 5], [2.5, 3], [12, 20, 10]);

// ---------------------------------------------------------------- the thrown chunk (sg:colossus_shard)
export const SHARD_BONES = [{ name: "shard", pivot: [0, 3, 0], locators: { trail: [0, 3, 0] } }];
export const SHARD_PARTS = [
    { bone: "shard", name: "rock", o: [-3, 0, -3], s: [6, 6, 6], mat: "chunk", look: "rock" },
    { bone: "shard", name: "spike", o: [-1.5, 4, -1.5], s: [3, 4, 3], mat: "glow", look: "seed", rot: [20, 0, 25], piv: [0, 4.5, 0] },
    { bone: "shard", name: "knob", o: [1.5, 1, -2.5], s: [3, 3, 3], mat: "chunk", look: "seed", rot: [0, 30, 15], piv: [3, 2.5, -1] },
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
