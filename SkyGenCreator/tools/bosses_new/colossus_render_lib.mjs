// tools/bosses_new/colossus_render_lib.mjs - a tiny software renderer for Bedrock entity geometry, used by
// render_colossus.mjs: per-face UVs, cube and bone rotations, z-buffer, alpha test, simple directional light,
// `entity_emissive_alpha` texels (0 < alpha < 255) drawn unlit, and a sampler for Bedrock animation JSON
// (keyframes and the Molang this pack's colossus animations use) so animation poses can be previewed.
//
// Geometry is converted to Blockbench space (x mirrored, x/y rotations negated), where the face names mean what they
// say: north = -Z (the front), east = +X, up = +Y. Same conventions as tools/sorcery/render_*.mjs.
import { blank } from "../img.mjs";

// ---------------------------------------------------------------- 4x4 matrices (row-major)
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    return o;
}
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
export const Sc = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export function R([rx, ry, rz]) {
    const [a, b, c] = [rx, ry, rz].map((d) => (d * Math.PI) / 180);
    const X = [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
    const Y = [Math.cos(b), 0, Math.sin(b), 0, 0, 1, 0, 0, -Math.sin(b), 0, Math.cos(b), 0, 0, 0, 0, 1];
    const Z = [Math.cos(c), -Math.sin(c), 0, 0, Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mul(Z, mul(Y, X));
}
export const ap = (m, [x, y, z], w = 1) => [0, 1, 2].map((r) => m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3] * w);
const bbPivot = (p = [0, 0, 0]) => [-p[0], p[1], p[2]];
const bbRot = (r = [0, 0, 0]) => [-r[0], -r[1], r[2]];
const about = (pivot, rot) => mul(T(...pivot), mul(R(rot), T(-pivot[0], -pivot[1], -pivot[2])));

// ---------------------------------------------------------------- Molang (the subset our animations use)
const fnCache = new Map();
export function molang(expr, ctx) {
    if (typeof expr === "number") return expr;
    let fn = fnCache.get(expr);
    if (!fn) {
        const js = expr
            .toLowerCase()
            .replace(/;\s*$/, "")
            .replace(/\bmath\.sin\(/g, "S(")
            .replace(/\bmath\.cos\(/g, "C(")
            .replace(/\bmath\.abs\(/g, "Math.abs(")
            .replace(/\bmath\.min\(/g, "Math.min(")
            .replace(/\bmath\.max\(/g, "Math.max(")
            .replace(/\bmath\.pow\(/g, "Math.pow(")
            .replace(/\bmath\.clamp\(/g, "CL(")
            .replace(/\bmath\.lerp\(/g, "L(")
            .replace(/\bmath\.mod\(/g, "M(")
            .replace(/\bmath\.pi\b/g, "Math.PI")
            .replace(/\b(q|query)\.(anim_time|life_time)\b/g, "t")
            .replace(/\b(q|query|v|variable|c|context)\.[a-z_]+(\([^)]*\))?/g, "0");
        fn = new Function("t", "S", "C", "CL", "L", "M", `return (${js});`);
        fnCache.set(expr, fn);
    }
    const S = (d) => Math.sin((d * Math.PI) / 180);
    const C = (d) => Math.cos((d * Math.PI) / 180);
    return fn(ctx.t, S, C, (v, a, b) => Math.max(a, Math.min(b, v)), (a, b, k) => a + (b - a) * k, (a, b) => a % b);
}

// ---------------------------------------------------------------- animation sampling
const vec = (v, ctx) => (Array.isArray(v) ? v.map((x) => molang(x, ctx)) : [molang(v, ctx), molang(v, ctx), molang(v, ctx)]);
function channel(ch, t) {
    if (Array.isArray(ch) || typeof ch !== "object") return vec(ch, { t });
    const keys = Object.keys(ch).map(Number).sort((a, b) => a - b);
    const val = (k, which) => {
        const v = ch[Object.keys(ch).find((s) => Number(s) === k)];
        if (Array.isArray(v) || typeof v !== "object") return vec(v, { t });
        return vec(v[which] ?? v.post ?? v.pre, { t });
    };
    if (t <= keys[0]) return val(keys[0], "pre");
    if (t >= keys[keys.length - 1]) return val(keys[keys.length - 1], "post");
    let i = 0;
    while (keys[i + 1] < t) i++;
    const a = val(keys[i], "post");
    const b = val(keys[i + 1], "pre");
    const k = (t - keys[i]) / (keys[i + 1] - keys[i]);
    const s = k * k * (3 - 2 * k); // smooth-ish, close to catmullrom for previews
    return a.map((x, j) => x + (b[j] - x) * s);
}

/** Pose of `anims` ([{ anim, t, weight }]) summed additively: { bone: { rot, pos, scale } }. */
export function samplePose(list) {
    const pose = {};
    for (const { anim, t, weight = 1 } of list) {
        if (!anim) continue;
        const tt = anim.loop && anim.animation_length ? t % anim.animation_length : Math.min(t, anim.animation_length ?? t);
        for (const [bone, chans] of Object.entries(anim.bones ?? {})) {
            const p = (pose[bone] ??= { rot: [0, 0, 0], pos: [0, 0, 0], scale: [1, 1, 1] });
            if (chans.rotation) channel(chans.rotation, tt).forEach((v, i) => (p.rot[i] += v * weight));
            if (chans.position) channel(chans.position, tt).forEach((v, i) => (p.pos[i] += v * weight));
            if (chans.scale) channel(chans.scale, tt).forEach((v, i) => (p.scale[i] *= 1 + (v - 1) * weight));
        }
    }
    return pose;
}

// ---------------------------------------------------------------- faces
function boneMatrix(g, name, pose, memo) {
    if (memo.has(name)) return memo.get(name);
    const b = g.bones.find((x) => x.name === name);
    const p = pose[name];
    const rot = (b.rotation ?? [0, 0, 0]).map((v, i) => v + (p?.rot[i] ?? 0));
    const piv = bbPivot(b.pivot);
    let own = mul(T(...piv), mul(R(bbRot(rot)), T(-piv[0], -piv[1], -piv[2])));
    if (p) {
        const [sx, sy, sz] = p.scale;
        own = mul(T(-p.pos[0], p.pos[1], p.pos[2]), mul(own, mul(T(...piv), mul(Sc(sx, sy, sz), T(-piv[0], -piv[1], -piv[2])))));
    }
    const m = b.parent ? mul(boneMatrix(g, b.parent, pose, memo), own) : own;
    memo.set(name, m);
    return m;
}

/** Every textured face as { pts: [TL, TR, BL], n, uv, size, flat }. `root` places the whole model. */
export function collectFaces(g, pose = {}, root = I4()) {
    const out = [];
    const memo = new Map();
    for (const b of g.bones) {
        const M = mul(root, boneMatrix(g, b.name, pose, memo));
        for (const c of b.cubes ?? []) {
            const [ox, oy, oz] = c.origin;
            const [sx, sy, sz] = c.size;
            const x0 = -(ox + sx);
            const x1 = -ox;
            const [y0, y1, z0, z1] = [oy, oy + sy, oz, oz + sz];
            const CM = c.rotation ? mul(M, about(bbPivot(c.pivot), bbRot(c.rotation))) : M;
            const corners = {
                north: [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [0, 0, -1]],
                south: [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [0, 0, 1]],
                east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [1, 0, 0]],
                west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [-1, 0, 0]],
                up: [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [0, 1, 0]],
                down: [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [0, -1, 0]],
            };
            const flat = c.size.some((v) => v === 0);
            for (const [face, { uv, uv_size }] of Object.entries(c.uv ?? {})) {
                const [a, bb, cc, n] = corners[face];
                out.push({ pts: [a, bb, cc].map((p) => ap(CM, p)), n: ap(CM, n, 0), uv, size: uv_size, flat });
            }
        }
    }
    return out;
}

/** Where locator `name` sits in the posed model (Blockbench space, model units), or null. */
export function locatorPos(g, name, pose = {}, root = I4()) {
    const b = g.bones.find((x) => x.locators?.[name]);
    if (!b) return null;
    return ap(mul(root, boneMatrix(g, b.name, pose, new Map())), bbPivot(b.locators[name]));
}

/** Plain coloured boxes (raw Bedrock coords): [{ o, s, c }] -> faces, for scale figures and the floor. */
export function boxFaces(boxes, root = I4()) {
    const out = [];
    for (const b of boxes) {
        const [ox, oy, oz] = b.o;
        const [sx, sy, sz] = b.s;
        const [x0, x1, y0, y1, z0, z1] = [-(ox + sx), -ox, oy, oy + sy, oz, oz + sz];
        const quads = [
            [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [0, 0, -1]],
            [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [0, 0, 1]],
            [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [1, 0, 0]],
            [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [-1, 0, 0]],
            [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [0, 1, 0]],
            [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [0, -1, 0]],
        ];
        for (const [a, bb, cc, n] of quads) out.push({ pts: [a, bb, cc].map((p) => ap(root, p)), n: ap(root, n, 0), color: b.c, checker: b.checker });
    }
    return out;
}

// ---------------------------------------------------------------- rasteriser
const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function texel(u, size, a) {
    const t = u + a * size;
    return size >= 0 ? Math.floor(t) : Math.ceil(t) - 1;
}

/**
 * Renders `faces` into a w x h panel. `dir` points from the model toward the camera; the model point `focus` lands
 * at the panel centre; `scale` is pixels per model unit; `bg` a vertical gradient [top, bottom]; `dark` dims the lit
 * texels (a night scene) while emissive texels stay full bright. `sprites` are particles
 * ({ p, half, uv, tex, tint: [r, g, b, a] 0..1, lit }, positions and sizes in model units, see colossus_fx_sim.mjs).
 */
export function renderPanel({ tex, faces, w, h, dir, focus, scale, bg, dark = 1, sprites = [] }) {
    const img = blank(w, h);
    for (let y = 0; y < h; y++) {
        const k = y / h;
        const c = [0, 1, 2].map((i) => Math.round(bg[0][i] * (1 - k) + bg[1][i] * k));
        for (let x = 0; x < w; x++) img.px.set([...c, 255], (y * w + x) * 4);
    }
    const zbuf = new Float64Array(w * h).fill(Infinity);
    const f = norm(dir.map((v) => -v));
    const upHint = Math.abs(f[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0];
    const r = norm(cross(f, upHint));
    const u = cross(r, f);
    const light = norm([-0.45, 0.85, -0.55]);
    const proj = (p) => {
        const q = [p[0] - focus[0], p[1] - focus[1], p[2] - focus[2]];
        return [w / 2 + dot(q, r) * scale, h / 2 - dot(q, u) * scale, dot(q, f)];
    };
    for (const face of faces) {
        const [P0, P1, P2] = face.pts.map(proj);
        const e1 = [P1[0] - P0[0], P1[1] - P0[1]];
        const e2 = [P2[0] - P0[0], P2[1] - P0[1]];
        const det = e1[0] * e2[1] - e1[1] * e2[0];
        if (Math.abs(det) < 1e-6) continue;
        const P3 = [P1[0] + e2[0], P1[1] + e2[1]];
        const minX = Math.max(0, Math.floor(Math.min(P0[0], P1[0], P2[0], P3[0])));
        const maxX = Math.min(w - 1, Math.ceil(Math.max(P0[0], P1[0], P2[0], P3[0])));
        const minY = Math.max(0, Math.floor(Math.min(P0[1], P1[1], P2[1], P3[1])));
        const maxY = Math.min(h - 1, Math.ceil(Math.max(P0[1], P1[1], P2[1], P3[1])));
        const ndl = dot(norm(face.n), light);
        const shade = (face.flat ? 0.62 + 0.38 * Math.abs(ndl) : Math.max(0.42, 0.66 + 0.34 * ndl)) * dark;
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const qx = x + 0.5 - P0[0];
                const qy = y + 0.5 - P0[1];
                const a = (qx * e2[1] - qy * e2[0]) / det;
                const b = (e1[0] * qy - e1[1] * qx) / det;
                if (a < 0 || a >= 1 || b < 0 || b >= 1) continue;
                const z = P0[2] + a * (P1[2] - P0[2]) + b * (P2[2] - P0[2]);
                if (z >= zbuf[y * w + x]) continue;
                if (face.color) {
                    zbuf[y * w + x] = z;
                    const ck = face.checker && (Math.floor(a * face.checker) + Math.floor(b * face.checker)) % 2 ? 0.88 : 1;
                    img.px.set([...face.color.map((v) => Math.round(v * shade * ck)), 255], (y * w + x) * 4);
                    continue;
                }
                const tx = texel(face.uv[0], face.size[0], a);
                const ty = texel(face.uv[1], face.size[1], b);
                if (tx < 0 || ty < 0 || tx >= tex.w || ty >= tex.h) continue;
                const o = (ty * tex.w + tx) * 4;
                const alpha = tex.px[o + 3];
                if (alpha === 0) continue;
                zbuf[y * w + x] = z;
                const s = alpha < 255 ? 1 : shade; // emissive: unlit
                img.px.set([Math.min(255, tex.px[o] * s), Math.min(255, tex.px[o + 1] * s), Math.min(255, tex.px[o + 2] * s), 255].map(Math.round), (y * w + x) * 4);
            }
        }
    }
    // particles: camera-facing squares, far to near, alpha-blended over what they are not hidden behind
    const list = sprites.map((sp) => ({ sp, P: proj(sp.p) })).sort((a, b) => b.P[2] - a.P[2]);
    const blend = (x, y, sp, o, lit) => {
        const a = (sp.tex.px[o + 3] / 255) * sp.tint[3];
        if (a < 0.05) return;
        const d = (y * w + x) * 4;
        for (let k = 0; k < 3; k++) img.px[d + k] = Math.round(img.px[d + k] * (1 - a) + Math.min(255, sp.tex.px[o + k] * sp.tint[k] * lit) * a);
    };
    for (const { sp, P } of list) {
        if (sp.flat) {
            // a flat sprite lying in the XZ plane (emitter_transform_xz): an affine quad, depth-tested, not written
            const hh = sp.half;
            const [Q0, Q1, Q2] = [[-hh, -hh], [hh, -hh], [-hh, hh]].map(([dx, dz]) => proj([sp.p[0] + dx, sp.p[1], sp.p[2] + dz]));
            const e1 = [Q1[0] - Q0[0], Q1[1] - Q0[1]];
            const e2 = [Q2[0] - Q0[0], Q2[1] - Q0[1]];
            const det = e1[0] * e2[1] - e1[1] * e2[0];
            if (Math.abs(det) < 1e-6) continue;
            const xs = [Q0[0], Q1[0], Q2[0], Q1[0] + e2[0]];
            const ys = [Q0[1], Q1[1], Q2[1], Q1[1] + e2[1]];
            const [u, v, sw, sh] = sp.uv;
            for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.ceil(Math.max(...ys))); y++) {
                for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(w - 1, Math.ceil(Math.max(...xs))); x++) {
                    const qx = x + 0.5 - Q0[0];
                    const qy = y + 0.5 - Q0[1];
                    const a = (qx * e2[1] - qy * e2[0]) / det;
                    const b = (e1[0] * qy - e1[1] * qx) / det;
                    if (a < 0 || a >= 1 || b < 0 || b >= 1) continue;
                    const z = Q0[2] + a * (Q1[2] - Q0[2]) + b * (Q2[2] - Q0[2]);
                    if (z >= zbuf[y * w + x]) continue;
                    blend(x, y, sp, ((v + Math.floor(b * sh)) * sp.tex.w + u + Math.floor(a * sw)) * 4, sp.lit ? dark : 1);
                }
            }
            continue;
        }
        const half = sp.half * scale;
        if (half < 0.3) continue;
        const [u, v, sw, sh] = sp.uv;
        const x0 = Math.round(P[0] - half);
        const y0 = Math.round(P[1] - half);
        const n = Math.max(1, Math.round(half * 2));
        for (let j = 0; j < n; j++) {
            for (let i = 0; i < n; i++) {
                const x = x0 + i;
                const y = y0 + j;
                if (x < 0 || y < 0 || x >= w || y >= h || P[2] >= zbuf[y * w + x]) continue;
                const o = ((v + Math.floor((j / n) * sh)) * sp.tex.w + u + Math.floor((i / n) * sw)) * 4;
                const a = (sp.tex.px[o + 3] / 255) * sp.tint[3];
                if (a < 0.05) continue;
                const lit = sp.lit ? dark : 1;
                const d = (y * w + x) * 4;
                for (let k = 0; k < 3; k++) img.px[d + k] = Math.round(img.px[d + k] * (1 - a) + Math.min(255, sp.tex.px[o + k] * sp.tint[k] * lit) * a);
            }
        }
    }
    return img;
}
