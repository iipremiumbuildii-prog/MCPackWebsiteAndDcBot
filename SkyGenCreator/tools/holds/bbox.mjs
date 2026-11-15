// tools/holds/bbox.mjs - shared helper: where an attachable's geometry ends up under a hold animation.
//
// Everything is in Bedrock-native model units (1/16 block), in the root bone's space before the hand binding.
// Conventions match Blockbench (and tools/sorcery/render_*.mjs):
//   bone local  = T(pivot + animPos) * R(boneRot + animRot) * S(animScale) * T(-pivot), world = parent * local
//   R([a,b,c])  = Rz(-c) * Ry(b) * Rx(-a)   (x first, then y, then z; x and z turned the Blockbench way round)
//   cube        = origin-inflate .. origin+size+inflate, then its own rotation about its own pivot
// Animation values may be numbers, [x,y,z] arrays, Molang strings (plain numbers are read, anything else
// counts as 0 and is reported in `warnings`) or keyframe objects (the "0.0"/first keyframe is used).
//
// import { loadGeo, loadAnim, points, aabb, support, compare } from "./bbox.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const readJSON = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));

/** Geometry object by identifier (or the first one in the file). */
export function loadGeo(rel, id) {
    const list = readJSON(rel)["minecraft:geometry"];
    const g = id ? list.find((x) => x.description.identifier === id) : list[0];
    if (!g) throw new Error(`${rel}: no geometry ${id}`);
    return g;
}

/** { boneName: {rotation, position, scale} } of one animation. */
export function loadAnim(rel, name) {
    const a = readJSON(rel).animations[name];
    if (!a) throw new Error(`${rel}: no animation ${name}`);
    return a.bones ?? {};
}

const rad = (d) => (d * Math.PI) / 180;
const mm = (A, B) => {
    const C = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) C[i][j] += A[i][k] * B[k][j];
    return C;
};
const I4 = () => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
const T = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const S = ([x, y, z]) => [[x, 0, 0, 0], [0, y, 0, 0], [0, 0, z, 0], [0, 0, 0, 1]];
const Rx = (a) => [[1, 0, 0, 0], [0, Math.cos(a), -Math.sin(a), 0], [0, Math.sin(a), Math.cos(a), 0], [0, 0, 0, 1]];
const Ry = (a) => [[Math.cos(a), 0, Math.sin(a), 0], [0, 1, 0, 0], [-Math.sin(a), 0, Math.cos(a), 0], [0, 0, 0, 1]];
const Rz = (a) => [[Math.cos(a), -Math.sin(a), 0, 0], [Math.sin(a), Math.cos(a), 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
export const euler = ([a, b, c]) => mm(Rz(rad(-c)), mm(Ry(rad(b)), Rx(rad(-a))));
export const apply = (M, [x, y, z]) => [0, 1, 2].map((i) => M[i][0] * x + M[i][1] * y + M[i][2] * z + M[i][3]);

function vec3(v, warnings, what, fill = 0) {
    if (v === undefined || v === null) return [fill, fill, fill];
    if (typeof v === "object" && !Array.isArray(v)) {
        const keys = Object.keys(v).sort((a, b) => Number(a) - Number(b));
        let k = v[keys[0]];
        if (k && typeof k === "object" && !Array.isArray(k)) k = k.post ?? k.pre ?? k.vector ?? k;
        return vec3(k, warnings, what, fill);
    }
    const arr = Array.isArray(v) ? v : [v, v, v];
    return arr.map((x) => {
        if (typeof x === "number") return x;
        const n = Number(x);
        if (Number.isFinite(n)) return n;
        warnings.push(`${what}: Molang "${x}" read as ${fill}`);
        return fill;
    });
}

/**
 * All cube corners of `geo` under the animation `anim` (bones -> {rotation, position, scale}), plus an optional
 * extra transform on the whole root (e.g. to try a candidate fix). Returns { pts, byBone, warnings }.
 */
export function points(geo, anim = {}, opts = {}) {
    const warnings = [];
    const byName = new Map(geo.bones.map((b) => [b.name, b]));
    for (const name of Object.keys(anim)) if (!byName.has(name)) warnings.push(`animation bone "${name}" is not in ${geo.description.identifier} (ignored by the game)`);
    const world = new Map();
    const worldOf = (b) => {
        if (world.has(b.name)) return world.get(b.name);
        const a = anim[b.name] ?? {};
        const piv = b.pivot ?? [0, 0, 0];
        const rot = vec3(b.rotation, warnings, `${b.name}.rest`).map((r, i) => r + vec3(a.rotation, warnings, `${b.name}.rotation`)[i]);
        const pos = vec3(a.position, warnings, `${b.name}.position`);
        const sc = vec3(a.scale, warnings, `${b.name}.scale`, 1);
        let M = mm(T(piv.map((p, i) => p + pos[i])), mm(euler(rot), mm(S(sc), T(piv.map((p) => -p)))));
        const parent = b.parent ? byName.get(b.parent) : null;
        M = parent ? mm(worldOf(parent), M) : opts.pre ? mm(opts.pre, M) : M;
        world.set(b.name, M);
        return M;
    };
    const pts = [];
    const byBone = {};
    for (const b of geo.bones) {
        const M = worldOf(b);
        for (const c of b.cubes ?? []) {
            const inf = c.inflate ?? 0;
            const lo = c.origin.map((o) => o - inf);
            const hi = c.origin.map((o, i) => o + c.size[i] + inf);
            let C = I4();
            if (c.rotation) {
                const p = c.pivot ?? [0, 0, 0];
                C = mm(T(p), mm(euler(c.rotation), T(p.map((v) => -v))));
            }
            const MC = mm(M, C);
            for (let m = 0; m < 8; m++) {
                const q = apply(MC, [m & 1 ? hi[0] : lo[0], m & 2 ? hi[1] : lo[1], m & 4 ? hi[2] : lo[2]]);
                pts.push(q);
                (byBone[b.name] ??= []).push(q);
            }
        }
    }
    return { pts, byBone, warnings };
}

export function aabb(pts) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let i = 0; i < 3; i++) (lo[i] = Math.min(lo[i], p[i])), (hi[i] = Math.max(hi[i], p[i]));
    return { lo, hi, size: hi.map((h, i) => h - lo[i]) };
}

/** Furthest reach of the point set along unit direction d. */
export const support = (pts, d) => Math.max(...pts.map((p) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2]));

/** Evenly spread unit directions (Fibonacci sphere). */
export function directions(n = 2000) {
    const out = [];
    const g = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y);
        out.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]);
    }
    for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) out.push(a);
    return out;
}

/**
 * Compare a weapon's transformed points with a reference's: per-axis AABB overshoot, and the worst overshoot of
 * the weapon's reach over the reference's along any direction (convex-hull containment test).
 */
export function compare(weaponPts, refPts, dirs = directions()) {
    const W = aabb(weaponPts), R = aabb(refPts);
    const axisOver = [0, 1, 2].map((i) => ({ low: +(R.lo[i] - W.lo[i]).toFixed(3), high: +(W.hi[i] - R.hi[i]).toFixed(3) }));
    let worst = { over: -Infinity, dir: null };
    for (const d of dirs) {
        const over = support(weaponPts, d) - support(refPts, d);
        if (over > worst.over) worst = { over, dir: d };
    }
    return { weapon: W, ref: R, axisOver, worst };
}

export const fmt = (v) => `[${v.map((x) => x.toFixed(2).padStart(7)).join(",")}]`;
