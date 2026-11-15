// tools/sorcery/render_bow.mjs - preview of Ashstring (sg:sorc_bow) -> tools/sorcery/preview_bow.png.
// Renders the real geo + texture through the real attachable + animation JSON (the Molang below runs
// its pre_animation and bone expressions, so a typo there fails here): model views at rest and at full
// draw, first person (idle / half / full draw) and third person, plus the icon and the texture.
// A tiny software renderer in Blockbench's frame (Bedrock data with X mirrored: cube from.x =
// -(origin.x + size.x), pivot.x and animation position.x negated, Euler order ZYX with angles
// (-rx, -ry, rz)), which is what the game shows; faces use Bedrock's per-face UV layout.
// First person follows the vanilla guide pose (right arm [95, -45, 115] at [13.5, -10, 12]; the view
// looks along +Z of the model there). Run: node tools/sorcery/render_bow.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG } from "../img.mjs";

// --- 4x4 matrices (row-major, column vectors) --------------------------------------------------------
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) {
    const o = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
    return o;
}
export const chain = (...ms) => ms.reduce((a, b) => mul(a, b));
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
export const S = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const rad = (d) => (d * Math.PI) / 180;
export function Rx(d) {
    const c = Math.cos(rad(d));
    const s = Math.sin(rad(d));
    return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}
export function Ry(d) {
    const c = Math.cos(rad(d));
    const s = Math.sin(rad(d));
    return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
}
export function Rz(d) {
    const c = Math.cos(rad(d));
    const s = Math.sin(rad(d));
    return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
/** A Bedrock rotation [rx, ry, rz] in the Blockbench frame. */
export const bedrockR = ([rx, ry, rz]) => chain(Rz(rz), Ry(-ry), Rx(-rx));
export const apply = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};

// --- Molang ------------------------------------------------------------------------------------------
const MATH = {
    sin: (a) => Math.sin(rad(a)),
    cos: (a) => Math.cos(rad(a)),
    atan2: (y, x) => (Math.atan2(y, x) * 180) / Math.PI,
    atan: (a) => (Math.atan(a) * 180) / Math.PI,
    sqrt: Math.sqrt,
    abs: Math.abs,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    floor: Math.floor,
    clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    lerp: (a, b, t) => a + (b - a) * t,
};
const ALIAS = { q: "query", v: "variable", c: "context", t: "temp" };

function tokenize(src) {
    const out = [];
    const re = /\s*(?:(\d+\.?\d*|\.\d+)f?|([A-Za-z_][\w.]*)|('[^']*')|(&&|\|\||==|!=|<=|>=|[-+*/()?:,;<>!=]))/y;
    let at = 0;
    const s = src.trim();
    while (at < s.length) {
        re.lastIndex = at;
        const m = re.exec(s);
        if (!m || m[0].length === 0) throw new Error(`molang: cannot read "${s.slice(at, at + 20)}" in: ${src}`);
        at = re.lastIndex;
        if (m[1] !== undefined) out.push({ k: "num", v: parseFloat(m[1]) });
        else if (m[2] !== undefined) out.push({ k: "name", v: m[2].toLowerCase() });
        else if (m[3] !== undefined) out.push({ k: "str", v: m[3].slice(1, -1) });
        else out.push({ k: "op", v: m[4] });
        while (at < s.length && /\s/.test(s[at])) at++;
    }
    return out;
}

/** Evaluates a Molang expression or statement list against env { query, variable, context, temp }. */
export function molang(src, env) {
    if (typeof src === "number") return src;
    const toks = tokenize(String(src));
    let i = 0;
    const peek = () => toks[i];
    const take = (v) => {
        const t = toks[i];
        if (v !== undefined && (!t || t.v !== v)) throw new Error(`molang: expected "${v}" in: ${src}`);
        i++;
        return t;
    };
    const resolve = (name) => {
        const parts = name.split(".");
        const scope = ALIAS[parts[0]] ?? parts[0];
        return { scope, key: parts.slice(1).join(".") };
    };
    function primary() {
        const t = take();
        if (!t) throw new Error(`molang: unexpected end in: ${src}`);
        if (t.k === "num") return t.v;
        if (t.k === "str") return t.v;
        if (t.v === "(") {
            const v = ternary();
            take(")");
            return v;
        }
        if (t.v === "-") return -primary();
        if (t.v === "!") return primary() ? 0 : 1;
        if (t.k !== "name") throw new Error(`molang: unexpected "${t.v}" in: ${src}`);
        const { scope, key } = resolve(t.v);
        if (peek()?.v === "(") {
            take("(");
            const args = [];
            while (peek()?.v !== ")") {
                args.push(ternary());
                if (peek()?.v === ",") take(",");
            }
            take(")");
            const fn = scope === "math" ? MATH[key] : env[scope]?.[key];
            if (typeof fn !== "function") throw new Error(`molang: unknown function ${t.v} in: ${src}`);
            return fn(...args);
        }
        if (scope === "math" && key === "pi") return Math.PI;
        const bag = env[scope];
        if (!bag || !(key in bag)) throw new Error(`molang: unknown name ${t.v} in: ${src}`);
        const v = bag[key];
        return typeof v === "function" ? v() : v;
    }
    function binary(ops, next) {
        return () => {
            let a = next();
            while (peek() && peek().k === "op" && ops.includes(peek().v)) {
                const op = take().v;
                const b = next();
                a = op === "*" ? a * b : op === "/" ? a / b : op === "+" ? a + b : op === "-" ? a - b
                    : op === "<" ? +(a < b) : op === ">" ? +(a > b) : op === "<=" ? +(a <= b) : op === ">=" ? +(a >= b)
                    : op === "==" ? +(a === b) : op === "!=" ? +(a !== b) : op === "&&" ? +(a && b) : +(a || b);
            }
            return a;
        };
    }
    const mulDiv = binary(["*", "/"], primary);
    const addSub = binary(["+", "-"], mulDiv);
    const cmp = binary(["<", ">", "<=", ">="], addSub);
    const eq = binary(["==", "!="], cmp);
    const and = binary(["&&"], eq);
    const or = binary(["||"], and);
    function ternary() {
        const c = or();
        if (peek()?.v === "?") {
            take("?");
            const a = ternary();
            take(":");
            const b = ternary();
            return c ? a : b;
        }
        return c;
    }
    let last = 0;
    while (i < toks.length) {
        if (toks[i].k === "name" && toks[i + 1]?.v === "=" ) {
            const { scope, key } = resolve(take().v);
            take("=");
            const v = ternary();
            (env[scope] ??= {})[key] = v;
            last = v;
        } else last = ternary();
        if (peek()?.v === ";") take(";");
        else if (i < toks.length) throw new Error(`molang: trailing "${peek().v}" in: ${src}`);
    }
    return last;
}

// --- attachable pose -----------------------------------------------------------------------------------
function channel(val, env) {
    if (typeof val === "number" || typeof val === "string") return molang(val, env);
    if (Array.isArray(val)) return val.map((x) => channel(x, env));
    const keys = Object.keys(val).sort((a, b) => parseFloat(a) - parseFloat(b)); // keyframes: take the first
    return channel(val[keys[0]], env);
}
const vec3 = (v) => (Array.isArray(v) ? v : [v, v, v]);

/** Runs pre_animation + the animate list of an attachable; returns { boneLower: { rot, pos, scale } }. */
export function attachablePose(att, animations, env) {
    const d = att["minecraft:attachable"].description;
    for (const s of d.scripts?.pre_animation ?? []) molang(s, env);
    const pose = {};
    for (const entry of d.scripts?.animate ?? []) {
        const [key, cond] = typeof entry === "string" ? [entry, null] : Object.entries(entry)[0];
        if (cond !== null && !molang(cond, env)) continue;
        const id = d.animations?.[key];
        if (!id) throw new Error(`attachable animates "${key}" but has no such animation key`);
        const anim = animations[id];
        if (!anim) throw new Error(`animation ${id} not found`);
        for (const [bone, ch] of Object.entries(anim.bones ?? {})) {
            const p = (pose[bone.toLowerCase()] ??= { rot: [0, 0, 0], pos: [0, 0, 0], scale: [1, 1, 1] });
            if (ch.rotation !== undefined) p.rot = p.rot.map((a, k) => a + vec3(channel(ch.rotation, env))[k]);
            if (ch.position !== undefined) p.pos = p.pos.map((a, k) => a + vec3(channel(ch.position, env))[k]);
            if (ch.scale !== undefined) p.scale = p.scale.map((a, k) => a * vec3(channel(ch.scale, env))[k]);
        }
    }
    return pose;
}

// --- geometry -> triangles -------------------------------------------------------------------------------
// Corners [TL, TR, BL, BR] of each face (x0 < x1 etc., Blockbench frame).
const FACE = {
    north: (a, b) => [[b[0], b[1], a[2]], [a[0], b[1], a[2]], [b[0], a[1], a[2]], [a[0], a[1], a[2]]],
    south: (a, b) => [[a[0], b[1], b[2]], [b[0], b[1], b[2]], [a[0], a[1], b[2]], [b[0], a[1], b[2]]],
    east: (a, b) => [[b[0], b[1], b[2]], [b[0], b[1], a[2]], [b[0], a[1], b[2]], [b[0], a[1], a[2]]],
    west: (a, b) => [[a[0], b[1], a[2]], [a[0], b[1], b[2]], [a[0], a[1], a[2]], [a[0], a[1], b[2]]],
    up: (a, b) => [[b[0], b[1], b[2]], [a[0], b[1], b[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]]],
    down: (a, b) => [[b[0], a[1], a[2]], [a[0], a[1], a[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]],
};

function perFace(cube) {
    if (!Array.isArray(cube.uv)) return cube.uv ?? {};
    const [u, v] = cube.uv;
    const [w, h, d] = cube.size;
    return {
        east: { uv: [u, v + d], uv_size: [d, h] },
        north: { uv: [u + d, v + d], uv_size: [w, h] },
        west: { uv: [u + d + w, v + d], uv_size: [d, h] },
        south: { uv: [u + 2 * d + w, v + d], uv_size: [w, h] },
        up: { uv: [u + d, v], uv_size: [w, d] },
        down: { uv: [u + d + w, v + d], uv_size: [w, -d] },
    };
}

/**
 * Adds the triangles of a geometry to `out`. pose: bone -> { rot, pos, scale }; root: matrix for bones
 * without a parent; attach: matrix for the bound bone (the holder's hand, -24 y quirk included).
 */
export function geoTriangles(geoDesc, tex, pose, root, attach, out) {
    const bones = new Map(geoDesc.bones.map((b) => [b.name.toLowerCase(), b]));
    const W = new Map();
    const world = (b) => {
        const k = b.name.toLowerCase();
        if (W.has(k)) return W.get(k);
        const p = pose[k] ?? { rot: [0, 0, 0], pos: [0, 0, 0], scale: [1, 1, 1] };
        const piv = [-(b.pivot?.[0] ?? 0), b.pivot?.[1] ?? 0, b.pivot?.[2] ?? 0];
        const r = (b.rotation ?? [0, 0, 0]).map((a, i) => a + p.rot[i]);
        const pos = [-p.pos[0], p.pos[1], p.pos[2]];
        let m;
        if (b.binding && attach) m = chain(attach, T(...pos), bedrockR(r), S(...p.scale), T(-piv[0], -piv[1], -piv[2]));
        else {
            const base = b.parent ? world(bones.get(b.parent.toLowerCase())) : root;
            m = chain(base, T(...pos), T(...piv), bedrockR(r), S(...p.scale), T(-piv[0], -piv[1], -piv[2]));
        }
        W.set(k, m);
        return m;
    };
    for (const b of geoDesc.bones) {
        for (const c of b.cubes ?? []) {
            const inf = c.inflate ?? 0;
            const a = [-(c.origin[0] + c.size[0]) - inf, c.origin[1] - inf, c.origin[2] - inf];
            const z = [-c.origin[0] + inf, c.origin[1] + c.size[1] + inf, c.origin[2] + c.size[2] + inf];
            let m = world(b);
            if (c.rotation) {
                const cp = [-(c.pivot?.[0] ?? 0), c.pivot?.[1] ?? 0, c.pivot?.[2] ?? 0];
                m = chain(m, T(...cp), bedrockR(c.rotation), T(-cp[0], -cp[1], -cp[2]));
            }
            for (const [face, f] of Object.entries(perFace(c))) {
                if (!FACE[face] || !f?.uv_size) continue;
                const [p0, p1, p2, p3] = FACE[face](a, z).map((q) => apply(m, q));
                const [u, v] = f.uv;
                const [w, h] = f.uv_size;
                const uv = [[u, v], [u + w, v], [u, v + h], [u + w, v + h]];
                out.push({ p: [p0, p1, p2], uv: [uv[0], uv[1], uv[2]], tex, tw: geoDesc.description.texture_width, th: geoDesc.description.texture_height });
                out.push({ p: [p1, p3, p2], uv: [uv[1], uv[3], uv[2]], tex, tw: geoDesc.description.texture_width, th: geoDesc.description.texture_height });
            }
        }
    }
}

/** A flat-coloured box (Blockbench frame corners a..b) through matrix m. */
export function colorBox(m, a, b, rgb, out) {
    for (const face of Object.keys(FACE)) {
        const [p0, p1, p2, p3] = FACE[face](a, b).map((q) => apply(m, q));
        out.push({ p: [p0, p1, p2], color: rgb });
        out.push({ p: [p1, p3, p2], color: rgb });
    }
}

// --- rasteriser -------------------------------------------------------------------------------------------
/**
 * cam: { eye, target | forward, up?, ortho?: pixels per unit, fov?: vertical degrees, fit?: margin }
 * Draws tris into img inside rect [x, y, w, h] with a depth buffer. Returns nothing.
 */
export function render(img, rect, tris, cam, bg) {
    const [rx, ry, rw, rh] = rect;
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) img.px.set(bg, (y * img.w + x) * 4);
    const fwd = norm(cam.forward ?? sub(cam.target, cam.eye));
    const right = norm(cross(fwd, cam.up ?? [0, 1, 0]));
    const up = cross(right, fwd);
    const toCam = (p) => {
        const d = sub(p, cam.eye);
        return [dot(d, right), dot(d, up), dot(d, fwd)];
    };
    let scale = cam.ortho ?? 1;
    let ox = rx + rw / 2;
    let oy = ry + rh / 2;
    if (cam.ortho && cam.fit) {
        let lo = [Infinity, Infinity];
        let hi = [-Infinity, -Infinity];
        for (const t of tris) for (const p of t.p) {
            const c = toCam(p);
            lo = [Math.min(lo[0], c[0]), Math.min(lo[1], c[1])];
            hi = [Math.max(hi[0], c[0]), Math.max(hi[1], c[1])];
        }
        scale = Math.min((rw - 2 * cam.fit) / (hi[0] - lo[0]), (rh - 2 * cam.fit) / (hi[1] - lo[1]));
        ox = rx + rw / 2 - ((lo[0] + hi[0]) / 2) * scale;
        oy = ry + rh / 2 + ((lo[1] + hi[1]) / 2) * scale;
    }
    const focal = cam.ortho ? 0 : rh / 2 / Math.tan(rad((cam.fov ?? 70) / 2));
    const depth = new Float64Array(rw * rh).fill(-Infinity);
    const L = norm([0.35, 0.85, -0.4]);
    for (const t of tris) {
        const c = t.p.map(toCam);
        if (!cam.ortho && c.some((q) => q[2] < 0.5)) continue;
        const s = c.map((q) => (cam.ortho ? [ox + q[0] * scale, oy - q[1] * scale, 1, -q[2]] : [rx + rw / 2 + (focal * q[0]) / q[2], ry + rh / 2 - (focal * q[1]) / q[2], 1 / q[2], 1 / q[2]]));
        let n = norm(cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0])));
        const viewDir = cam.ortho ? fwd : norm(sub(t.p[0], cam.eye));
        if (dot(n, viewDir) > 0) n = n.map((x) => -x);
        const shade = 0.52 + 0.48 * Math.max(0, dot(n, L));
        const minX = Math.max(rx, Math.floor(Math.min(s[0][0], s[1][0], s[2][0])));
        const maxX = Math.min(rx + rw - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0])));
        const minY = Math.max(ry, Math.floor(Math.min(s[0][1], s[1][1], s[2][1])));
        const maxY = Math.min(ry + rh - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])));
        const area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (s[1][1] - s[0][1]);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const px = x + 0.5;
                const py = y + 0.5;
                const w0 = ((s[1][0] - px) * (s[2][1] - py) - (s[2][0] - px) * (s[1][1] - py)) / area;
                const w1 = ((s[2][0] - px) * (s[0][1] - py) - (s[0][0] - px) * (s[2][1] - py)) / area;
                const w2 = 1 - w0 - w1;
                if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
                const z = w0 * s[0][3] + w1 * s[1][3] + w2 * s[2][3];
                const di = (y - ry) * rw + (x - rx);
                if (z <= depth[di]) continue;
                let rgb;
                if (t.color) rgb = t.color;
                else {
                    const iw = w0 * s[0][2] + w1 * s[1][2] + w2 * s[2][2];
                    const u = (w0 * t.uv[0][0] * s[0][2] + w1 * t.uv[1][0] * s[1][2] + w2 * t.uv[2][0] * s[2][2]) / iw;
                    const v = (w0 * t.uv[0][1] * s[0][2] + w1 * t.uv[1][1] * s[1][2] + w2 * t.uv[2][1] * s[2][2]) / iw;
                    const tx = Math.min(t.tex.w - 1, Math.max(0, Math.floor((u / t.tw) * t.tex.w)));
                    const ty = Math.min(t.tex.h - 1, Math.max(0, Math.floor((v / t.th) * t.tex.h)));
                    const o = (ty * t.tex.w + tx) * 4;
                    if (t.tex.px[o + 3] < 128) continue;
                    rgb = [t.tex.px[o], t.tex.px[o + 1], t.tex.px[o + 2]];
                }
                depth[di] = z;
                const o = (y * img.w + x) * 4;
                img.px[o] = Math.min(255, rgb[0] * shade);
                img.px[o + 1] = Math.min(255, rgb[1] * shade);
                img.px[o + 2] = Math.min(255, rgb[2] * shade);
                img.px[o + 3] = 255;
            }
        }
    }
}

// --- player rigs (geometry.humanoid.custom, Blockbench frame) ---------------------------------------------
export const ARM_PIVOT = [5, 22, 0];
export const HAND_PIVOT = [6, 15, 1]; // rightItem [-6, 15, 1]
/** World matrix of the right arm for a Bedrock pose { rot, pos }. */
export function armMatrix(pose) {
    const pos = pose.pos ?? [0, 0, 0];
    return chain(T(-pos[0], pos[1], pos[2]), T(...ARM_PIVOT), bedrockR(pose.rot ?? [0, 0, 0]), T(-ARM_PIVOT[0], -ARM_PIVOT[1], -ARM_PIVOT[2]));
}
/** Frame a bound item bone hangs from: the right item bone (optionally rotated), then Bedrock's -24 y. */
export function handAttach(arm, itemRot = [0, 0, 0]) {
    return chain(arm, T(...HAND_PIVOT), bedrockR(itemRot), T(0, -24, 0));
}
const limbM = (pivot, rot) => chain(T(...pivot), bedrockR(rot), T(-pivot[0], -pivot[1], -pivot[2]));

/** Flat-coloured player (Blockbench frame, facing -Z); arms: { right: {rot, pos}, left: {rot} }. */
export function playerBoxes(arms, out) {
    const skin = [214, 168, 132];
    colorBox(I4(), [-4, 24, -4], [4, 32, 4], [120, 86, 60], out);
    colorBox(I4(), [-4, 12, -2], [4, 24, 2], [64, 116, 150], out);
    colorBox(I4(), [-0.1, 0, -2], [3.9, 12, 2], [58, 62, 104], out);
    colorBox(I4(), [-3.9, 0, -2], [0.1, 12, 2], [58, 62, 104], out);
    colorBox(armMatrix(arms.right), [4, 12, -2], [8, 24, 2], skin, out);
    colorBox(limbM([-5, 22, 0], arms.left?.rot ?? [0, 0, 0]), [-8, 12, -2], [-4, 24, 2], skin, out);
}

// --- the Ashstring preview ------------------------------------------------------------------------------
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(path.join(ROOT, rel));
const json = (rel) => JSON.parse(read(rel).toString("utf8"));

/** Molang env of the holder: ticks < 0 = not drawing, else ticks since the draw began. */
export function holderEnv(ticks, firstPerson) {
    const drawing = ticks >= 0;
    return {
        query: { main_hand_item_use_duration: drawing ? 72000 - ticks - 1 : 0, main_hand_item_max_duration: 72000, frame_alpha: 0, life_time: 3.3, item_slot_to_bone_name: () => "rightitem" },
        variable: {},
        context: { is_first_person: firstPerson ? 1 : 0, item_slot: "main_hand" },
        temp: {},
    };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const geo = json("RP/models/entity/sorc/sorc_bow.geo.json")["minecraft:geometry"][0];
    const att = json("RP/attachables/sorc_bow.json");
    const d = att["minecraft:attachable"].description;
    const anims = json("RP/animations/sorc/sorc_bow.animation.json").animations;
    const tex = decodePNG(read(`RP/${d.textures.default}.png`));
    const icon = decodePNG(read("RP/textures/items/sorc/sorc_bow.png"));
    // Checks: names line up, every UV lies on the texture, animated bones exist, the item parses.
    const bad = [];
    const item = json("BP/items/sorc_bow.json")["minecraft:item"];
    const { texture_width: tw, texture_height: th } = geo.description;
    if (d.geometry.default !== geo.description.identifier) bad.push(`attachable geometry ${d.geometry.default} != ${geo.description.identifier}`);
    if (tex.w / tw !== tex.h / th || tex.w % tw) bad.push(`texture ${tex.w}x${tex.h} vs uv space ${tw}x${th}`);
    if (item.description.identifier !== d.identifier || item.components["minecraft:icon"]?.textures?.default !== "sg_sorc_bow") bad.push("item id / icon key");
    const boneNames = new Set(geo.bones.map((b) => b.name.toLowerCase()));
    for (const b of geo.bones) for (const c of b.cubes ?? []) for (const [face, f] of Object.entries(c.uv)) {
        const [u0, u1, v0, v1] = [f.uv[0], f.uv[0] + f.uv_size[0], f.uv[1], f.uv[1] + f.uv_size[1]];
        if (Math.min(u0, u1) < 0 || Math.max(u0, u1) > tw || Math.min(v0, v1) < 0 || Math.max(v0, v1) > th) bad.push(`${b.name} ${face} uv off the texture`);
    }
    for (const id of Object.values(d.animations)) {
        if (!anims[id]) bad.push(`animation ${id} missing`);
        for (const bone of Object.keys(anims[id]?.bones ?? {})) if (!boneNames.has(bone.toLowerCase())) bad.push(`${id} animates missing bone ${bone}`);
    }
    const cubeCount = geo.bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0);
    console.log(`checks: ${cubeCount} cubes, ${bad.length ? bad.join("; ") : "all UVs on the texture, names and bones resolve, item ok"}`);
    if (bad.length) process.exitCode = 1;
    const bow = (ticks, fp, attach) => {
        const pose = attachablePose(att, anims, holderEnv(ticks, fp));
        if (!attach) delete pose.root; // model views: the draw animation only, no hold pose
        const out = [];
        geoTriangles(geo, tex, pose, I4(), attach, out);
        return out;
    };
    const img = blank(1044, 992);
    const BG = [30, 36, 48, 255];
    const SKY = [128, 176, 222, 255];
    for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
    // Row A: the model alone - side at rest, back at rest, 3/4 at rest, side at full draw.
    const side = { ortho: 1, fit: 12, eye: [60, 2, 0], forward: [-1, 0, 0] };
    render(img, [8, 8, 256, 256], bow(-1, false, null), side, BG);
    render(img, [268, 8, 256, 256], bow(-1, false, null), { ortho: 1, fit: 12, eye: [0, 2, -60], forward: [0, 0, 1] }, BG);
    render(img, [528, 8, 256, 256], bow(-1, false, null), { ortho: 1, fit: 12, eye: [40, 22, 38], target: [0, 2, 0] }, BG);
    render(img, [788, 8, 256, 256], bow(30, false, null), side, BG);
    // Row B: first person - idle, half drawn, full draw (the vanilla first-person arm pose).
    const fpArm = armMatrix({ pos: [13.5, -10, 12], rot: [95, -45, 115] });
    [-1, 10, 30].forEach((ticks, k) => {
        const tris = bow(ticks, true, handAttach(fpArm));
        colorBox(fpArm, [4, 12, -2], [8, 24, 2], [214, 168, 132], tris);
        render(img, [8 + k * 344, 272, 340, 192], tris, { eye: [0, 27.6, 0], forward: [0, 0, 1], fov: 70 }, SKY);
    });
    // Row C: third person - idle, full draw, full draw from the side. Custom items keep the plain
    // holding arm (the vanilla bow arms are keyed to the item name 'bow'), so this is a hip draw.
    const arms = { right: { rot: [-18, 0, 0] } };
    const tp = { eye: [36, 27, -42], target: [3, 15, -4], fov: 42 };
    [[-1, tp], [30, tp], [30, { eye: [60, 18, -8], target: [2, 15, -6], fov: 42 }]].forEach(([ticks, cam], k) => {
        const tris = bow(ticks, false, handAttach(armMatrix(arms.right)));
        playerBoxes(arms, tris);
        render(img, [8 + k * 344, 468, 340, 256], tris, cam, BG);
    });
    // Row D: the icon at 8x, 2x and 1x on a slot-grey, and the texture at 4x.
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) img.px.set((x >> 5) + (y >> 5) & 1 ? [139, 139, 139, 255] : [120, 120, 120, 255], ((728 + y) * img.w + 8 + x) * 4);
    const onGrey = (src, x0, y0, s) => {
        for (let y = 0; y < src.h * s; y++) for (let x = 0; x < src.w * s; x++) {
            const o = ((y / s | 0) * src.w + (x / s | 0)) * 4;
            const a = src.px[o + 3] / 255;
            const di = ((y0 + y) * img.w + x0 + x) * 4;
            for (let c = 0; c < 3; c++) img.px[di + c] = src.px[o + c] * a + img.px[di + c] * (1 - a);
        }
    };
    onGrey(icon, 8, 728, 8);
    for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) img.px.set([139, 139, 139, 255], ((728 + y) * img.w + 272 + x) * 4);
    onGrey(icon, 290, 746, 2);
    onGrey(icon, 336, 762, 1);
    blit(img, tex, 528, 728, 4);
    writeFileSync(path.join(ROOT, "tools/sorcery/preview_bow.png"), encodePNG(img));
    console.log("wrote tools/sorcery/preview_bow.png");
}
