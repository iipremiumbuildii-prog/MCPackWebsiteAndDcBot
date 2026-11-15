// tools/fog_dome/fog.mjs - bakes the fog dome's texture atlas from the Demon King's own smoke puff
// (RP/textures/bosses/particle/fumasa.png: 8 frames of 24x24, one flat grey, the puff is all alpha).
//
// The fog is made the way the boss makes its blackout: many of those puffs, at random turns and
// sizes, layered on top of each other - only here they are splatted onto the SURFACE of a sphere
// instead of floating in the air. The layering is done on the sphere itself (each texel of each
// facet region is a 3D point on the dome), so neighbouring facets continue each other's smoke and
// no seam shows. With V = N (shape.mjs) every facet has its own texture and nothing repeats; were V
// ever lowered, the puffs would be copied round every 360/(N/V) degrees, but the thick and thin
// patches are worked out AFTER the copying, so those would still not repeat.
//
// ALPHA is the smoke's thickness. RGB is its SHADING, like the boss's black-to-grey fade: thick smoke
// dark, thin wisps light, and billows lit from above (a spot whose smoke thins out just above it is
// a lit top, one that thickens above it a shaded underside). The dome's colour tints this at
// palette.js TINT strength, so every colour keeps the light and dark of real smoke.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodePNG } from "../img.mjs";
import { ATLAS_H, ATLAS_W, B, FACETS, N, P, V, edgeCover, facetPoint, regionOf, texelToFacet } from "./shape.mjs";

export function loadPuffFrames(root) {
    const img = decodePNG(readFileSync(join(root, "RP", "textures", "bosses", "particle", "fumasa.png")));
    const size = img.h; // 24
    const frames = [];
    for (let f = 0; f < Math.floor(img.w / size); f++) {
        const a = new Float32Array(size * size);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) a[y * size + x] = img.px[(y * img.w + f * size + x) * 4 + 3] / 255;
        frames.push(a);
    }
    return { size, frames };
}

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const turnY = (p, a) => ({ x: p.x * Math.cos(a) + p.z * Math.sin(a), y: p.y, z: -p.x * Math.sin(a) + p.z * Math.cos(a) });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
};

function randomUnit(rnd) {
    const y = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
}

export const DEFAULTS = {
    seed: 20260928,
    puffs: 1500, // all the way round (before any copies, were V < N)
    sizeMin: 0.18, // radians across one whole 24px frame
    sizeMax: 0.36,
    frameWeights: [0.5, 0.3, 0.15, 0.05],
    blobs: 10, // large thick / thin patches
    thin: 0.7, // strength in the thinnest patch, relative
    thick: 1.3, // strength in the thickest patch
    target: 0.58, // mean alpha of one face over the whole shell (two faces make ~0.82)
};

// The shading baked into RGB (0..255): thick smoke THICK, thin wisps THIN, plus up to +-LIGHT where
// a billow's top or underside is; LIFT = how far "above" is looked for that, in radians.
export const SHADE = { thick: 72, thin: 214, light: 46, lift: 0.035 };

// Puffs (with their copies, if any) and the thick/thin patch field that scales them.
export function makePuffs(opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    const rnd = mulberry(o.seed);
    const blobs = Array.from({ length: o.blobs }, () => ({ c: randomUnit(rnd), k: 3 + rnd() * 6, w: rnd() }));
    const patch = (p) => {
        let s = 0;
        for (const bl of blobs) s += bl.w * Math.exp(bl.k * (dot(p, bl.c) - 1));
        return Math.min(1, s);
    };
    const pickFrame = () => {
        let r = rnd();
        for (let i = 0; i < o.frameWeights.length; i++) if ((r -= o.frameWeights[i]) <= 0) return i;
        return 0;
    };
    const repeats = N / V;
    const base = [];
    for (let i = 0; i < Math.round(o.puffs / repeats); i++) {
        const c = randomUnit(rnd);
        const helper = Math.abs(c.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
        let e1 = norm(cross(helper, c));
        let e2 = cross(c, e1);
        const spin = rnd() * Math.PI * 2;
        [e1, e2] = [
            { x: e1.x * Math.cos(spin) + e2.x * Math.sin(spin), y: e1.y * Math.cos(spin) + e2.y * Math.sin(spin), z: e1.z * Math.cos(spin) + e2.z * Math.sin(spin) },
            { x: -e1.x * Math.sin(spin) + e2.x * Math.cos(spin), y: -e1.y * Math.sin(spin) + e2.y * Math.cos(spin), z: -e1.z * Math.sin(spin) + e2.z * Math.cos(spin) },
        ];
        const size = o.sizeMin + rnd() * (o.sizeMax - o.sizeMin);
        base.push({ c, e1, e2, size, frame: pickFrame(), flip: rnd() < 0.5 });
    }
    const puffs = [];
    for (let k = 0; k < repeats; k++) {
        const a = (k * 2 * Math.PI) / repeats;
        for (const p of base) {
            const c = turnY(p.c, a);
            const strength = o.thin + (o.thick - o.thin) * patch(c); // after the copy: patches never repeat
            puffs.push({ ...p, c, e1: turnY(p.e1, a), e2: turnY(p.e2, a), strength, cosLimit: Math.cos(p.size * 0.75) });
        }
    }
    return { puffs, options: o };
}

// Optical depth of the layered puffs at unit direction p (alpha = 1 - exp(-gain * depth)).
export function depthAt(p, puffs, frames) {
    const { size, frames: fr } = frames;
    let depth = 0;
    for (const q of puffs) {
        const d = dot(p, q.c);
        if (d < q.cosLimit) continue;
        let a = dot(p, q.e1) / q.size + 0.5;
        const b = dot(p, q.e2) / q.size + 0.5;
        if (a < 0 || a >= 1 || b < 0 || b >= 1) continue;
        if (q.flip) a = 1 - a - 1e-9;
        const alpha = fr[q.frame][Math.floor(b * size) * size + Math.floor(a * size)] * q.strength;
        if (alpha > 0) depth += -Math.log(1 - Math.min(0.97, alpha));
    }
    return depth;
}

// The unit direction a little "above" p on the sphere (towards the north pole), and how much "above"
// means there (1 at the equator, 0 at a pole where it has no direction).
function above(p, lift) {
    const up = { x: -p.y * p.x, y: 1 - p.y * p.y, z: -p.y * p.z }; // +Y minus its part along p
    const w = Math.hypot(up.x, up.y, up.z);
    if (w < 1e-6) return { q: p, w: 0 };
    return { q: norm({ x: p.x + (up.x / w) * lift, y: p.y + (up.y / w) * lift, z: p.z + (up.z / w) * lift }), w };
}

// The puffs that can reach any texel of one facet region (a cap around the facet, plus the lift).
function puffsNear(b, s, puffs, lift) {
    const f = FACETS[b];
    const corners = [[f.xLeft, 0], [f.xRight, 0], [f.xLeft, 1], [f.xRight, 1], [(f.xLeft + f.xRight) / 2, 0.5]];
    const dirs = corners.map(([lx, t]) => norm(facetPoint(b, s, lx, t)));
    const centre = dirs[4];
    const reach = Math.max(...dirs.map((d) => Math.acos(clamp(dot(d, centre), -1, 1)))) + lift;
    return puffs.filter((q) => Math.acos(clamp(dot(q.c, centre), -1, 1)) <= reach + q.size * 0.75 + 1e-3);
}

// Bakes the atlas. Returns { img: { w, h, px }, stats }.
export function bakeAtlas(root, opts = {}) {
    const frames = loadPuffFrames(root);
    const { puffs, options } = makePuffs(opts);
    const depth = new Float32Array(ATLAS_W * ATLAS_H);
    const depthUp = new Float32Array(ATLAS_W * ATLAS_H);
    const upW = new Float32Array(ATLAS_W * ATLAS_H);
    const cover = new Float32Array(ATLAS_W * ATLAS_H);
    for (let b = 0; b < B; b++) {
        for (let v = 0; v < V; v++) {
            const near = puffsNear(b, v, puffs, SHADE.lift);
            for (const face of [0, 1]) {
                const reg = regionOf(b, v, face);
                for (let j = 0; j < P; j++) {
                    for (let i = 0; i < P; i++) {
                        const k = (reg.v + j) * ATLAS_W + reg.u + i;
                        const { lx, t } = texelToFacet(b, face, i, j);
                        cover[k] = edgeCover(b, lx, t);
                        if (!cover[k]) continue;
                        const p = norm(facetPoint(b, v, lx, t));
                        depth[k] = depthAt(p, near, frames);
                        const up = above(p, SHADE.lift);
                        depthUp[k] = depthAt(up.q, near, frames);
                        upW[k] = up.w;
                    }
                }
            }
        }
    }
    // The gain that gives the target mean alpha, weighted by how much of each texel is on the shell
    // and by the facet's real area (polar facets are small).
    const areaOf = (k) => {
        const row = Math.floor(k / ATLAS_W / P);
        const f = FACETS[B - 1 - row];
        return ((f.w0 + f.w1) / 2) * f.h;
    };
    const meanAlpha = (g) => {
        let s = 0;
        let w = 0;
        for (let k = 0; k < depth.length; k++) {
            if (!cover[k]) continue;
            const wt = cover[k] * areaOf(k);
            s += (1 - Math.exp(-g * depth[k])) * wt;
            w += wt;
        }
        return s / w;
    };
    let lo = 0;
    let hi = 20;
    for (let it = 0; it < 50; it++) {
        const mid = (lo + hi) / 2;
        if (meanAlpha(mid) < options.target) lo = mid;
        else hi = mid;
    }
    const gain = (lo + hi) / 2;
    const img = { w: ATLAS_W, h: ATLAS_H, px: new Uint8Array(ATLAS_W * ATLAS_H * 4) };
    const hist = new Array(10).fill(0);
    const shadeHist = new Array(8).fill(0);
    let n = 0;
    for (let k = 0; k < depth.length; k++) {
        const o = k * 4;
        img.px[o] = img.px[o + 1] = img.px[o + 2] = Math.round((SHADE.thick + SHADE.thin) / 2);
        if (!cover[k]) continue;
        // Shading from the smoke itself, the same for every facet that draws this spot.
        const full = 1 - Math.exp(-gain * depth[k]);
        const lit = clamp(gain * (depth[k] - depthUp[k]), -1, 1) * upW[k];
        const shade = Math.round(clamp(SHADE.thin + (SHADE.thick - SHADE.thin) * smooth(0.12, 0.9, full) + SHADE.light * lit, 0, 255));
        img.px[o] = img.px[o + 1] = img.px[o + 2] = shade;
        // Coverage thins the optical depth, not the alpha: where two facets' edge texels overlap
        // (coverage c and about 1 - c) their layered alpha then adds up to the fog's own, and the
        // seam does not show as a lighter line.
        const a = 1 - Math.exp(-gain * depth[k] * cover[k]);
        img.px[o + 3] = Math.round(Math.min(1, a) * 255);
        if (cover[k] === 1) {
            hist[Math.min(9, Math.floor(a * 10))]++;
            shadeHist[Math.min(7, Math.floor(shade / 32))]++;
            n++;
        }
    }
    const pct = (h) => h.map((x) => Math.round((x / n) * 1000) / 10);
    return { img, stats: { gain, mean: meanAlpha(gain), histogram: pct(hist), shade: pct(shadeHist), puffs: puffs.length } };
}
