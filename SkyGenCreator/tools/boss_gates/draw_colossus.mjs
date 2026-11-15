// tools/boss_gates/draw_colossus.mjs - builds the Gate of the Seedstone Colossus (sg:gate_colossus) from code: the
// geometry, its 256x256 pixel-art atlas (painted texel by texel from each texel's position on the model, so UVs and
// paint can never drift apart), the idle + fx animations and the particle effects. Run from anywhere:
//   node tools/boss_gates/draw_colossus.mjs
// Writes RP/models/entity/boss_gates/colossus.geo.json (geometry.sg_gate_colossus), RP/textures/boss_gates/colossus.png,
//        RP/animations/boss_gates/colossus.animation.json, RP/particles/boss_gates/colossus_*.json,
//        RP/textures/boss_gates/colossus_fx.png
// Then check and look at it with: node tools/boss_gates/render_colossus.mjs
// The cube list is colossus_gate_model.mjs, the painters colossus_gate_paint.mjs, the particles colossus_gate_fx.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG } from "../img.mjs";
import { BONES, LOCATORS, STATIC_BONES, allParts } from "./colossus_gate_model.mjs";
import { HOLEY, PAINTERS, hidden, under } from "./colossus_gate_paint.mjs";
import { writeFx } from "./colossus_gate_fx.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEX = 256;
const OUT_GEO = "RP/models/entity/boss_gates/colossus.geo.json";
const OUT_TEX = "RP/textures/boss_gates/colossus.png";
const OUT_ANIM = "RP/animations/boss_gates/colossus.animation.json";

// ---------------------------------------------------------------- faces
// Each face's frame in geometry space: TL (texel 0,0), TR (u axis end), BL (v axis end), outward normal. This is the
// same per-face UV orientation the preview renderer (and the game) uses: north = -z is the front, east = -x.
export function faceFrame(face, o, s) {
    const [x0, y0, z0] = o;
    const [x1, y1, z1] = [o[0] + s[0], o[1] + s[1], o[2] + s[2]];
    return {
        north: { TL: [x0, y1, z0], TR: [x1, y1, z0], BL: [x0, y0, z0], n: [0, 0, -1] },
        south: { TL: [x1, y1, z1], TR: [x0, y1, z1], BL: [x1, y0, z1], n: [0, 0, 1] },
        east: { TL: [x0, y1, z1], TR: [x0, y1, z0], BL: [x0, y0, z1], n: [-1, 0, 0] },
        west: { TL: [x1, y1, z0], TR: [x1, y1, z1], BL: [x1, y0, z0], n: [1, 0, 0] },
        up: { TL: [x1, y1, z0], TR: [x0, y1, z0], BL: [x1, y1, z1], n: [0, 1, 0] },
        down: { TL: [x1, y0, z1], TR: [x0, y0, z1], BL: [x1, y0, z0], n: [0, -1, 0] },
    }[face];
}
const FACES = ["north", "south", "east", "west", "up", "down"];
const SWAP = { east: "west", west: "east" };
const at = (F, a, b) => [0, 1, 2].map((i) => F.TL[i] + a * (F.TR[i] - F.TL[i]) + b * (F.BL[i] - F.TL[i]));
const len = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

const parts = allParts();
const solid = (p) => !p.plane && !p.rot && !p.holes && STATIC_BONES.has(p.bone);
const occluders = parts.filter(solid);
const inside = (q, p) => q.every((v, i) => v > p.o[i] + 1e-3 && v < p.o[i] + p.s[i] - 1e-3);
function isHidden(part, face) {
    if (!solid(part)) return false;
    if (face === "down" && part.o[1] <= 0) return true; // on the ground
    const F = faceFrame(face, part.o, part.s);
    const nu = Math.max(2, Math.ceil(len(F.TL, F.TR) * 2));
    const nv = Math.max(2, Math.ceil(len(F.TL, F.BL) * 2));
    for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
            const q = at(F, (i + 0.5) / nu, (j + 0.5) / nv).map((v, k) => v + F.n[k] * 0.05);
            if (!occluders.some((o) => o !== part && inside(q, o))) return false;
        }
    }
    return true;
}

// ---------------------------------------------------------------- face requests
const requests = new Map(); // key -> { w, h, paint(img, x0, y0) }
requests.set("hidden", { w: 2, h: 2, paint: (img, x0, y0) => fill(img, x0, y0, 2, 2, () => hidden()) });
function fill(img, x0, y0, w, h, fn) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) img.px.set(fn(u, v), ((y0 + v) * img.w + x0 + u) * 4);
}
let hiddenCount = 0;
function facesOf(part) {
    const faces = {};
    const src = part.mirrored ?? part;
    for (const face of part.plane ? ["north"] : FACES) {
        const own = part.mirrored ? SWAP[face] ?? face : face;
        if (isHidden(src, own)) {
            faces[face] = { key: "hidden", flip: false };
            hiddenCount++;
            continue;
        }
        const F = faceFrame(own, src.o, src.s);
        const fw = len(F.TL, F.TR);
        const fh = len(F.TL, F.BL);
        const mat = src.faceMat?.[own] ?? src.mat;
        // big shadowed undersides share one small stretched rect per material
        if (own === "down" && fw * fh >= 40 && ["stone", "iron", "bronze"].includes(mat) && STATIC_BONES.has(src.bone)) {
            const key = `under:${mat}`;
            if (!requests.has(key)) requests.set(key, { w: 4, h: 4, paint: (img, x0, y0) => fill(img, x0, y0, 4, 4, () => under(mat)) });
            faces[face] = { key, flip: false };
            continue;
        }
        const key = `${src.name}:${own}`;
        if (!requests.has(key)) {
            const w = Math.max(1, Math.ceil(fw - 1e-6));
            const h = Math.max(1, Math.ceil(fh - 1e-6));
            const fn = PAINTERS[mat];
            if (!fn) throw new Error(`${src.name}: no painter ${mat}`);
            requests.set(key, {
                w,
                h,
                mat,
                paint: (img, x0, y0) => fill(img, x0, y0, w, h, (u, v) => fn({ p: at(F, (u + 0.5) / w, (v + 0.5) / h), face: own, u, v, w, h, part: src })),
            });
        }
        faces[face] = { key, flip: !!part.mirrored };
    }
    return faces;
}
const withFaces = parts.map((part) => ({ part, faces: facesOf(part) }));

// ---------------------------------------------------------------- skyline packer, tallest first
const order = [...requests.values()].sort((a, b) => b.h - a.h || b.w - a.w);
const sky = new Array(TEX).fill(0);
const area = order.reduce((n, r) => n + r.w * r.h, 0);
for (const r of order) {
    let best = null;
    for (let x = 0; x + r.w <= TEX; x++) {
        let y = 0;
        for (let i = x; i < x + r.w; i++) y = Math.max(y, sky[i]);
        if (!best || y < best.y) best = { x, y };
    }
    if (!best || best.y + r.h > TEX) throw new Error(`atlas overflow at ${r.w}x${r.h}: ${area} texels requested of ${TEX * TEX}`);
    r.u = best.x;
    r.v = best.y;
    for (let i = best.x; i < best.x + r.w; i++) sky[i] = best.y + r.h;
}
const tex = blank(TEX, TEX);
for (const r of requests.values()) r.paint(tex, r.u, r.v);

// ---------------------------------------------------------------- geometry JSON
const round = (v) => Math.round(v * 1000) / 1000;
const bones = BONES.map((b) => ({ ...b, cubes: [] }));
for (const { part, faces } of withFaces) {
    const bone = bones.find((b) => b.name === part.bone);
    if (!bone) throw new Error(`part ${part.name}: no bone ${part.bone}`);
    const uv = {};
    for (const [face, { key, flip }] of Object.entries(faces)) {
        const r = requests.get(key);
        uv[face] = flip ? { uv: [r.u + r.w, r.v], uv_size: [-r.w, r.h] } : { uv: [r.u, r.v], uv_size: [r.w, r.h] };
    }
    const cube = { origin: part.o.map(round), size: part.s.map(round) };
    if (part.rot) Object.assign(cube, { pivot: part.piv.map(round), rotation: part.rot.map(round) });
    cube.uv = uv;
    bone.cubes.push(cube);
}
bones.find((b) => b.name === "root").locators = LOCATORS;
for (const b of bones) if (!b.cubes.length) delete b.cubes;
const geo = {
    format_version: "1.16.0",
    "minecraft:geometry": [
        {
            description: { identifier: "geometry.sg_gate_colossus", texture_width: TEX, texture_height: TEX, visible_bounds_width: 9, visible_bounds_height: 9, visible_bounds_offset: [0, 3.5, 0] },
            bones,
        },
    ],
};

// ---------------------------------------------------------------- animations
// idle (looping, time-free Molang on q.life_time): the swirls counter-rotate, the portal heart and the eyes pulse, the
// gear turns, the chains sway, the chimney rain caps jump on each belch. fx (2.4 s loop): the particle timeline; each
// steady emitter lives 2.4 s so the streams never stop or stack. The caps peak at 0.6 s (left) and 1.8 s (right) of the
// 2.4 s cycle (sin(t * 150) has a 2.4 s period), just as their chimney belches.
const pulse = (speed, amp, spike = 0, phase = 0) => `1 + math.sin(q.life_time * ${speed}${phase ? ` + ${phase}` : ""}) * ${amp}${spike ? ` + math.pow(math.max(0, math.sin(q.life_time * ${Math.round(speed / 3)})), 12) * ${spike}` : ""}`;
const capJump = (phase) => `math.pow(math.max(0, math.sin(q.life_time * 150${phase ? ` + ${phase}` : ""})), 6) * 1.6`;
const capTilt = (phase) => `math.pow(math.max(0, math.sin(q.life_time * 150${phase ? ` + ${phase}` : ""})), 6) * math.sin(q.life_time * 1400) * 6`;
const anims = {
    format_version: "1.8.0",
    animations: {
        "animation.sg_gate_colossus.idle": {
            loop: true,
            bones: {
                swirl_a: { rotation: [0, 0, "q.life_time * 42"] },
                swirl_b: { rotation: [0, 0, "q.life_time * -75"] },
                flare: { scale: pulse(210, 0.1, 0.25) },
                gear: { rotation: [0, 0, "q.life_time * 20"] },
                gear_eye: { scale: pulse(160, 0.12) },
                chain_l: { rotation: ["math.sin(q.life_time * 70) * 2.5", 0, "math.sin(q.life_time * 52) * 3.5"] },
                chain_r: { rotation: ["math.sin(q.life_time * 70 + 110) * 2.5", 0, "math.sin(q.life_time * 52 + 200) * 3.5"] },
                lamp_l: { scale: [1, pulse(230, 0.35), 1] },
                lamp_r: { scale: [1, pulse(230, 0.35, 0, 150), 1] },
                cap_l: { position: [0, capJump(0), 0], rotation: [capTilt(0), 0, 0] },
                cap_r: { position: [0, capJump(180), 0], rotation: [capTilt(180), 0, 0] },
            },
        },
        "animation.sg_gate_colossus.fx": {
            loop: true,
            animation_length: 2.4,
            particle_effects: {
                "0.0": [
                    { effect: "smoke", locator: "chimney_l" },
                    { effect: "smoke", locator: "chimney_r" },
                    { effect: "flue_sparks", locator: "chimney_l" },
                    { effect: "flue_sparks", locator: "chimney_r" },
                    { effect: "sparks", locator: "maw" },
                    { effect: "embers", locator: "maw" },
                    { effect: "swirl", locator: "portal" },
                    { effect: "bubbles", locator: "tongue" },
                ],
                "0.55": [{ effect: "belch", locator: "chimney_l" }],
                "1.75": [{ effect: "belch", locator: "chimney_r" }],
            },
        },
    },
};

// ---------------------------------------------------------------- write
function fmt(v, ind = "") {
    if (Array.isArray(v) && v.every((x) => typeof x === "number")) return `[${v.join(", ")}]`;
    if (v && typeof v === "object" && !Array.isArray(v) && "uv_size" in v) return `{"uv": ${fmt(v.uv)}, "uv_size": ${fmt(v.uv_size)}}`;
    if (v && typeof v === "object" && !Array.isArray(v) && ("origin" in v || "north" in v)) {
        return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${fmt(x, ind)}`).join(", ")}}`;
    }
    const n = `${ind}\t`;
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => n + fmt(x, n)).join(",\n")}\n${ind}]` : "[]";
    if (v && typeof v === "object") return `{\n${Object.entries(v).map(([k, x]) => `${n}${JSON.stringify(k)}: ${fmt(x, n)}`).join(",\n")}\n${ind}}`;
    return JSON.stringify(v);
}
function write(rel, data) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
    console.log(`wrote ${rel}`);
}
write(OUT_GEO, fmt(geo) + "\n");
write(OUT_TEX, encodePNG(tex));
write(OUT_ANIM, JSON.stringify(anims, null, "\t") + "\n");
const fx = writeFx(ROOT);
console.log(`wrote ${fx.length - 1} particle effects + ${fx[fx.length - 1]}`);
const cubes = bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0);
const holes = [...requests.values()].filter((r) => HOLEY.has(r.mat)).length;
console.log(`${cubes} cubes in ${bones.length} bones, ${requests.size} painted rects (${holes} with holes), ${hiddenCount} hidden faces, atlas ${area} texels of ${TEX * TEX} (filled to row ${Math.max(...sky)})`);
