// tools/bosses_new/wraith_raster.mjs - a small software renderer for Bedrock geometry (render_wraith.mjs):
// orthographic, z-buffered, per-face UVs, alpha cut, simple lighting, and the entity_emissive_alpha rule
// (a low-alpha coloured texel glows; alpha 0 + black is cut). Poses add Bedrock-style bone rotation,
// position and scale offsets: { bone: { r: [x,y,z], p: [x,y,z], s: number } }.
import { blank } from "../img.mjs";

const I = function () {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
function mul(a, b) {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    return o;
}
const T = function (x, y, z) {
    return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
};
const S = function (k) {
    return [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1];
};
function R([rx, ry, rz]) {
    const [a, b, c] = [rx, ry, rz].map(function (d) {
        return (d * Math.PI) / 180;
    });
    const X = [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
    const Y = [Math.cos(b), 0, Math.sin(b), 0, 0, 1, 0, 0, -Math.sin(b), 0, Math.cos(b), 0, 0, 0, 0, 1];
    const Z = [Math.cos(c), -Math.sin(c), 0, 0, Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mul(Z, mul(Y, X));
}
function ap(m, [x, y, z], w = 1) {
    return [0, 1, 2].map(function (r) {
        return m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3] * w;
    });
}
const bbP = function (p = [0, 0, 0]) {
    return [-p[0], p[1], p[2]];
};
const bbR = function (r = [0, 0, 0]) {
    return [-r[0], -r[1], r[2]];
};
function about(pivot, rot, scale = 1) {
    return mul(T(...pivot), mul(R(rot), mul(S(scale), T(-pivot[0], -pivot[1], -pivot[2]))));
}

function boneMatrix(g, name, pose, cache) {
    if (cache.has(name)) return cache.get(name);
    const b = g.bones.find(function (x) {
        return x.name === name;
    });
    const o = pose[name] ?? {};
    const rot = (b.rotation ?? [0, 0, 0]).map(function (v, i) {
        return v + (o.r?.[i] ?? 0);
    });
    const pos = o.p ?? [0, 0, 0];
    const own = mul(T(...bbP(pos)), about(bbP(b.pivot), bbR(rot), o.s ?? 1));
    const m = b.parent ? mul(boneMatrix(g, b.parent, pose, cache), own) : own;
    cache.set(name, m);
    return m;
}

export function collectFaces(g, pose = {}, root = I()) {
    const out = [];
    const cache = new Map();
    for (const b of g.bones) {
        const M = mul(root, boneMatrix(g, b.name, pose, cache));
        for (const c of b.cubes ?? []) {
            const [ox, oy, oz] = c.origin;
            const [sx, sy, sz] = c.size;
            const x0 = -(ox + sx);
            const x1 = -ox;
            const [y0, y1, z0, z1] = [oy, oy + sy, oz, oz + sz];
            const CM = c.rotation ? mul(M, about(bbP(c.pivot), bbR(c.rotation))) : M;
            const corners = {
                north: [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [0, 0, -1]],
                south: [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [0, 0, 1]],
                east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [1, 0, 0]],
                west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [-1, 0, 0]],
                up: [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [0, 1, 0]],
                down: [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [0, -1, 0]],
            };
            const flat = c.size.some(function (v) {
                return v === 0;
            });
            for (const [face, { uv, uv_size }] of Object.entries(c.uv ?? {})) {
                const [a, bb, cc, n] = corners[face];
                out.push({ pts: [a, bb, cc].map(function (p) { return ap(CM, p); }), n: ap(CM, n, 0), uv, size: uv_size, flat });
            }
        }
    }
    return out;
}

const norm = function (v) {
    const l = Math.hypot(...v);
    return v.map(function (x) {
        return x / l;
    });
};
const cross = function (a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
};
const dot = function (a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
};
function texel(u, size, a) {
    const t = u + a * size;
    return 0 <= size ? Math.floor(t) : Math.ceil(t) - 1;
}

/**
 * Renders `faces` (from collectFaces) into a w x h panel. `dir` points from the model to the camera; `focus`
 * (Bedrock coords) lands at the panel centre; `scale` = pixels per model unit; `ambient` dims normal texels
 * (1 = daylight, 0.3 = night: glowing texels keep their full brightness).
 */
export function renderPanel({ w, h, dir, focus, scale, bg, faces, tex, ambient = 1, overlays = [] }) {
    const img = blank(w, h);
    for (let y = 0; y < h; y++) {
        const k = y / h;
        for (let x = 0; x < w; x++) {
            img.px.set([0, 1, 2].map(function (i) { return Math.round(bg[0][i] * (1 - k) + bg[1][i] * k); }).concat(255), (y * w + x) * 4);
        }
    }
    const baseTex = tex;
    const zbuf = new Float64Array(w * h).fill(Infinity);
    const f = norm(dir.map(function (v) { return -v; }));
    const upHint = 0.95 < Math.abs(f[1]) ? [0, 0, -1] : [0, 1, 0];
    const r = norm(cross(f, upHint));
    const u = cross(r, f);
    const light = norm([-0.45, 0.85, -0.55]);
    const fb = bbP(focus);
    const proj = function (p) {
        const q = [p[0] - fb[0], p[1] - fb[1], p[2] - fb[2]];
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
        const shade = (face.flat ? 0.62 + 0.38 * Math.abs(ndl) : Math.max(0.42, 0.66 + 0.34 * ndl)) * ambient;
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const qx = x + 0.5 - P0[0];
                const qy = y + 0.5 - P0[1];
                const a = (qx * e2[1] - qy * e2[0]) / det;
                const b = (e1[0] * qy - e1[1] * qx) / det;
                if (a < 0 || 1 <= a || b < 0 || 1 <= b) continue;
                const z = P0[2] + a * (P1[2] - P0[2]) + b * (P2[2] - P0[2]);
                if (zbuf[y * w + x] <= z) continue;
                const tex = face.tex ?? baseTex;
                const tx = texel(face.uv[0], face.size[0], a);
                const ty = texel(face.uv[1], face.size[1], b);
                if (tx < 0 || ty < 0 || tex.w <= tx || tex.h <= ty) continue;
                const o = (ty * tex.w + tx) * 4;
                const al = tex.px[o + 3];
                if (al === 0 && tex.px[o] + tex.px[o + 1] + tex.px[o + 2] === 0) continue;
                zbuf[y * w + x] = z;
                const e = 1 - al / 255; // emissive share
                const k = shade + (1 - shade) * e;
                img.px.set([tex.px[o] * k, tex.px[o + 1] * k, tex.px[o + 2] * k].map(function (v) { return Math.min(255, Math.round(v)); }).concat(255), (y * w + x) * 4);
            }
        }
    }
    // overlays (particles, hitbox lines) draw after the model with access to its depth buffer; `toScreen` takes
    // Bedrock model coordinates
    const toScreen = function (p) {
        return proj(bbP(p));
    };
    for (const fn of overlays) fn({ img, zbuf, toScreen, w, h, scale, right: r, up: u });
    return img;
}

/** Where locator `name` is (Bedrock model coords) with `pose` and `root` applied; null when no bone has it. */
export function locatorAt(g, name, pose = {}, root = I()) {
    const cache = new Map();
    for (const b of g.bones) {
        const loc = b.locators?.[name];
        if (!loc) continue;
        const p = ap(mul(root, boneMatrix(g, b.name, pose, cache)), bbP(Array.isArray(loc) ? loc : loc.offset));
        return bbP(p);
    }
    return null;
}

/** A root matrix that scales a model about its origin (the client entity's scripts.scale). */
export function scaleRoot(k) {
    return mul(S(k), I());
}

/** Linear keyframe sampling of a Bedrock animation channel ({ "t": [x,y,z] | { post } } or a fixed array). */
export function sample(channel, t, env) {
    if (channel === undefined) return undefined;
    if (Array.isArray(channel) || typeof channel !== "object") return evalVec(channel, env);
    const keys = Object.keys(channel).map(Number).sort(function (a, b) {
        return a - b;
    });
    const at = function (k) {
        const v = channel[Object.keys(channel).find(function (s) { return Number(s) === k; })];
        return evalVec(Array.isArray(v) ? v : v.post ?? v.pre, env);
    };
    if (t <= keys[0]) return at(keys[0]);
    for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i]) {
            const f = (t - keys[i - 1]) / (keys[i] - keys[i - 1]);
            const a = at(keys[i - 1]);
            const b = at(keys[i]);
            return a.map(function (v, j) {
                return v + (b[j] - v) * f;
            });
        }
    }
    return at(keys[keys.length - 1]);
}
function evalVec(v, env) {
    if (!Array.isArray(v)) return [molang(v, env), molang(v, env), molang(v, env)];
    return v.map(function (x) {
        return molang(x, env);
    });
}
/** Evaluates the small Molang subset the wraith animations use (math.* in degrees, q.life_time, q.anim_time). */
export function molang(x, env) {
    if (typeof x === "number") return x;
    const src = String(x)
        .replace(/math\.sin\(/g, "SIN(")
        .replace(/math\.cos\(/g, "COS(")
        .replace(/math\.(abs|min|max|pow|sqrt|floor)\(/g, "Math.$1(")
        .replace(/math\.clamp\(/g, "CLAMP(")
        .replace(/math\.lerp\(/g, "LERP(")
        .replace(/q(uery)?\.life_time/g, "LT")
        .replace(/q(uery)?\.anim_time/g, "AT")
        .replace(/q(uery)?\.modified_move_speed/g, "MS")
        .replace(/(q|query|v|variable)\.[a-z_]+/g, "0");
    const fn = new Function("SIN", "COS", "CLAMP", "LERP", "LT", "AT", "MS", `return (${src});`);
    return fn(
        function (d) { return Math.sin((d * Math.PI) / 180); },
        function (d) { return Math.cos((d * Math.PI) / 180); },
        function (v, a, b) { return Math.min(b, Math.max(a, v)); },
        function (a, b, t) { return a + (b - a) * t; },
        env.lt ?? 0,
        env.at ?? 0,
        env.ms ?? 0,
    );
}

/** Adds an animation's pose at time t (weight w) into `pose`. */
export function addAnim(pose, anim, t, env = {}, w = 1) {
    const e = { ...env, at: t };
    for (const [bone, ch] of Object.entries(anim?.bones ?? {})) {
        const o = (pose[bone] ??= {});
        const r = sample(ch.rotation, t, e);
        const p = sample(ch.position, t, e);
        const s = sample(ch.scale, t, e);
        if (r) o.r = (o.r ?? [0, 0, 0]).map(function (v, i) { return v + r[i] * w; });
        if (p) o.p = (o.p ?? [0, 0, 0]).map(function (v, i) { return v + p[i] * w; });
        if (s) o.s = (o.s ?? 1) * (1 + (s[0] - 1) * w);
    }
    return pose;
}
