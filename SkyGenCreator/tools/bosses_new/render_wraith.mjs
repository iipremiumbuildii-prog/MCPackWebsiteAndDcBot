// tools/bosses_new/render_wraith.mjs - quality check + preview of the Hollow Wraith (sg:boss_wraith), her Hollow
// Shade and her bolt. 1) wraith_check.mjs validates geometry, client entities, particles and the BP side;
// 2) renders at IN-GAME size (the client entity's scripts.scale) with the particle effects simulated from their
// JSON (wraith_fxsim.mjs): front with a player for scale, 3/4, side with the hitbox (yellow = BP collision box,
// green = the box the art wants), back, a night hero shot; a head close-up, a top view and the claw / volley /
// summon / death poses with their effects; the shade, the bolt, the icon, the atlas and the fx sprite sheet
// -> tools/bosses_new/preview_wraith.png.
// Run: node tools/bosses_new/draw_wraith.mjs && node tools/bosses_new/wraith_fx.mjs && node tools/bosses_new/render_wraith.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, addAnim, scaleRoot, locatorAt } from "./wraith_raster.mjs";
import { checkWraith } from "./wraith_check.mjs";
import { FX } from "./wraith_fx.mjs";
import { simulate, particleOverlay } from "./wraith_fxsim.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const tex = decodePNG(rd("RP/textures/bosses_new/wraith.png"));
const icon = decodePNG(rd("RP/textures/items/bosses_new/summon_wraith.png"));
const sheetFx = decodePNG(rd("RP/textures/bosses_new/wraith_fx.png"));
export const GEOS = {
    boss: ["RP/models/entity/bosses_new/wraith.geo.json", "geometry.sg_wraith"],
    shade: ["RP/models/entity/bosses_new/wraith_shade.geo.json", "geometry.sg_wraith_shade"],
    bolt: ["RP/models/entity/bosses_new/wraith_bolt.geo.json", "geometry.sg_wraith_bolt"],
};
const geo = {};
for (const [k, [file, id]] of Object.entries(GEOS)) {
    geo[k] = JSON.parse(rd(file).toString("utf8"))["minecraft:geometry"].find(function (x) {
        return x.description.identifier === id;
    });
    if (!geo[k]) throw new Error(`${id} missing in ${file}`);
}
const { problems, scale: SCALE, anims } = checkWraith(ROOT, geo, tex, GEOS);
// every painted cell of the particle sheet must keep transparent texels round its sprite (a filled cell draws
// as a square in game)
for (let cy = 0; cy < sheetFx.h / 8; cy++) {
    for (let cx = 0; cx < sheetFx.w / 8; cx++) {
        let empty = 0;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if (sheetFx.px[((cy * 8 + j) * sheetFx.w + cx * 8 + i) * 4 + 3] === 0) empty++;
        if (empty < 64 && empty < 16) problems.push(`fx sheet cell ${cx},${cy}: only ${empty} transparent texels`);
    }
}
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log(`validation: 0 problems (in-game scale ${SCALE})`);

// ------------------------------------------------------------------ poses, effects, references
const A = function (n) {
    return anims[`animation.sg_wraith.${n}`];
};
const AS = function (n) {
    return anims[`animation.sg_wraith_shade.${n}`];
};
function pose(extra, t, lt = 0.8) {
    const p = {};
    if (A("idle")) addAnim(p, A("idle"), lt, { lt });
    if (extra) addAnim(p, A(extra), t, { lt: lt + t });
    return p;
}
const ROOTM = scaleRoot(SCALE);
const bossFaces = function (p) {
    return collectFaces(geo.boss, p, ROOTM);
};
/** An overlay drawing effects [[fx, locator, seconds, seed]] emitted from the posed boss (or another model). */
function fx(p, list, g = geo.boss, root = ROOTM) {
    return particleOverlay(
        list.map(function ([name, loc, secs, seed]) {
            return { sim: simulate(FX[name], secs, seed), origin: locatorAt(g, loc, p, root) };
        }),
        sheetFx,
    );
}
const AMBIENT = [["mist", "mist_loc", 4, 1], ["wisps", "aura_loc", 4, 2], ["sparkle", "eclipse_loc", 4, 3], ["motes", "heart_loc", 4, 4]];
// a player (32 px Steve) for scale, standing beside her
const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
function playerFaces(x) {
    const cubes = [[x - 4, 0, -2, 4, 12, 4], [x, 0, -2, 4, 12, 4], [x - 4, 12, -2, 8, 12, 4], [x - 8, 12, -2, 4, 12, 4], [x + 4, 12, -2, 4, 12, 4], [x - 4, 24, -4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return collectFaces(g, {}).map(function (f) { return { ...f, tex: refTex }; });
}
// hitbox outlines: [width, height (blocks), rgb, dashed, bottom (blocks)]
function boxes(list) {
    return function ({ img, toScreen, w, h }) {
        for (const [bw, bh, col, dashed, b0 = 0] of list) {
            const x = bw * 8;
            const H = (b0 + bh) * 16;
            const B0 = b0 * 16;
            const c = [[-x, B0, -x], [x, B0, -x], [x, B0, x], [-x, B0, x]];
            const t = c.map(function (p) { return [p[0], H, p[2]]; });
            const edges = [];
            for (let i = 0; i < 4; i++) edges.push([c[i], c[(i + 1) % 4]], [t[i], t[(i + 1) % 4]], [c[i], t[i]]);
            for (const [a, b] of edges) {
                const [ax, ay] = toScreen(a);
                const [bx, by] = toScreen(b);
                const n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)));
                for (let i = 0; i <= n; i++) {
                    if (dashed && Math.floor(i / 4) % 2) continue;
                    const px = Math.round(ax + ((bx - ax) * i) / Math.max(1, n));
                    const py = Math.round(ay + ((by - ay) * i) / Math.max(1, n));
                    if (0 <= px && 0 <= py && px < w && py < h) img.px.set([...col, 255], (py * w + px) * 4);
                }
            }
        }
    };
}
const BPC = JSON.parse(rd("BP/entities/bosses_new/wraith.json").toString("utf8"))["minecraft:entity"].components;
const COLL = BPC["minecraft:collision_box"];
const HIT = BPC["minecraft:custom_hit_test"]?.hitboxes?.[0] ?? { width: COLL.width, height: COLL.height, pivot: [0, COLL.height / 2, 0] };
const DARK = [[34, 30, 50], [16, 14, 26]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 18], [2, 2, 8]];
const idle = pose();

// ------------------------------------------------------------------ panels
const H1 = 620;
const H2 = 380;
const view = function (w, dir, bg, opts = {}) {
    const p = opts.pose ?? idle;
    let faces = bossFaces(p);
    if (opts.player !== undefined) faces = faces.concat(playerFaces(opts.player));
    return renderPanel({ w, h: opts.h ?? H1, dir, focus: opts.focus ?? [0, 33, 0], scale: opts.scale ?? 6.2, bg, faces, tex, ambient: opts.ambient ?? 1, overlays: opts.overlays ?? [] });
};
const rowA = [
    view(480, [0, 0.05, -1], DARK, { player: 44, focus: [9, 34, 0], scale: 5.3 }),
    view(430, [0.75, 0.3, -0.7], SKY),
    // yellow = the BP collision box, dashed green = the BP hit box (minecraft:custom_hit_test)
    view(330, [1, 0.05, 0], SKY, { overlays: [boxes([[COLL.width, COLL.height, [250, 220, 60], false], [HIT.width, HIT.height, [80, 230, 120], true, HIT.pivot[1] - HIT.height / 2]])] }),
    view(430, [0, 0.12, 1], DARK),
    view(470, [0.55, 0.15, -0.85], NIGHT, { ambient: 0.28, overlays: [fx(idle, AMBIENT)] }),
];
const small = function (name, t, bg, list = [], opts = {}) {
    const p = pose(name, t);
    return view(260, opts.dir ?? [0.6, 0.2, -0.8], bg, { h: H2, pose: p, scale: 3.9, focus: [0, 36, 0], ambient: opts.ambient, overlays: list.length ? [fx(p, list)] : [] });
};
const rowB = [
    view(300, [0.5, 0.12, -0.86], DARK, { h: H2, scale: 13, focus: [0, 51, -1] }),
    view(300, [0, 1, -0.02], DARK, { h: H2, scale: 4.6, focus: [0, 36, 4] }),
    small("claw", 0.34, SKY),
    small("volley", 0.5, NIGHT, [["charge", "hand_r_loc", 1, 5], ["charge", "hand_l_loc", 1, 6]], { ambient: 0.35 }),
    small("summon", 1.2, NIGHT, [["ring", "ground_loc", 0.7, 7], ["runes", "ground_loc", 0.7, 8], ...AMBIENT], { ambient: 0.35 }),
    small("death", 0.5, NIGHT, [["burst", "heart_loc", 0.5, 9], ["shards", "eclipse_loc", 0.3, 10]], { ambient: 0.35 }),
];
const shadePose = {};
if (AS("idle")) addAnim(shadePose, AS("idle"), 0.8, { lt: 0.8 });
const sp = function (g, dir, bg, focus, scale, ambient = 1, overlays = []) {
    return renderPanel({ w: 180, h: 220, dir, focus, scale, bg, faces: collectFaces(g, g === geo.shade ? shadePose : {}), tex, ambient, overlays });
};
const I4 = scaleRoot(1);
const rowC = [
    sp(geo.shade, [0, 0.1, -1], DARK, [0, 9, 0], 8.2),
    sp(geo.shade, [0.8, 0.3, -0.6], SKY, [0, 9, 0], 8.2),
    sp(geo.shade, [-0.6, 0.2, -0.8], NIGHT, [0, 7, 0], 7, 0.28, [fx(shadePose, [["shade_trail", "shade_loc", 3, 11]], geo.shade, I4)]),
    sp(geo.bolt, [0.7, 0.4, -0.6], NIGHT, [0, 3, 0], 13, 0.4, [fx({}, [["bolt_trail", "bolt_loc", 2, 12]], geo.bolt, I4)]),
];

// ------------------------------------------------------------------ sheet
const PAD = 10;
const iconBig = blank(icon.w * 6, icon.h * 6);
blit(iconBig, icon, 0, 0, 6);
const atlasBig = blank(tex.w * 2, tex.h * 2);
blit(atlasBig, tex, 0, 0, 2);
const fxBig = blank(sheetFx.w * 4, sheetFx.h * 4);
blit(fxBig, sheetFx, 0, 0, 4);
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const rowCH = Math.max(atlasBig.h, 220);
const W = Math.max(rowW(rowA), rowW(rowB), rowW(rowC) + iconBig.w + atlasBig.w + fxBig.w + 3 * PAD);
const H = PAD + H1 + PAD + H2 + PAD + rowCH + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([60, 60, 68, 255], i * 4);
function paste(img, x, y, checker = false) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            const s = (j * img.w + i) * 4;
            const d = ((y + j) * W + (x + i)) * 4;
            if (img.px[s + 3] === 0 && img.px[s] + img.px[s + 1] + img.px[s + 2] === 0) {
                if (checker) {
                    const c = (Math.floor(i / 6) + Math.floor(j / 6)) % 2 ? 118 : 139;
                    sheet.px.set([c, c, c, 255], d);
                }
                continue;
            }
            sheet.px.set([img.px[s], img.px[s + 1], img.px[s + 2], 255], d);
        }
    }
}
function pasteRow(row, y) {
    let x = PAD;
    for (const p of row) {
        paste(p, x, y);
        x += p.w + PAD;
    }
    return x;
}
pasteRow(rowA, PAD);
pasteRow(rowB, PAD + H1 + PAD);
const y3 = PAD + H1 + PAD + H2 + PAD;
let x3 = pasteRow(rowC, y3);
paste(iconBig, x3, y3, true);
x3 += iconBig.w + PAD;
paste(atlasBig, x3, y3, true);
x3 += atlasBig.w + PAD;
paste(fxBig, x3, y3, true);
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_wraith.png"), encodePNG(sheet));
console.log(`wrote tools/bosses_new/preview_wraith.png ${W}x${H}`);

// ------------------------------------------------------------------ hero sheet (big day + night shots)
const hero = [
    view(560, [0, 0.08, -1], DARK, { h: 820, scale: 7.6, focus: [0, 33, 0] }),
    view(560, [0.62, 0.18, -0.78], SKY, { h: 820, scale: 8.2, focus: [0, 32, 0] }),
    view(420, [0.3, 0.1, -0.95], DARK, { h: 820, scale: 22, focus: [0, 48, -2] }),
    view(560, [-0.5, 0.1, -0.86], NIGHT, { h: 820, scale: 8.2, focus: [0, 32, 0], ambient: 0.28, overlays: [fx(idle, AMBIENT)] }),
];
const HW = hero.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
const heroSheet = blank(HW, 820 + 2 * PAD);
for (let i = 0; i < heroSheet.w * heroSheet.h; i++) heroSheet.px.set([60, 60, 68, 255], i * 4);
let hx = PAD;
for (const p of hero) {
    blit(heroSheet, p, hx, PAD);
    hx += p.w + PAD;
}
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_wraith_hero.png"), encodePNG(heroSheet));
console.log("wrote tools/bosses_new/preview_wraith_hero.png");
process.exit(problems.length ? 1 : 0);
