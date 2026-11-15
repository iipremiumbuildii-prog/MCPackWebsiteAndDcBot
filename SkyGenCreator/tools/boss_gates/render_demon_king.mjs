// tools/boss_gates/render_demon_king.mjs - quality check + preview of the Gate of the Demon King (sg:gate_demon_king).
// 1) demon_king_check.mjs validates geometry, all atlas frames, client entity, particles and the BP entity;
// 2) renders the files ON DISK at in-game size with the idle animation and the particles simulated from their JSON:
//    row 1: front (daylight, a player for scale), 3/4 (sky), side with the boxes (yellow = collision box, dashed
//    green = hit box, red cross = the portal centre), back, a night 3/4 with the ambient particles;
//    row 2: crest close-up, maw close-up at night, top view, the summon burst, the six flipbook frames of the portal,
//    the atlas and the particle sheet  -> tools/boss_gates/preview_demon_king.png
// Run: node tools/boss_gates/draw_demon_king.mjs && node tools/boss_gates/render_demon_king.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, addAnim, locatorAt } from "../bosses_new/wraith_raster.mjs";
import { simulate, particleOverlay } from "../bosses_new/wraith_fxsim.mjs";
import { checkGate } from "./demon_king_check.mjs";
import { FILES, ID, GEO_ID, COLLISION, HITBOX } from "./draw_demon_king.mjs";
import { FX, FX_TEXTURE } from "./demon_king_fx.mjs";
import { NF } from "./demon_king_sprites.mjs";
import { PORTAL_CENTRE } from "./demon_king_parts.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const frames = Array.from({ length: NF }, function (_, f) {
    return decodePNG(rd(`${FILES.tex}${f ? `_f${f}` : ""}.png`));
});
const sheetFx = decodePNG(rd(`RP/${FX_TEXTURE}.png`));
const geo = JSON.parse(rd(FILES.geo).toString("utf8"))["minecraft:geometry"].find(function (g) {
    return g.description.identifier === GEO_ID;
});
const { problems, cubes, anims } = checkGate(ROOT, geo, frames, FILES, ID);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log(`validation: 0 problems (${cubes} cubes, ${NF} frames)`);

// ------------------------------------------------------------------ poses, effects
const IDLE = anims["animation.sg_gate_demon_king.idle"];
function pose(t) {
    return addAnim({}, IDLE, t, { lt: t });
}
function fx(p, list) {
    return particleOverlay(
        list.map(function ([name, loc, secs, seed, at]) {
            return { sim: simulate(FX[name], secs, seed), origin: at ?? locatorAt(geo, loc, p) };
        }),
        sheetFx,
    );
}
const AMBIENT = [["embers", "portal_loc", 4, 1], ["haze", "maw_loc", 4, 2], ["eye", "eye_loc", 4, 3], ["sparks", "lantern_p_loc", 4, 4], ["sparks", "lantern_n_loc", 4, 5]];
const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
function playerFaces(x, z = -44) {
    const cubes = [[x - 4, 0, z - 2, 4, 12, 4], [x, 0, z - 2, 4, 12, 4], [x - 4, 12, z - 2, 8, 12, 4], [x - 8, 12, z - 2, 4, 12, 4], [x + 4, 12, z - 2, 4, 12, 4], [x - 4, 24, z - 4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return collectFaces(g, {}).map(function (f) { return { ...f, tex: refTex }; });
}
function lines(list) {
    // [[a, b, rgb, dashed]] segments in model px, drawn over everything
    return function ({ img, toScreen, w, h }) {
        for (const [a, b, col, dashed] of list) {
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
    };
}
function boxEdges(bw, bh, col, dashed, b0 = 0) {
    const x = bw * 8;
    const c = [[-x, b0 * 16, -x], [x, b0 * 16, -x], [x, b0 * 16, x], [-x, b0 * 16, x]];
    const t = c.map(function (p) { return [p[0], (b0 + bh) * 16, p[2]]; });
    const out = [];
    for (let i = 0; i < 4; i++) out.push([c[i], c[(i + 1) % 4], col, dashed], [t[i], t[(i + 1) % 4], col, dashed], [c[i], t[i], col, dashed]);
    return out;
}
const P = PORTAL_CENTRE;
const CROSS = [[[P[0] - 4, P[1], P[2]], [P[0] + 4, P[1], P[2]], [255, 40, 40]], [[P[0], P[1] - 4, P[2]], [P[0], P[1] + 4, P[2]], [255, 40, 40]], [[P[0], P[1], P[2] - 4], [P[0], P[1], P[2] + 4], [255, 40, 40]]];
const DARK = [[34, 30, 40], [16, 14, 20]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 16], [2, 2, 6]];
const T0 = 1.3;
const idle = pose(T0);

function view(w, h, dir, bg, o = {}) {
    const p = o.pose ?? idle;
    let faces = collectFaces(geo, p);
    if (o.player !== undefined) faces = faces.concat(playerFaces(o.player));
    return renderPanel({ w, h, dir, focus: o.focus ?? [0, 56, 0], scale: o.scale ?? 4.4, bg, faces, tex: frames[o.frame ?? 0], ambient: o.ambient ?? 1, overlays: o.overlays ?? [] });
}
const H1 = 600;
const rowA = [
    view(560, H1, [0, 0.06, -1], DARK, { player: -70, focus: [-10, 56, 0], scale: 4.1 }),
    view(520, H1, [0.72, 0.28, -0.72], SKY),
    view(380, H1, [1, 0.05, 0], SKY, { scale: 4, overlays: [lines([...boxEdges(COLLISION.width, COLLISION.height, [250, 220, 60], false), ...boxEdges(HITBOX.width, HITBOX.height, [80, 230, 120], true, HITBOX.pivot[1] - HITBOX.height / 2), ...CROSS])] }),
    view(460, H1, [-0.3, 0.12, 1], DARK),
    view(560, H1, [-0.55, 0.16, -0.84], NIGHT, { ambient: 0.26, frame: 2, overlays: [fx(idle, AMBIENT)] }),
];
const H2 = 360;
const burstAt = [P[0], P[1], P[2] - 6];
const rowB = [
    view(300, H2, [0.35, 0.1, -0.94], DARK, { scale: 11, focus: [0, 96, -26] }),
    view(330, H2, [0, 0.04, -1], NIGHT, { scale: 5.6, focus: [0, 36, 0], ambient: 0.26, frame: 4, overlays: [fx(idle, [["embers", "portal_loc", 4, 7]])] }),
    view(300, H2, [0, 1, -0.02], DARK, { scale: 2.4, focus: [0, 60, 0] }),
    view(300, H2, [0.3, 0.1, -0.95], NIGHT, { scale: 3, focus: [0, 50, 0], ambient: 0.26, overlays: [fx(idle, [["burst", null, 0.35, 8, burstAt], ["burst_smoke", null, 0.6, 9, burstAt]])] }),
];
const flip = [];
for (let f = 0; f < NF; f++) flip.push(view(150, 150, [0, 0, -1], NIGHT, { scale: 2.6, focus: [0, 36, 0], ambient: 0.26, frame: f, pose: pose(T0 + f / 6) }));

// ------------------------------------------------------------------ sheet
const PAD = 10;
const atlasBig = blank(frames[0].w * 2, frames[0].h * 2);
blit(atlasBig, frames[0], 0, 0, 2);
const fxBig = blank(sheetFx.w * 3, sheetFx.h * 3);
blit(fxBig, sheetFx, 0, 0, 3);
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const flipW = 3 * (150 + PAD);
const W = Math.max(rowW(rowA), rowW(rowB) + flipW + atlasBig.w + fxBig.w + 2 * PAD);
const H = PAD + H1 + PAD + Math.max(H2, atlasBig.h) + PAD;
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
let x = PAD;
for (const p of rowA) {
    paste(p, x, PAD);
    x += p.w + PAD;
}
const y2 = PAD + H1 + PAD;
x = PAD;
for (const p of rowB) {
    paste(p, x, y2);
    x += p.w + PAD;
}
flip.forEach(function (p, i) {
    paste(p, x + (i % 3) * (150 + PAD), y2 + Math.floor(i / 3) * (150 + PAD));
});
x += flipW;
paste(atlasBig, x, y2, true);
x += atlasBig.w + PAD;
paste(fxBig, x, y2, true);
const out = "tools/boss_gates/preview_demon_king.png";
writeFileSync(path.join(ROOT, out), encodePNG(sheet));
console.log(`wrote ${out} ${W}x${H}`);

// a big hero pair (front day, night 3/4) for judging the silhouette and the glow
const hero = [view(760, 820, [0, 0.07, -1], DARK, { scale: 6, focus: [0, 57, 0] }), view(760, 820, [0.5, 0.14, -0.86], NIGHT, { scale: 6, focus: [0, 57, 0], ambient: 0.26, frame: 3, overlays: [fx(idle, AMBIENT)] })];
const heroSheet = blank(760 * 2 + 3 * PAD, 820 + 2 * PAD);
for (let i = 0; i < heroSheet.w * heroSheet.h; i++) heroSheet.px.set([60, 60, 68, 255], i * 4);
blit(heroSheet, hero[0], PAD, PAD);
blit(heroSheet, hero[1], 760 + 2 * PAD, PAD);
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_demon_king_hero.png"), encodePNG(heroSheet));
console.log("wrote tools/boss_gates/preview_demon_king_hero.png");
process.exit(problems.length ? 1 : 0);
