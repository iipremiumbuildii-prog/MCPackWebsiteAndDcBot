// tools/bosses_new/wraith_lib.mjs - shared pieces of the Hollow Wraith generator (draw_wraith.mjs):
// the palette, pixel helpers, the emissive encoding, the atlas packer and the geometry builder.
//
// EMISSIVE: the entities render with the vanilla material entity_emissive_alpha (the enderman's). In that
// material a texel with alpha 0 AND black RGB is cut away, a texel with alpha 255 is lit normally, and a
// coloured texel with a LOW alpha glows (the vanilla enderman eyes are alpha 3). put(..., GLOW) marks a
// fully glowing texel; a middle alpha (HALF) glows partly. The icon is a plain item texture (no glow code).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const GLOW = 3;
export const HALF = 140;

// ------------------------------------------------------------------ palette (RGB)
export const P = {
    // robe: violet-black cloth, darkest to rim light; the shadows lean blue, the lights lean magenta (hue shift)
    k0: [6, 4, 14], v0: [17, 10, 34], v1: [36, 20, 64], v2: [58, 32, 96], v3: [86, 50, 134], v4: [122, 80, 178], v5: [170, 124, 226],
    // deep blue-black for folds and the inside of the hood; lilac-pink for the brightest rim light
    b0: [4, 4, 12], b1: [12, 10, 30], h0: [200, 156, 240], h1: [236, 206, 255],
    // pale mask bone
    m0: [86, 80, 98], m1: [134, 128, 146], m2: [182, 177, 192], m3: [218, 214, 228], m4: [242, 240, 250],
    // cyan soul light (glows)
    c0: [18, 96, 128], c1: [36, 176, 206], c2: [104, 230, 246], c3: [206, 252, 255],
    // violet mist light (glows)
    g0: [70, 30, 120], g1: [118, 60, 190], g2: [170, 110, 236], g3: [226, 186, 255],
    // obsidian crystal
    x0: [12, 8, 24], x1: [28, 18, 50], x2: [50, 34, 86], x3: [84, 62, 136], x4: [128, 104, 186],
    // spectral skin (forearms, hands): pale lilac-grey, drawn half-glowing
    a0: [58, 52, 86], a1: [92, 86, 124], a2: [132, 126, 168], a3: [176, 172, 210], a4: [214, 212, 240],
    // tarnished silver trim
    s0: [58, 54, 76], s1: [104, 98, 130], s2: [160, 156, 188], s3: [214, 212, 236],
};

// ------------------------------------------------------------------ helpers
export function rng(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function hash(str) {
    let h = 2166136261;
    for (const c of String(str)) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
export function blankImg(w, h) {
    return { w, h, px: new Uint8Array(w * h * 4) };
}
export function put(img, x, y, rgb, a = 255) {
    if (x < 0 || y < 0 || img.w <= x || img.h <= y) return;
    img.px.set([rgb[0], rgb[1], rgb[2], a], (y * img.w + x) * 4);
}
export function glow(img, x, y, rgb, a = GLOW) {
    put(img, x, y, rgb, a);
}
export function cut(img, x, y) {
    put(img, x, y, [0, 0, 0], 0);
}
export function mix(a, b, t) {
    return [0, 1, 2].map(function (i) {
        return Math.round(a[i] + (b[i] - a[i]) * t);
    });
}
export function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}
// Pick from a ramp by a level in [0, ramp.length - 1], with a checker dither on the half steps.
export function ramp(list, level, x, y) {
    const l = clamp(level, 0, list.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    let i = lo;
    if (0.6 < f) i = lo + 1;
    else if (0.4 < f && (x + y) % 2 === 0) i = lo + 1;
    return list[Math.min(i, list.length - 1)];
}

/**
 * The model-space centre [x, y, z] of texel (x, y) on `face` of a solid cube part (rotation ignored), matching the
 * face UV orientation of the geometry builder. Painters use it so folds and gradients run on across neighbouring
 * cubes (a gown's pleats continue from tier to tier instead of restarting on every box).
 */
export function worldOf(part, face, x, y, w, h) {
    const [ox, oy, oz] = part.o;
    const [sx, sy, sz] = part.s;
    const fu = (x + 0.5) / w;
    const fv = (y + 0.5) / h;
    const top = oy + sy - fv * sy;
    if (face === "north") return [ox + fu * sx, top, oz];
    if (face === "south") return [ox + sx - fu * sx, top, oz + sz];
    if (face === "east") return [ox, top, oz + sz - fu * sz];
    if (face === "west") return [ox + sx, top, oz + fu * sz];
    if (face === "up") return [ox + sx - fu * sx, oy + sy, oz + fv * sz];
    return [ox + sx - fu * sx, oy, oz + sz - fv * sz];
}
/** Bresenham line of texels, calling fn(x, y, i, n) for each. */
export function line(x0, y0, x1, y1, fn) {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const n = Math.max(dx, dy);
    for (let i = 0; i <= n; i++) {
        const t = n === 0 ? 0 : i / n;
        fn(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), i, n);
    }
}

// ------------------------------------------------------------------ Bedrock rotation maths
// The same convention as the pack's renderers: Bedrock geometry is Blockbench space with x mirrored and the
// x / y rotations negated; Euler order applies X, then Y, then Z.
function mul3(a, b) {
    const o = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
    return o;
}
function rot3(rx, ry, rz) {
    const [a, b, c] = [rx, ry, rz].map(function (d) {
        return (d * Math.PI) / 180;
    });
    const X = [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
    const Y = [Math.cos(b), 0, Math.sin(b), 0, 1, 0, -Math.sin(b), 0, Math.cos(b)];
    const Z = [Math.cos(c), -Math.sin(c), 0, Math.sin(c), Math.cos(c), 0, 0, 0, 1];
    return mul3(Z, mul3(Y, X));
}
/** Where `point` ends up when rotated by the Bedrock cube/bone rotation `rot` about `pivot` (Bedrock coords). */
export function rotateAbout(pivot, rot, point) {
    const m = rot3(-rot[0], -rot[1], rot[2]);
    const q = [-(point[0] - pivot[0]), point[1] - pivot[1], point[2] - pivot[2]];
    const r = [0, 1, 2].map(function (i) {
        return m[i * 3] * q[0] + m[i * 3 + 1] * q[1] + m[i * 3 + 2] * q[2];
    });
    return [pivot[0] - r[0], pivot[1] + r[1], pivot[2] + r[2]];
}

// ------------------------------------------------------------------ atlas + geometry
// A part is either a solid cube { bone, name, o, s, mat, look?, share?, rot?, piv?, dens? } or a one-sided plane
// { bone, name, plane: "x" | "z" | "y", c, w, h, sprite, tw?, th?, rot?, piv?, share? } ("x" lies in the XY plane,
// "z" in the ZY plane, "y" in the XZ plane). A plane carries ONE textured face (the material draws both sides).
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
function texels(v) {
    return Math.max(1, Math.ceil(v - 1e-6));
}

/** Face requests for a model's parts: identical paints share one rect. Returns { requests, faces }. */
export function collectRequests(parts, painters, sprites, requests = new Map()) {
    const faces = [];
    for (const part of parts) {
        const out = {};
        const share = part.share ?? part.name;
        if (part.plane) {
            const tw = part.tw ?? texels(part.w);
            const th = part.th ?? texels(part.h);
            const key = `sprite:${part.sprite}:${share}:${tw}x${th}`;
            if (!requests.has(key)) {
                const paint = sprites[part.sprite];
                if (!paint) throw new Error(`no sprite painter ${part.sprite}`);
                // flip: paint into a scratch image and copy it mirrored (the right-hand copy of a left-hand sprite)
                const draw = part.flip
                    ? function (img, x, y) {
                          const tmp = blankImg(tw, th);
                          paint(tmp, 0, 0, tw, th, part);
                          for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) img.px.set(tmp.px.subarray((j * tw + i) * 4, (j * tw + i) * 4 + 4), ((y + j) * img.w + x + tw - 1 - i) * 4);
                      }
                    : function (img, x, y) {
                          paint(img, x, y, tw, th, part);
                      };
                requests.set(key, { w: tw, h: th, paint: draw });
            }
            out[{ x: "north", z: "east", y: "up" }[part.plane]] = key;
        } else {
            const dens = part.dens ?? 1;
            for (const face of Object.keys(FACE_DIMS)) {
                const [fw, fh] = FACE_DIMS[face].map(function (axis) {
                    return texels(part.s[axis] * dens);
                });
                const key = `${part.mat}:${part.look ?? ""}:${share}:${face}:${fw}x${fh}`;
                if (!requests.has(key)) {
                    const paint = painters[part.mat];
                    if (!paint) throw new Error(`no painter ${part.mat}`);
                    requests.set(key, { w: fw, h: fh, paint: function (img, x, y) { paint(img, x, y, fw, fh, face, part); } });
                }
                out[face] = key;
            }
        }
        faces.push({ part, faces: out });
    }
    return { requests, faces };
}

/** Shelf packer, tallest first; sets r.u / r.v. Throws when the atlas overflows. */
export function pack(requests, W, H) {
    const order = [...requests.values()].sort(function (a, b) {
        return b.h - a.h || b.w - a.w;
    });
    let penX = 0;
    let penY = 0;
    let shelf = 0;
    for (const r of order) {
        if (W < penX + r.w) {
            penX = 0;
            penY += shelf;
            shelf = 0;
        }
        r.u = penX;
        r.v = penY;
        penX += r.w;
        shelf = Math.max(shelf, r.h);
        if (H < penY + r.h) throw new Error(`atlas overflow at ${r.w}x${r.h}`);
    }
    return penY + shelf;
}

const round = function (v) {
    return Math.round(v * 1000) / 1000;
};

/** The minecraft:geometry entry for one model. `bones`: [{ name, parent?, pivot, rotation? }]. */
export function buildGeometry({ id, bones, faces, requests, tex, bounds }) {
    const out = bones.map(function (b) {
        return { ...b, cubes: [] };
    });
    for (const { part, faces: fs } of faces) {
        const bone = out.find(function (b) {
            return b.name === part.bone;
        });
        if (!bone) throw new Error(`part ${part.name}: no bone ${part.bone}`);
        const uv = {};
        for (const [face, key] of Object.entries(fs)) {
            const r = requests.get(key);
            uv[face] = { uv: [r.u, r.v], uv_size: [r.w, r.h] };
        }
        let cube;
        if (part.plane === "x") cube = { origin: [part.c[0] - part.w / 2, part.c[1] - part.h / 2, part.c[2]], size: [part.w, part.h, 0] };
        else if (part.plane === "z") cube = { origin: [part.c[0], part.c[1] - part.h / 2, part.c[2] - part.w / 2], size: [0, part.h, part.w] };
        else if (part.plane === "y") cube = { origin: [part.c[0] - part.w / 2, part.c[1], part.c[2] - part.h / 2], size: [part.w, 0, part.h] };
        else cube = { origin: part.o, size: part.s };
        cube.origin = cube.origin.map(round);
        cube.size = cube.size.map(round);
        if (part.rot) {
            cube.pivot = (part.piv ?? part.c ?? part.o).map(round);
            cube.rotation = part.rot.map(round);
        }
        cube.uv = uv;
        bone.cubes.push(cube);
    }
    for (const b of out) if (!b.cubes.length) delete b.cubes;
    const description = {
        identifier: id,
        texture_width: tex,
        texture_height: tex,
        visible_bounds_width: bounds[0],
        visible_bounds_height: bounds[1],
        visible_bounds_offset: bounds[2],
    };
    return { description, bones: out };
}

// JSON with number arrays on one line and each cube on one line (keeps the geometry files short).
export function fmt(v, ind = "") {
    if (Array.isArray(v) && v.every(function (x) { return typeof x === "number"; })) return `[${v.join(", ")}]`;
    if (v && typeof v === "object" && !Array.isArray(v) && "origin" in v) return JSON.stringify(v).replace(/,"/g, ', "').replace(/:/g, ": ");
    if (v && typeof v === "object" && !Array.isArray(v) && "uv_size" in v) return `{"uv": ${fmt(v.uv)}, "uv_size": ${fmt(v.uv_size)}}`;
    const n = `${ind}\t`;
    if (Array.isArray(v)) return v.length ? `[\n${v.map(function (x) { return n + fmt(x, n); }).join(",\n")}\n${ind}]` : "[]";
    if (v && typeof v === "object") {
        const rows = Object.entries(v).map(function ([k, x]) {
            return `${n}${JSON.stringify(k)}: ${fmt(x, n)}`;
        });
        return `{\n${rows.join(",\n")}\n${ind}}`;
    }
    return JSON.stringify(v);
}
export function write(rel, data) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
    console.log(`wrote ${rel}`);
}
