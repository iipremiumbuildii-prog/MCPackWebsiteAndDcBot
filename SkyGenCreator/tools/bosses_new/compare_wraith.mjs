// tools/bosses_new/compare_wraith.mjs - before / after sheet of the Hollow Wraith -> tools/bosses_new/compare_wraith.png.
// BEFORE = the round-1 art kept in tools/bosses_new/before_src_wraith/ (geometry, 128 atlas, animations; no
// scale, vanilla particles); AFTER = the current RP files at the client entity's scripts.scale with the simulated
// particles. Same cameras and pixel scale on both sides, a 2-block player beside each for size. Rows: front,
// three-quarter day, three-quarter night, then the Hollow Shade and the bolt.
// Run: node tools/bosses_new/compare_wraith.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, addAnim, scaleRoot, locatorAt } from "./wraith_raster.mjs";
import { FX } from "./wraith_fx.mjs";
import { simulate, particleOverlay } from "./wraith_fxsim.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const json = function (rel) {
    return JSON.parse(rd(rel).toString("utf8"));
};
const geoOf = function (rel, id) {
    return json(rel)["minecraft:geometry"].find(function (g) { return g.description.identifier === id; });
};
const OLD = "tools/bosses_new/before_src_wraith/";
function side(dir, entityScale) {
    return {
        tex: decodePNG(rd(dir ? `${OLD}wraith_texture.png` : "RP/textures/bosses_new/wraith.png")),
        boss: geoOf(dir ? `${OLD}wraith.geo.json` : "RP/models/entity/bosses_new/wraith.geo.json", "geometry.sg_wraith"),
        shade: geoOf(dir ? `${OLD}wraith_shade.geo.json` : "RP/models/entity/bosses_new/wraith_shade.geo.json", "geometry.sg_wraith_shade"),
        bolt: geoOf(dir ? `${OLD}wraith_bolt.geo.json` : "RP/models/entity/bosses_new/wraith_bolt.geo.json", "geometry.sg_wraith_bolt"),
        anims: json(dir ? `${OLD}wraith.animation.json` : "RP/animations/bosses_new/wraith.animation.json").animations,
        scale: entityScale,
    };
}
const scaleNow = Number(json("RP/entity/bosses_new/wraith.entity.json")["minecraft:client_entity"].description.scripts?.scale ?? 1);
const BEFORE = side(true, 1);
const AFTER = side(false, scaleNow);
const sheetFx = decodePNG(rd("RP/textures/bosses_new/wraith_fx.png"));

const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
function playerFaces(x) {
    const cubes = [[x - 4, 0, -2, 4, 12, 4], [x, 0, -2, 4, 12, 4], [x - 4, 12, -2, 8, 12, 4], [x - 8, 12, -2, 4, 12, 4], [x + 4, 12, -2, 4, 12, 4], [x - 4, 24, -4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return collectFaces(g, {}).map(function (f) { return { ...f, tex: refTex }; });
}
const DARK = [[34, 30, 50], [16, 14, 26]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 18], [2, 2, 8]];
const PW = 560;
const PH = 640;

function bossPanel(S, dir, bg, opts = {}) {
    const p = {};
    const idle = S.anims["animation.sg_wraith.idle"];
    if (idle) addAnim(p, idle, 0.8, { lt: 0.8 });
    const root = scaleRoot(S.scale);
    let faces = collectFaces(S.boss, p, root);
    if (opts.player !== undefined) faces = faces.concat(playerFaces(opts.player));
    const overlays = [];
    if (opts.fx) {
        const list = [["mist", "mist_loc", 4, 1], ["wisps", "aura_loc", 4, 2], ["sparkle", "eclipse_loc", 4, 3], ["motes", "heart_loc", 4, 4]];
        overlays.push(particleOverlay(list.map(function ([n, loc, s, seed]) { return { sim: simulate(FX[n], s, seed), origin: locatorAt(S.boss, loc, p, root) }; }), sheetFx));
    }
    return renderPanel({ w: PW, h: PH, dir, focus: opts.focus ?? [10, 36, 0], scale: opts.scale ?? 5.6, bg, faces, tex: S.tex, ambient: opts.ambient ?? 1, overlays });
}
function minionPanel(S) {
    const img = blank(PW, 240);
    const a = renderPanel({ w: 300, h: 240, dir: [0.7, 0.2, -0.7], focus: [0, 9, 0], scale: 9, bg: NIGHT, faces: collectFaces(S.shade, {}), tex: S.tex, ambient: 0.35 });
    const b = renderPanel({ w: 250, h: 240, dir: [0.7, 0.4, -0.6], focus: [0, 3, 0], scale: 15, bg: NIGHT, faces: collectFaces(S.bolt, {}), tex: S.tex, ambient: 0.4 });
    blit(img, a, 0, 0);
    blit(img, b, 310, 0);
    return img;
}

// ------------------------------------------------------------------ a tiny 5x7 font for the two labels
const GLYPH = {
    B: ["1110", "1001", "1001", "1110", "1001", "1001", "1110"],
    E: ["1111", "1000", "1000", "1110", "1000", "1000", "1111"],
    F: ["1111", "1000", "1000", "1110", "1000", "1000", "1000"],
    O: ["0110", "1001", "1001", "1001", "1001", "1001", "0110"],
    R: ["1110", "1001", "1001", "1110", "1010", "1001", "1001"],
    A: ["0110", "1001", "1001", "1111", "1001", "1001", "1001"],
    T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
};
function label(img, text, x, y, k, rgb) {
    for (const ch of text) {
        const g = GLYPH[ch];
        for (const [j, row] of g.entries()) for (const [i, bit] of [...row].entries()) if (bit === "1") for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) img.px.set([...rgb, 255], ((y + j * k + v) * img.w + x + i * k + u) * 4);
        x += (g[0].length + 1) * k;
    }
}

const rows = [
    [bossPanel(BEFORE, [0, 0.06, -1], DARK, { player: 40 }), bossPanel(AFTER, [0, 0.06, -1], DARK, { player: 40 })],
    [bossPanel(BEFORE, [0.62, 0.18, -0.78], SKY, { focus: [0, 36, 0] }), bossPanel(AFTER, [0.62, 0.18, -0.78], SKY, { focus: [0, 36, 0] })],
    [bossPanel(BEFORE, [-0.5, 0.1, -0.86], NIGHT, { focus: [0, 36, 0], ambient: 0.28 }), bossPanel(AFTER, [-0.5, 0.1, -0.86], NIGHT, { focus: [0, 36, 0], ambient: 0.28, fx: true })],
    [minionPanel(BEFORE), minionPanel(AFTER)],
];
const PAD = 12;
const TOP = 56;
const W = PAD * 3 + PW * 2;
const H = TOP + rows.reduce(function (s, r) { return s + r[0].h + PAD; }, 0);
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([44, 42, 52, 255], i * 4);
label(sheet, "BEFORE", PAD + PW / 2 - 70, 14, 5, [200, 196, 210]);
label(sheet, "AFTER", PAD * 2 + PW + PW / 2 - 60, 14, 5, [196, 150, 250]);
let y = TOP;
for (const [a, b] of rows) {
    blit(sheet, a, PAD, y);
    blit(sheet, b, PAD * 2 + PW, y);
    y += a.h + PAD;
}
writeFileSync(path.join(ROOT, "tools/bosses_new/compare_wraith.png"), encodePNG(sheet));
console.log(`wrote tools/bosses_new/compare_wraith.png ${W}x${H} (after scale ${scaleNow})`);
