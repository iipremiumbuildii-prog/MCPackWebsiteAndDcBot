// tools/bosses_new/wraith_sprites.mjs - the sprite painters (one-textured, alpha-cut planes) of the Hollow
// Wraith atlas: mist, tatters, cape, heart glow, standing collar, tabard, crown halo, souls, bolt flare, and the
// big shapes - the shadow wings and the Hollow Eclipse. Every sprite scales to the plane size it is asked for.
// A sprite with part.flip is mirrored by wraith_lib's collectRequests (the right-hand copy).
// Big shapes are flat colour bands with solid edges (no random speckle), and glow is violet: cyan belongs to her
// eyes and heart (coreglow) only.
import { P, GLOW, HALF, rng, hash, put, glow, cut, clamp, line } from "./wraith_lib.mjs";

const CLOTH = [P.b0, P.k0, P.v0, P.v1, P.v2, P.v3, P.v4, P.v5];
function band(list, L, x, y) {
    const l = clamp(L, 0, list.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    let i = lo;
    if (0.58 < f) i = lo + 1;
    else if (0.42 < f && (x + y) % 2 === 0) i = lo + 1;
    return list[Math.min(i, list.length - 1)];
}
function folds(R, w, period = 3.4) {
    const phase = R() * 10;
    const out = [];
    for (let x = 0; x < w; x++) {
        const v = Math.sin(((x + phase) / period) * Math.PI * 2);
        out.push(v < -0.5 ? -1 : v < 0.5 ? 0 : 1);
    }
    return out;
}

// ------------------------------------------------------------------ mist: a tapering glowing wisp
function mist(img, x0, y0, w, h, part) {
    const R = rng(hash(`mist:${part.share ?? part.name}`));
    const phase = R() * 6;
    for (let y = 0; y < h; y++) {
        const t = y / (h - 1);
        const hw = (w / 2) * (1 - Math.pow(t, 1.4)) * (0.8 + 0.2 * Math.sin(y * 1.9 + phase));
        const cx = (w - 1) / 2 + Math.sin(t * 3.2 + phase) * 1.6 * t;
        for (let x = 0; x < w; x++) {
            const d = Math.abs(x - cx);
            if (hw + 0.35 < d) continue;
            const k = d / Math.max(hw, 0.5);
            if (0.72 < k && R() < 0.4) continue; // wispy, broken edges
            let c;
            let a = GLOW;
            if (k < 0.28) c = t < 0.3 ? P.g2 : P.g3;
            else if (k < 0.62) c = P.g1;
            else {
                c = P.g0;
                a = HALF;
            }
            if (y === 0) {
                c = P.v1;
                a = 255;
            }
            put(img, x0 + x, y0 + y, c, a);
        }
    }
}
// ------------------------------------------------------------------ tatter: ragged strips dissolving into light
function tatter(img, x0, y0, w, h, part) {
    const R = rng(hash(`tatter:${part.share ?? part.name}`));
    const lens = [];
    while (lens.length < w) {
        const sw = 1 + Math.floor(R() * 3);
        const L = Math.round(h - R() * h * 0.5);
        for (let i = 0; i < sw && lens.length < w; i++) lens.push(clamp(L - (i === sw - 1 ? 1 : 0), Math.ceil(h * 0.45), h));
    }
    const f = folds(R, w);
    // part.dim: the rags over her chest end in plain cloth, not light (their tips would line up into a stripe)
    const dim = !!part.dim;
    for (let x = 0; x < w; x++) {
        const L = lens[x];
        for (let y = 0; y < L; y++) {
            const px = x0 + x;
            const py = y0 + y;
            if (dim && y === L - 1) put(img, px, py, P.v2);
            else if (dim && y >= L - 3) put(img, px, py, band(CLOTH, 3.4 - 2.4 * (y / h) + f[x] * 0.7, x, y));
            else if (y === L - 1) glow(img, px, py, P.g3, GLOW);
            else if (y === L - 2) glow(img, px, py, P.g1, GLOW);
            else if (y === L - 3 && 4 < L) glow(img, px, py, P.g0, HALF);
            else put(img, px, py, band(CLOTH, 3.4 - 2.4 * (y / h) + f[x] * 0.7 - (y === 0 ? 0.8 : 0), x, y));
        }
    }
    const holes = Math.floor((w * h) / 140);
    for (let i = 0; i < holes; i++) {
        const x = Math.floor(R() * w);
        const y = Math.floor(h * 0.35 + R() * h * 0.35);
        if (y < lens[x] - 4) cut(img, x0 + x, y0 + y);
    }
}
function cape(img, x0, y0, w, h, part) {
    tatter(img, x0, y0, w, h, part);
    // the sigil of the Hollow on the back: a ringed, lidless eye in violet light
    const cx = (w - 1) / 2;
    const cy = 9;
    for (let y = 3; y < 16; y++) {
        for (let x = 0; x < w; x++) {
            const d = Math.hypot(x - cx, (y - cy) * 1.05);
            if (Math.abs(d - 5) < 0.5) glow(img, x0 + x, y0 + y, P.g2, (x + y) % 2 ? GLOW : HALF);
            else if (Math.abs(y - cy) < 1 && Math.abs(x - cx) < 3.5) glow(img, x0 + x, y0 + y, Math.abs(x - cx) < 1 ? P.g3 : P.g2, Math.abs(x - cx) < 1 ? GLOW : HALF);
            else if (Math.abs(x - cx) < 0.6 && 1 < Math.abs(y - cy) && Math.abs(y - cy) < 4) put(img, x0 + x, y0 + y, P.v5);
        }
    }
}
// ------------------------------------------------------------------ heart glow: a cyan star round the soul-heart
function coreglow(img, x0, y0, w, h) {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    const big = 7 <= w;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            const d = dx + dy;
            if (dx < 0.6 || dy < 0.6) {
                // the four long rays
                if (d < 1.5) continue;
                glow(img, x0 + x, y0 + y, d < 2.6 ? P.c3 : d < 3.6 ? P.c2 : P.c1, d < 3.6 ? GLOW : HALF);
            } else if (big && Math.abs(dx - dy) < 0.6 && d < 4.5) glow(img, x0 + x, y0 + y, d < 3 ? P.c2 : P.c0, d < 3 ? GLOW : HALF);
            else if (big && 3.4 <= d && d < 4.2) glow(img, x0 + x, y0 + y, P.c0, HALF);
        }
    }
}
// ------------------------------------------------------------------ standing collar panel: a tall pointed flap
function collar(img, x0, y0, w, h) {
    for (let y = 0; y < h; y++) {
        const t = y / (h - 1); // 0 top (the point) .. 1 base
        const half = ((w - 1) / 2) * Math.min(1, 0.15 + t * 1.25);
        const cx = (w - 1) / 2 + (1 - t) * 0.8; // the point curls a little outward
        for (let x = 0; x < w; x++) {
            const d = x - cx;
            if (half + 0.45 < Math.abs(d)) continue;
            const edge = half - 0.8 < Math.abs(d);
            let c = band(CLOTH, 3.2 + t * 0.8 - (d < 0 ? 0 : 1.2), x, y);
            let a = 255;
            // a solid lit edge and a solid violet-lit inner edge (no dashes), a glowing point, a dark foot
            if (edge && d < 0) c = P.v4;
            if (edge && 0 <= d) {
                c = P.g1;
                a = HALF;
            }
            if (y < 2) {
                c = y === 0 ? P.g3 : P.g2;
                a = GLOW;
            }
            if (y === h - 1) c = P.v1;
            put(img, x0 + x, y0 + y, c, a);
        }
    }
}
// ------------------------------------------------------------------ the rune tabard
function tabard(img, x0, y0, w, h, part) {
    tatter(img, x0, y0, w, h, part);
    const R = rng(hash("tabard"));
    const foot = h - 5;
    for (let y = 0; y < foot; y++) {
        for (let x = 0; x < w; x++) {
            // dark violet edges (no silver frame: it read as a grey box on the gown)
            let c = x === 0 || x === w - 1 ? P.v0 : x === 1 || x === w - 2 ? P.v2 : P.v1;
            if (y === 0) c = P.v2;
            put(img, x0 + x, y0 + y, c);
        }
    }
    const mid = Math.floor(w / 2);
    const glyphs = [[[0, 0], [-1, 1], [0, 1], [0, 2]], [[-1, 0], [0, 0], [0, 1], [-1, 2], [0, 2]], [[0, 0], [-1, 1], [0, 2], [-1, 2]]];
    for (let y = 3, i = 0; y + 3 < foot; y += 4, i++) {
        const g = glyphs[(i + Math.floor(R() * 3)) % glyphs.length];
        for (const [dx, dy] of g) glow(img, x0 + mid + dx, y0 + y + dy, i % 2 === 0 ? P.g2 : P.g3);
    }
}
// ------------------------------------------------------------------ the crown's halo (lies flat, spins)
function halo(img, x0, y0, w, h) {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (5.0 <= d && d < 6.2) {
                const spark = Math.abs(x - cx) < 0.6 || Math.abs(y - cy) < 0.6;
                glow(img, x0 + x, y0 + y, spark ? P.c3 : (x + y) % 3 === 0 ? P.g3 : P.g2);
            }
        }
    }
}
function soul(img, x0, y0, w, h) {
    const map = [".c.", ".C.", "cC.", "cCc", "CWC", ".C."];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ch = (map[y] ?? "")[x] ?? ".";
            // pale violet soul-fire (cyan is kept for her eyes and heart)
            if (ch === "c") glow(img, x0 + x, y0 + y, P.g1);
            else if (ch === "C") glow(img, x0 + x, y0 + y, P.g2);
            else if (ch === "W") glow(img, x0 + x, y0 + y, P.h1);
        }
    }
}
function flare(img, x0, y0, w, h) {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            const r = Math.hypot(dx, dy);
            if (dx < 0.6 || dy < 0.6) glow(img, x0 + x, y0 + y, r < 1.5 ? P.c3 : r < 2.6 ? P.g3 : P.g1, r < 3.6 ? GLOW : HALF);
            else if (Math.abs(dx - dy) < 0.6 && r < 3.2) glow(img, x0 + x, y0 + y, r < 2 ? P.c2 : P.c1);
            else if (r < 1.8) glow(img, x0 + x, y0 + y, P.c2);
        }
    }
}

// ------------------------------------------------------------------ the shadow wing (u = 0 at the spine)
// The leading edge is a spectral bone rising from the root to a clawed tip; ragged cloth hangs from it, split by
// glowing ribs that run from the root to the points of the trailing edge; every strip ends in violet light.
function wingShape(w, h) {
    const rootV = Math.round(h * 0.4);
    const arm = function (u) {
        return rootV * Math.pow(1 - u, 1.35);
    };
    const fingers = [0.36, 0.66, 0.93];
    const bottom = function (u) {
        let v = (h - 1) * (1 - 0.8 * Math.pow(u, 1.15));
        let prev = 0;
        for (const f of fingers) {
            if (u <= f) {
                v -= h * 0.1 * Math.sin((Math.PI * (u - prev)) / (f - prev)); // scallops between the points
                break;
            }
            prev = f;
        }
        return Math.max(arm(u) + 2, v);
    };
    return { rootV, arm, bottom, fingers };
}
// Clean shapes, not noise: a smooth membrane in three flat bands (black-violet under the bone, violet toward the
// ragged edge), three pale spectral finger bones and the leading-edge bone drawn as solid lines (half-glowing, so
// they hold at night), and full violet glow only at the bone tips. No holes, no dither, no cyan.
function wing(img, x0, y0, w, h, part, under = false) {
    const R = rng(hash(`wing:${part.share ?? part.name}`));
    const { rootV, arm, bottom, fingers } = wingShape(w, h);
    const small = w < 12;
    const lens = [];
    for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        let b = bottom(u);
        // a few torn notches in the trailing edge (never at a finger point)
        const nearFinger = fingers.some((f) => Math.abs(u - f) < 0.06);
        if (!small && !nearFinger && R() < (under ? 0.3 : 0.2)) b -= 1 + Math.floor(R() * 2);
        lens.push(Math.round(b));
    }
    for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const top = Math.round(arm(u));
        const bot = lens[x];
        for (let y = top; y <= bot && y < h; y++) {
            const t = (y - top) / Math.max(1, bot - top);
            let c = under ? (t < 0.6 ? P.k0 : P.v0) : t < 0.45 ? P.v0 : t < 0.8 ? P.v1 : P.v2;
            if (!under && y === bot) c = P.v3; // the membrane's thin torn edge catches the light
            put(img, x0 + x, y0 + y, c);
        }
    }
    if (under) return;
    // finger bones from the root to the points of the trailing edge
    const ribs = small ? [fingers[1]] : fingers;
    for (const f of ribs) {
        const fx = Math.round(f * (w - 1));
        const fy = lens[fx];
        line(0, rootV, fx, fy, function (x, y, i, n) {
            if (y < Math.round(arm(x / (w - 1)))) return;
            if (n - 2 <= i) glow(img, x0 + x, y0 + y, i === n ? P.g3 : P.g2); // the glowing tip
            else put(img, x0 + x, y0 + y, i < n * 0.3 ? P.a4 : P.a3, HALF + 40);
        });
    }
    // the leading-edge bone (a pale line, a darker line under it) ending in a black claw with a violet point
    for (let x = 0; x < w; x++) {
        const y = Math.round(arm(x / (w - 1)));
        put(img, x0 + x, y0 + y, x < w * 0.3 ? P.a4 : P.a3, HALF + 40);
        if (y + 1 < h && 1 < x && y + 1 <= lens[x]) put(img, x0 + x, y0 + y + 1, P.a1, HALF + 60);
    }
    if (!small) {
        put(img, x0 + w - 2, y0, P.x2);
        put(img, x0 + w - 2, y0 + 1, P.x1);
    }
    glow(img, x0 + w - 1, y0, P.g3);
}
function wingUnder(img, x0, y0, w, h, part) {
    wing(img, x0, y0, w, h, part, true);
}

// ------------------------------------------------------------------ the Hollow Eclipse
// One solid shape: a clear hollow, a continuous violet corona brightening toward the band (the light of the
// eclipse), a solid obsidian band lit from the top left, and eight evenly spaced spikes of the same length
// tapering to violet points. Flat colour bands only (no speckle), no cyan.
function eclipse(img, x0, y0, w, h) {
    const R0 = w / 2;
    const c = (w - 1) / 2;
    const small = w < 16;
    const spikes = 8;
    const [HOLLOW, CORONA, BAND] = small ? [0.4, 0.58, 0.8] : [0.5, 0.62, 0.76];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x - c;
            const dy = y - c;
            const rho = Math.hypot(dx, dy) / R0;
            const ang = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI); // 0 = up, clockwise
            const px = x0 + x;
            const py = y0 + y;
            const sector = (ang / (2 * Math.PI)) * spikes;
            const off = Math.abs(sector - Math.round(sector)); // 0 on a spike's axis .. 0.5 between spikes
            const lit = dx + dy < -R0 * 0.2; // the top-left half catches the light
            if (rho < HOLLOW) continue;
            if (rho < CORONA) {
                const k = (rho - HOLLOW) / (CORONA - HOLLOW);
                glow(img, px, py, small ? P.g2 : k < 0.34 ? P.g1 : k < 0.67 ? P.g2 : P.g3);
                continue;
            }
            if (rho < BAND) {
                const k = (rho - CORONA) / (BAND - CORONA);
                let col = lit ? P.x3 : P.x1;
                if (k < 0.18 && !small) col = lit ? P.x4 : P.x2; // the inner lip, lit by the corona
                else if (k > 0.8) col = lit ? P.x2 : P.x0; // the outer edge turns away from the light
                put(img, px, py, col);
                continue;
            }
            // spikes: all the same length, a lit and a shadowed facet, a violet point
            const t = (rho - BAND) / (1 - BAND);
            if (1 < t) continue;
            const halfW = (small ? 0.24 : 0.2) * (1 - t) + 0.03;
            if (halfW < off) continue;
            const lead = sector - Math.round(sector) < 0;
            if (0.8 < t) glow(img, px, py, P.g3);
            else put(img, px, py, lead ? (lit ? P.x3 : P.x2) : P.x0);
        }
    }
}

export const SPRITES = { mist, tatter, cape, coreglow, collar, tabard, halo, soul, flare, wing, wing_under: wingUnder, eclipse };
