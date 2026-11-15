// tools/sorcery/draw_bow.mjs - Ashstring, the Gapwalker sorcery longbow (sg:sorc_bow). Writes:
//   RP/textures/sorc/sorc_bow.png                64x64 model texture (an atlas of painted patches)
//   RP/textures/items/sorc/sorc_bow.png          32x32 inventory icon
//   RP/models/entity/sorc/sorc_bow.geo.json      geometry.sg_sorc_bow (cubes only, per-face UVs)
//   RP/animations/sorc/sorc_bow.animation.json   hold poses + the draw (string, limbs, nocked arrow)
//   RP/attachables/sorc_bow.json                 the attachable, whose pre_animation (PRE) drives the draw
// Run: node tools/sorcery/draw_bow.mjs, then node tools/sorcery/render_bow.mjs for the preview.
//
// Model axes (Bedrock units, 16 = one block): the grip is centred on the origin, the limbs run along
// +Y/-Y, the bow's back (the side facing the target) is -Z and the string is on +Z, toward the archer.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEX = 64;

// --- palette ----------------------------------------------------------------------------------------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const P = {
    wood: ["#fbf8ef", "#ebe5d4", "#d8cfba", "#b9b1a0", "#8b8a8e"].map(hex), // pale "cloudwood", light -> dark
    stone: ["#f4f9ff", "#d5e4f2", "#afc6dd", "#8098b4", "#586c8a"].map(hex), // sky-stone fittings
    gem: ["#ffffff", "#d2f6ff", "#8ee0ff", "#4cb6f4", "#2a7ad6", "#1d4a9e"].map(hex), // sky crystal
    rune: ["#f0feff", "#9fedff", "#4cc8ff"].map(hex), // glowing inlay
    rope: ["#f0e2bf", "#dcc393", "#bb9d68", "#8c6f47"].map(hex), // Tamsin's rope
    feather: ["#ffffff", "#eef3f6", "#d3dde5", "#aab8c6", "#7fb8e6", "#4a93d8"].map(hex), // ash-white, sky tips
    string: ["#ffffff", "#e3fcff", "#a9efff"].map(hex),
};

function hash(x, y, s = 0) {
    let h = (Math.imul(x + 101, 374761393) ^ Math.imul(y + 211, 668265263) ^ Math.imul(s + 7, 2246822519)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const each = (w, h, fn) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fn(x, y);
};

// --- patches: named rectangles of the atlas, each with a painter paint(put, w, h) -------------------
const PATCHES = [];
const patch = (name, w, h, paint) => PATCHES.push({ name, w, h, paint });

// Pale wood strip, grain along v: long streaks, a lit edge (u = 0) and a shaded edge. mode: "plain" |
// "channel" (a glowing rune channel down the middle with brighter knots) | "beads" (glowing dots).
const woodPainter = (seed, mode) => (put, w, h) => {
    each(w, h, (x, y) => {
        let c = x > 0 && x < w - 1 && hash(x, (y + x * 3) >> 2, seed) < 0.32 ? P.wood[2] : P.wood[1];
        if (x === 0) c = P.wood[0];
        if (x === w - 1) c = hash(x, y >> 1, seed + 5) < 0.75 ? P.wood[3] : P.wood[2];
        put(x, y, c);
    });
    const cx = w >> 1;
    if (mode === "channel") {
        for (let y = 0; y < h; y++) put(cx, y, y === 0 || y === h - 1 ? P.rune[2] : y % 4 === 2 ? P.rune[0] : P.rune[1]);
    } else if (mode === "beads") {
        for (let y = 1; y < h - 1; y++) if (y % 3) put(cx, y, y % 3 === 1 ? P.rune[0] : P.rune[2]);
    }
};

const stonePainter = (seed) => (put, w, h) => each(w, h, (x, y) => {
    const n = hash(x, y, seed);
    let c = n < 0.25 ? P.stone[2] : P.stone[1];
    if (y === 0 || x === 0) c = P.stone[0];
    if (y === h - 1 || x === w - 1) c = P.stone[3];
    if (h > 2 && w > 2 && n > 0.93) c = P.stone[4];
    put(x, y, c);
});

// A facet of the sky crystal: bright at the top-left, deep at the bottom-right, maybe a sparkle.
const gemPainter = (sparkle) => (put, w, h) => {
    each(w, h, (x, y) => put(x, y, P.gem[Math.min(5, 1 + Math.floor(((x / Math.max(1, w - 1) + y / Math.max(1, h - 1)) / 2) * 4.6))]));
    if (sparkle && w > 2 && h > 2) [[1, 1, 0], [2, 1, 1], [1, 2, 1]].forEach(([x, y, k]) => put(x, y, P.gem[k]));
};

// Rope wound round the grip: each turn three rows (lit top, body, dark groove), sloping one row every
// two texels like a spiral seen from the side.
const ropePainter = (put, w, h) => each(w, h, (x, y) => {
    const r = (y + (x >> 1)) % 3;
    put(x, y, r === 0 ? P.rope[0] : r === 2 ? P.rope[3] : x & 1 ? P.rope[2] : P.rope[1]);
});

// A narrow feather, quill up the middle column (base at the bottom), the vane swelling to full width a
// third of the way up and tapering to a point; ash-white with slanted barbs and a sky-blue tip.
function featherPainter(put, w, h) {
    const cx = w >> 1;
    each(w, h, (x, y) => {
        const up = (h - 1 - y) / (h - 1); // 0 at the base .. 1 at the tip
        const half = up < 0.12 ? 0 : up < 0.4 ? cx * ((up - 0.12) / 0.28) : cx * (1 - ((up - 0.4) / 0.6) ** 1.6);
        const d = Math.abs(x - cx);
        if (x !== cx && d > half + 0.35) return;
        let c = (x + y + (x < cx ? 0 : 1)) % 3 === 0 ? P.feather[2] : P.feather[1];
        if (d >= Math.max(1, Math.round(half))) c = P.feather[3];
        if (up > 0.78) c = d === 0 ? P.feather[4] : P.feather[5];
        else if (up > 0.66 && d > 0) c = P.feather[4];
        if (d === 0 && up <= 0.78) c = up < 0.12 ? P.feather[3] : P.feather[0];
        put(x, y, c);
    });
}

const stringPainter = (put, w, h) => each(w, h, (x, y) => put(x, y, x === 0 ? P.string[1] : P.string[0]));

// Arrow shaft with the grain along the long side of the patch (along = "u" or "v").
const shaftPainter = (along) => (put, w, h) => each(w, h, (x, y) => {
    const n = hash(x, y, 21);
    put(x, y, (along === "u" ? y : x) === 0 ? (n < 0.8 ? P.wood[0] : P.wood[1]) : n < 0.7 ? P.wood[2] : P.wood[3]);
});

// Fletching vane lying along u or v: ash-white, widening toward the nock, with a sky-blue trailing edge.
const fletchPainter = (along) => (put, w, h) => {
    const [L, W] = along === "u" ? [w, h] : [h, w];
    for (let i = 0; i < L; i++) {
        const reach = Math.min(W, Math.round(1 + (i / (L - 1)) * (W - 1)));
        for (let j = 0; j < reach; j++) {
            const c = i >= L - 2 ? P.feather[4] : j === reach - 1 ? P.feather[3] : (i + j) % 3 === 0 ? P.feather[2] : P.feather[0];
            if (along === "u") put(i, W - 1 - j, c);
            else put(W - 1 - j, i, c);
        }
    }
};

patch("limbA_side", 5, 11, woodPainter(1, "channel"));
patch("limbA_belly", 5, 11, woodPainter(2, "beads"));
patch("limbA_back", 5, 11, woodPainter(3, "plain"));
patch("limbB_side", 3, 10, woodPainter(4, "channel"));
patch("limbB_belly", 3, 10, woodPainter(5, "beads"));
patch("limbB_back", 3, 10, woodPainter(6, "plain"));
patch("wood_end", 4, 4, woodPainter(7, "plain"));
patch("tip", 3, 6, stonePainter(8));
patch("band_side", 7, 2, stonePainter(9));
patch("band_face", 6, 2, stonePainter(10));
patch("band_end", 6, 7, stonePainter(11));
patch("grip_side", 6, 9, ropePainter);
patch("grip_face", 5, 9, ropePainter);
patch("gem_side", 6, 6, gemPainter(true));
patch("gem_facet", 5, 6, gemPainter(false));
patch("gem_small", 2, 2, gemPainter(false));
patch("stone_small", 2, 2, stonePainter(12));
patch("feather", 5, 13, featherPainter);
patch("string", 2, 8, stringPainter);
patch("shaft_u", 12, 2, shaftPainter("u"));
patch("shaft_v", 2, 12, shaftPainter("v"));
patch("fletch_u", 8, 4, fletchPainter("u"));
patch("fletch_v", 4, 8, fletchPainter("v"));

// Shelf-pack the patches (tallest first) with a 1-texel gutter.
{
    let [x, y, rowH] = [0, 0, 0];
    for (const p of [...PATCHES].sort((a, b) => b.h - a.h || b.w - a.w)) {
        if (x + p.w > TEX) [x, y, rowH] = [0, y + rowH + 1, 0];
        [p.u, p.v] = [x, y];
        x += p.w + 1;
        rowH = Math.max(rowH, p.h);
        if (y + p.h > TEX) throw new Error(`atlas overflow at ${p.name}`);
    }
}
const byName = new Map(PATCHES.map((p) => [p.name, p]));

function paintAtlas() {
    const img = blank(TEX, TEX);
    for (const p of PATCHES) {
        p.paint((x, y, rgb, a = 255) => {
            if (x >= 0 && y >= 0 && x < p.w && y < p.h) img.px.set([...rgb, a], ((p.v + y) * TEX + p.u + x) * 4);
        }, p.w, p.h);
    }
    return img;
}

// --- geometry ---------------------------------------------------------------------------------------
const r3 = (n) => Math.round(n * 1000) / 1000;
const cubes = []; // { bone, origin, size, pivot?, rotation?, faces: { face: spec } }

// A face spec is a patch name or { p, fu, fv } (flip u / v). Faces left out are not rendered.
function faceUV(spec) {
    const s = typeof spec === "string" ? { p: spec } : spec;
    const pt = byName.get(s.p);
    if (!pt) throw new Error(`no patch ${s.p}`);
    return { uv: [s.fu ? pt.u + pt.w : pt.u, s.fv ? pt.v + pt.h : pt.v], uv_size: [s.fu ? -pt.w : pt.w, s.fv ? -pt.h : pt.h] };
}
const box = (bone, origin, size, faces, pivot, rotation) => cubes.push({ bone, origin: origin.map(r3), size: size.map(r3), pivot: pivot?.map(r3), rotation, faces });
const all6 = (p) => Object.fromEntries(["north", "south", "east", "west", "up", "down"].map((f) => [f, p]));

// Faces of a limb segment; the lower limb flips v so the pattern mirrors across the grip.
const woodFaces = (seg, fv) => ({
    north: { p: `${seg}_back`, fv }, south: { p: `${seg}_belly`, fv }, east: { p: `${seg}_side`, fv },
    west: { p: `${seg}_side`, fv, fu: true }, up: "wood_end", down: "wood_end",
});

// The riser (in the bound root bone itself: an empty bound bone may be drawn unbound in game, and
// every working Crusader bound bone owns cubes): rope grip, sky-stone bands, the crystal between them.
const GRIP = { y0: -1.9, y1: 1.9, w: 2.0, d: 2.5 };
const BAND = { w: 2.4, d: 2.9, h: 0.7 };
const GEM = { y: 3.95, w: 1.8, s: 2.4 };
const UPPER_BAND_Y = GEM.y + 1.45;
const CAP_Y = GRIP.y0 - 0.6;
const LIMB_UP_Y = UPPER_BAND_Y + BAND.h; // the upper limb grows from the top of the upper band
const LIMB_DN_Y = CAP_Y; // the lower limb from the bottom of the grip cap

box("root", [-GRIP.w / 2, GRIP.y0, -GRIP.d / 2], [GRIP.w, GRIP.y1 - GRIP.y0, GRIP.d], { north: "grip_face", south: "grip_face", east: "grip_side", west: "grip_side" });
const bandFaces = { north: "band_face", south: "band_face", east: "band_side", west: "band_side", up: "band_end", down: "band_end" };
box("root", [-BAND.w / 2, GRIP.y1, -BAND.d / 2], [BAND.w, BAND.h, BAND.d], bandFaces);
box("root", [-BAND.w / 2, UPPER_BAND_Y, -BAND.d / 2], [BAND.w, BAND.h, BAND.d], bandFaces);
box("root", [-(BAND.w - 0.2) / 2, CAP_Y, -(BAND.d - 0.2) / 2], [BAND.w - 0.2, 0.6, BAND.d - 0.2], bandFaces);
box("root", [-GEM.w / 2, GEM.y - GEM.s / 2, -GEM.s / 2], [GEM.w, GEM.s, GEM.s], {
    north: "gem_facet", south: "gem_facet", up: "gem_facet", down: "gem_facet", east: "gem_side", west: { p: "gem_side", fu: true },
}, [0, GEM.y, 0], [45, 0, 0]);

// Limbs: straight segments, each tilted a little more toward the string (+Z), then a recurved sky-stone
// tip. A cube is tilted about its base: Bedrock +rx swings +Y toward -Z, so the upper limb uses -ang.
const SEGS = [
    { seg: "limbA", len: 4.6, w: 1.6, d: 1.7, ang: 12 },
    { seg: "limbB", len: 4.2, w: 1.3, d: 1.4, ang: 30 },
    { seg: "tip", len: 2.0, w: 1.0, d: 1.1, ang: -24 },
];
const EXT = 0.3; // each segment runs a little into the next so the joints stay closed
function limb(bone, dir, y0) {
    let [y, z] = [y0, 0];
    const joints = [];
    for (const s of SEGS) {
        const len = s.len + (s.seg === "tip" ? 0 : EXT);
        const faces = s.seg === "tip" ? all6("tip") : woodFaces(s.seg, dir < 0);
        box(bone, [-s.w / 2, dir > 0 ? y : y - len, z - s.d / 2], [s.w, len, s.d], faces, [0, y, z], [dir > 0 ? -s.ang : s.ang, 0, 0]);
        const a = (s.ang * Math.PI) / 180;
        [y, z] = [y + dir * s.len * Math.cos(a), z + s.len * Math.sin(a)];
        joints.push([y, z]);
    }
    return joints; // [y, z] after each segment
}
const upJ = limb("limb_up", 1, LIMB_UP_Y);
const dnJ = limb("limb_dn", -1, LIMB_DN_Y);

// String anchors: on the belly side of the joint between segment B and the tip.
function anchor(j, dir) {
    const a = (SEGS[1].ang * Math.PI) / 180;
    const off = SEGS[1].d / 2 + 0.1;
    return [j[0] - dir * Math.sin(a) * off, j[1] + Math.cos(a) * off];
}
const AU = anchor(upJ[1], 1);
const AD = anchor(dnJ[1], -1);
const ZS = r3((AU[1] + AD[1]) / 2); // the resting string plane (both anchors share it)
AU[1] = ZS;
AD[1] = ZS;
const YN = GEM.y; // nocking point: the arrow is drawn through the crystal
const DRAW = 7; // how far the nock travels at full draw (first person)
const DRAW_TP = 5; // third person: the arm does not move, so a shorter pull keeps the string off the body
const BEND = 6; // degrees each limb bends toward the string at full draw

for (const [bone, A, dir, J] of [["limb_up", AU, 1, upJ], ["limb_dn", AD, -1, dnJ]]) {
    box(bone, [-0.45, A[0] - 0.45, A[1] - 0.45], [0.9, 0.9, 0.9], all6("stone_small")); // the nock cap
    const a = (SEGS[0].ang * Math.PI) / 180; // a crystal stud on the belly at the A-B joint
    const [sy, sz] = [J[0][0] - dir * Math.sin(a) * 0.78, J[0][1] + Math.cos(a) * 0.78];
    box(bone, [-0.35, sy - 0.35, sz - 0.35], [0.7, 0.7, 0.7], all6("gem_small"));
    const t = J[2]; // two ash-white feathers sweeping back from the tip like a wing
    for (const [len, wid, tilt] of [[4.8, 1.8, 22], [3.4, 1.3, 48]]) {
        box(bone, [0, dir > 0 ? t[0] - 0.4 : t[0] + 0.4 - len, t[1] - wid / 2], [0, len, wid], { east: { p: "feather", fv: dir < 0 } }, [0, t[0], t[1]], [dir > 0 ? tilt : -tilt, 0, 0]);
    }
}

// The glowing string, one cube per half, each pivoting on its anchor.
const LU = AU[0] - YN;
const LD = YN - AD[0];
const sFaces = (fv) => Object.fromEntries(["north", "south", "east", "west"].map((f) => [f, { p: "string", fv }]));
box("string_up", [-0.15, YN, ZS - 0.15], [0.3, LU, 0.3], sFaces(false));
box("string_dn", [-0.15, AD[0], ZS - 0.15], [0.3, LD, 0.3], sFaces(true));

// The nocked arrow (only shown while drawing): shaft, a crystal-shard head, two fletching planes.
const SHAFT = 12.5;
box("arrow", [-0.25, YN - 0.25, ZS - SHAFT], [0.5, 0.5, SHAFT], { north: "wood_end", south: "wood_end", east: "shaft_u", west: "shaft_u", up: "shaft_v", down: "shaft_v" });
box("arrow", [-0.5, YN - 0.5, ZS - SHAFT - 1.9], [1.0, 1.0, 1.9], { ...all6("gem_facet"), north: "gem_small", south: "gem_small" }, [0, YN, ZS - SHAFT - 0.95], [0, 0, 45]);
box("arrow", [0, YN - 0.9, ZS - 3.6], [0, 1.8, 3.0], { east: "fletch_u" });
box("arrow", [-0.9, YN, ZS - 3.6], [1.8, 0, 3.0], { up: "fletch_v" });

const BONES = [
    { name: "root", pivot: [0, 0, 0], binding: "q.item_slot_to_bone_name(c.item_slot)" },
    { name: "limb_up", parent: "root", pivot: [0, LIMB_UP_Y, 0] },
    { name: "limb_dn", parent: "root", pivot: [0, LIMB_DN_Y, 0] },
    { name: "string_up", parent: "root", pivot: [0, AU[0], ZS] },
    { name: "string_dn", parent: "root", pivot: [0, AD[0], ZS] },
    { name: "arrow", parent: "root", pivot: [0, YN, ZS] },
];

function geometry() {
    const bones = BONES.map((b) => {
        const out = { name: b.name, ...(b.parent ? { parent: b.parent } : {}), pivot: b.pivot.map(r3), ...(b.binding ? { binding: b.binding } : {}) };
        const cs = cubes.filter((c) => c.bone === b.name).map((c) => ({
            origin: c.origin,
            size: c.size,
            ...(c.rotation ? { pivot: c.pivot, rotation: c.rotation } : {}),
            uv: Object.fromEntries(Object.entries(c.faces).map(([f, s]) => [f, faceUV(s)])),
        }));
        return cs.length ? { ...out, cubes: cs } : out;
    });
    const description = { identifier: "geometry.sg_sorc_bow", texture_width: TEX, texture_height: TEX, visible_bounds_width: 3, visible_bounds_height: 3.5, visible_bounds_offset: [0, 1.25, 0] };
    return { format_version: "1.16.0", "minecraft:geometry": [{ description, bones }] };
}

// --- animations ---------------------------------------------------------------------------------------
// PRE: the attachable's pre_animation. sgsb_draw 0..1 over one second of drawing (max_draw_duration);
// sgsb_aim 0..1 over the first 4 ticks (the move into the draw pose). Both 0 when not drawing. The limb
// tips (sgsb_uy/uz, sgsb_dy/dz) follow the limbs' bend; sgsb_nz is the nock's z.
// Numbers print as plain decimals; lin() builds "c0 + a * x - b * y" with no "+ -" pairs.
const f = (n) => r3(n).toFixed(3).replace(/\.?0+$/, "") || "0";
function lin(c0, terms) {
    let s = c0 === null || Math.abs(c0) < 1e-9 ? "" : f(c0);
    for (const [k, x] of terms) {
        if (Math.abs(k) < 1e-9) continue;
        const mag = Math.abs(k) === 1 ? x : `${f(Math.abs(k))} * ${x}`;
        s = s === "" ? (k < 0 ? `-${mag}` : mag) : `${s} ${k < 0 ? "-" : "+"} ${mag}`;
    }
    return s === "" ? "0" : s;
}
const RU = [AU[0] - LIMB_UP_Y, AU[1]];
const RD = [AD[0] - LIMB_DN_Y, AD[1]];
const COS = "math.cos(variable.sgsb_bend)";
const SIN = "math.sin(variable.sgsb_bend)";
export const PRE = [
    "variable.sgsb_t = query.main_hand_item_use_duration > 0.0 ? math.max(query.main_hand_item_max_duration - query.main_hand_item_use_duration + query.frame_alpha - 1.0, 0.0) : 0.0;",
    "variable.sgsb_draw = math.clamp(variable.sgsb_t / 20.0, 0.0, 1.0);",
    "variable.sgsb_aim = math.clamp(variable.sgsb_t / 4.0, 0.0, 1.0);",
    `variable.sgsb_bend = ${BEND}.0 * variable.sgsb_draw;`,
    `variable.sgsb_nz = ${f(ZS)} + (context.is_first_person ? ${DRAW}.0 : ${DRAW_TP}.0) * variable.sgsb_draw;`,
    `variable.sgsb_uy = ${lin(LIMB_UP_Y, [[RU[0], COS], [-RU[1], SIN]])};`,
    `variable.sgsb_uz = ${lin(null, [[RU[0], SIN], [RU[1], COS]])};`,
    `variable.sgsb_dy = ${lin(LIMB_DN_Y, [[RD[0], COS], [RD[1], SIN]])};`,
    `variable.sgsb_dz = ${lin(null, [[-RD[0], SIN], [RD[1], COS]])};`,
];

// Hold poses of the root bone. Positions carry the +24 that cancels the -24 y offset Bedrock gives
// bound bones. Solved from where the bow should sit (checked against the Crusader weapons' holds):
//   FP_IDLE  grip in the fist, lower right; the bow leans up-left, string on the inner side
//   FP_DRAW  canted 20 degrees, right of centre, arrow into the screen, string V toward the eye
//   TP_IDLE  upper limb forward-up at ~36 degrees, string up-back (the vanilla bow arms, if a player
//            controller ever gives them to this item, raise it to near vertical)
//   TP_DRAW  custom items keep the plain holding arm, so a hip draw: near vertical, canted out,
//            arrow forward and a little inward so the string clears the body
// Idle -> draw lerps by sgsb_aim (4 ticks); the full draw adds a faint tremble in first person.
const FP_IDLE = { rot: [130.66, 6.74, 18.98], pos: [0.16, 21.81, -2.95] };
const FP_DRAW = { rot: [78.84, 40.44, -58.05], pos: [-0.25, 21.81, -7.65] };
const TP_IDLE = { rot: [71.93, 0, 0], pos: [0, 21.67, -0.6] };
const TP_DRAW = { rot: [31.58, -13.56, -31.45], pos: [0, 21.67, -0.6] };
const lerp = (a, b) => lin(a, [[b - a, "variable.sgsb_aim"]]);
const pose = (a, b, extraY = "") => ({
    rotation: a.rot.map((v, i) => lerp(v, b.rot[i])),
    position: a.pos.map((v, i) => lerp(v, b.pos[i]) + (i === 1 ? extraY : "")),
});

function animations() {
    const up = `(${lin(-YN, [[1, "variable.sgsb_uy"]])})`;
    const upz = "(variable.sgsb_nz - variable.sgsb_uz)";
    const dn = `(${lin(YN, [[-1, "variable.sgsb_dy"]])})`;
    const dnz = "(variable.sgsb_nz - variable.sgsb_dz)";
    const tremble = " + math.sin(query.life_time * 800.0) * 0.06 * variable.sgsb_draw * variable.sgsb_draw";
    return {
        format_version: "1.10.0",
        animations: {
            "animation.sg_sorc_bow.first_person": { loop: true, bones: { root: pose(FP_IDLE, FP_DRAW, tremble) } },
            "animation.sg_sorc_bow.third_person": { loop: true, bones: { root: pose(TP_IDLE, TP_DRAW) } },
            "animation.sg_sorc_bow.draw": {
                loop: true,
                bones: {
                    limb_up: { rotation: ["-variable.sgsb_bend", 0, 0] },
                    limb_dn: { rotation: ["variable.sgsb_bend", 0, 0] },
                    string_up: {
                        position: [0, lin(-AU[0], [[1, "variable.sgsb_uy"]]), lin(-AU[1], [[1, "variable.sgsb_uz"]])],
                        rotation: [`math.atan2(${upz}, ${up})`, 0, 0],
                        scale: [1, `math.sqrt(${up} * ${up} + ${upz} * ${upz}) / ${f(LU)}`, 1],
                    },
                    string_dn: {
                        position: [0, lin(-AD[0], [[1, "variable.sgsb_dy"]]), lin(-AD[1], [[1, "variable.sgsb_dz"]])],
                        rotation: [`-math.atan2(${dnz}, ${dn})`, 0, 0],
                        scale: [1, `math.sqrt(${dn} * ${dn} + ${dnz} * ${dnz}) / ${f(LD)}`, 1],
                    },
                    arrow: { position: [0, 0, lin(-ZS, [[1, "variable.sgsb_nz"]])], scale: "variable.sgsb_draw > 0.0 ? 1.0 : 0.0" },
                },
            },
        },
    };
}

// The attachable: item_default render controller, alpha-tested (+ glint when enchanted); the hold pose
// for the current view plus the draw animation (at rest nothing in it moves).
const attachable = () => ({
    format_version: "1.10.0",
    "minecraft:attachable": {
        description: {
            identifier: "sg:sorc_bow",
            render_controllers: ["controller.render.item_default"],
            materials: { default: "entity_alphatest", enchanted: "entity_alphatest_glint" },
            textures: { default: "textures/sorc/sorc_bow", enchanted: "textures/misc/enchanted_item_glint" },
            geometry: { default: "geometry.sg_sorc_bow" },
            animations: { first_person_hold: "animation.sg_sorc_bow.first_person", third_person_hold: "animation.sg_sorc_bow.third_person", draw: "animation.sg_sorc_bow.draw" },
            scripts: { pre_animation: PRE, animate: [{ first_person_hold: "c.is_first_person" }, { third_person_hold: "!c.is_first_person" }, "draw"] },
        },
    },
});

// --- icon (32x32): tips lower-left / upper-right, the back bulging up-left, string lower-right, crystal
// at the grip; lit from the top-left, dark-outlined (all but the string) so it reads on any slot.
function drawIcon() {
    const S = 32;
    const img = blank(S, S);
    const put = (x, y, rgb) => {
        [x, y] = [Math.round(x), Math.round(y)];
        if (x >= 0 && y >= 0 && x < S && y < S) img.px.set([...rgb, 255], (y * S + x) * 4);
    };
    const alpha = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? 0 : img.px[(y * S + x) * 4 + 3]);
    const [A, B, C] = [[5, 27], [27, 5], [6.5, 6.5]]; // quadratic: tip, tip, control (pulls the grip up-left)
    const at = (t) => [0, 1].map((k) => (1 - t) ** 2 * A[k] + 2 * (1 - t) * t * C[k] + t * t * B[k]);
    each(S, S, (x, y) => {
        let [best, bt] = [1e9, 0];
        for (let i = 0; i <= 240; i++) {
            const p = at(i / 240);
            const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
            if (d < best) [best, bt] = [d, i / 240];
        }
        const [half, dist, p] = [0.7 + 1.1 * Math.sin(bt * Math.PI), Math.sqrt(best), at(bt)];
        if (dist > half) return;
        const outer = x + y < p[0] + p[1]; // the back of the bow, toward the light
        let c = outer ? (dist > half - 0.8 ? P.wood[0] : P.wood[1]) : dist > half - 0.8 ? P.wood[3] : P.wood[2];
        if (dist < 0.5 && Math.abs(bt - 0.5) > 0.14 && Math.abs(bt - 0.5) < 0.44) c = Math.round(bt * 70) % 4 ? P.rune[1] : P.rune[0];
        put(x, y, c);
    });
    for (const t of [0.39, 0.42, 0.58, 0.61]) { // rope turns either side of the crystal
        const p = at(t);
        for (let k = -2; k <= 2; k++) if (alpha(Math.round(p[0] + k * 0.5), Math.round(p[1] + k * 0.5))) put(p[0] + k * 0.5, p[1] + k * 0.5, k < 0 ? P.rope[0] : P.rope[2]);
    }
    const feather = (x0, y0, dx, dy, n) => { // a quill line with a sky tip, and its vane beside it
        for (let i = 0; i < n; i++) {
            put(x0 + dx * i, y0 + dy * i, i >= n - 2 ? P.feather[4] : P.feather[0]);
            put(x0 + dx * i + dy, y0 + dy * i - dx, i >= n - 2 ? P.feather[5] : P.feather[2]);
        }
    };
    feather(28, 4, 1, -1, 4);
    feather(26, 3, 0, -1, 3);
    feather(4, 28, -1, 1, 4);
    feather(3, 26, -1, 0, 3);
    for (const p of [A, B]) [[0, 0, 1], [1, 0, 3], [0, 1, 3]].forEach(([dx, dy, k]) => put(p[0] + dx, p[1] + dy, P.stone[k]));
    const [gx, gy] = at(0.5).map(Math.round); // the crystal, a faceted diamond with a sparkle
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const m = Math.abs(dx) + Math.abs(dy);
        if (m <= 3) put(gx + dx, gy + dy, m === 3 ? P.gem[5] : P.gem[Math.min(4, 1 + Math.floor(((dx + dy + 6) / 12) * 4.4))]);
    }
    put(gx - 1, gy - 1, P.gem[0]);
    put(gx, gy - 2, P.gem[1]);
    const rim = [];
    each(S, S, (x, y) => {
        if (!alpha(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => alpha(x + a, y + b))) rim.push([x, y]);
    });
    rim.forEach(([x, y]) => put(x, y, [44, 52, 70]));
    for (let i = 0; i <= 44; i++) { // the string last, over empty or rim pixels only
        const t = i / 44;
        const [x, y] = [A[0] + 1 + (B[0] - A[0]) * t, A[1] + 1 + (B[1] - A[1]) * t].map(Math.round);
        if (!alpha(x, y) || rim.some(([a, b]) => a === x && b === y)) put(x, y, Math.abs(t - 0.5) < 0.12 ? P.string[0] : P.string[1]);
    }
    return img;
}

// --- write ---------------------------------------------------------------------------------------------
function write(rel, data) {
    const p = path.join(ROOT, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, data);
    console.log("wrote", rel);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    write("RP/textures/sorc/sorc_bow.png", encodePNG(paintAtlas()));
    write("RP/textures/items/sorc/sorc_bow.png", encodePNG(drawIcon()));
    write("RP/models/entity/sorc/sorc_bow.geo.json", JSON.stringify(geometry(), null, 2) + "\n");
    write("RP/animations/sorc/sorc_bow.animation.json", JSON.stringify(animations(), null, 2) + "\n");
    write("RP/attachables/sorc_bow.json", JSON.stringify(attachable(), null, 2) + "\n");
    console.log(`cubes ${cubes.length}, anchors up ${AU.map(r3)} down ${AD.map(r3)}, nock y ${YN}, string z ${ZS}`);
}
