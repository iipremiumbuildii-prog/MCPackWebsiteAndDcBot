// tools/boss_gates/wraith_gate_sprites.mjs - the alpha-cut plane sprites of the Gate of the Hollow Wraith atlas
// (tattered banners, the two rotating wisp rings) and the portal flipbook (RP/textures/boss_gates/wraith_portal.png).
// Plane texel column u runs with model +x, row v runs down (model -y).
import { BONE, CLOTH, CYAN, VIO, DARK, BLACK, GLOW, HALF, blankImg, put, clamp, band, rng, hash, vnoise } from "./wraith_gate_lib.mjs";
import { archR, SPRING, PORTAL } from "./wraith_gate_parts.mjs";

function cut(img, x, y) {
    put(img, x, y, [0, 0, 0], 0);
}

// ------------------------------------------------------------------ tattered violet banner with the Hollow sigil
const SIGIL = [
    "...B...",
    "..B.B..",
    ".B...B.",
    ".B...B.",
    "B.ccc.B",
    "BcCwCcB",
    "B.ccc.B",
    "B.....B",
    "B..v..B",
    "BBBBBBB",
];
const PLEAT = [-0.9, 0.5, 0.9, 0.3, -0.4, 0.2, 0.8, 0.4, -0.3, 0.3, -0.7];
function banner(img, x0, y0, w, h, part) {
    const R = rng(hash(part.name));
    // tatter profile: how many texels each column loses at the bottom (a few long tongues, V cuts)
    const lose = [];
    for (let x = 0; x < w; x++) lose.push(Math.round(Math.abs(Math.sin(x * 1.9 + R() * 2)) * 6 + R() * 2));
    lose[0] = Math.max(lose[0], 3);
    const holes = [[2 + Math.floor(R() * 3), 16 + Math.floor(R() * 3)], [6 + Math.floor(R() * 3), 12 + Math.floor(R() * 4)]];
    const tmp = blankImg(w, h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const bottom = h - lose[x];
            if (bottom <= y) continue; // cut
            if (holes.some(function ([hx, hy]) { return (x === hx && y === hy) || (x === hx + 1 && y === hy); })) continue;
            let c;
            let a = 255;
            if (y < 2) c = y === 0 ? CLOTH[1] : CLOTH[2]; // the fold over the rod
            else if (y === 2) c = BONE[5];
            else if (y === 3) c = CLOTH[0];
            else {
                let L = 4.3 - (y / h) * 1.9 + PLEAT[x % PLEAT.length] * 0.7;
                if (x === 0) L -= 0.8;
                if (x === w - 1) L -= 0.5;
                c = band(CLOTH, L, x, y);
                const sx = x - Math.floor((w - 7) / 2);
                const row = SIGIL[y - 5];
                const ch = row && 0 <= sx && sx < 7 ? row[sx] : ".";
                if (ch === "B") c = BONE[6];
                else if (ch === "c") [c, a] = [CYAN[2], GLOW];
                else if (ch === "C") [c, a] = [CYAN[3], GLOW];
                else if (ch === "w") [c, a] = [CYAN[4], GLOW];
                else if (ch === "v") [c, a] = [VIO[3], HALF];
                if (y === 17) c = BONE[4];
                if (y === 18) c = CLOTH[0];
                if (bottom - 1 === y) [c, a] = [VIO[2], HALF]; // the frayed hem glows faintly
                else if (bottom - 2 === y) c = CLOTH[1];
                // frayed dark rims round the moth holes
                if (holes.some(function ([hx, hy]) { return Math.abs(x - hx - 0.5) < 2 && Math.abs(y - hy) < 1.5; })) c = CLOTH[1];
            }
            put(tmp, x, y, c, a);
        }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const sx = part.flipX ? w - 1 - x : x;
        img.px.set(tmp.px.subarray((y * w + sx) * 4, (y * w + sx) * 4 + 4), ((y0 + y) * img.w + x0 + x) * 4);
    }
}

// ------------------------------------------------------------------ rotating layers inside the portal
// ring A: three comet wisps chasing round (the bone spins so the heads lead: towards +angle in model x/y)
function ringA(img, x0, y0, w, h) {
    const c = (w - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x - c;
            const dy = c - y;
            const r = Math.hypot(dx, dy);
            const th = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
            let I = 0;
            for (let k = 0; k < 3; k++) {
                const d = (((k * 120 + 20 - th) % 360) + 360) % 360; // degrees behind the head
                if (140 < d) continue;
                const tail = 1 - d / 140;
                const rw = 12 - d * 0.025;
                const th2 = 0.4 + tail * 0.8;
                I = Math.max(I, tail * Math.exp(-(((r - rw) / th2) ** 2)));
            }
            if (I < 0.4) cut(img, x0 + x, y0 + y);
            else put(img, x0 + x, y0 + y, I > 0.9 ? CYAN[4] : I > 0.78 ? CYAN[3] : I > 0.6 ? VIO[4] : VIO[3], GLOW);
        }
    }
}
// ring B: violet sparks and a broken inner ring, spinning the other way
function ringB(img, x0, y0, w, h) {
    const c = (w - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x - c;
            const dy = c - y;
            const r = Math.hypot(dx, dy);
            const th = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
            let col = null;
            for (let k = 0; k < 6; k++) {
                const a = ((k * 60 + 15) * Math.PI) / 180;
                const sx = Math.cos(a) * 7.4;
                const sy = Math.sin(a) * 7.4;
                const d = Math.hypot(dx - sx, dy - sy);
                if (d < 0.75) col = k % 2 ? VIO[4] : CYAN[3];
                else if (d < 1.3 && k % 2 === 0) col = col ?? VIO[3];
            }
            if (!col && Math.abs(r - 4.6) < 0.6 && th % 60 < 30) col = VIO[2];
            if (col) put(img, x0 + x, y0 + y, col, GLOW);
            else cut(img, x0 + x, y0 + y);
        }
    }
}
export const SPRITES = { banner, ringA, ringB };

// ------------------------------------------------------------------ the portal flipbook
// 21 frames of 34 x 68 texels (7 columns x 3 rows in a 256 x 256 texture), played at 14 fps by the portal's
// render controller (uv_anim). Three log-spiral arms of violet mist wind into a cyan soul-light core; the
// swirl turns 120 degrees per loop and everything in it is 3-fold symmetric, so the loop is seamless.
export const PORTAL_TEX = 256;
export const PORTAL_FRAMES = 21;
export const PORTAL_COLS = 7;
export const PORTAL_FPS = 14;
const MIST = [DARK[0], DARK[1], DARK[2], VIO[0], VIO[1], VIO[2], VIO[3], VIO[4]];
const SOUL = [VIO[1], CYAN[0], CYAN[1], CYAN[2], CYAN[3], CYAN[4]];
function portalTexel(wx, wy, f) {
    if (Math.abs(wx) > 17 || wy < 8) return null;
    if (SPRING <= wy && archR(wx, wy) > 25.5) return null;
    const [cx, cy] = PORTAL.centre;
    const dx = wx - cx;
    const dy = (wy - cy) * 0.6;
    const r = Math.hypot(dx, dy);
    const th = Math.atan2(dy, dx);
    const phase = (2 * Math.PI * f) / PORTAL_FRAMES;
    const lr = Math.log(r + 1.5);
    const arms = 0.5 + 0.5 * Math.sin(3 * th + 4.6 * lr - phase);
    const ang = ((3 * th + 4.6 * lr - phase) / (2 * Math.PI)) * 4;
    const n = 0.62 * vnoise(lr * 2.6, ang, 7, 12) + 0.38 * vnoise(lr * 5.2, ang * 2, 8, 24);
    const core = clamp(1 - r / 8, 0, 1);
    // visible edge (the gum covers |x| > 15 and the arc beyond R 23): darken towards it for depth
    const edge = Math.min(15 - Math.abs(wx), wy - 12, SPRING <= wy ? 23 - archR(wx, wy) : 99);
    let L = 0.6 + arms * 2.4 + n * 3.0 + core * 3.4 - clamp(5 - edge, 0, 5) * 0.55;
    const soul = core > 0.25 || (arms > 0.82 && n > 0.52);
    if (soul) return band(SOUL, L - 2.2 + core * 1.5, Math.round(wx * 2), Math.round(wy * 2));
    return band(MIST, L, Math.round(wx * 2), Math.round(wy * 2));
}
export function drawPortal() {
    const img = blankImg(PORTAL_TEX, PORTAL_TEX);
    const { w, h } = PORTAL;
    for (let f = 0; f < PORTAL_FRAMES; f++) {
        const u0 = (f % PORTAL_COLS) * w;
        const v0 = Math.floor(f / PORTAL_COLS) * h;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const wx = -w / 2 + x + 0.5;
                const wy = PORTAL.c[1] + h / 2 - y - 0.5;
                const c = portalTexel(wx, wy, f);
                if (c) put(img, u0 + x, v0 + y, c, GLOW);
                else put(img, u0 + x, v0 + y, BLACK.map(function () { return 0; }), 0);
            }
        }
    }
    return img;
}
/** uv_anim offsets (fractions of the texture) for the render controller. */
export function portalUvAnim() {
    const fr = `math.mod(math.floor(q.life_time * ${PORTAL_FPS}), ${PORTAL_FRAMES})`;
    return {
        offset: [`math.mod(${fr}, ${PORTAL_COLS}) * ${PORTAL.w / PORTAL_TEX}`, `math.floor(${fr} / ${PORTAL_COLS}) * ${PORTAL.h / PORTAL_TEX}`],
        scale: [1.0, 1.0],
    };
}
