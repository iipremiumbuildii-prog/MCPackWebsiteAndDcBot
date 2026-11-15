// tools/boss_gates/wraith_gate_lib.mjs - shared pieces of the Gate of the Hollow Wraith generator
// (draw_wraith.mjs): palette, pixel helpers, the emissive code, the stepped (voxel) rasteriser, hidden-face
// culling, the atlas packer and the geometry builder.
//
// EMISSIVE: the gate renders with the vanilla material entity_emissive_alpha (the enderman's), like the boss.
// A texel with alpha 0 AND black RGB is cut away, alpha 255 is lit normally, a coloured texel with a LOW alpha
// glows (GLOW = 3 glows fully, a middle alpha glows partly).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const GLOW = 3;
export const HALF = 150;

// ------------------------------------------------------------------ palette ramps (dark -> light)
// bone stone: shadows lean violet-blue, lights lean warm ivory (hue shift)
export const BONE = [[34, 28, 50], [62, 54, 82], [98, 90, 116], [140, 132, 152], [180, 174, 184], [212, 206, 206], [234, 230, 222], [248, 246, 238]];
// violet-black tracery stone, lilac rim at the top
export const DARK = [[6, 4, 14], [16, 10, 30], [30, 18, 52], [48, 28, 80], [72, 44, 114], [104, 70, 160], [146, 108, 208]];
// banner cloth
export const CLOTH = [[14, 8, 28], [30, 16, 56], [52, 28, 92], [80, 44, 132], [112, 66, 176], [150, 100, 214], [196, 150, 240]];
// cyan soul light and violet mist light (drawn glowing)
export const CYAN = [[16, 70, 100], [24, 120, 160], [40, 180, 214], [110, 228, 246], [210, 252, 255]];
export const VIO = [[44, 18, 84], [70, 30, 120], [118, 60, 190], [170, 110, 236], [226, 186, 255]];
// porcelain mask
export const MASK = [[70, 66, 86], [120, 116, 136], [170, 166, 182], [210, 207, 220], [236, 234, 244], [252, 251, 255]];
// tarnished iron (chains, rods)
export const IRON = [[20, 18, 30], [44, 40, 60], [78, 74, 100], [124, 120, 150], [184, 182, 210]];
export const BLACK = [4, 2, 10];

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
export function hash(...parts) {
    let h = 2166136261;
    for (const c of parts.join("|")) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
/** A stable pseudo-random value in [0, 1) for integer lattice coordinates. */
export function h01(...xs) {
    let h = 0x811c9dc5;
    for (const x of xs) {
        h ^= Math.floor(x) + 0x9e3779b9 + (h << 6) + (h >>> 2);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
}
/** Smooth value noise in 2D (lattice h01), optional period on the y axis for seamless polar noise. */
export function vnoise(x, y, seed = 0, periodY = 0) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const wrap = function (v) {
        return periodY ? ((v % periodY) + periodY) % periodY : v;
    };
    const a = h01(x0, wrap(y0), seed);
    const b = h01(x0 + 1, wrap(y0), seed);
    const c = h01(x0, wrap(y0 + 1), seed);
    const d = h01(x0 + 1, wrap(y0 + 1), seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function blankImg(w, h) {
    return { w, h, px: new Uint8Array(w * h * 4) };
}
export function put(img, x, y, rgb, a = 255) {
    if (x < 0 || y < 0 || img.w <= x || img.h <= y) return;
    img.px.set([rgb[0], rgb[1], rgb[2], a], (y * img.w + x) * 4);
}
export function mix(a, b, t) {
    return [0, 1, 2].map(function (i) {
        return Math.round(a[i] + (b[i] - a[i]) * t);
    });
}
export function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}
const BAYER = [0, 0.5, 0.75, 0.25];
/** Pick from a ramp by a level in [0, ramp.length - 1]; the fraction is resolved with a 2x2 ordered dither. */
export function band(list, level, x, y) {
    const l = clamp(level, 0, list.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    const t = BAYER[(x & 1) + (y & 1) * 2] * 0.6 + 0.2;
    return list[Math.min(lo + (f > t ? 1 : 0), list.length - 1)];
}

/** Model-space centre of texel (x, y) on `face` of a solid cube part (same UV orientation as the builder). */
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
export const NORMAL = { north: [0, 0, -1], south: [0, 0, 1], east: [-1, 0, 0], west: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

// ------------------------------------------------------------------ stepped (voxel) shapes
/**
 * Rasterises inside(x, y) on a grid of `cell` px cells over [x0, x1) x [y0, y1) and merges the result into
 * rectangles: horizontal runs per row, stacked while the run repeats. Returns [{ x0, x1, y0, y1 }].
 */
export function rasterRects(inside, x0, x1, y0, y1, cell = 2, cellY = cell) {
    const rects = [];
    let open = new Map();
    for (let y = y0; y < y1; y += cellY) {
        const runs = [];
        let start = null;
        for (let x = x0; x <= x1; x += cell) {
            const inn = x < x1 && inside(x + cell / 2, y + cellY / 2);
            if (inn && start === null) start = x;
            if (!inn && start !== null) {
                runs.push([start, x]);
                start = null;
            }
        }
        const next = new Map();
        for (const [a, b] of runs) {
            const k = `${a},${b}`;
            const r = open.get(k);
            if (r) {
                r.y1 = y + cellY;
                next.set(k, r);
            } else {
                const nr = { x0: a, x1: b, y0: y, y1: y + cellY };
                rects.push(nr);
                next.set(k, nr);
            }
        }
        open = next;
    }
    return rects;
}

// ------------------------------------------------------------------ Bedrock rotation maths (cube pivots)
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
/** Where `point` ends up when rotated by the Bedrock cube rotation `rot` about `pivot` (Bedrock coords). */
export function rotateAbout(pivot, rot, point) {
    const m = rot3(-rot[0], -rot[1], rot[2]);
    const q = [-(point[0] - pivot[0]), point[1] - pivot[1], point[2] - pivot[2]];
    const r = [0, 1, 2].map(function (i) {
        return m[i * 3] * q[0] + m[i * 3 + 1] * q[1] + m[i * 3 + 2] * q[2];
    });
    return [pivot[0] - r[0], pivot[1] + r[1], pivot[2] + r[2]];
}

// ------------------------------------------------------------------ hidden faces
const FACES = ["north", "south", "east", "west", "up", "down"];
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
function insideBox(q, p, eps = 1e-4) {
    for (let i = 0; i < 3; i++) if (p[i] <= q.o[i] + eps || q.o[i] + q.s[i] - eps <= p[i]) return false;
    return true;
}
/**
 * Marks faces of static, unrotated cubes that are completely covered by other such cubes (or lie on the ground)
 * as skipped: they get no UV, so Bedrock does not draw them and they cost no atlas space.
 */
export function cullHidden(parts, staticBones) {
    const solids = parts.filter(function (p) {
        return !p.plane && !p.rot && staticBones.has(p.bone) && !p.noCull;
    });
    let n = 0;
    for (const p of solids) {
        p.skip = new Set(p.skip ?? []);
        const others = solids.filter(function (q) {
            return q !== p;
        });
        for (const face of FACES) {
            if (p.skip.has(face)) continue;
            const [ax, ay] = FACE_DIMS[face];
            const axis = [0, 1, 2].find(function (i) {
                return i !== ax && i !== ay;
            });
            const out = face === "north" || face === "east" || face === "down" ? -1 : 1;
            const plane = out < 0 ? p.o[axis] - 0.02 : p.o[axis] + p.s[axis] + 0.02;
            if (face === "down" && p.o[1] <= 0.001) {
                p.skip.add(face);
                n++;
                continue;
            }
            let covered = true;
            for (let a = p.o[ax] + 0.25; covered && a < p.o[ax] + p.s[ax]; a += 0.5) {
                for (let b = p.o[ay] + 0.25; covered && b < p.o[ay] + p.s[ay]; b += 0.5) {
                    const pt = [0, 0, 0];
                    pt[ax] = a;
                    pt[ay] = b;
                    pt[axis] = plane;
                    if (!others.some(function (q) { return insideBox(q, pt); })) covered = false;
                }
            }
            if (covered) {
                p.skip.add(face);
                n++;
            }
        }
    }
    return n;
}

// ------------------------------------------------------------------ atlas + geometry
// A part is a solid cube { bone, name, o, s, mat, look?, share?, rot?, piv?, skip? } or a one-sided plane
// { bone, name, plane: "x" | "z" | "y", c, w, h, sprite, tw?, th?, rot?, piv?, share? }.
function texels(v) {
    return Math.max(1, Math.ceil(v - 1e-6));
}
/** Face requests for the parts; identical paints (same share key and size) use one rect. */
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
                requests.set(key, { w: tw, h: th, paint: function (img, x, y) { paint(img, x, y, tw, th, part); } });
            }
            out[{ x: "north", z: "east", y: "up" }[part.plane]] = key;
        } else {
            for (const face of FACES) {
                if (part.skip?.has?.(face) || (Array.isArray(part.skip) && part.skip.includes(face))) continue;
                const [fw, fh] = FACE_DIMS[face].map(function (axis) {
                    return texels(part.s[axis]);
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

/** Shelf packer, tallest first; sets r.u / r.v; throws when the atlas overflows. Returns the rows used. */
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
        if (H < penY + r.h) throw new Error(`atlas overflow at ${r.w}x${r.h} (row ${penY})`);
    }
    return penY + shelf;
}

const round = function (v) {
    return Math.round(v * 1000) / 1000;
};
/** The minecraft:geometry entry. `bones`: [{ name, parent?, pivot, locators? }]. */
export function buildGeometry({ id, bones, faces, requests, texW, texH, bounds }) {
    const out = bones.map(function (b) {
        return { ...b, cubes: [] };
    });
    for (const { part, faces: fs } of faces) {
        const bone = out.find(function (b) {
            return b.name === part.bone;
        });
        if (!bone) throw new Error(`part ${part.name}: no bone ${part.bone}`);
        if (!Object.keys(fs).length) continue; // every face hidden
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
        texture_width: texW,
        texture_height: texH,
        visible_bounds_width: bounds[0],
        visible_bounds_height: bounds[1],
        visible_bounds_offset: bounds[2],
    };
    return { description, bones: out };
}

// JSON with number arrays on one line and each cube on one line (keeps the geometry file short).
export function fmt(v, ind = "") {
    if (Array.isArray(v) && v.every(function (x) { return typeof x === "number"; })) return `[${v.join(", ")}]`;
    if (v && typeof v === "object" && !Array.isArray(v) && "origin" in v) return JSON.stringify(v).replace(/,"/g, ', "').replace(/:/g, ": ");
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
