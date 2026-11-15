// tools/boss_gates/colossus_gate_paint.mjs - palettes, noise and the material painters of the Gate of the Seedstone
// Colossus (draw_colossus.mjs). Every painter is POSITION-AWARE: it is called once per texel with the texel's point on
// the model (geometry space, model units: x across, y up, z front = negative) and returns [r, g, b, a]. So brick courses,
// plate seams and forge cracks line up across neighbouring cubes and run round corners, like a real voxel build.
//
// EMISSIVE: the client entity uses `entity_emissive_alpha`: a texel with a LOW alpha (GLOW_A, not 0) is drawn unlit and
// full bright; alpha 0 is a hole; 255 is an ordinary lit texel. Same trick and value as the boss (bosses_new).
export const GLOW_A = 16;

// ---------------------------------------------------------------- palettes (dark -> light)
// seedstone masonry: warm charcoal basalt rising to a pale ash rim light
export const ST = [[20, 17, 19], [32, 28, 30], [45, 40, 41], [60, 54, 54], [77, 70, 68], [97, 89, 85], [121, 112, 105], [150, 140, 130], [188, 178, 164]];
// Everforge iron: blue-black gunmetal, top step an ice-blue glint for plate edges and spikes
export const I = [[9, 9, 14], [16, 17, 25], [25, 27, 38], [37, 40, 55], [53, 58, 77], [75, 83, 105], [107, 119, 143], [152, 168, 196], [205, 218, 238]];
// hammered bronze: soot-brown in the dents, gold on the hammer-polished highs
export const B = [[26, 16, 10], [48, 30, 16], [74, 48, 24], [104, 70, 34], [138, 96, 46], [176, 128, 62], [212, 166, 88], [240, 208, 138], [255, 240, 196]];
// charred horn: soot-black root to dry bone point (the boss's horn ramp)
export const K = [[14, 10, 10], [24, 18, 16], [37, 28, 25], [54, 42, 36], [76, 61, 50], [102, 85, 68], [134, 116, 92], [172, 156, 128], [212, 202, 176]];
// forged steel fangs: cold blue steel to a white edge
export const SL = [[40, 44, 56], [62, 68, 84], [88, 96, 114], [118, 128, 148], [150, 160, 180], [184, 192, 208], [214, 220, 232], [240, 244, 250]];
// forge glow (emissive): ember red -> white hot
export const G = [[88, 16, 8], [140, 30, 8], [196, 60, 12], [236, 104, 20], [255, 148, 38], [255, 196, 78], [255, 234, 156], [255, 252, 228]];
// seed crystal (emissive): the cool counterpoint to the forge orange
export const C = [[10, 44, 62], [14, 78, 96], [18, 118, 132], [30, 160, 164], [58, 204, 198], [126, 236, 222], [198, 252, 240], [244, 255, 250]];
// molten metal (emissive, the portal): amber -> gold -> white; yellower than fire, so it reads as poured metal
export const MOLT = [[112, 34, 8], [196, 88, 16], [240, 146, 32], [255, 186, 56], [255, 214, 104], [255, 236, 164], [255, 250, 216], [255, 255, 246]];
const molt = (lvl) => [...MOLT[clamp(Math.round(lvl), 0, 7)], GLOW_A];
const HEAT = [70, 28, 16]; // warm tint mixed into stone and iron near the portal and round glowing cracks
const PATINA = [[40, 78, 70], [62, 112, 98], [96, 150, 128]];

// ---------------------------------------------------------------- noise
function h32(a, b, c, d = 0) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647) ^ Math.imul(d | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}
export const hash3 = (a, b, c, d) => h32(Math.floor(a), Math.floor(b), Math.floor(c), d);
const smooth = (t) => t * t * (3 - 2 * t);
/** Value noise in [0, 1). */
export function noise3(x, y, z, seed = 0) {
    const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [xf, yf, zf] = [smooth(x - xi), smooth(y - yi), smooth(z - zi)];
    const l = (a, b, t) => a + (b - a) * t;
    const n = (i, j, k) => h32(xi + i, yi + j, zi + k, seed);
    return l(l(l(n(0, 0, 0), n(1, 0, 0), xf), l(n(0, 1, 0), n(1, 1, 0), xf), yf), l(l(n(0, 0, 1), n(1, 0, 1), xf), l(n(0, 1, 1), n(1, 1, 1), xf), yf), zf);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ramp = (R, lum) => R[clamp(Math.round(lum), 0, R.length - 1)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
const lit = (c) => [...c, 255];
const glow = (lvl) => [...G[clamp(Math.round(lvl), 0, 7)], GLOW_A];
const cyan = (lvl) => [...C[clamp(Math.round(lvl), 0, 7)], GLOW_A];

// the portal: its centre (geometry space) and the maw's front plane, for heat and throat gradients
export const PORTAL = { c: [0, 21, -27], rx: 17.5, ry: 12.5 };
export const THROAT = { front: -35, back: -26.5 };
const heatNear = (p) => clamp(1 - Math.hypot(p[0] - PORTAL.c[0], (p[1] - PORTAL.c[1]) * 1.3, (p[2] - PORTAL.c[2]) * 1.6) / 30, 0, 1);

// ---------------------------------------------------------------- texel context
// t = { p: [x, y, z], face, u, v, w, h, part }: a (along the face) and b (up the face, or along z on tops/bottoms)
function axes(t) {
    const [x, y, z] = t.p;
    if (t.face === "north" || t.face === "south") return [x, y, true];
    if (t.face === "east" || t.face === "west") return [z, y, true];
    return [x, z, false];
}
// rim light: the top row of a side face catches the sky, the bottom row sits in shadow, the flanks bevel
function rim(t, side, k = 1) {
    if (t.part.norim) return side ? 0 : 0.5;
    if (!side) return (t.u === 0 || t.v === 0 || t.u === t.w - 1 || t.v === t.h - 1 ? 0.7 : 0) * k + 0.5;
    let r = 0;
    if (t.v === 0) r += 1.3 * k;
    else if (t.v === t.h - 1 && t.h > 2) r -= 0.8 * k;
    if ((t.u === 0 || t.u === t.w - 1) && t.w > 2) r += 0.35 * k;
    return r;
}

// a forge crack: a thin contour line of 3D noise, only inside some patches; `hot` ones glow
function crack(p, f = 0.17) {
    const n = Math.abs(noise3(p[0] * f, p[1] * f, p[2] * f, 11) - 0.5);
    const patch = noise3(p[0] * 0.07 + 40, p[1] * 0.07, p[2] * 0.07, 12);
    const hot = noise3(p[0] * 0.05, p[1] * 0.05 + 9, p[2] * 0.05, 13) + heatNear(p) * 0.6;
    return { line: patch > 0.53 && n < 0.042, near: patch > 0.53 && n < 0.1, hot: hot > 0.55 };
}

// ---------------------------------------------------------------- painters
function stone(t) {
    const [a, b, side] = axes(t);
    const course = Math.floor((b + 64) / 4);
    const yin = b + 64 - course * 4;
    const aa = a + 64 + (course & 1) * 4 + (t.face === "east" || t.face === "west" ? 2 : 0);
    const brick = Math.floor(aa / 8);
    const ain = aa - brick * 8;
    const bh = h32(course, brick, side ? 1 : 2, Math.round(t.p[side ? (t.face === "north" || t.face === "south" ? 2 : 0) : 1]));
    const cr = crack(t.p);
    if (cr.line) return cr.hot ? glow(3 + (noise3(t.p[0], t.p[1], t.p[2], 5) > 0.6 ? 1.5 : 0)) : lit(ramp(ST, 0.6));
    // a rare seed crystal set in a brick face
    if (side && bh < 0.035 && ain >= 3 && ain < 5 && yin >= 1.5 && yin < 3.5) return cyan(ain < 4 && yin >= 2.5 ? 6 : 4);
    let lum;
    if (yin < 1 || ain < 1) lum = 2.1; // mortar
    else {
        lum = 4.4 + (bh - 0.5) * 1.8 + (noise3(t.p[0] * 0.9, t.p[1] * 0.9, t.p[2] * 0.9, 3) - 0.5) * 1.1;
        if (side) {
            if (yin >= 3) lum += 0.9; // the top row of each brick catches the light
            else if (yin < 2) lum -= 0.4;
            if (ain < 2) lum += 0.3;
            if (bh > 0.9 && ain > 5 && yin > 2.5) lum -= 1.6; // chipped corner
        }
    }
    lum += rim(t, side);
    if (!side && t.face === "down") lum -= 1.6;
    let c = ramp(ST, lum);
    const heat = Math.max(heatNear(t.p) * 0.45, cr.near && cr.hot ? 0.5 : 0);
    if (heat > 0.03) c = mix(c, mix(HEAT, G[2], 0.25), heat * 0.6);
    return lit(c);
}

function arch(t) {
    if (t.face !== "north") return stone(t);
    const dx = t.p[0] - PORTAL.c[0];
    const dy = t.p[1] - PORTAL.c[1];
    const r = Math.hypot(dx / t.part.ar[0], dy / t.part.ar[1]); // 1 at the arch's outer edge
    const th = Math.atan2(dy, dx);
    const N = 26;
    const k = Math.floor(((th + Math.PI) / (2 * Math.PI)) * N);
    const edge = Math.abs(((th + Math.PI) / (2 * Math.PI)) * N - Math.round(((th + Math.PI) / (2 * Math.PI)) * N)) * ((2 * Math.PI) / N) * Math.hypot(dx, dy);
    const cr = crack(t.p, 0.22);
    if (cr.line && r < 0.93) return cr.hot ? glow(3.5) : lit(ramp(ST, 0.8));
    if (edge < 0.55) return lit(ramp(ST, 1.8)); // radial joint
    const kh = h32(k, 3, 91);
    const top = th > 1.35 && th < 1.79; // the keystone
    let lum = (top ? 6 : 5.1) + (kh - 0.5) * 1.4 + (noise3(t.p[0] * 0.8, t.p[1] * 0.8, 0, 92) - 0.5) * 1.1;
    if (r > 0.9) lum += 0.9; // the arch's outer lip catches the light
    if (edge < 1.5) lum += 0.5;
    let c = ramp(ST, lum);
    const heat = Math.max(0, 1 - r) * 0.7 + (cr.near && cr.hot ? 0.3 : 0);
    if (heat > 0.05) c = mix(c, mix(HEAT, G[2], 0.3), Math.min(0.45, heat * 0.4));
    return lit(c);
}

// the maw's iron lip, seen from the front: radial riveted plates, and a red-hot inner edge outlining the opening
function lipring(t) {
    if (t.face !== "north") return iron(t);
    const [x, y] = t.p;
    const dx = x - PORTAL.c[0];
    const dy = y - PORTAL.c[1];
    const e = t.part.lipEdge;
    const sx = Math.sign(dx) || 1;
    const sy = Math.sign(dy) || 1;
    const ex = e(x - sx, y);
    const ey = e(x, y - sy);
    if (ex || ey) return glow(ex && ey ? 2.4 : 1.5);
    const N = 18;
    const f = ((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * N;
    const joint = Math.abs(f - Math.round(f)) * ((2 * Math.PI) / N) * Math.hypot(dx, dy);
    let lum = 3.4 + (h32(Math.floor(f), 5, 93) - 0.5) * 1 + (noise3(x * 0.7, y * 0.7, 0, 94) - 0.5) * 0.7;
    if (joint < 0.55) lum = 1.3;
    else if (joint < 1.5) lum += 0.9;
    const mid = Math.hypot(dx / 21, dy / 15.75);
    if (Math.abs(mid - 1) < 0.05 && Math.abs(f - Math.floor(f) - 0.5) < 0.16) lum = 6.8;
    if (Math.hypot(dx / 23.5, dy / 18) > 0.95) lum += 1.3; // the lip's outer rim catches the light
    let c = ramp(I, lum);
    const hn = heatNear(t.p);
    if (hn > 0.05) c = mix(c, HEAT, hn * 0.35);
    return lit(c);
}

// the gear's face: bronze rim and hub, four spokes over a dark recess (painted, so they turn with the gear)
function gear(t) {
    if (t.face !== "north") return bronze(t);
    const dx = t.p[0] - t.part.gc[0];
    const dy = t.p[1] - t.part.gc[1];
    const r = Math.hypot(dx, dy);
    const ang = (((Math.atan2(dy, dx) * 180) / Math.PI) % 90 + 90) % 90;
    const spoke = Math.min(ang, 90 - ang) * (Math.PI / 180) * r < 1;
    if (r > 5.6 || r < 2.6 || spoke) {
        const b = bronze(t);
        if (r > 7.2 || (r > 5.6 && r < 6.4)) return lit(ramp(B, r > 7.2 ? 6.4 : 2.2));
        return b;
    }
    return lit(ramp(I, 1 + (r > 5 ? 0.8 : 0)));
}

function iron(t) {
    const [a, b, side] = axes(t);
    const PW = t.part.plate?.[0] ?? 10;
    const PH = t.part.plate?.[1] ?? 8;
    const pa = Math.floor((a + 128) / PW);
    const pb = Math.floor((b + 128) / PH);
    const ain = a + 128 - pa * PW;
    const bin = b + 128 - pb * PH;
    let lum = 3.3 + (h32(pa, pb, 7) - 0.5) * 1.1 + (noise3(t.p[0] * 0.7, t.p[1] * 0.7, t.p[2] * 0.7, 8) - 0.5) * 0.7;
    if (ain < 1 || bin < 1) lum = 1.3; // seam
    else if (ain < 2) lum += 0.9;
    else if (side && bin >= PH - 1) lum += 0.8; // plate top bevel
    const rivet = (ain >= 2 && ain < 3) || (ain >= PW - 2 && ain < PW - 1);
    if (rivet && bin >= PH - 3 && bin < PH - 2) lum = 6.6;
    else if (rivet && bin >= PH - 4 && bin < PH - 3 && side) lum = 1.6;
    if (side) lum += 0.7 * (1 - t.v / Math.max(1, t.h - 1));
    // scratches and scorch
    if (noise3(t.p[0] * 2.3 + t.p[1], t.p[1] * 0.3, t.p[2] * 2.3, 9) > 0.86) lum += 1.1;
    lum += rim(t, side);
    if (side && t.v === 0) lum = Math.max(lum, 6.2);
    if (t.face === "down") lum -= 1.5;
    let c = ramp(I, lum);
    const hn = heatNear(t.p);
    if (hn > 0.05) c = mix(c, HEAT, hn * 0.3);
    return lit(c);
}

function bronze(t) {
    const [a, b, side] = axes(t);
    // broad hammered swells (polished highs, dark lows) and sparse round hammer pits on a jittered 5x5 grid
    let lum = 3.7 + (noise3(t.p[0] * 0.14, t.p[1] * 0.14, t.p[2] * 0.14, 23) - 0.5) * 3.2;
    const ca = Math.floor((a + 96) / 5);
    const cb = Math.floor((b + 96) / 5);
    const px = Math.floor(h32(ca, cb, 21) * 3) + 1;
    const py = Math.floor(h32(ca, cb, 22) * 3) + 1;
    const ia = Math.floor(a + 96 - ca * 5);
    const ib = Math.floor(b + 96 - cb * 5);
    if (h32(ca, cb, 25) < 0.6) {
        if ((ia === px || ia === px - 1) && (ib === py || ib === py - 1)) lum -= 1.2;
        else if (ia === px + 1 && ib === py - 2) lum += 1.4;
    }
    // big roof plates: a riveted standing seam every 16 units
    if (t.part.shingle) {
        const sa = (a + 96) % 16;
        if (sa < 1) lum = 1.8;
        else if (sa < 2) lum += 1.4;
        if (sa >= 1 && sa < 2 && Math.floor(b + 96) % 4 === 0) lum = 7.5;
    }
    lum += rim(t, side, 1.3);
    if (side && t.v === 0 && !t.part.norim) lum = Math.max(lum, 6.6);
    if (side && t.part.shingle && t.v === 1) lum += 1.1;
    if (side && t.part.shingle && t.v === t.h - 1) lum -= 0.8;
    if (t.face === "down") lum -= 1.7;
    // verdigris: streaks running down from the top edge of a side face, dithered patches on the tops
    if (side && t.face !== "down") {
        const col = h32(Math.floor(a + 96), Math.floor(t.p[t.face === "north" || t.face === "south" ? 2 : 0]), 26);
        if (col < 0.2 && t.v >= 1 && t.v <= 1 + Math.floor(col * 20)) return lit(PATINA[t.v === 1 ? 2 : 1]);
    } else if (t.face === "up") {
        const pn = noise3(t.p[0] * 0.18, 0, t.p[2] * 0.18, 27);
        if (pn > 0.74 && (pn > 0.8 || (Math.floor(a) + Math.floor(b)) % 2 === 0)) return lit(PATINA[pn > 0.84 ? 2 : pn > 0.78 ? 1 : 0]);
    }
    return lit(ramp(B, lum));
}

function horn(t) {
    const [, , side] = axes(t);
    const s = t.part.seg ?? 0.5;
    let lum = 3.4 + s * 4.8 + (noise3(t.p[0] * 0.8, t.p[1] * 0.8, t.p[2] * 0.8, 31) - 0.5) * 1.2;
    // growth rings round the horn
    if (Math.floor(t.p[1] * 0.7 + t.p[2] * 0.5 + 64) % 3 === 0) lum -= 1.1;
    lum += rim(t, side, 1.1);
    if (t.face === "down") lum -= 1.4;
    return lit(ramp(K, lum));
}

function steel(t) {
    const [, , side] = axes(t);
    const s = t.part.seg ?? 0.5;
    // the root row where the fang meets the red-hot gum glows
    if (t.part.root && side) {
        const rootRow = t.part.up ? t.v === t.h - 1 : t.v === 0;
        if (rootRow) return glow(2);
    }
    let lum = 2.4 + s * 2.6 + (noise3(t.p[0] * 1.3, t.p[1] * 1.3, t.p[2] * 1.3, 41) - 0.5) * 0.8;
    if (side && t.u === 0) lum += 2.2; // the honed edge
    if (side && t.u === t.w - 1 && t.w > 1) lum -= 0.8;
    if (t.face === "up" || t.face === "down") lum += 0.6;
    return lit(ramp(SL, lum));
}

// the maw's throat: iron heated from ember red at the lip to orange at the portal (emissive), with slag streaks
function heat(t) {
    const d = clamp((t.p[2] - THROAT.front) / (THROAT.back - THROAT.front), 0, 1);
    const n = noise3(t.p[0] * 0.5, t.p[1] * 0.5, t.p[2] * 0.5, 51);
    if (noise3(t.p[0] * 0.35, t.p[1] * 1.4, t.p[2] * 0.35, 52) > 0.72 && d < 0.55) return lit(ramp(I, 1.5 + n));
    const stripe = Math.floor(t.p[2] + 64) % 3 === 0 ? -0.6 : 0;
    return glow(0.6 + d * 4.6 + (n - 0.5) * 1.4 + stripe);
}

// portal core: a static ellipse behind the swirls, white hot in the middle to deep red at the rim
function core(t) {
    const dx = (t.p[0] - PORTAL.c[0]) / PORTAL.rx;
    const dy = (t.p[1] - PORTAL.c[1]) / PORTAL.ry;
    const r = Math.hypot(dx, dy);
    const th = Math.atan2(dy, dx);
    const n = noise3(t.p[0] * 0.45, t.p[1] * 0.45, 0, 61);
    const lvl = 7 - r * 7.4 + Math.sin(th * 3 + r * 7) * 0.8 + (n - 0.5) * 1.3;
    return molt(lvl);
}

const polar = (t) => {
    const dx = t.p[0] - PORTAL.c[0];
    const dy = t.p[1] - PORTAL.c[1];
    return [Math.hypot(dx, dy), Math.atan2(dy, dx)];
};
// swirl A: three broad dark-red molten arms (they read against the bright core as they turn)
function swirlA(t) {
    const [r, th] = polar(t);
    if (r > 17.6 || r < 2.2) return [0, 0, 0, 0];
    const arm = Math.sin(th * 3 - r * 0.42);
    const edge = 0.25 + (r / 17.6) * 0.25;
    if (arm < edge) return [0, 0, 0, 0];
    const lvl = 0.2 + (1 - r / 17.6) * 2.6 + (arm > 0.85 ? 0.9 : 0) + (noise3(t.p[0] * 0.6, t.p[1] * 0.6, 0, 71) - 0.5);
    return molt(lvl);
}
// swirl B: two thin white-hot filaments turning the other way, with sparkles
function swirlB(t) {
    const [r, th] = polar(t);
    if (r > 17 || r < 3) return [0, 0, 0, 0];
    const arm = Math.sin(th * 2 + r * 0.5);
    if (arm > 0.86) return molt(r < 9 ? 7 : 6);
    if (arm > 0.74 && r < 12) return molt(5);
    if (h32(Math.floor(t.p[0] * 2), Math.floor(t.p[1] * 2), 81) < 0.02) return molt(7);
    return [0, 0, 0, 0];
}
// the pulsing heart of the portal
function flare(t) {
    const [r] = polar(t);
    if (r > 5.6) return [0, 0, 0, 0];
    return molt(r < 2.2 ? 7 : r < 4 ? 6 : 5);
}

function molten(t) {
    const [, , side] = axes(t);
    const n = noise3(t.p[0] * 0.7, t.p[1] * 0.7, t.p[2] * 0.7, 91);
    if (n > 0.74 && !(side && t.v === 0)) return lit(mix([46, 22, 16], [90, 40, 20], (n - 0.74) * 3));
    if (side && t.v === 0) return glow(6);
    return glow(3.2 + n * 3);
}

function crystal(t) {
    const [, , side] = axes(t);
    const k = (t.u + (side ? t.h - 1 - t.v : t.v)) / Math.max(1, t.w + t.h - 2);
    return cyan(2.5 + k * 3.8 + (t.u === 0 || t.v === 0 ? 0.8 : 0));
}

function chain(t) {
    const [, , side] = axes(t);
    const mid = side && (t.u === Math.floor(t.w / 2) || t.w === 1);
    return lit(ramp(I, (mid ? 5.5 : 2.8) + (t.v === 0 ? 1 : 0)));
}

// lantern cage: an iron frame with a centre bar, open windows (holes) on the sides
function cage(t) {
    const [, , side] = axes(t);
    if (!side) return lit(ramp(I, 3 + rim(t, false)));
    const frame = t.u === 0 || t.u === t.w - 1 || t.v === 0 || t.v === t.h - 1 || t.u === Math.floor(t.w / 2);
    if (!frame) return [0, 0, 0, 0];
    return lit(ramp(I, t.v === 0 ? 6 : 3.4));
}

// vent grille / firebox door: an iron frame round glowing slits
function vent(t) {
    const [, , side] = axes(t);
    if (!side || t.u === 0 || t.u === t.w - 1 || t.v === 0 || t.v === t.h - 1) return lit(ramp(I, t.v === 0 ? 6.2 : 2.6));
    if (t.face !== (t.part.vf ?? "north")) return lit(ramp(I, 2.4));
    return t.v % 2 ? glow(t.v > t.h / 2 ? 5 : 4) : lit(ramp(I, 1.6));
}

// the top of a chimney crown: a glowing flue mouth ringed with soot, inside the iron rim
function flue(t) {
    if (t.face !== "up") return iron(t);
    const [cx, cz] = t.part.flue;
    const d = Math.max(Math.abs(t.p[0] - cx), Math.abs(t.p[2] - cz));
    if (d < 2) return glow(6);
    if (d < 3) return glow(4);
    if (d < 4) return lit([22, 17, 16]);
    return iron(t);
}

export function hidden() {
    return lit([22, 20, 26]);
}
/** A small shadowed rect stretched over big undersides. */
export function under(mat) {
    const R = { stone: ST, iron: I, bronze: B, horn: K }[mat] ?? I;
    return lit(ramp(R, 1.4));
}

export const PAINTERS = { stone, arch, lipring, gear, iron, bronze, horn, steel, heat, core, swirlA, swirlB, flare, molten, crystal, chain, cage, vent, flue };
/** Materials whose faces may carry holes (alpha 0) on purpose. */
export const HOLEY = new Set(["swirlA", "swirlB", "flare", "cage"]);
