// tools/boss_gates/ender_warlord_sprites.mjs - the alpha-cut sprite planes of the Gate of the Ender Warlord atlas
// (the two portal swirls, the tiny staring eyes), the tileable portal void (ender_warlord_portal.png, scrolled by
// the portal render controller's uv_anim) and the particle sprite sheet (ender_warlord_fx.png).
import { CRY, EM, EE, h3, ink, blankImg, clamp, mix, put, GLOW } from "./ender_warlord_lib.mjs";

const TAU = Math.PI * 2;
function cut(img, x, y) {
    put(img, x, y, [0, 0, 0], 0);
}

/**
 * A spiral swirl: `arms` arms winding `twist` radians per texel of radius, arm half-width `cover` (in cos space),
 * coloured from a hot core out to deep violet; everything outside the arms is cut (the void shows through).
 */
function swirl(img, x0, y0, w, h, { arms, twist, cover, rim, seed, teal, hot, core }) {
    const R = w / 2;
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const dx = i + 0.5 - w / 2;
            const dy = j + 0.5 - h / 2;
            const r = Math.hypot(dx, dy);
            const f = r / R;
            if (0.97 < f) {
                cut(img, x0 + i, y0 + j);
                continue;
            }
            const th = Math.atan2(dy, dx);
            const v = Math.cos(arms * th + r * twist);
            const width = cover + f * 0.18; // arms widen a little as they unwind
            const speck = h3(i, j, seed);
            if (f < core) {
                ink(img, x0 + i, y0 + j, f < core * 0.5 ? CRY[5] : CRY[4], 1); // the white-hot eye of the vortex
                continue;
            }
            if (v < 1 - width - (f > rim ? 0.25 : 0)) {
                if (speck > 0.988 && f < 0.9) ink(img, x0 + i, y0 + j, teal && speck > 0.994 ? EE[8] : CRY[5], 1);
                else cut(img, x0 + i, y0 + j);
                continue;
            }
            // brightness: hot near the centre and along the arm's spine, deep violet at its edges and far out
            const spine = (v - (1 - width)) / width;
            let k = clamp(hot - f * 4.2 + spine * 1.4, 0, 5);
            if (speck < 0.12) k -= 1;
            let c = k < 0.5 ? VOID_RAMP[4] : CRY[Math.round(clamp(k, 0, 5))];
            if (teal && spine < 0.3 && 0.3 < f) c = mix(c, EE[4], 0.5);
            ink(img, x0 + i, y0 + j, c, 1);
        }
    }
}
// swirl A (behind): three broad dim arms and the hot core; swirl B (in front): two thin arms with teal edges
function swirlA(img, x0, y0, w, h) {
    swirl(img, x0, y0, w, h, { arms: 3, twist: 0.3, cover: 0.34, rim: 0.8, seed: 41, teal: false, hot: 4.4, core: 0.14 });
}
function swirlB(img, x0, y0, w, h) {
    swirl(img, x0, y0, w, h, { arms: 2, twist: -0.24, cover: 0.2, rim: 0.7, seed: 42, teal: true, hot: 3.6, core: 0 });
}
/** A tiny almond eye: pale glowing white, a magenta iris round a black slit, dark lids, corners cut. */
function peye(img, x0, y0, w, h) {
    const mc = (w - 1) / 2;
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const corner = (i === 0 || i === w - 1) && (j === 0 || j === h - 1);
            if (corner) {
                cut(img, x0 + i, y0 + j);
                continue;
            }
            const di = Math.abs(i - mc);
            let c;
            if (j === 0) c = [70, 12, 100]; // upper lid
            else if (di < 0.6 || (w % 2 === 0 && di < 0.6)) c = [8, 0, 14]; // slit pupil
            else if (di < 1.6 && h > 3) c = EM[2];
            else if (di < 1.6) c = EM[3];
            else c = j === h - 1 ? [214, 190, 236] : [246, 234, 255];
            ink(img, x0 + i, y0 + j, c, 1);
        }
    }
}
export const SPRITES = { swirl_a: swirlA, swirl_b: swirlB, peye };

// ------------------------------------------------------------------ the portal void (tileable, 64 x 64)
// Deep void-violet clouds (periodic noise, so the texture wraps both ways), brighter down the middle column (the
// vortex behind the swirls; the scroll only moves it vertically), sprinkled with white, lilac and End-teal stars,
// each with a fading streak ABOVE it: the uv_anim scrolls the void downwards, so the stars fall.
const VOID_RAMP = [[4, 1, 12], [10, 3, 26], [20, 7, 46], [34, 12, 74], [54, 20, 108], [82, 32, 150], [118, 52, 196], [160, 92, 236], [206, 150, 255]];
export function drawPortal(S = 64) {
    const img = blankImg(S, S);
    // wrapping value noise: random lattice values, smoothstep-interpolated, two octaves (cells of 16 and 8)
    const noise = function (x, y, cell, seed) {
        const n = S / cell;
        const gx = x / cell;
        const gy = y / cell;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const sx = gx - x0;
        const sy = gy - y0;
        const u = sx * sx * (3 - 2 * sx);
        const v = sy * sy * (3 - 2 * sy);
        const at = function (i, j) {
            return h3(((i % n) + n) % n, ((j % n) + n) % n, seed);
        };
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * u;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * u;
        return a + (b - a) * v;
    };
    const field = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const v = noise(x, y, 16, 5) * 0.65 + noise(x, y, 8, 6) * 0.35;
            const mid = 1 - Math.abs(x + 0.5 - S / 2) / (S / 2);
            field[y * S + x] = 0.6 + v * 3.6 + mid * mid * 2.2;
        }
    }
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const L = field[y * S + x];
            const lo = Math.floor(clamp(L, 0, VOID_RAMP.length - 1));
            const f = L - lo;
            const k = f > 0.6 || (f > 0.4 && (x + y) % 2 === 0) ? lo + 1 : lo;
            ink(img, x, y, VOID_RAMP[clamp(k, 0, VOID_RAMP.length - 1)], 1);
        }
    }
    // stars with falling streaks
    for (let n = 0; n < 46; n++) {
        const x = Math.floor(h3(n, 1, 77) * S);
        const y = Math.floor(h3(n, 2, 77) * S);
        const kind = h3(n, 3, 77);
        const col = kind < 0.55 ? [236, 222, 255] : kind < 0.8 ? [206, 150, 255] : [140, 246, 222];
        const len = 1 + Math.floor(h3(n, 4, 77) * 4);
        for (let t = 1; t <= len; t++) {
            const o = ((((y - t) % S) + S) % S) * S + x;
            const base = [img.px[o * 4], img.px[o * 4 + 1], img.px[o * 4 + 2]];
            ink(img, x, (((y - t) % S) + S) % S, mix(base, col, 0.55 * (1 - t / (len + 1))), 1);
        }
        ink(img, x, y, col, 1);
        if (kind > 0.9) {
            // a bright four-point star
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const xx = (x + dx + S) % S;
                const yy = (y + dy + S) % S;
                ink(img, xx, yy, mix(col, VOID_RAMP[6], 0.4), 1);
            }
        }
    }
    return img;
}

// ------------------------------------------------------------------ particle sheet (32 x 32, 8 x 8 cells, white)
// row 0: portal speck (plus -> dot -> pixel), row 1: end-rod sparkle (star, shrinking), row 2: diamond glint,
// row 3: soft mote. Particles tint them; transparent texels round every sprite (a filled cell draws a square).
export const FX_SIZE = 32;
export function drawFxSheet() {
    const img = blankImg(FX_SIZE, FX_SIZE);
    const W = [255, 255, 255];
    const G = [200, 200, 200];
    const px = function (cx, cy, pts) {
        for (const [x, y, c] of pts) put(img, cx * 8 + x, cy * 8 + y, c ?? W, 255);
    };
    // row 0: speck frames
    px(0, 0, [[3, 2, G], [2, 3, G], [3, 3], [4, 3, G], [3, 4, G], [4, 4, G], [4, 2, G], [2, 4, G]]);
    px(1, 0, [[3, 3], [4, 3], [3, 4], [4, 4, G]]);
    px(2, 0, [[3, 3], [4, 4, G]]);
    px(3, 0, [[3, 3, G]]);
    // row 1: sparkle frames
    px(0, 1, [[3, 1, G], [3, 2], [1, 3, G], [2, 3], [3, 3], [4, 3], [5, 3, G], [3, 4], [3, 5, G], [2, 2, G], [4, 4, G], [4, 2, G], [2, 4, G]]);
    px(1, 1, [[3, 2], [2, 3], [3, 3], [4, 3], [3, 4]]);
    px(2, 1, [[3, 2, G], [2, 3, G], [3, 3], [4, 3, G], [3, 4, G]]);
    px(3, 1, [[3, 3]]);
    // row 2: diamond glint frames
    px(0, 2, [[3, 1, G], [2, 2], [3, 2], [4, 2], [1, 3, G], [2, 3], [3, 3], [4, 3], [5, 3, G], [2, 4], [3, 4], [4, 4], [3, 5, G]]);
    px(1, 2, [[3, 2], [2, 3], [3, 3], [4, 3], [3, 4]]);
    px(2, 2, [[3, 2, G], [3, 3], [3, 4, G], [2, 3, G], [4, 3, G]]);
    px(3, 2, [[3, 3, G]]);
    // row 3: soft motes
    px(0, 3, [[2, 2, G], [3, 2], [4, 2], [5, 2, G], [2, 3], [3, 3], [4, 3], [5, 3], [2, 4], [3, 4], [4, 4], [5, 4], [2, 5, G], [3, 5], [4, 5], [5, 5, G]]);
    px(1, 3, [[3, 3], [4, 3], [3, 4], [4, 4], [2, 3, G], [5, 4, G], [3, 2, G], [4, 5, G]]);
    return img;
}
export { GLOW };
