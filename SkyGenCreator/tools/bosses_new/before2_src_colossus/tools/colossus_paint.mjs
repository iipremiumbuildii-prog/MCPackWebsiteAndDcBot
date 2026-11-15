// tools/bosses_new/colossus_paint.mjs - palette, helpers and the stone painter of the Seedstone Colossus atlas
// (draw_colossus.mjs); the iron / bronze / glow / chunk / sprite painters and paintFace are in colossus_paint_parts.mjs.
// Every painter fills one face rect (w x h texels at x0,y0) in the face's own orientation: x runs left to right and
// y top to bottom as the face is seen from outside. Materials: cracked seedstone masonry (stone), dark forged iron,
// warm bronze trim, forge glow (emissive) and loose seedstone chunks with a glowing ore vein.
//
// EMISSIVE: the entity uses the vanilla `entity_emissive_alpha` material: a texel with a LOW alpha (not 0) is drawn
// unlit, full bright. GLOW_A is the alpha of every glowing texel (16, the value the pack's other emissive textures use);
// alpha 0 is a hole, 255 an ordinary lit texel.
export const GLOW_A = 16;

// ---------------------------------------------------------------- palette (dark to light ramps)
// stone: basalt seedstone - deep indigo shadows, warm dusty highlights (hue-shifted like hand-made pixel art)
export const S = [[13, 11, 21], [23, 20, 34], [35, 31, 48], [49, 44, 62], [65, 59, 76], [85, 78, 92], [109, 100, 110], [140, 128, 132], [178, 165, 158]];
// forged iron: blue-black gunmetal
export const I = [[9, 9, 15], [18, 19, 28], [29, 31, 43], [43, 46, 62], [60, 65, 85], [83, 90, 112], [114, 122, 143], [156, 164, 181]];
// bronze trim
export const B = [[44, 23, 12], [76, 42, 19], [112, 66, 29], [154, 98, 42], [194, 138, 62], [226, 182, 102], [250, 222, 158]];
// forge glow: ember red -> white hot (all emissive)
export const G = [[96, 20, 8], [152, 38, 9], [204, 72, 13], [240, 114, 22], [255, 158, 43], [255, 204, 88], [255, 238, 164], [255, 252, 230]];
// seed crystal glow: deep sea teal -> ice white (all emissive), the cool counterpoint to the forge orange
export const C = [[10, 44, 62], [14, 78, 96], [18, 118, 132], [30, 160, 164], [58, 204, 198], [126, 236, 222], [198, 252, 240], [244, 255, 250]];
// heat tint for stone right next to the glow (not emissive)
const H = [[48, 24, 22], [76, 36, 28], [108, 52, 34], [140, 72, 40], [170, 96, 50]];
// seedstone ores [dark, mid, light]
export const ORES = {
    diamond: [[18, 110, 118], [54, 206, 200], [196, 255, 246]],
    emerald: [[10, 104, 50], [38, 196, 96], [176, 255, 196]],
    gold: [[150, 94, 10], [238, 190, 40], [255, 246, 176]],
    redstone: [[112, 10, 10], [216, 34, 22], [255, 150, 128]],
    lapis: [[20, 32, 116], [52, 92, 220], [156, 194, 255]],
};

// ---------------------------------------------------------------- helpers
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function hash(str) {
    let h = 2166136261;
    for (const c of str) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
export function put(img, x, y, rgb, a = 255) {
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
    img.px.set([rgb[0], rgb[1], rgb[2], a], (y * img.w + x) * 4);
}
const clampI = (v, n) => Math.max(0, Math.min(n - 1, Math.round(v)));
export const at = (R, v) => R[clampI(v, R.length)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
export const isSide = (f) => f !== "up" && f !== "down";

// A face "field": per texel lum (ramp position), glow level (-1 = none), heat 0..1, ore colour (emissive or not).
export function field(w, h) {
    return { w, h, lum: new Float32Array(w * h), glow: new Int8Array(w * h).fill(-1), heat: new Float32Array(w * h), ore: new Array(w * h).fill(null) };
}
export const inF = (f, x, y) => x >= 0 && y >= 0 && x < f.w && y < f.h;
export function setGlow(f, x, y, lvl) {
    if (!inF(f, x, y)) return;
    const i = y * f.w + x;
    f.glow[i] = Math.max(f.glow[i], Math.min(7, lvl));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inF(f, x + dx, y + dy)) continue;
        const j = (y + dy) * f.w + x + dx;
        f.heat[j] = Math.min(1, f.heat[j] + 0.08 + lvl * 0.035);
    }
}
export function blit(img, x0, y0, f, R) {
    for (let y = 0; y < f.h; y++) {
        for (let x = 0; x < f.w; x++) {
            const i = y * f.w + x;
            if (f.ore[i]) put(img, x0 + x, y0 + y, f.ore[i].c, f.ore[i].e ? GLOW_A : 255);
            else if (f.glow[i] >= 0) put(img, x0 + x, y0 + y, G[f.glow[i]], GLOW_A);
            else {
                let c = at(R, f.lum[i]);
                if (f.heat[i] > 0.05) c = mix(c, at(H, f.lum[i] * 0.55 + f.heat[i] * 1.6), Math.min(0.85, f.heat[i]));
                put(img, x0 + x, y0 + y, c);
            }
        }
    }
}

// A glowing crack: a random walk from (x, y) heading (dx, dy), bright at the start, dying to a dark split.
export function crack(f, rnd, x, y, dx, dy, len, lvl) {
    let cx = x;
    let cy = y;
    for (let i = 0; i < len; i++) {
        const l = Math.round(lvl - (i / len) * (lvl + 1.5));
        if (!inF(f, cx, cy)) return;
        if (l >= 1) setGlow(f, cx, cy, l);
        else f.lum[cy * f.w + cx] = 0.4;
        const r = rnd();
        if (dx === 0) {
            cy += dy;
            if (r < 0.28) cx += 1;
            else if (r < 0.56) cx -= 1;
        } else if (dy === 0) {
            cx += dx;
            if (r < 0.28) cy += 1;
            else if (r < 0.56) cy -= 1;
        } else if (r < 0.4) cx += dx;
        else if (r < 0.8) cy += dy;
        else {
            cx += dx;
            cy += dy;
        }
    }
}

// ---------------------------------------------------------------- stone (cracked seedstone masonry)
// The forge light is one network: long branching cracks run out of the heart across the chest (corePit), and every
// other stone part carries a few long veins whose heat falls with the distance from the heart - orange on the
// belly and upper arms, dull ember red at the fists and feet. No scattered seams, no ore flecks.
// vein: [count, glow level at the top edge, glow level at the bottom edge]; on: the side faces that carry it (the
// others stay plain stone, so a limb shows one crack, not a stripe on every face)
const NS = ["north", "south"];
const EW = ["east", "west"];
const STONE = {
    default: { vein: [1, 2, 1], course: [4, 6], bw: [5, 9] },
    chest: { vein: [1, 3, 2], on: EW, course: [4, 6], bw: [5, 9] },
    abdomen: { vein: [2, 4, 2], on: ["north"], course: [3, 5], bw: [4, 7] },
    hump: { vein: [1, 3, 2], on: EW, course: [4, 5], bw: [5, 8] },
    pelvis: { vein: [1, 2, 1], on: NS, course: [3, 5], bw: [5, 8] },
    upper: { vein: [1, 3, 2], on: EW, course: [4, 6], bw: [5, 8] },
    forearm: { vein: [1, 2, 1], on: EW, course: [4, 6], bw: [5, 8] },
    thigh: { vein: [1, 2, 1], on: NS, course: [4, 5], bw: [5, 8] },
    fist: { vein: [1, 1, 1], on: EW, course: [4, 6], bw: [5, 8] },
    skull: { vein: [0, 0, 0], course: [10, 10], bw: [13, 13], lift: 0.6 },
    jaw: { vein: [0, 0, 0], course: [5, 6], bw: [5, 8], lift: 0.4 },
    thumb: { vein: [0, 0, 0], course: [5, 5], bw: [6, 6] },
    foot: { vein: [1, 1, 1], on: ["north"], course: [4, 5], bw: [5, 8] },
    shin: { vein: [1, 1, 1], on: NS, course: [3, 5], bw: [4, 7] },
};

/**
 * A long forge vein: a crack walking from (x, y) along (dx, dy) until it leaves the face (or `len` steps), glowing
 * `lvl0` at the start fading to `lvl1` at the end (never below dull red), jogging sideways now and then (never twice
 * running, so it reads as one connected line), with one branch splitting off partway along.
 */
export function vein(f, rnd, x, y, dx, dy, len, lvl0, lvl1, branch = true) {
    let cx = x;
    let cy = y;
    let jogged = false;
    const lean = rnd() < 0.5 ? 1 : -1; // a straight-running vein drifts mostly one way, so it reads as a crack
    const split = branch ? Math.floor(len * (0.3 + rnd() * 0.3)) : -1;
    for (let i = 0; i < len; i++) {
        if (!inF(f, cx, cy)) return;
        const l = Math.max(1, Math.round(lvl0 + (lvl1 - lvl0) * (i / Math.max(1, len - 1))));
        setGlow(f, cx, cy, l);
        if (i === split) {
            // the branch forks off diagonally, one level dimmer, a third as long
            const bx = dx === 0 ? (rnd() < 0.5 ? 1 : -1) : dx;
            const by = dy === 0 ? (rnd() < 0.5 ? 1 : -1) : dy;
            vein(f, rnd, cx + bx, cy + by, dx === 0 || dy === 0 ? bx : rnd() < 0.5 ? dx : 0, dx === 0 || dy === 0 ? by : rnd() < 0.5 ? 0 : dy, Math.max(3, Math.round(len / 3)), Math.max(1, l - 1), Math.max(1, lvl1 - 1), false);
        }
        const r = rnd();
        const jog = !jogged && r < 0.42;
        jogged = jog;
        const side = rnd() < 0.8 ? lean : -lean;
        if (dx === 0) {
            cy += dy;
            if (jog) cx += side;
        } else if (dy === 0) {
            cx += dx;
            if (jog) cy += side;
        } else if (r < 0.4) cx += dx;
        else if (r < 0.8) cy += dy;
        else {
            cx += dx;
            cy += dy;
        }
    }
    // the crack dies to a dark split
    if (inF(f, cx, cy) && f.glow[cy * f.w + cx] < 0) f.lum[cy * f.w + cx] = 0.4;
}

function masonry(f, rnd, face, cfg) {
    const { w, h } = f;
    // a strong top-lit gradient down every side face: the rim catches the light, the bottom sinks into shadow
    const grad = isSide(face) ? 1.8 : 0;
    const base = (face === "up" ? 6.2 : face === "down" ? 3.0 : 5.2) + (cfg.lift ?? 0);
    const blocks = [];
    if (w >= 4 && h >= 4) {
        let y = 0;
        while (y < h) {
            let ch = cfg.course[0] + Math.floor(rnd() * (cfg.course[1] - cfg.course[0] + 1));
            if (h - (y + ch) < 3) ch = h - y;
            let x = -Math.floor(rnd() * 4);
            while (x < w) {
                let bw = cfg.bw[0] + Math.floor(rnd() * (cfg.bw[1] - cfg.bw[0] + 1));
                if (w - (x + bw) < 3) bw = w - x;
                blocks.push({ x0: Math.max(0, x), x1: Math.min(w, x + bw), y0: y, y1: y + ch, tone: (rnd() - 0.5) * 1.1 });
                x += bw;
            }
            y += ch;
        }
    } else blocks.push({ x0: 0, x1: w, y0: 0, y1: h, tone: 0 });
    for (const b of blocks) {
        for (let y = b.y0; y < b.y1; y++) {
            for (let x = b.x0; x < b.x1; x++) {
                const i = y * w + x;
                const mortarRow = y === b.y0 && b.y0 > 0;
                const mortarCol = x === b.x0 && b.x0 > 0;
                let l = base + b.tone + (rnd() - 0.5) * 0.75 + grad * (0.5 - y / Math.max(1, h - 1));
                if (mortarRow || mortarCol) l = 1.3 + (rnd() - 0.5) * 0.5 + grad * 0.3 * (0.5 - y / h);
                else {
                    const top = y === b.y0 + (b.y0 > 0 ? 1 : 0);
                    const left = x === b.x0 + (b.x0 > 0 ? 1 : 0);
                    if (top) l += 1.6;
                    else if (y === b.y1 - 1) l -= 1.1;
                    if (left) l += 0.6;
                    else if (x === b.x1 - 1) l -= 0.7;
                    // chipped corners
                    if ((y === b.y1 - 1 && x === b.x1 - 1 && rnd() < 0.5) || (top && left && rnd() < 0.25)) l = 2.2;
                }
                // the face's own rim: the very top row of a side face catches the light
                if (isSide(face) && y === 0 && !mortarCol) l = Math.max(l, 7.2 + (rnd() - 0.5) * 0.6);
                f.lum[i] = l;
            }
        }
    }
    if (!isSide(face)) return blocks;
    // long veins from the top edge down the whole face, spread across its width
    const [n, top, bottom] = cfg.vein;
    if (w >= 5 && h >= 5 && (!cfg.on || cfg.on.includes(face))) {
        for (let k = 0; k < n; k++) {
            const x = Math.round(((k + 0.5 + (rnd() - 0.5) * 0.5) * w) / n);
            vein(f, rnd, Math.max(1, Math.min(w - 2, x)), 0, 0, 1, h, top, bottom, h >= 8);
        }
    }
    return blocks;
}

// The molten heart behind the chest frame, and big cracks of forge light running out of it.
function corePit(f, rnd, { x, y, w, h }) {
    const cx = x + (w - 1) / 2;
    const cy = y + (h - 1) / 2;
    for (let j = y - 1; j <= y + h; j++) {
        for (let i = x - 1; i <= x + w; i++) {
            if (!inF(f, i, j)) continue;
            const k = j * f.w + i;
            const inside = i >= x && i < x + w && j >= y && j < y + h;
            f.ore[k] = null;
            if (!inside) {
                f.glow[k] = -1;
                f.lum[k] = 0.6;
                f.heat[k] = 0.9;
                continue;
            }
            f.heat[k] = 0;
            const d = Math.max(Math.abs(i - cx) / (w / 2), Math.abs(j - cy) / (h / 2));
            f.glow[k] = Math.max(2, Math.min(7, Math.round(7.2 - d * 4.4 + (rnd() - 0.5) * 0.8)));
            if (d > 0.45 && rnd() < 0.2) f.glow[k] = 1; // cooling crust floating on the melt
        }
    }
    // six long branching cracks out of the pit: up to each shoulder, out to each flank, down to the belly (where the
    // abdomen's veins carry them on); white-orange at the pit, orange at the face's edge
    const DIRS = [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]];
    for (const [dx, dy] of DIRS) {
        // start just outside the frame bars (2 texels round the pit), so the cracks show
        const sx = Math.round(cx + dx * (w / 2 + 2.5));
        const sy = Math.round(cy + dy * (h / 2 + 2.5));
        vein(f, rnd, sx, sy, dx, dy, 24, 6, 3);
    }
}

// Back vent: a dark iron grille with three glowing slots.
function vent(f, rnd, { x, y, w, h }) {
    for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
            if (!inF(f, i, j)) continue;
            const k = j * f.w + i;
            f.ore[k] = null;
            f.glow[k] = -1;
            f.lum[k] = i === x || j === y ? 2.2 : i === x + w - 1 || j === y + h - 1 ? 0.5 : 1.0;
            const slot = (j - y) % 2 === 1 && j < y + h - 1 && i > x && i < x + w - 1;
            if (slot) setGlow(f, i, j, i === x + 1 || i === x + w - 2 ? 2 : 3);
        }
    }
    for (let i = x; i < x + w; i++) if (inF(f, i, y - 1)) f.heat[(y - 1) * f.w + i] = 0.7;
}

// The face under the brow: dark sockets behind the eye cubes, a nose ridge, upper teeth at the bottom.
function skullFace(f) {
    // 13 texels wide: the eye cubes sit over columns 1-4 and 8-11, the nose ridge down column 6
    // angry sockets: deep shadow slanting down toward the nose, the eyes' glow pooled at the bottom
    const SOCK = [
        [1, 3, 5, 0.2], [1, 4, 5, 0.6], [2, 5, 5, 1.2],
        [8, 3, 12, 0.2], [8, 4, 12, 0.6], [8, 5, 11, 1.2],
    ];
    for (const [x0, y, x1, l] of SOCK) {
        for (let x = x0; x < x1; x++) {
            const k = y * f.w + x;
            f.glow[k] = -1;
            f.ore[k] = null;
            f.lum[k] = l;
        }
    }
    // a heavy nose ridge (lit left, shadowed right) and cheekbones
    for (let y = 3; y < 8; y++) {
        f.lum[y * f.w + 5] = 5.6 - y * 0.2;
        f.lum[y * f.w + 6] = 7.4 - y * 0.2;
        f.lum[y * f.w + 7] = 3.6 - y * 0.2;
    }
    for (const x of [1, 2, 10, 11]) f.lum[6 * f.w + x] += 1.2;
    // the mouth: a dark slot with glowing upper teeth
    for (let x = 1; x < f.w - 1; x++) {
        f.lum[8 * f.w + x] = 1.0;
        if (x % 2 === 0) f.lum[9 * f.w + x] = 6.8;
        else setGlow(f, x, 9, 4);
    }
}

function jawFace(f, face) {
    if (face === "up") {
        // the throat: forge light that shows when the jaw drops (and as a thin lip line in front of the skull)
        for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) setGlow(f, x, y, x === 0 || x === f.w - 1 ? 2 : 3 + ((x + y) % 3 === 0 ? 1 : 0));
        return;
    }
    if (face !== "north") return;
    // the underbite: a row of lower teeth over a dark lip, a heavy chin below
    for (let x = 0; x < f.w; x++) {
        if (x % 2 === 1) f.lum[x] = 6.4;
        else setGlow(f, x, 0, 3);
        f.lum[f.w + x] = x % 2 === 1 ? 5 : 1.2;
        f.lum[(f.h - 1) * f.w + x] = 1.6;
    }
}

// The anvil fist's front: the stone shows between the three knuckles (columns 4 and 8, see colossus_model.mjs), and
// there molten metal runs in two clean seams, white-hot between the knuckles, cooling to orange above and below.
export const FIST_SEAMS = [4, 8];
function fistFace(f, face) {
    if (face !== "north") return;
    const KNUCKLE = [7, 10]; // rows the knuckles cover (fist top at y 21, knuckles y 11-14.5)
    for (let y = 0; y < f.h; y++) {
        for (let x = 0; x < f.w; x++) {
            const k = y * f.w + x;
            f.ore[k] = null;
            f.glow[k] = -1;
            f.heat[k] = 0;
        }
    }
    for (const x of FIST_SEAMS) {
        for (let y = 1; y < f.h; y++) {
            const lvl = y >= KNUCKLE[0] && y <= KNUCKLE[1] ? (y === KNUCKLE[0] || y === KNUCKLE[1] ? 6 : 7) : y >= KNUCKLE[0] - 3 ? 5 : y === f.h - 1 ? 4 : 3;
            setGlow(f, x, y, lvl);
            // dark stone lips either side of the seam, so it reads as a crack filled with metal
            for (const s of [-1, 1]) if (inF(f, x + s, y) && !FIST_SEAMS.includes(x + s)) f.lum[y * f.w + x + s] = Math.min(f.lum[y * f.w + x + s], 2.2);
        }
    }
}

export function paintStone(img, x0, y0, w, h, face, part, rnd) {
    const f = field(w, h);
    const cfg = STONE[part.look] ?? STONE.default;
    masonry(f, rnd, face, cfg);
    for (const ft of part.feat?.[face] ?? []) {
        if (ft.kind === "corepit") corePit(f, rnd, ft);
        if (ft.kind === "vent") vent(f, rnd, ft);
    }
    if (part.look === "skull" && face === "north") skullFace(f);
    if (part.look === "skull" && face === "down") {
        // the roof of the mouth: glowing only over the jaw's front half (rows run back -> front on a down face)
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const k = y * w + x;
                f.glow[k] = -1;
                f.ore[k] = null;
                f.heat[k] = 0;
                f.lum[k] = 1.6 + ((x * 3 + y) % 4 === 0 ? 0.6 : 0);
                if (x >= 2 && x < w - 2 && y >= h - 6 && y < h - 1) setGlow(f, x, y, 3 + ((x + y) & 1));
            }
        }
    }
    if (part.look === "jaw") jawFace(f, face);
    if (part.look === "fist") fistFace(f, face);
    blit(img, x0, y0, f, S);
}
