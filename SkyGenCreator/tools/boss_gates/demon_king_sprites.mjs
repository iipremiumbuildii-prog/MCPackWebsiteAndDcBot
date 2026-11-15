// tools/boss_gates/demon_king_sprites.mjs - the plane (sprite) painters of the Gate of the Demon King and the
// helpers every painter shares: the flipbook frame, a looping pulse, value noise and a dithered ramp pick.
// The portal is four alpha-cut planes: a churning back plate (lava veins boiling through black, animated by the
// texture flipbook) and three glowing layers the idle animation spins against each other (a wide three-armed
// red spiral, a tighter two-armed orange one, a white-hot core). The ofuda are paper talismans on the pillars.
import { GLOW, put, cut, clamp, rng, hash } from "../bosses_new/wraith_lib.mjs";

export const NF = 6; // flipbook frames (the render controller shows them at 6 per second)
let frame = 0;
export function setFrame(f) {
    frame = f;
}
export function F() {
    return frame;
}
/** A value in -1..1 that loops over the flipbook (phase shifts it per texel). */
export function pulse(phase = 0) {
    return Math.sin((frame / NF) * Math.PI * 2 + phase);
}
function h2(ix, iy) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in 0..1. */
export function vnoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = h2(ix, iy) + (h2(ix + 1, iy) - h2(ix, iy)) * sx;
    const b = h2(ix, iy + 1) + (h2(ix + 1, iy + 1) - h2(ix, iy + 1)) * sx;
    return a + (b - a) * sy;
}
/** Colour from a ramp at level L (0..len-1); a narrow checker dither on the half steps when x, y are given. */
export function pick(ramp, L, x, y) {
    const l = clamp(L, 0, ramp.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    let i = lo;
    if (0.62 < f) i = lo + 1;
    else if (0.38 < f && x !== undefined && (x + y) % 2 === 0) i = lo + 1;
    return ramp[Math.min(i, ramp.length - 1)];
}
const LAVA = [[92, 8, 4], [150, 20, 6], [204, 48, 10], [240, 98, 20], [255, 156, 48], [255, 212, 108], [255, 246, 204]];
const VOID = [[3, 0, 2], [9, 1, 4], [18, 3, 7], [30, 5, 10]];
function glowAt(img, x, y, heat, a = GLOW) {
    put(img, x, y, pick(LAVA, heat, x, y), a);
}
/** Normalised polar coordinates of texel (x, y) on a w x h sprite: r = 1 on the inscribed ellipse. */
function polar(x, y, w, h) {
    const u = ((x + 0.5) / w) * 2 - 1;
    const v = ((y + 0.5) / h) * 2 - 1;
    return [Math.hypot(u, v), Math.atan2(v, u), u, v];
}
const TAU = Math.PI * 2;

// the back plate: black void with lava veins boiling through it (the veins drift round in a loop over the frames)
function portalBack(img, x0, y0, w, h) {
    const ph = (frame / NF) * TAU;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [r, a] = polar(x, y, w, h);
            if (1.04 < r) {
                cut(img, x0 + x, y0 + y);
                continue;
            }
            const sw = a + r * 2.6; // swirl the noise field round the centre
            const nx = Math.cos(sw) * r * 3.2 + Math.cos(ph) * 0.9;
            const ny = Math.sin(sw) * r * 3.2 + Math.sin(ph) * 0.9;
            const n = vnoise(nx + 20, ny + 20) * 0.65 + vnoise(nx * 2.3 + 5, ny * 2.3 + 9) * 0.35;
            const spiral = Math.sin(3 * a + r * 9 - ph) * 0.5 + 0.5;
            const heat = n * 2.6 + spiral * 1.6 - r * 1.1 + 0.1;
            if (heat < 1.7) {
                const d = clamp((heat - 0.2) * 1.6, 0, 3);
                put(img, x0 + x, y0 + y, pick(VOID, d, x, y), 150); // near-black, a faint ember glow
            } else glowAt(img, x0 + x, y0 + y, Math.min(3.2, (heat - 1.7) * 1.8 + 0.3));
        }
    }
}
// a spiral layer: `arms` crisp glowing arms that thin and brighten toward the centre; everything else cut
function spiral(img, x0, y0, w, h, arms, twist, width, lo, hi) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [r, a] = polar(x, y, w, h);
            const f = (((arms * a) / TAU + r * twist) % 1 + 1) % 1;
            const wd = width * (0.45 + r * 0.75); // arms swell toward the rim
            if (0.97 < r || r < 0.16 || wd < f) {
                cut(img, x0 + x, y0 + y);
                continue;
            }
            const mid = 1 - Math.abs(f / wd - 0.5) * 2; // 1 in the arm's middle
            glowAt(img, x0 + x, y0 + y, lo + (hi - lo) * (1 - r) + mid * 1.2 + pulse(r * 6 - a) * 0.4);
        }
    }
}
// sparks orbiting the core: a few bright dots and a broken ring (they twinkle frame to frame)
function sparks(img, x0, y0, w, h) {
    const R = rng(77 + frame * 13);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cut(img, x0 + x, y0 + y);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [r, a] = polar(x, y, w, h);
            if (0.4 < r && r < 0.5 && Math.sin(a * 5 + frame) > 0.3) glowAt(img, x0 + x, y0 + y, 2.8 + pulse(a) * 0.6);
        }
    }
    for (let i = 0; i < 9; i++) {
        const a = R() * TAU;
        const r = 0.3 + R() * 0.6;
        const x = Math.round(((Math.cos(a) * r + 1) / 2) * w - 0.5);
        const y = Math.round(((Math.sin(a) * r + 1) / 2) * h - 0.5);
        glowAt(img, x0 + x, y0 + y, 4.4);
        if (R() < 0.5) glowAt(img, x0 + x + 1, y0 + y, 3);
    }
}
function core(img, x0, y0, w, h) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [r, a] = polar(x, y, w, h);
            // a hot heart with a ragged, flickering edge
            if (0.62 + Math.sin(a * 7 + frame * 2) * 0.12 + pulse() * 0.06 < r) {
                cut(img, x0 + x, y0 + y);
                continue;
            }
            glowAt(img, x0 + x, y0 + y, 5.2 - r * 4.2 + pulse(r * 3) * 0.4);
        }
    }
}
// the ofuda: a paper strip, a red seal, black brush strokes, a torn foot
const PAPER = [[150, 138, 112], [192, 180, 152], [224, 214, 188], [240, 234, 214]];
function ofuda(img, x0, y0, w, h, part) {
    const R = rng(hash(part.name));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (y === h - 1 && R() < 0.5) {
                cut(img, x0 + x, y0 + y);
                continue;
            }
            let c = pick(PAPER, 2.2 + (R() - 0.5) * 0.8 - (x === w - 1 ? 1 : 0) + (x === 0 ? 0.6 : 0), x, y);
            const mid = x === Math.floor(w / 2);
            if (1 <= y && y <= 2 && 0 < x && x < w - 1) c = [168, 22, 20]; // the seal
            else if (mid && 4 <= y && y < h - 2 && R() < 0.75) c = [24, 18, 20];
            else if (!mid && 0 < x && x < w - 1 && 4 <= y && y < h - 2 && R() < 0.22) c = [40, 30, 30];
            put(img, x0 + x, y0 + y, c);
        }
    }
}

export const SPRITES = {
    portal_back: function (img, x, y, w, h) {
        portalBack(img, x, y, w, h);
    },
    swirl_a: function (img, x, y, w, h) {
        spiral(img, x, y, w, h, 3, 0.9, 0.13, 1.5, 3.6);
    },
    swirl_b: function (img, x, y, w, h) {
        sparks(img, x, y, w, h);
    },
    core: function (img, x, y, w, h) {
        core(img, x, y, w, h);
    },
    ofuda: function (img, x, y, w, h, part) {
        ofuda(img, x, y, w, h, part);
    },
};
