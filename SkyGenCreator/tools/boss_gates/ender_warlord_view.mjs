// tools/boss_gates/ender_warlord_view.mjs - posing helpers for the gate previews: faces of a posed Bedrock
// geometry with PER-AXIS bone scale (the portal eyes blink on y only), idle-animation poses, locators, the
// portal render controller's uv_anim + overlay pulse, a player for scale and hitbox outlines. Faces feed
// tools/bosses_new/wraith_raster.mjs renderPanel (orthographic, z-buffered, emissive-alpha aware).
import { sample } from "../bosses_new/wraith_raster.mjs";
import { molang } from "../bosses_new/wraith_raster.mjs";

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
const S = function ([x, y, z]) {
    return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
};
function R([rx, ry, rz]) {
    const [a, b, c] = [rx, ry, rz].map(function (d) { return (d * Math.PI) / 180; });
    const X = [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
    const Y = [Math.cos(b), 0, Math.sin(b), 0, 0, 1, 0, 0, -Math.sin(b), 0, Math.cos(b), 0, 0, 0, 0, 1];
    const Z = [Math.cos(c), -Math.sin(c), 0, 0, Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mul(Z, mul(Y, X));
}
function ap(m, [x, y, z], w = 1) {
    return [0, 1, 2].map(function (r) { return m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3] * w; });
}
const bbP = function (p = [0, 0, 0]) {
    return [-p[0], p[1], p[2]];
};
const bbR = function (r = [0, 0, 0]) {
    return [-r[0], -r[1], r[2]];
};
function about(pivot, rot, scale = [1, 1, 1]) {
    return mul(T(...pivot), mul(R(rot), mul(S(scale), T(-pivot[0], -pivot[1], -pivot[2]))));
}
function boneMatrix(g, name, pose, cache) {
    if (cache.has(name)) return cache.get(name);
    const b = g.bones.find(function (x) { return x.name === name; });
    const o = pose[name] ?? {};
    const rot = (b.rotation ?? [0, 0, 0]).map(function (v, i) { return v + (o.r?.[i] ?? 0); });
    const own = mul(T(...bbP(o.p ?? [0, 0, 0])), about(bbP(b.pivot), bbR(rot), o.s ?? [1, 1, 1]));
    const m = b.parent ? mul(boneMatrix(g, b.parent, pose, cache), own) : own;
    cache.set(name, m);
    return m;
}

/** Faces of geometry `g` posed by `pose` ({ bone: { r, p, s: [x,y,z] } }); `tex` tags every face's texture. */
export function facesOf(g, pose = {}, tex = undefined) {
    const out = [];
    const cache = new Map();
    for (const b of g.bones) {
        const M = boneMatrix(g, b.name, pose, cache);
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
            const flat = c.size.some(function (v) { return v === 0; });
            for (const [face, { uv, uv_size }] of Object.entries(c.uv ?? {})) {
                const [a, bb, cc, n] = corners[face];
                const f = { pts: [a, bb, cc].map(function (p) { return ap(CM, p); }), n: ap(CM, n, 0), uv, size: uv_size, flat };
                if (tex) f.tex = tex;
                out.push(f);
            }
        }
    }
    return out;
}

/** The idle pose at life time `t` (seconds): every animation channel is Molang on q.life_time. */
export function idlePose(anim, t) {
    const pose = {};
    const env = { lt: t, at: t };
    for (const [bone, ch] of Object.entries(anim?.bones ?? {})) {
        const o = (pose[bone] = {});
        const r = sample(ch.rotation, t, env);
        const p = sample(ch.position, t, env);
        const s = sample(ch.scale, t, env);
        if (r) o.r = r;
        if (p) o.p = p;
        if (s) o.s = s;
    }
    return pose;
}

/** Where locator `name` is (model px) in geometry `g` with `pose`; null when no bone has it. */
export function locatorAt(g, name, pose = {}) {
    const cache = new Map();
    for (const b of g.bones) {
        const loc = b.locators?.[name];
        if (!loc) continue;
        return bbP(ap(boneMatrix(g, b.name, pose, cache), bbP(Array.isArray(loc) ? loc : loc.offset)));
    }
    return null;
}

/**
 * The portal texture as the render controller shows it at life time `t`: rows rolled by the uv_anim v offset
 * (textures wrap) and the overlay_color pulse mixed in.
 */
export function portalAt(tex, rc, t) {
    const env = { lt: t, at: t };
    const mod = function (a, n) { return a - Math.floor(a / n) * n; };
    const offV = molang(String(rc.uv_anim.offset[1]).replace(/math\.mod\(([^,]+),\s*([^)]+)\)/, function (_, a, n) { return String(mod(molang(a, env), Number(n))); }), env);
    const oc = rc.overlay_color;
    const a = molang(oc.a, env);
    const col = [oc.r, oc.g, oc.b].map(function (v) { return molang(v, env) * 255; });
    const out = { w: tex.w, h: tex.h, px: new Uint8Array(tex.px.length) };
    const shift = Math.round(offV * tex.h);
    for (let y = 0; y < tex.h; y++) {
        const sy = mod(y + shift, tex.h);
        for (let x = 0; x < tex.w; x++) {
            const s = (sy * tex.w + x) * 4;
            const d = (y * tex.w + x) * 4;
            for (let k = 0; k < 3; k++) out.px[d + k] = Math.round(tex.px[s + k] * (1 - a) + col[k] * a);
            out.px[d + 3] = tex.px[s + 3];
        }
    }
    return out;
}

// a player (32 px Steve, flat grey) for scale
const refTex = { w: 2, h: 2, px: Uint8Array.from([150, 150, 162, 255, 118, 118, 130, 255, 118, 118, 130, 255, 150, 150, 162, 255]) };
export function playerFaces(x, z = -40) {
    const cubes = [[x - 4, 0, z - 2, 4, 12, 4], [x, 0, z - 2, 4, 12, 4], [x - 4, 12, z - 2, 8, 12, 4], [x - 8, 12, z - 2, 4, 12, 4], [x + 4, 12, z - 2, 4, 12, 4], [x - 4, 24, z - 4, 8, 8, 8]];
    const uv = Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(function (f) { return [f, { uv: [0, 0], uv_size: [1, 1] }]; }));
    const g = { bones: [{ name: "p", pivot: [0, 0, 0], cubes: cubes.map(function ([ox, oy, oz, sx, sy, sz]) { return { origin: [ox, oy, oz], size: [sx, sy, sz], uv }; }) }] };
    return facesOf(g, {}, refTex);
}

/** Overlay: box outlines [width, height (blocks), rgb, dashed, bottom (blocks)] centred on the entity. */
export function boxes(list) {
    return function ({ img, toScreen, w, h }) {
        for (const [bw, bh, col, dashed, b0 = 0] of list) {
            const x = bw * 8;
            const H = (b0 + bh) * 16;
            const B0 = b0 * 16;
            const c = [[-x, B0, -x], [x, B0, -x], [x, B0, x], [-x, B0, x]];
            const t = c.map(function (p) { return [p[0], H, p[2]]; });
            const edges = [];
            for (let i = 0; i < 4; i++) edges.push([c[i], c[(i + 1) % 4]], [t[i], t[(i + 1) % 4]], [c[i], t[i]]);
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
/** Overlay: a small cross at model point p (e.g. the portal centre / the boss exit point). */
export function marker(p, col) {
    return function ({ img, toScreen, w, h }) {
        const [sx, sy] = toScreen(p).map(Math.round);
        for (let k = -6; k <= 6; k++) {
            for (const [x, y] of [[sx + k, sy], [sx, sy + k]]) if (0 <= x && 0 <= y && x < w && y < h) img.px.set([...col, 255], (y * w + x) * 4);
        }
    };
}
