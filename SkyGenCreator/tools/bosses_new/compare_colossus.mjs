// tools/bosses_new/compare_colossus.mjs - before/after sheet of the Seedstone Colossus "scarier, sharper" art pass:
// tools/bosses_new/compare_colossus.png, top row BEFORE (the previous pass, snapshotted in before2_src_colossus/:
// geometry, atlas, both animation files, its client scale and particles), bottom row AFTER (the live RP files), each
// at the same camera: a daylight 3/4 view next to a player, a night 3/4 view, the slam's impact, a night close-up
// of the chest from a player's eye height (MAW; the after row catches the idle huff, when the furnace maw gapes), and a
// shot a moment after it leaves (SHOT: before, the arm throw and the teal seedstone chunk the engine spawned inside the
// body at head height; after, the chest-cannon stance and blast, the fireball out of the maw and its cone of fire).
// (The first pass's snapshot, before_src_colossus/, is kept for history.)
// Run: node tools/bosses_new/compare_colossus.mjs   (after draw_colossus.mjs + anim_colossus.mjs)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG } from "../img.mjs";
import { Sc, T, boxFaces, collectFaces, locatorPos, renderPanel, samplePose } from "./colossus_render_lib.mjs";
import { fxSprites } from "./colossus_fx_sim.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (rel) => readFileSync(path.join(ROOT, rel));
const js = (rel) => JSON.parse(rd(rel).toString("utf8"));
const geoOf = (rel, id = "geometry.sg_colossus") => js(rel)["minecraft:geometry"].find((x) => x.description.identifier === id);
const client = (rel) => js(rel)["minecraft:client_entity"].description;

const BEFORE = "tools/bosses_new/before2_src_colossus";
const side = (geo, png, animDir, entity, fx) => {
    const d = client(entity);
    return {
        g: geoOf(geo),
        gs: geoOf(geo, "geometry.sg_colossus_shard"),
        tex: decodePNG(rd(png)),
        anims: { ...js(`${animDir}/colossus.animation.json`).animations, ...js(`${animDir}/colossus_heavy.animation.json`).animations },
        scale: Number(d.scripts?.scale ?? 1),
        effects: d.particle_effects,
        fxTex: decodePNG(rd(fx)),
    };
};
const SIDES = {
    before: side(`${BEFORE}/colossus.geo.json`, `${BEFORE}/colossus.png`, BEFORE, `${BEFORE}/colossus.entity.json`, `${BEFORE}/colossus_fx.png`),
    after: side("RP/models/entity/bosses_new/colossus.geo.json", "RP/textures/bosses_new/colossus.png", "RP/animations/bosses_new", "RP/entity/bosses_new/colossus.entity.json", "RP/textures/bosses_new/colossus_fx.png"),
};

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

// A shot `fired` seconds ago, 1.4 blocks a tick straight ahead: before, from where the engine spawned it (inside the
// body, the shooter's anchor 0.4 below its eyes, ~2.5 blocks up); after, from the maw (the script moves it there), with
// the cone of fire the script spits and the fireball's own trail. `shotAt: "maw"` or a raw [x, y, z] in model units.
const SPEED = 28 * 16;
function shotFaces(S, pose, root, { at: from, fired, cone }) {
    const start = from === "maw" ? locatorPos(S.g, "maw", pose, root).map((v, i) => v + (i === 1 ? 3.6 : 0)) : from;
    const at = [start[0], start[1], start[2] - SPEED * fired];
    const shardRoot = T(at[0], at[1] - 3, at[2]);
    const spin = samplePose([{ anim: S.anims["animation.sg_colossus.shard_spin"], t: 0.2 + fired }]);
    const sprites = [];
    if (cone) {
        sprites.push(...fxSprites({ g: S.g, pose, root, list: [], effects: S.effects, tex: S.fxTex, spawned: [{ id: "blast_cone", locator: "maw", offset: [0, 3.6, 0], since: fired, aim: [0, -0.06, -1] }] }));
        sprites.push(...fxSprites({ g: S.gs, pose: spin, root: shardRoot, list: [{ anim: S.anims["animation.sg_colossus.shard_fx"], t: 0.3 + fired }], effects: { trail: "sg:colossus_shard_trail", smoke: "sg:colossus_shard_smoke" }, tex: S.fxTex }));
    }
    return { faces: collectFaces(S.gs, spin, shardRoot), sprites };
}
function panel(side, list, opts, extra = [], shotOpt) {
    const S = SIDES[side];
    const L = list.map(([n, t]) => ({ anim: S.anims[`animation.sg_colossus.${n}`], t }));
    const pose = samplePose(L);
    const root = Sc(S.scale, S.scale, S.scale);
    const sprites = fxSprites({ g: S.g, pose, root, list: L, effects: S.effects, tex: S.fxTex });
    const faces = [...collectFaces(S.g, pose, root), ...boxFaces(FLOOR), ...boxFaces(extra)];
    if (shotOpt) {
        const s = shotFaces(S, pose, root, shotOpt);
        faces.push(...s.faces);
        sprites.push(...s.sprites);
    }
    return renderPanel({ tex: S.tex, faces, sprites, w: 400, h: 480, ...opts });
}
// each shot: [animations, camera, extra boxes, per-side { list?, shot? } overrides]
const SHOTS = [
    [[["idle", 3.9], ["fx", 3.9]], { dir: [0.55, 0.14, -0.82], focus: [-14, 42, -8], scale: 4, bg: SKY }, PLAYER],
    [[["idle", 4.6], ["fx", 4.6]], { dir: [-0.6, 0.1, -0.8], focus: [0, 42, 0], scale: 4.4, bg: NIGHT, dark: 0.5 }],
    [[["idle", 1.3], ["slam", 1.3]], { dir: [0.75, 0.24, -0.62], focus: [0, 34, -14], scale: 3.6, bg: DUSK }],
    // looking up at the chest from a player's eye height, at night; 4.25 s into the flex loop is the huff
    [[["idle", 4.25], ["flex", 4.25]], { dir: [0.3, -0.2, -1], focus: [0, 42, -22], scale: 7.5, bg: NIGHT, dark: 0.5 }],
    // a shot just after it left (the old chunk a little further on, past the fist that hid it): the old arm throw at
    // its release, the new chest cannon's blast
    [[], { dir: [0.86, 0.12, -0.5], focus: [0, 38, -44], scale: 3.3, bg: DUSK }, [], {
        before: { list: [["idle", 1.0], ["throw", 0.75]], shot: { at: [0, 40, 0], fired: 0.16 } },
        after: { list: [["idle", 1.0], ["throw", 1.4], ["blast", 0.1]], shot: { at: "maw", fired: 0.1, cone: true } },
    }],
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
    SHOTS.forEach(([list, opts, extra, per], i) => blit(sheet, panel(side, per?.[side]?.list ?? list, opts, extra, per?.[side]?.shot), PAD + i * (400 + PAD), y));
});
["DAY", "NIGHT", "SLAM", "MAW", "SHOT"].forEach((t, i) => label(sheet, PAD + i * (400 + PAD) + 400 - t.length * 16, 12, t, 4, [150, 150, 164]));
writeFileSync(path.join(ROOT, "tools/bosses_new/compare_colossus.png"), encodePNG(sheet));
console.log(`wrote tools/bosses_new/compare_colossus.png ${W}x${H}`);
