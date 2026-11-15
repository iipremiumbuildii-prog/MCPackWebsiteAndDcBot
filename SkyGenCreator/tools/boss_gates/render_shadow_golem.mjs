// tools/boss_gates/render_shadow_golem.mjs - quality check + preview of the Gate of the Shadow Golem
// (sg:gate_shadow_golem). 1) shadow_golem_check.mjs validates the geometry, the client entity, the particles and
// the unkillable BP entity; 2) renders it with the idle animation posed and the ambient particles simulated from
// their JSON (the Hollow Wraith's software renderer + particle simulator, read-only): front with a player for scale,
// 3/4 day, side with the collision box (yellow), the hit box (green) and the boss emergence point (red), back, a 3/4 night shot, a
// night front, a face close-up, the top view, the portal at three moments of its swirl, the atlas and fx sheet
// -> tools/boss_gates/preview_shadow_golem.png
// Run: node tools/boss_gates/draw_shadow_golem.mjs && node tools/boss_gates/render_shadow_golem.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, addAnim, locatorAt } from "../bosses_new/wraith_raster.mjs";
import { simulate, particleOverlay } from "../bosses_new/wraith_fxsim.mjs";
import { ROOT } from "./shadow_golem_lib.mjs";
import { FILES } from "./draw_shadow_golem.mjs";
import { FX } from "./shadow_golem_fx.mjs";
import { IDLE, EMITTERS, COLLISION, HITBOX } from "./shadow_golem_entities.mjs";
import { checkGate } from "./shadow_golem_check.mjs";

const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const tex = decodePNG(rd(FILES.tex));
const sheetFx = decodePNG(rd(FILES.fx));
const geo = JSON.parse(rd(FILES.geo).toString("utf8"))["minecraft:geometry"][0];
const { problems, cubes } = checkGate(ROOT, FILES, geo, tex);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log(`validation: 0 problems (${cubes} cubes)`);

// the boss comes out of the portal: this point (model px) is 3 blocks in front of the gate's origin, on the ground
export const EMERGE = [0, 0, -48];
const pose = function (t) {
    return addAnim({}, IDLE, t, { lt: t });
};
function fx(p, seconds = 4) {
    return particleOverlay(
        EMITTERS.map(function ([name, loc], k) {
            return { sim: simulate(FX[name], seconds, 11 + k), origin: locatorAt(geo, loc, p) };
        }),
        sheetFx,
    );
}
// a player (the 32 px Steve) for scale
const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
function playerFaces(x, z) {
    const cubes = [[x - 4, 0, z - 2, 4, 12, 4], [x, 0, z - 2, 4, 12, 4], [x - 4, 12, z - 2, 8, 12, 4], [x - 8, 12, z - 2, 4, 12, 4], [x + 4, 12, z - 2, 4, 12, 4], [x - 4, 24, z - 4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return collectFaces(g, {}).map(function (f) { return { ...f, tex: refTex }; });
}
// the collision box (yellow) and the boss emergence point (red cross)
function marks({ img, toScreen, w, h }) {
    const dot = function (x, y, col) {
        if (0 <= x && 0 <= y && x < w && y < h) img.px.set([...col, 255], (y * w + x) * 4);
    };
    const seg = function (a, b, col) {
        const [ax, ay] = toScreen(a);
        const [bx, by] = toScreen(b);
        const n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1));
        for (let i = 0; i <= n; i++) dot(Math.round(ax + ((bx - ax) * i) / n), Math.round(ay + ((by - ay) * i) / n), col);
    };
    const box = function (width, height, y0, col) {
        const r = width * 8;
        const H = (y0 + height) * 16;
        const B = y0 * 16;
        const c = [[-r, B, -r], [r, B, -r], [r, B, r], [-r, B, r]];
        for (let i = 0; i < 4; i++) {
            const a = c[i];
            const b = c[(i + 1) % 4];
            seg(a, b, col);
            seg([a[0], H, a[2]], [b[0], H, b[2]], col);
            seg(a, [a[0], H, a[2]], col);
        }
    };
    box(HITBOX.width, HITBOX.height, HITBOX.pivot[1] - HITBOX.height / 2, [80, 220, 120]);
    box(COLLISION.width, COLLISION.height, 0, [250, 220, 60]);
    const [ex, ey, ez] = EMERGE;
    seg([ex - 6, ey, ez], [ex + 6, ey, ez], [240, 60, 60]);
    seg([ex, ey, ez - 6], [ex, ey, ez + 6], [240, 60, 60]);
    seg([ex, ey, ez], [ex, ey + 30, ez], [240, 60, 60]);
}
// the sculpture's extents in blocks (Blockbench space from collectFaces: x is mirrored, so report widths only)
{
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const f of collectFaces(geo, pose(0))) {
        for (const p of f.pts) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[k])), (hi[k] = Math.max(hi[k], p[k]));
    }
    const b = function (k) { return ((hi[k] - lo[k]) / 16).toFixed(2); };
    console.log(`extents: ${b(0)} wide x ${b(1)} tall (top ${(hi[1] / 16).toFixed(2)}) x ${b(2)} deep blocks; front at z ${(lo[2] / 16).toFixed(2)}, back at z ${(hi[2] / 16).toFixed(2)} (model -Z = the gate's facing)`);
    console.log(`portal centre: ${locatorAt(geo, "portal_loc", pose(0)).map(function (v) { return (v / 16).toFixed(3); }).join(", ")} blocks (model x, y, z)`);
}
const DAY = [[150, 180, 206], [206, 214, 216]];
const DARK = [[40, 42, 48], [22, 24, 28]];
const NIGHT = [[6, 10, 16], [2, 3, 6]];
const T0 = 2.3;
function view(w, h, dir, bg, opts = {}) {
    const p = opts.pose ?? pose(opts.t ?? T0);
    let faces = collectFaces(geo, p);
    if (opts.player) faces = faces.concat(playerFaces(...opts.player));
    const overlays = [];
    if (opts.fx) overlays.push(fx(p));
    if (opts.marks) overlays.push(marks);
    return renderPanel({ w, h, dir, focus: opts.focus ?? [0, 54, -8], scale: opts.scale ?? 3.9, bg, faces, tex, ambient: opts.ambient ?? 1, overlays });
}
const rowA = [
    view(560, 560, [0, 0.06, -1], DAY, { player: [74, -30], focus: [10, 54, -8], scale: 3.7 }),
    view(520, 560, [0.62, 0.3, -0.72], DAY, { fx: true }),
    view(400, 560, [1, 0.05, 0], DAY, { marks: true, focus: [0, 50, -8], scale: 3.5 }),
    view(420, 560, [0, 0.15, 1], DARK, { scale: 3.5 }),
];
const rowB = [
    view(560, 560, [-0.55, 0.22, -0.8], NIGHT, { ambient: 0.25, fx: true, scale: 3.9 }),
    view(520, 560, [0, 0.05, -1], NIGHT, { ambient: 0.25, fx: true }),
    view(400, 560, [0.3, 0.12, -0.95], DAY, { focus: [0, 72, -16], scale: 7.5 }),
    view(420, 560, [0.01, 1, -0.2], DAY, { marks: true, focus: [0, 0, -4], scale: 3.4 }),
];
const rowC = [0.4, 1.7, 3.3].map(function (t) {
    return view(250, 250, [0, 0.02, -1], NIGHT, { t, ambient: 0.25, focus: [0, 32, -8], scale: 3.8 });
});
const atlasBig = blank(tex.w * 2, tex.h * 2);
blit(atlasBig, tex, 0, 0, 2);
const fxBig = blank(sheetFx.w * 4, sheetFx.h * 4);
blit(fxBig, sheetFx, 0, 0, 4);

const PAD = 10;
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const W = Math.max(rowW(rowA), rowW(rowB), rowW(rowC) + atlasBig.w + fxBig.w + 2 * PAD);
const H = PAD + 560 + PAD + 560 + PAD + atlasBig.h + PAD;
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
pasteRow(rowB, PAD + 560 + PAD);
const y3 = PAD + 2 * (560 + PAD);
let x3 = pasteRow(rowC, y3);
paste(atlasBig, x3, y3, true);
x3 += atlasBig.w + PAD;
paste(fxBig, x3, y3, true);
const OUT = "tools/boss_gates/preview_shadow_golem.png";
writeFileSync(path.join(ROOT, OUT), encodePNG(sheet));
console.log(`wrote ${OUT} ${W}x${H}`);
process.exit(problems.length ? 1 : 0);
