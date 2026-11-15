// tools/boss_gates/render_ender_warlord.mjs - quality check + previews of the Gate of the Ender Warlord
// (sg:gate_ender_warlord). 1) ender_warlord_check.mjs validates geometry, client entity, render controllers,
// animations, particles and the BP entity; 2) renders at in-game size with the idle animation, the scrolling void
// (uv_anim + overlay pulse) and the particles simulated from their JSON:
//   row 1: front with a player for scale (red cross = portal centre, green = where a boss should step out), 3/4
//          day, side with the BP boxes (yellow = collision, dashed green = hit test), back, 3/4 at night;
//   row 2: the portal at night over 1.5 s (swirls turning, eyes blinking, void falling), the crown close-up, top;
//   row 3: the atlas, the portal void and the particle sheet
// -> tools/boss_gates/preview_ender_warlord.png (+ preview_ender_warlord_hero.png: two big shots).
// Run: node tools/boss_gates/draw_ender_warlord.mjs && node tools/boss_gates/render_ender_warlord.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { renderPanel } from "../bosses_new/wraith_raster.mjs";
import { particleOverlay } from "../bosses_new/wraith_fxsim.mjs";
import { checkGate } from "./ender_warlord_check.mjs";
import { facesOf, idlePose, locatorAt, portalAt, playerFaces, boxes, marker } from "./ender_warlord_view.mjs";
import { simulate } from "./ender_warlord_fxsim.mjs";
import { FX, FX_PLAY } from "./ender_warlord_fx.mjs";
import { FILES } from "./ender_warlord_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const tex = decodePNG(rd(FILES.tex));
const voidTex = decodePNG(rd(FILES.portal));
const sheetFx = decodePNG(rd(FILES.fx));
const geoFile = JSON.parse(rd(FILES.geo).toString("utf8"))["minecraft:geometry"];
const find = function (id) {
    return geoFile.find(function (g) { return g.description.identifier === id; });
};
const geo = { gate: find("geometry.sg_gate_ender_warlord"), portal: find("geometry.sg_gate_ender_warlord_portal") };
const { problems, info, collision, hit, anims } = checkGate(ROOT, geo, { gate: tex, portal: voidTex });
for (const l of info) console.log(l);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log("validation: 0 problems");
const RC = JSON.parse(rd("RP/render_controllers/boss_gates/ender_warlord.render_controllers.json").toString("utf8")).render_controllers["controller.render.sg_gate_ender_warlord_portal"];
const IDLE = anims["animation.sg_gate_ender_warlord.idle"];

// ------------------------------------------------------------------ scene at life time t
const PORTAL_C = locatorAt(geo.gate, "portal_loc");
export const EXIT = [0, 0, -3 * 16]; // where a summoned boss should appear: on the ground 3 blocks in front
function scene(t, extra = []) {
    const pose = idlePose(IDLE, t);
    return facesOf(geo.gate, pose).concat(facesOf(geo.portal, {}, portalAt(voidTex, RC, t)), extra);
}
function fx(t) {
    const pose = idlePose(IDLE, t);
    return particleOverlay(
        FX_PLAY.map(function ([name, loc], i) {
            return { sim: simulate(FX[name], 4 + t, 11 + i), origin: locatorAt(geo.gate, loc, pose) };
        }),
        sheetFx,
    );
}
const DARK = [[34, 30, 50], [16, 14, 26]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 18], [2, 2, 8]];
const view = function (w, h, dir, bg, opts = {}) {
    const t = opts.t ?? 0.8;
    return renderPanel({ w, h, dir, focus: opts.focus ?? [0, 56, 0], scale: opts.scale ?? 3.9, bg, faces: scene(t, opts.extra ?? []), tex, ambient: opts.ambient ?? 1, overlays: opts.overlays ?? [] });
};

// ------------------------------------------------------------------ panels
const H1 = 560;
const H2 = 330;
const rowA = [
    view(560, H1, [0, 0.05, -1], SKY, { extra: playerFaces(76), focus: [12, 58, 0], overlays: [marker(PORTAL_C, [240, 40, 40]), marker(EXIT, [40, 220, 60])] }),
    view(470, H1, [0.72, 0.28, -0.64], SKY),
    view(330, H1, [1, 0.05, 0], SKY, { overlays: [boxes([[collision.width, collision.height, [250, 220, 60], false], [hit.width, hit.height, [80, 230, 120], true, hit.pivot[1] - hit.height / 2]])], scale: 3.3 }),
    view(430, H1, [-0.3, 0.12, 1], DARK),
    view(480, H1, [-0.6, 0.18, -0.8], NIGHT, { ambient: 0.28, overlays: [fx(0.8)] }),
];
const close = function (t) {
    return view(250, H2, [0.1, 0.04, -1], NIGHT, { t, focus: [0, 36, 0], scale: 5.2, ambient: 0.28, overlays: [fx(t)] });
};
const rowB = [
    close(0),
    close(0.5),
    close(1.0),
    close(1.5),
    view(300, H2, [0.35, 0.1, -0.94], DARK, { focus: [0, 96, -6], scale: 5.5 }),
    view(300, H2, [0, 1, -0.02], DARK, { focus: [0, 50, -8], scale: 2.6 }),
];

// ------------------------------------------------------------------ sheet
const PAD = 10;
const atlasBig = blank(tex.w * 2, tex.h * 2);
blit(atlasBig, tex, 0, 0, 2);
const voidBig = blank(voidTex.w * 4, voidTex.h * 4);
blit(voidBig, voidTex, 0, 0, 4);
const fxBig = blank(sheetFx.w * 6, sheetFx.h * 6);
blit(fxBig, sheetFx, 0, 0, 6);
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const rowC = [atlasBig, voidBig, fxBig];
const W = Math.max(rowW(rowA), rowW(rowB), rowW(rowC));
const H = PAD + H1 + PAD + H2 + PAD + atlasBig.h + PAD;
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
function pasteRow(row, y, checker = false) {
    let x = PAD;
    for (const p of row) {
        paste(p, x, y, checker);
        x += p.w + PAD;
    }
}
pasteRow(rowA, PAD);
pasteRow(rowB, PAD + H1 + PAD);
pasteRow(rowC, PAD + H1 + PAD + H2 + PAD, true);
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_ender_warlord.png"), encodePNG(sheet));
console.log(`wrote tools/boss_gates/preview_ender_warlord.png ${W}x${H}`);

// ------------------------------------------------------------------ hero sheet (big day + night shots)
const hero = [
    view(760, 820, [0.18, 0.08, -0.98], SKY, { scale: 6.2, focus: [0, 57, 0] }),
    view(760, 820, [-0.55, 0.14, -0.83], NIGHT, { scale: 6.2, focus: [0, 57, 0], ambient: 0.28, overlays: [fx(1.1)], t: 1.1 }),
    // the maw close up, as a player standing at the steps sees it
    view(620, 820, [0.3, -0.05, -0.95], DARK, { scale: 11, focus: [0, 40, -10], t: 2.3, overlays: [fx(2.3)] }),
];
const HW = hero.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
const heroSheet = blank(HW, 820 + 2 * PAD);
for (let i = 0; i < heroSheet.w * heroSheet.h; i++) heroSheet.px.set([60, 60, 68, 255], i * 4);
let hx = PAD;
for (const p of hero) {
    blit(heroSheet, p, hx, PAD);
    hx += p.w + PAD;
}
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_ender_warlord_hero.png"), encodePNG(heroSheet));
console.log("wrote tools/boss_gates/preview_ender_warlord_hero.png");
process.exit(problems.length ? 1 : 0);
