// tools/fog_dome/render.mjs - preview of the fog dome as the game should draw it, from the files
// that ship: the baked atlas RP/textures/fog_dome/fog_dome.png and the facets of shape.mjs (the same
// rectangles, UV regions and draw order as RP/models/entity/fog_dome.geo.json). Writes
// tools/fog_dome/preview.png, a 3 x 3 grid (radius 24 unless said):
//   row 1: outside - Black (boss fog), Purple, Smoke grey
//   row 2: inside - Black, Blue;  outside Black in the FALLBACK look (if the game ignored the
//          custom material's states: culling on and depth write on - see make.mjs)
//   row 3: outside Black at radius 64 from ~130 blocks; inside Black looking straight up (the 24
//          wedges meeting at the top); inside Green at radius 64 (the largest texels)
// Point-sampled texels; the texture's own shading (RGB) mixed with the overlay colour at palette.js
// TINT strength, as the entity shader's overlay does; no lighting (ignore_lighting); alpha blending
// in draw order. A grass floor, a few trees and the sky stand in for the world.
// Usage: node tools/fog_dome/render.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG } from "../img.mjs";
import { COLORS, TINT } from "../../BP/scripts/fogdome/palette.js";
import { B, FACETS, P, R0_BLOCKS, UNITS, V, drawOrder, facetPoint, regionOf } from "./shape.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const atlas = decodePNG(readFileSync(join(ROOT, "RP", "textures", "fog_dome", "fog_dome.png")));

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);
const unit = (a) => {
    const l = len(a) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

// Every face the model draws, in the model's draw order, in world blocks for `radius`.
function primitives(radius, centre) {
    const k = radius / R0_BLOCKS / UNITS;
    const toWorld = (p) => ({ x: centre.x + p.x * k, y: centre.y + p.y * k, z: centre.z + p.z * k });
    const out = [];
    for (const { face, s } of drawOrder()) {
        for (let b = 0; b < B; b++) {
            const f = FACETS[b];
            const o = toWorld(facetPoint(b, s, 0, 0.5)); // on the facet's meridian, half way up
            const ex = unit(sub(toWorld(facetPoint(b, s, 1, 0.5)), o));
            const ey = unit(sub(toWorld(facetPoint(b, s, 0, 1)), toWorld(facetPoint(b, s, 0, 0))));
            let n = cross(ex, ey);
            if (dot(n, sub(centre, o)) < 0) n = { x: -n.x, y: -n.y, z: -n.z }; // n = towards the centre
            if (face === 1) n = { x: -n.x, y: -n.y, z: -n.z };
            out.push({ face, o, ex, ey, n, xLeft: f.xLeft * k, xRight: f.xRight * k, W: f.W * k, h: f.h * k, reg: regionOf(b, s % V, face) });
        }
    }
    return out;
}

function texel(prim, lx, ly) {
    const uf = prim.face === 0 ? (lx - prim.xLeft) / prim.W : (prim.xRight - lx) / prim.W;
    const vf = 0.5 - ly / prim.h;
    if (uf < 0 || uf >= 1 || vf < 0 || vf >= 1) return undefined;
    const x = prim.reg.u + Math.floor(uf * P);
    const y = prim.reg.v + Math.floor(vf * P);
    const o = (y * atlas.w + x) * 4;
    return { a: atlas.px[o + 3] / 255, shade: atlas.px[o] };
}

// --- the stand-in world ---------------------------------------------------------------------------
const TREES = [
    { x: 6, z: 8, h: 5 }, { x: -9, z: 4, h: 6 }, { x: 3, z: -12, h: 4 }, { x: 30, z: 20, h: 6 },
    { x: -34, z: 10, h: 5 }, { x: 12, z: 36, h: 7 }, { x: -18, z: 40, h: 6 }, { x: 40, z: -8, h: 5 },
];
function boxHit(o, d, min, max) {
    let t0 = -Infinity;
    let t1 = Infinity;
    for (const ax of ["x", "y", "z"]) {
        if (Math.abs(d[ax]) < 1e-9) {
            if (o[ax] < min[ax] || o[ax] > max[ax]) return undefined;
            continue;
        }
        let a = (min[ax] - o[ax]) / d[ax];
        let b = (max[ax] - o[ax]) / d[ax];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
    }
    return t0 <= t1 && t1 > 0 ? Math.max(t0, 0) : undefined;
}
function world(o, d) {
    let best = Infinity;
    let col;
    if (d.y < 0) {
        const t = -o.y / d.y;
        const p = add(o, d, t);
        const even = (Math.floor(p.x) + Math.floor(p.z)) & 1;
        best = t;
        col = even ? [96, 158, 62] : [88, 148, 56];
        const fade = Math.min(1, t / 260);
        col = col.map((c, i) => c * (1 - fade) + [170, 200, 240][i] * fade);
    }
    for (const tr of TREES) {
        const t = boxHit(o, d, { x: tr.x, y: 0, z: tr.z }, { x: tr.x + 1, y: tr.h, z: tr.z + 1 });
        if (t !== undefined && t < best) [best, col] = [t, [104, 78, 46]];
        const tl = boxHit(o, d, { x: tr.x - 2, y: tr.h - 2, z: tr.z - 2 }, { x: tr.x + 3, y: tr.h + 1, z: tr.z + 3 });
        if (tl !== undefined && tl < best) [best, col] = [tl, [52, 118, 40]];
    }
    if (!col) {
        const k = Math.max(0, Math.min(1, d.y * 2));
        col = [192 - 70 * k, 214 - 50 * k, 255];
    }
    return { t: best, col };
}

// --- one view -------------------------------------------------------------------------------------
function view(img, ox, oy, w, h, cam, dome, fallback) {
    const prims = primitives(dome.radius, dome.centre);
    const fwd = unit(sub(cam.at, cam.eye));
    const right = unit(cross(fwd, { x: 0, y: 1, z: 0 }));
    const up = cross(right, fwd);
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const rgb = COLORS.find((c) => c.key === dome.color).rgb;
    const bound = dome.radius * 1.1;
    for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
            const sx = ((px + 0.5) / w) * 2 - 1;
            const sy = 1 - ((py + 0.5) / h) * 2;
            const d = unit(add(add(fwd, right, sx * tan * (w / h)), up, sy * tan));
            const bg = world(cam.eye, d);
            let col = [...bg.col];
            let depth = bg.t;
            const oc = sub(cam.eye, dome.centre);
            const bb = dot(oc, d);
            if (bb * bb - (dot(oc, oc) - bound * bound) >= 0) {
                for (const pr of prims) {
                    const den = dot(d, pr.n);
                    if (Math.abs(den) < 1e-9) continue;
                    if (fallback && den >= 0) continue; // culling on: only faces turned towards the eye
                    const t = dot(sub(pr.o, cam.eye), pr.n) / den;
                    if (t <= 0 || t >= depth) continue;
                    const hit = add(cam.eye, d, t);
                    const rel = sub(hit, pr.o);
                    const tx = texel(pr, dot(rel, pr.ex), dot(rel, pr.ey));
                    if (!tx) continue;
                    if (fallback) depth = t; // depth write on, even where the texel is clear
                    col = col.map((c, i) => c * (1 - tx.a) + (tx.shade * (1 - TINT) + rgb[i] * TINT) * tx.a);
                }
            }
            const o = ((oy + py) * img.w + ox + px) * 4;
            img.px[o] = col[0];
            img.px[o + 1] = col[1];
            img.px[o + 2] = col[2];
            img.px[o + 3] = 255;
        }
    }
}

const W = 420;
const H = 300;
const GAP = 6;
const ROWS = 3;
const img = { w: W * 3 + GAP * 2, h: H * ROWS + GAP * (ROWS - 1), px: new Uint8Array((W * 3 + GAP * 2) * (H * ROWS + GAP * (ROWS - 1)) * 4).fill(255) };
const dome = (color, radius = 24) => ({ radius, centre: { x: 0, y: 1.6, z: 0 }, color });
const outside = { eye: { x: 14, y: 22, z: -66 }, at: { x: 0, y: 8, z: 0 }, fov: 60 };
const inside = { eye: { x: 0, y: 3.2, z: -2 }, at: { x: 4, y: 9, z: 30 }, fov: 75 };
const farOutside = { eye: { x: 30, y: 40, z: -150 }, at: { x: 0, y: 18, z: 0 }, fov: 60 };
const lookUp = { eye: { x: 0, y: 3.2, z: -2 }, at: { x: 0.2, y: 40, z: -1.4 }, fov: 90 };
const panels = [
    [0, 0, outside, dome("black"), false],
    [1, 0, outside, dome("purple"), false],
    [2, 0, outside, dome("original"), false],
    [0, 1, inside, dome("black"), false],
    [1, 1, inside, dome("blue"), false],
    [2, 1, outside, dome("black"), true],
    [0, 2, farOutside, dome("black", 64), false],
    [1, 2, lookUp, dome("black"), false],
    [2, 2, inside, dome("green", 64), false],
];
for (const [cx, cy, cam, d, fb] of panels) view(img, cx * (W + GAP), cy * (H + GAP), W, H, cam, d, fb);
writeFileSync(join(HERE, "preview.png"), encodePNG(img));
console.log(`wrote ${join(HERE, "preview.png")} (${img.w}x${img.h})`);
