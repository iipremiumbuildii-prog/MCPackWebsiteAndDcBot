// tools/bosses_new/compare_colossus.mjs - before/after sheet of the Seedstone Colossus art pass:
// tools/bosses_new/compare_colossus.png, top row BEFORE (the snapshot in before_src_colossus/: geometry, atlas,
// animations, unscaled), bottom row AFTER (the live RP files, the client scale, the new particle effects), each at
// the same camera: a daylight 3/4 view next to a player, a night 3/4 view, and the slam's impact.
// Run: node tools/bosses_new/compare_colossus.mjs   (after draw_colossus.mjs + anim_colossus.mjs)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG } from "../img.mjs";
import { Sc, boxFaces, collectFaces, renderPanel, samplePose } from "./colossus_render_lib.mjs";
import { fxSprites } from "./colossus_fx_sim.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (rel) => readFileSync(path.join(ROOT, rel));
const js = (rel) => JSON.parse(rd(rel).toString("utf8"));
const geoOf = (rel) => js(rel)["minecraft:geometry"].find((x) => x.description.identifier === "geometry.sg_colossus");
const client = (rel) => js(rel)["minecraft:client_entity"].description;

const BEFORE = "tools/bosses_new/before_src_colossus";
const now = client("RP/entity/bosses_new/colossus.entity.json");
const SIDES = {
    before: { g: geoOf(`${BEFORE}/colossus.geo.json`), tex: decodePNG(rd(`${BEFORE}/colossus.png`)), anims: js(`${BEFORE}/colossus.animation.json`).animations, scale: 1, effects: {} },
    after: {
        g: geoOf("RP/models/entity/bosses_new/colossus.geo.json"),
        tex: decodePNG(rd("RP/textures/bosses_new/colossus.png")),
        anims: { ...js("RP/animations/bosses_new/colossus.animation.json").animations, ...js("RP/animations/bosses_new/colossus_heavy.animation.json").animations },
        scale: Number(now.scripts?.scale ?? 1),
        effects: now.particle_effects,
    },
};
const fxTex = decodePNG(rd("RP/textures/bosses_new/colossus_fx.png"));

const SKY = [[148, 180, 212], [200, 214, 226]];
const DUSK = [[44, 46, 70], [22, 22, 34]];
const NIGHT = [[12, 12, 22], [6, 6, 12]];
const FLOOR = [{ o: [-64, -2, -56], s: [128, 2, 112], c: [92, 104, 86], checker: 8 }];
const PLAYER = [
    { o: [46, 24, -30], s: [8, 8, 8], c: [196, 150, 112] },
    { o: [46, 12, -28], s: [8, 12, 4], c: [40, 150, 160] },
    { o: [54, 12, -28], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [42, 12, -28], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [46.1, 0, -28], s: [3.9, 12, 4], c: [60, 64, 150] },
    { o: [50, 0, -28], s: [3.9, 12, 4], c: [60, 64, 150] },
];

function panel(side, list, opts, extra = []) {
    const S = SIDES[side];
    const L = list.map(([n, t]) => ({ anim: S.anims[`animation.sg_colossus.${n}`], t }));
    const pose = samplePose(L);
    const root = Sc(S.scale, S.scale, S.scale);
    const sprites = side === "after" ? fxSprites({ g: S.g, pose, root, list: L, effects: S.effects, tex: fxTex }) : [];
    return renderPanel({ tex: S.tex, faces: [...collectFaces(S.g, pose, root), ...boxFaces(FLOOR), ...boxFaces(extra)], sprites, w: 400, h: 480, ...opts });
}
const SHOTS = [
    [[["idle", 3.9], ["fx", 3.9]], { dir: [0.55, 0.14, -0.82], focus: [-14, 42, -8], scale: 4, bg: SKY }, PLAYER],
    [[["idle", 4.6], ["fx", 4.6]], { dir: [-0.6, 0.1, -0.8], focus: [0, 42, 0], scale: 4.4, bg: NIGHT, dark: 0.5 }],
    [[["idle", 1.3], ["slam", 1.3]], { dir: [0.75, 0.24, -0.62], focus: [0, 34, -14], scale: 3.6, bg: DUSK }],
];

// ---------------------------------------------------------------- a 3x5 pixel font for the labels
const GLYPHS = {
    A: "010101111101101", B: "110101110101110", D: "110101101101110", E: "111100110100111", F: "111100110100100", G: "011100101101011",
    H: "101101111101101", I: "111010010010111", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010",
    R: "110101110101101", S: "011100010001110", T: "111010010010010", W: "101101111111101", Y: "101101010010010", " ": "000000000000000",
};
function label(img, x0, y0, text, px = 4, rgb = [236, 232, 220]) {
    [...text].forEach((ch, i) => {
        const bits = GLYPHS[ch] ?? GLYPHS[" "];
        for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
            if (bits[y * 3 + x] !== "1") continue;
            for (let j = 0; j < px; j++) for (let k = 0; k < px; k++) img.px.set([...rgb, 255], ((y0 + y * px + j) * img.w + x0 + (i * 4 + x) * px + k) * 4);
        }
    });
}

const PAD = 12;
const TOP = 44;
const W = PAD + SHOTS.length * (400 + PAD);
const H = TOP + 2 * (480 + TOP);
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([40, 40, 48, 255], i * 4);
["before", "after"].forEach((side, row) => {
    const y = TOP + row * (480 + TOP);
    label(sheet, PAD, y - 32, side === "before" ? "BEFORE" : "AFTER", 5, side === "before" ? [190, 186, 180] : [255, 196, 90]);
    SHOTS.forEach(([list, opts, extra], i) => blit(sheet, panel(side, list, opts, extra), PAD + i * (400 + PAD), y));
});
["DAY", "NIGHT", "SLAM"].forEach((t, i) => label(sheet, PAD + i * (400 + PAD) + 400 - t.length * 16, 12, t, 4, [150, 150, 164]));
writeFileSync(path.join(ROOT, "tools/bosses_new/compare_colossus.png"), encodePNG(sheet));
console.log(`wrote tools/bosses_new/compare_colossus.png ${W}x${H}`);
