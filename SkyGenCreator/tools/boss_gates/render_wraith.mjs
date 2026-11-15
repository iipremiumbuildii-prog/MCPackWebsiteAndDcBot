// tools/boss_gates/render_wraith.mjs - quality check + preview of the Gate of the Hollow Wraith (sg:gate_wraith).
// 1) wraith_gate_check.mjs validates geometry, client entity, particles and the BP contract;
// 2) renders the posed gate (idle animation at time t, the portal flipbook frame of that time) with its particle
//    effects simulated from their JSON: front with a player for scale, 3/4, side with the boxes (yellow = BP
//    collision box, dashed green = hit box), back, a night shot with the fx; a close-up of the mask and maw, a
//    top view, a low hero angle, a night front, four portal frames; the atlas, the portal flipbook and the fx
//    sheet -> tools/boss_gates/preview_wraith.png; big day / night / reference shots -> preview_wraith_hero.png.
// Run: node tools/boss_gates/draw_wraith.mjs && node tools/boss_gates/render_wraith.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, locatorAt } from "../bosses_new/wraith_raster.mjs";
import { ROOT, clamp } from "./wraith_gate_lib.mjs";
import { FILES, GEO_ID, PORTAL_GEO_ID, COLLISION, HIT } from "./wraith_gate_json.mjs";
import { FX } from "./wraith_gate_fx.mjs";
import { simulate, particleOverlay } from "./wraith_gate_fxsim.mjs";
import { checkGate } from "./wraith_gate_check.mjs";
import { PORTAL_FRAMES, PORTAL_COLS, PORTAL_FPS } from "./wraith_gate_sprites.mjs";
import { PORTAL } from "./wraith_gate_parts.mjs";

const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const tex = decodePNG(rd(FILES.tex));
const portalTex = decodePNG(rd(FILES.portalTex));
const fxSheet = decodePNG(rd(FILES.fxTex));
const geoFile = JSON.parse(rd(FILES.geo).toString("utf8"))["minecraft:geometry"];
const geo = {
    gate: geoFile.find(function (g) { return g.description.identifier === GEO_ID; }),
    portal: geoFile.find(function (g) { return g.description.identifier === PORTAL_GEO_ID; }),
};
const { problems, cubes, anims } = checkGate(ROOT, geo, { gate: tex, portal: portalTex });
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log(`validation: 0 problems (${cubes} cubes)`);

// ------------------------------------------------------------------ poses (the idle animation's Molang)
const idle = anims["animation.sg_gate_wraith.idle"];
function molang(x, t) {
    if (typeof x === "number") return x;
    const src = String(x)
        .replace(/math\.sin\(/g, "SIN(")
        .replace(/math\.cos\(/g, "COS(")
        .replace(/math\.clamp\(/g, "CLAMP(")
        .replace(/math\.mod\(/g, "MOD(")
        .replace(/math\.(abs|floor|min|max|sqrt)\(/g, "Math.$1(")
        .replace(/q(uery)?\.life_time/g, "T");
    const deg = function (d) { return (d * Math.PI) / 180; };
    return new Function("SIN", "COS", "CLAMP", "MOD", "T", `return (${src});`)(
        function (d) { return Math.sin(deg(d)); },
        function (d) { return Math.cos(deg(d)); },
        clamp,
        function (a, b) { return a % b; },
        t,
    );
}
function pose(t) {
    const p = {};
    for (const [bone, ch] of Object.entries(idle.bones)) {
        const o = (p[bone] = {});
        if (ch.rotation) o.r = ch.rotation.map(function (v) { return molang(v, t); });
        if (ch.position) o.p = ch.position.map(function (v) { return molang(v, t); });
        if (ch.scale !== undefined) o.s = molang(Array.isArray(ch.scale) ? ch.scale[1] : ch.scale, t);
    }
    return p;
}
function portalFaces(t) {
    const f = Math.floor(t * PORTAL_FPS) % PORTAL_FRAMES;
    const du = (f % PORTAL_COLS) * PORTAL.w;
    const dv = Math.floor(f / PORTAL_COLS) * PORTAL.h;
    return collectFaces(geo.portal, {}).map(function (x) {
        return { ...x, tex: portalTex, uv: [x.uv[0] + du, x.uv[1] + dv] };
    });
}
// a player (32 px Steve) for scale
const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
function playerFaces(x) {
    const cubes = [[x - 4, 0, -2, 4, 12, 4], [x, 0, -2, 4, 12, 4], [x - 4, 12, -2, 8, 12, 4], [x - 8, 12, -2, 4, 12, 4], [x + 4, 12, -2, 4, 12, 4], [x - 4, 24, -4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return collectFaces(g, {}).map(function (f) { return { ...f, tex: refTex }; });
}
const AMBIENT_FX = [["wisps", "portal_loc", 4, 1], ["swirl", "portal_loc", 4, 2], ["mist", "base_loc", 4, 3], ["sparkle", "crown_loc", 4, 4], ["sparkle", "tip_r_loc", 4, 5], ["sparkle", "tip_l_loc", 4, 6]];
function fx(p, list = AMBIENT_FX) {
    return particleOverlay(
        list.map(function ([name, loc, secs, seed]) {
            return { sim: simulate(FX[name], secs, seed), origin: locatorAt(geo.gate, loc, p) };
        }),
        fxSheet,
    );
}
// box outlines: [width, height, rgb, dashed, bottom] in blocks
function boxes(list) {
    return function ({ img, toScreen, w, h }) {
        for (const [bw, bh, col, dashed, b0 = 0] of list) {
            const x = bw * 8;
            const H = (b0 + bh) * 16;
            const B0 = b0 * 16;
            const c = [[-x, B0, -x], [x, B0, -x], [x, B0, x], [-x, B0, x]];
            const top = c.map(function (q) { return [q[0], H, q[2]]; });
            const edges = [];
            for (let i = 0; i < 4; i++) edges.push([c[i], c[(i + 1) % 4]], [top[i], top[(i + 1) % 4]], [c[i], top[i]]);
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
const DARK = [[34, 30, 50], [16, 14, 26]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 18], [2, 2, 8]];
const T0 = 1.3;

function view(w, h, dir, bg, opts = {}) {
    const t = opts.t ?? T0;
    const p = pose(t);
    let faces = collectFaces(geo.gate, p).concat(portalFaces(t));
    if (opts.player !== undefined) faces = faces.concat(playerFaces(opts.player));
    const overlays = [...(opts.overlays ?? [])];
    if (opts.fx) overlays.push(fx(p));
    return renderPanel({ w, h, dir, focus: opts.focus ?? [0, 56, 0], scale: opts.scale ?? 4.6, bg, faces, tex, ambient: opts.ambient ?? 1, overlays });
}

// ------------------------------------------------------------------ preview sheet
const H1 = 600;
const H2 = 400;
const rowA = [
    view(560, H1, [0, 0.06, -1], DARK, { player: 60, focus: [8, 56, 0] }),
    view(500, H1, [0.72, 0.3, -0.7], SKY),
    view(380, H1, [1, 0.05, 0], SKY, { overlays: [boxes([[COLLISION.width, COLLISION.height, [250, 220, 60], false], [HIT.width, HIT.height, [80, 230, 120], true, HIT.pivot[1] - HIT.height / 2]])] }),
    view(460, H1, [0, 0.1, 1], DARK),
    view(520, H1, [-0.55, 0.16, -0.84], NIGHT, { ambient: 0.28, fx: true }),
];
const strip = blank(4 * PORTAL.w * 2 + 3 * 6, PORTAL.h * 2);
for (let i = 0; i < 4; i++) {
    const f = i * 5;
    const fr = blank(PORTAL.w, PORTAL.h);
    for (let y = 0; y < PORTAL.h; y++) for (let x = 0; x < PORTAL.w; x++) {
        const o = ((Math.floor(f / PORTAL_COLS) * PORTAL.h + y) * portalTex.w + (f % PORTAL_COLS) * PORTAL.w + x) * 4;
        fr.px.set(portalTex.px.subarray(o, o + 4), (y * PORTAL.w + x) * 4);
    }
    blit(strip, fr, i * (PORTAL.w * 2 + 6), 0, 2);
}
const rowB = [
    view(380, H2, [0.22, 0.06, -1], DARK, { focus: [0, 62, 0], scale: 8.2 }),
    view(330, H2, [0, 1, -0.02], DARK, { focus: [0, 0, 0], scale: 3.3 }),
    view(360, H2, [0.4, -0.1, -0.9], SKY, { focus: [0, 60, 0], scale: 3.3 }),
    view(360, H2, [0, 0.05, -1], NIGHT, { ambient: 0.28, fx: true, focus: [0, 58, 0], scale: 3.3, t: 2.9 }),
    strip,
    ...[0.2, 2.1, 6.55].map(function (t) { return view(260, H2, [0.45, 0.15, -0.9], DARK, { t, focus: [0, 58, 0], scale: 2.5 }); }),
];
const PAD = 10;
const atlasBig = blank(tex.w * 2, tex.h * 2);
blit(atlasBig, tex, 0, 0, 2);
const fxBig = blank(fxSheet.w * 4, fxSheet.h * 4);
blit(fxBig, fxSheet, 0, 0, 4);
const rowC = [atlasBig, portalTex, fxBig];
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const W = Math.max(rowW(rowA), rowW(rowB), rowW(rowC));
const H = PAD + H1 + PAD + H2 + PAD + atlasBig.h + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([60, 60, 68, 255], i * 4);
function paste(img, x, y) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            const s = (j * img.w + i) * 4;
            const d = ((y + j) * W + (x + i)) * 4;
            if (img.px[s + 3] === 0 && img.px[s] + img.px[s + 1] + img.px[s + 2] === 0) {
                const c = (Math.floor(i / 6) + Math.floor(j / 6)) % 2 ? 118 : 139;
                sheet.px.set([c, c, c, 255], d);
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
}
pasteRow(rowA, PAD);
pasteRow(rowB, PAD + H1 + PAD);
pasteRow(rowC, PAD + H1 + PAD + H2 + PAD);
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_wraith.png"), encodePNG(sheet));
console.log(`wrote tools/boss_gates/preview_wraith.png ${W}x${H}`);

// ------------------------------------------------------------------ hero sheet (big shots + the reference)
const hero = [
    view(640, 760, [0.08, 0.1, -1], DARK, { scale: 5.9, focus: [0, 57, 0] }),
    view(640, 760, [0.6, 0.22, -0.78], SKY, { scale: 5.9, focus: [0, 57, 0] }),
    view(640, 760, [-0.45, 0.12, -0.9], NIGHT, { scale: 5.9, focus: [0, 57, 0], ambient: 0.28, fx: true, t: 3.7 }),
];
const REF = process.env.GATE_REF;
if (REF && existsSync(REF)) {
    const ref = decodePNG(readFileSync(REF));
    const k = Math.min(1, 760 / ref.h);
    const small = blank(Math.round(ref.w * k), Math.round(ref.h * k));
    for (let y = 0; y < small.h; y++) for (let x = 0; x < small.w; x++) {
        const o = (Math.floor(y / k) * ref.w + Math.floor(x / k)) * 4;
        small.px.set(ref.px.subarray(o, o + 4), (y * small.w + x) * 4);
    }
    hero.push(small);
}
const HW = hero.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
const heroSheet = blank(HW, 760 + 2 * PAD);
for (let i = 0; i < heroSheet.w * heroSheet.h; i++) heroSheet.px.set([60, 60, 68, 255], i * 4);
let hx = PAD;
for (const p of hero) {
    blit(heroSheet, p, hx, PAD);
    hx += p.w + PAD;
}
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_wraith_hero.png"), encodePNG(heroSheet));
console.log("wrote tools/boss_gates/preview_wraith_hero.png");
process.exit(problems.length ? 1 : 0);
