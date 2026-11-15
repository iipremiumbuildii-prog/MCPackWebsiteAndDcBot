// tools/bosses_new/wraith_paint.mjs - the face painters (solid cubes) and sprite painters (planes) of the
// Hollow Wraith texture. Light comes from the top and front; every glowing texel uses the emissive alpha code
// from wraith_lib.mjs (GLOW = full glow, HALF = partly lit).
import { P, GLOW, HALF, rng, hash, put, glow, cut, clamp, ramp } from "./wraith_lib.mjs";

const CLOTH = [P.k0, P.v0, P.v1, P.v2, P.v3, P.v4];
const FACE_LIGHT = { north: 0.25, south: -0.45, east: -0.1, west: -0.1, up: 0, down: 0 };

function seedOf(part, face) {
    return hash(`${part.share ?? part.name}:${face}`);
}
// soft fold pattern across a face: one value in [-1, 1] per column
function folds(R, w, period = 3.6) {
    const phase = R() * 10;
    const out = [];
    for (let x = 0; x < w; x++) out.push(clamp(Math.sin(((x + phase) / period) * Math.PI * 2) * 0.8 + (R() - 0.5) * 0.5, -1, 1));
    return out;
}
function fillRect(img, x0, y0, w, h, c) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, c);
}

// ------------------------------------------------------------------ cloth (robe, mantle, sleeves, hood peak)
function clothSide(img, x0, y0, w, h, face, part) {
    const R = rng(seedOf(part, face));
    const f = folds(R, w);
    const lit = FACE_LIGHT[face] ?? 0;
    for (let y = 0; y < h; y++) {
        const t = h === 1 ? 0.4 : y / (h - 1);
        for (let x = 0; x < w; x++) {
            const tier = part.look === "tier"; // gown tiers blend into each other: no rim light, no dark edge
            let L = (tier ? 2.9 - 1.3 * t : 3.2 - 2.1 * t) + f[x] * 0.9 + lit;
            if (y === 0 && !tier) L += 0.9; // rim light on the top edge
            let c = ramp(CLOTH, L, x, y);
            if (y === h - 1 && 2 < h && !tier) c = P.k0; // the shadowed underside edge
            put(img, x0 + x, y0 + y, c);
        }
    }
    if (part.look === "hem" && 3 < h) {
        // a silver-stitched hem with glowing Hollow runes every third texel
        for (let x = 0; x < w; x++) {
            put(img, x0 + x, y0 + h - 2, x % 2 === 0 ? P.s1 : P.s0);
            if (x % 3 === 1) glow(img, x0 + x, y0 + h - 3, P.g2, GLOW);
        }
    }
    if (part.look === "cuff" && 2 < h) {
        // sleeve cuffs: a dark band with a row of glowing runes, no silver (fewer stripes on the body)
        for (let x = 0; x < w; x++) {
            put(img, x0 + x, y0 + h - 2, P.v0);
            if (x % 2 === 0) glow(img, x0 + x, y0 + h - 2, P.g1, GLOW);
        }
    }
    if (part.look === "mantle") {
        for (let x = 0; x < w; x++) put(img, x0 + x, y0 + h - 1, x % 2 === 0 ? P.s2 : P.s1);
    }
}
function clothTop(img, x0, y0, w, h, face, part) {
    const R = rng(seedOf(part, face));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            let L = face === "down" ? 0.6 : 2.6 + (R() - 0.5) * 0.9;
            if (face === "up" && edge) L += 0.7;
            put(img, x0 + x, y0 + y, ramp(CLOTH, L, x, y));
        }
    }
}
function rift(img, x0, y0, w, h) {
    // the torn bodice: a ragged opening showing pale ribs and the cavity lit by the soul-heart
    const map = [
        "CCCCCCCCCC",
        "CCCeHHeCCC",
        "CCerHHreCC",
        "CeHHggHHeC",
        "CerrggrreC",
        "CCeHggHeCC",
        "CCCerreCCC",
        "CCCCeeCCCC",
    ];
    const R = rng(hash("rift"));
    const f = folds(R, w);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ch = (map[y] ?? "")[x] ?? "C";
            let c;
            if (ch === "C") c = ramp(CLOTH, 3.3 - 1.8 * (y / (h - 1)) + f[x] * 0.8 + (y === 0 ? -0.8 : 0), x, y);
            else if (ch === "e") c = P.v5;
            else if (ch === "H") c = P.k0;
            else if (ch === "r") c = x < 5 ? P.m2 : P.m1;
            if (ch === "g") glow(img, x0 + x, y0 + y, P.c0, HALF);
            else put(img, x0 + x, y0 + y, c);
        }
    }
}
function paintCloth(img, x0, y0, w, h, face, part) {
    if (part.look === "rift" && face === "north") return rift(img, x0, y0, w, h);
    if (face === "up" || face === "down") return clothTop(img, x0, y0, w, h, face, part);
    return clothSide(img, x0, y0, w, h, face, part);
}

// ------------------------------------------------------------------ hood (deep shadow in the opening)
function paintHood(img, x0, y0, w, h, face, part) {
    if (face !== "north") return paintCloth(img, x0, y0, w, h, face, { ...part, look: undefined });
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || x === w - 1;
            if (edge) put(img, x0 + x, y0 + y, y === 0 ? P.v3 : P.v2);
            else if (x === 1 || x === w - 2) glow(img, x0 + x, y0 + y, P.g0, HALF); // violet light spilling round the mask
            else put(img, x0 + x, y0 + y, y < 2 ? P.v0 : P.k0);
        }
    }
}

// ------------------------------------------------------------------ rim (hood opening frame) and brim
function paintRim(img, x0, y0, w, h, face, part) {
    // the cowl's thick folded edge: dark cloth, one silver thread, violet light on the walls facing the mask
    if (part.look === "brim") {
        if (face === "north") {
            const mid = Math.floor(w / 2);
            for (let x = 0; x < w; x++) {
                for (let y = 0; y < h; y++) {
                    let c = y === 0 ? P.v4 : y === h - 1 ? P.s1 : P.v2;
                    if (y === 1 && x % 3 === 0) c = P.v3;
                    put(img, x0 + x, y0 + y, c);
                }
            }
            glow(img, x0 + mid, y0 + h - 1, P.c3);
            put(img, x0 + mid - 1, y0 + h - 1, P.s3);
            put(img, x0 + mid + 1, y0 + h - 1, P.s3);
            return;
        }
        if (face === "down") {
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, y < h - 1 ? P.k0 : P.v0);
            for (let x = 2; x < w - 2; x++) glow(img, x0 + x, y0 + h - 1, P.g0, HALF);
            return;
        }
        return paintCloth(img, x0, y0, w, h, face, { ...part, look: "mantle_top" });
    }
    if (face === "north") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, x === w - 1 ? P.s1 : y === 0 ? P.v4 : (y + x) % 3 === 0 ? P.v3 : P.v2);
        }
        return;
    }
    if (face === "east" || face === "west") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const deep = x === w - 1;
                if (deep && y % 2 === 0) glow(img, x0 + x, y0 + y, P.g0, HALF);
                else put(img, x0 + x, y0 + y, deep ? P.k0 : x === 0 ? P.v2 : P.v1);
            }
        }
        return;
    }
    fillRect(img, x0, y0, w, h, face === "up" ? P.v3 : P.k0);
}

// ------------------------------------------------------------------ the cracked mask
const MASK_FACE = [
    "saacaas",
    "aaacaaa",
    "addcdda",
    "bEEmEEb",
    "bdbmbTb",
    "sbbbbTs",
    "ssbbbss",
];
// the shade's mask: two glowing eye slits either side of a dark nose ridge, a jagged glowing maw
const MASK_SMALL = ["dbabd", "EEcEE", "bdcdb", "TcTcT"];
const PALE = 205; // the mask glows faintly, so her face still reads in the dark
function paintMask(img, x0, y0, w, h, face, part) {
    if (face === "north") {
        if (part.look === "chin") {
            for (let x = 0; x < w; x++) put(img, x0 + x, y0, x === 0 || x === w - 1 ? P.m1 : P.m2, PALE);
            return;
        }
        const map = part.look === "small" ? MASK_SMALL : MASK_FACE;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const ch = (map[y] ?? "")[x] ?? "b";
                const px = x0 + x;
                const py = y0 + y;
                if (ch === "a") put(img, px, py, x < w / 2 ? P.m4 : P.m3, PALE);
                else if (ch === "b") put(img, px, py, x < w / 2 ? P.m3 : P.m2, PALE);
                else if (ch === "m") put(img, px, py, P.m2, PALE);
                else if (ch === "d") put(img, px, py, P.m1, PALE);
                else if (ch === "c") put(img, px, py, P.m0);
                else if (ch === "s") put(img, px, py, P.m1, PALE);
                else if (ch === "E") glow(img, px, py, (x === 1 || x === w - 2) ? P.c3 : P.c2);
                else if (ch === "T") glow(img, px, py, y === 4 ? P.c2 : P.c1);
            }
        }
        return;
    }
    const c = face === "up" ? P.m3 : face === "down" ? P.m0 : P.m1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, c, PALE);
}

// ------------------------------------------------------------------ small hard parts
function paintBelt(img, x0, y0, w, h, face) {
    if (face === "up" || face === "down") return fillRect(img, x0, y0, w, h, face === "up" ? P.v1 : P.k0);
    const mid = Math.floor(w / 2);
    for (let x = 0; x < w; x++) {
        put(img, x0 + x, y0, P.v1);
        for (let y = 1; y < h; y++) put(img, x0 + x, y0 + y, x % 2 === 0 ? P.s1 : P.s0);
        if (face === "north" && Math.abs(x - mid) === 3) glow(img, x0 + x, y0, P.c1);
        else if (face !== "north" && x % 3 === 1) glow(img, x0 + x, y0, P.c0, HALF);
    }
    if (face === "north") {
        glow(img, x0 + mid, y0, P.c3);
        put(img, x0 + mid - 1, y0, P.s2);
        put(img, x0 + mid + 1, y0, P.s2);
        put(img, x0 + mid, y0 + 1, P.s3);
    }
}
function paintCore(img, x0, y0, w, h) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            const c = x === 0 && y === 0 ? P.c3 : edge ? P.c1 : P.c2;
            glow(img, x0 + x, y0 + y, 1 < w && 1 < h && !edge ? P.c3 : c);
        }
    }
}
function paintGem(img, x0, y0, w, h, face) {
    if (face !== "north") return fillRect(img, x0, y0, w, h, P.s1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, x + y === 0 ? P.c3 : x + y === 1 ? P.c2 : P.c1);
}
function paintCrystal(img, x0, y0, w, h, face, part) {
    if (part.look === "tip") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, y === 0 ? P.c3 : P.c2);
        return;
    }
    if (face === "up") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, P.c1);
        return;
    }
    if (face === "down") return fillRect(img, x0, y0, w, h, P.x0);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = x === 0 ? (y % 2 === 0 ? P.x3 : P.x2) : y % 2 === 0 ? P.x1 : P.x0;
            if (x === 0 && y === 0) c = P.x4;
            put(img, x0 + x, y0 + y, c);
        }
    }
    // the cyan vein: bright at the top, fading down one edge
    glow(img, x0 + w - 1, y0, P.c2);
    if (2 < h) glow(img, x0 + w - 1, y0 + 1, P.c1);
    if (4 < h) glow(img, x0, y0 + 3, P.c0, HALF);
}
function paintSpectral(img, x0, y0, w, h, face, part) {
    // pale lilac skin drawn half-glowing, so the arms shine faintly at night; cyan veins down the forearms
    const R = rng(seedOf(part, face));
    const top = face === "up" || face === "down";
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let L = top ? 2.5 : 3.4 - 2.0 * (h === 1 ? 0.5 : y / (h - 1));
            if (x === 0 && !top) L += 0.6;
            if (x === w - 1 && !top && 1 < w) L -= 0.6;
            if (part.look === "finger" && y === h - 1) L = 0.6;
            put(img, x0 + x, y0 + y, ramp([P.a0, P.a1, P.a2, P.a3, P.a4], L + (R() - 0.5) * 0.4, x, y), HALF + 60);
        }
    }
    if (part.look === "arm" && !top) {
        let vx = Math.floor(R() * w);
        for (let y = 1; y < h - 1; y++) {
            if (R() < 0.35) vx = clamp(vx + (R() < 0.5 ? -1 : 1), 0, w - 1);
            if (y % 4 !== 3) glow(img, x0 + vx, y0 + y, y < 3 ? P.c2 : P.c1, y < 3 ? GLOW : HALF);
        }
    }
}
function paintClaw(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = y < h / 2 ? P.x1 : P.x2;
            if (x === 0 && face !== "south") c = P.x3;
            if (y === h - 1) c = P.s3;
            put(img, x0 + x, y0 + y, c);
        }
    }
}
function paintBand(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (face === "up" || face === "down") put(img, x0 + x, y0 + y, P.s1);
            else if (y === 0) put(img, x0 + x, y0 + y, P.s3);
            else if (x % 2 === 1) glow(img, x0 + x, y0 + y, P.c1);
            else put(img, x0 + x, y0 + y, P.s1);
        }
    }
}

export const PAINTERS = {
    cloth: paintCloth,
    hood: paintHood,
    rim: paintRim,
    mask: paintMask,
    belt: paintBelt,
    core: paintCore,
    gem: paintGem,
    crystal: paintCrystal,
    spectral: paintSpectral,
    claw: paintClaw,
    band: paintBand,
};

// ================================================================== sprites (alpha-cut planes)
function mist(img, x0, y0, w, h, part) {
    // a tapering wisp: wide under the robe, curling to a point, violet light brightest along its core
    const R = rng(hash(`mist:${part.share ?? part.name}`));
    const phase = R() * 6;
    for (let y = 0; y < h; y++) {
        const t = y / (h - 1);
        const hw = (w / 2) * (1 - Math.pow(t, 1.5)) * (0.82 + 0.18 * Math.sin(y * 1.9 + phase));
        const cx = (w - 1) / 2 + Math.sin(t * 3.2 + phase) * 1.4 * t;
        for (let x = 0; x < w; x++) {
            const d = Math.abs(x - cx);
            if (hw + 0.35 < d) continue;
            const k = d / Math.max(hw, 0.5);
            if (0.7 < k && R() < 0.35) continue; // wispy, broken edges
            let c;
            let a = GLOW;
            if (k < 0.3) c = t < 0.35 ? P.g2 : P.g3;
            else if (k < 0.65) c = P.g1;
            else {
                c = P.g0;
                a = HALF;
            }
            if (y === 0) {
                c = P.v2;
                a = 255;
            }
            put(img, x0 + x, y0 + y, c, a);
        }
    }
}
function tatter(img, x0, y0, w, h, part) {
    // ragged cloth: strips of different lengths whose ends dissolve into glowing mist; a few moth holes
    const R = rng(hash(`tatter:${part.share ?? part.name}`));
    const lens = [];
    while (lens.length < w) {
        const sw = 1 + Math.floor(R() * 3);
        const L = Math.round(h - R() * h * 0.5);
        for (let i = 0; i < sw && lens.length < w; i++) lens.push(clamp(L - (i === sw - 1 ? 1 : 0), Math.ceil(h * 0.45), h));
    }
    const f = folds(R, w, 3);
    for (let x = 0; x < w; x++) {
        const L = lens[x];
        for (let y = 0; y < h; y++) {
            const px = x0 + x;
            const py = y0 + y;
            if (L <= y) continue;
            if (y === L - 1) glow(img, px, py, P.g2, GLOW);
            else if (y === L - 2) glow(img, px, py, P.g0, HALF);
            else {
                let lv = 3.2 - 2.2 * (y / h) + f[x] * 0.8;
                if (y === 0) lv -= 1.0;
                put(img, px, py, ramp(CLOTH, lv, x, y));
            }
        }
    }
    const holes = Math.floor(w * h / 60);
    for (let i = 0; i < holes; i++) {
        const x = Math.floor(R() * w);
        const y = Math.floor(h * 0.4 + R() * h * 0.4);
        if (y < lens[x] - 3) cut(img, x0 + x, y0 + y);
    }
}
function cape(img, x0, y0, w, h, part) {
    tatter(img, x0, y0, w, h, part);
    // the sigil of the Hollow stitched on the back: a ringed, lidless eye in faint violet light
    const cx = (w - 1) / 2;
    const cy = 9;
    for (let y = 3; y < 16; y++) {
        for (let x = 0; x < w; x++) {
            const d = Math.hypot(x - cx, (y - cy) * 1.05);
            if (Math.abs(d - 5) < 0.5) glow(img, x0 + x, y0 + y, P.g1, HALF);
            else if (Math.abs(y - cy) < 1 && Math.abs(x - cx) < 3.5) glow(img, x0 + x, y0 + y, Math.abs(x - cx) < 1 ? P.c2 : P.g2, Math.abs(x - cx) < 1 ? GLOW : HALF);
            else if (Math.abs(x - cx) < 0.6 && 1 < Math.abs(y - cy) && Math.abs(y - cy) < 4) put(img, x0 + x, y0 + y, P.v4);
        }
    }
}
function coreglow(img, x0, y0, w, h) {
    // a thin diamond of cyan light around the soul-heart, with faint points above and below
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            const d = dx * 1.15 + dy;
            if (2.6 <= d && d < 3.5) glow(img, x0 + x, y0 + y, dy < 1 ? P.c1 : P.c0, dy < 1 ? GLOW : HALF);
            else if (dx < 0.6 && 3.5 <= d) glow(img, x0 + x, y0 + y, P.c0, HALF);
        }
    }
}
function blade(img, x0, y0, w, h, part) {
    // a collar blade: a jagged, notched dark spike with a glowing violet edge and a silver socket
    const R = rng(hash(`blade:${part.share ?? part.name}`));
    const cx = (w - 1) / 2;
    for (let y = 0; y < h; y++) {
        const t = y / (h - 1);
        let half = t < 0.12 ? 0 : t < 0.35 ? 0.6 : t < 0.7 ? 1.2 : 1.6;
        if (0.3 < t && t < 0.85 && R() < 0.22) half -= 0.6; // notches
        for (let x = 0; x < w; x++) {
            const d = Math.abs(x - cx);
            if (half + 0.01 < d) continue;
            let c = d < 0.6 ? P.v1 : x < cx ? P.v4 : P.v0;
            let a = 255;
            if (y < 2) {
                c = y === 0 ? P.g3 : P.g2;
                a = GLOW;
            } else if (half - 0.5 < d && (x < cx ? y % 2 === 0 : y % 3 === 1)) {
                c = x < cx ? P.g2 : P.g1;
                a = x < cx ? GLOW : HALF;
            }
            if (y === h - 1) {
                c = x % 2 === 0 ? P.s2 : P.s1;
                a = 255;
            }
            put(img, x0 + x, y0 + y, c, a);
        }
    }
}
function tabard(img, x0, y0, w, h, part) {
    // the rune tabard: a silver-edged panel with a column of glowing Hollow runes, frayed into mist at the foot
    tatter(img, x0, y0, w, h, part);
    const R = rng(hash("tabard"));
    const foot = h - 5;
    for (let y = 0; y < foot; y++) {
        for (let x = 0; x < w; x++) {
            let c = x === 0 || x === w - 1 ? P.s1 : x === 1 || x === w - 2 ? P.v3 : P.v1;
            if (y === 0) c = P.s2;
            put(img, x0 + x, y0 + y, c);
        }
    }
    const mid = Math.floor(w / 2);
    const glyphs = [[[0, 0], [-1, 1], [0, 1], [0, 2]], [[-1, 0], [0, 0], [0, 1], [-1, 2], [0, 2]], [[0, 0], [-1, 1], [0, 2], [-1, 2]]];
    for (let y = 3, i = 0; y + 3 < foot; y += 4, i++) {
        const g = glyphs[(i + Math.floor(R() * 3)) % glyphs.length];
        for (const [dx, dy] of g) glow(img, x0 + mid + dx, y0 + y + dy, i % 2 === 0 ? P.c1 : P.g2);
    }
}
function halo(img, x0, y0, w, h) {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (5.0 <= d && d < 6.2) {
                const spark = (Math.abs(x - cx) < 0.6 || Math.abs(y - cy) < 0.6);
                glow(img, x0 + x, y0 + y, spark ? P.c3 : (x + y) % 3 === 0 ? P.g3 : P.g2);
            }
        }
    }
}
function soul(img, x0, y0, w, h) {
    const map = [".c.", "cC.", "cCc", "CWC", ".C."];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ch = (map[y] ?? "")[x] ?? ".";
            if (ch === "c") glow(img, x0 + x, y0 + y, P.c1);
            else if (ch === "C") glow(img, x0 + x, y0 + y, P.c2);
            else if (ch === "W") glow(img, x0 + x, y0 + y, P.c3);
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
            if (dx < 0.6 || dy < 0.6) glow(img, x0 + x, y0 + y, r < 1.5 ? P.c3 : r < 2.6 ? P.g3 : P.g1);
            else if (Math.abs(dx - dy) < 0.6 && r < 3) glow(img, x0 + x, y0 + y, r < 2 ? P.c2 : P.c1);
            else if (r < 1.8) glow(img, x0 + x, y0 + y, P.c2);
        }
    }
}

export const SPRITES = { mist, tatter, cape, coreglow, blade, tabard, halo, soul, flare };
