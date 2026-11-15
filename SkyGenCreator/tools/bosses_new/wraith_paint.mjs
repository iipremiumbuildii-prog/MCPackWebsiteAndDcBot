// tools/bosses_new/wraith_paint.mjs - the face painters (solid cubes) of the Hollow Wraith atlas; the sprite
// painters (alpha-cut planes) are in wraith_sprites.mjs. Light comes from the top and front; shadows lean blue,
// lights lean magenta; every glowing texel uses the emissive alpha code of wraith_lib.mjs (GLOW / HALF).
// Cloth is shaded in MODEL space (worldOf), so the gown's pleats run on from tier to tier.
import { P, GLOW, HALF, rng, hash, put, glow, clamp, worldOf } from "./wraith_lib.mjs";
export { SPRITES } from "./wraith_sprites.mjs";

export const CLOTH = [P.b0, P.k0, P.v0, P.v1, P.v2, P.v3, P.v4, P.v5];
const FACE_LIGHT = { north: 0.45, south: -0.7, east: -0.15, west: -0.15, up: 0.6, down: -1.5 };

/** Pick from a ramp by level; only a narrow band around each half step is checker-dithered (clean pixel bands). */
export function band(list, L, x, y) {
    const l = clamp(L, 0, list.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    let i = lo;
    if (0.58 < f) i = lo + 1;
    else if (0.42 < f && (x + y) % 2 === 0) i = lo + 1;
    return list[Math.min(i, list.length - 1)];
}
/** Pleat profile along a model coordinate: lit ridge, flank, shadowed crease (irregular spacing, deterministic). */
export function pleat(t) {
    const k = Math.floor(t + 256);
    const v = Math.sin((k * 2 * Math.PI) / 4.6 + 0.9 * Math.sin(k * 0.61));
    return v < -0.55 ? -1 : v < -0.1 ? -0.4 : v < 0.55 ? 0.2 : 1;
}
function fillRect(img, x0, y0, w, h, c) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, c);
}

// ------------------------------------------------------------------ cloth (gown, bodice, mantle, sleeves, hood)
// The gown reads tall and flowing: strong vertical pleats running unbroken from tier to tier (no horizontal
// trim lines), a band of violet Hollow runes only at the very hem, and a steady 1-texel violet glow down the
// outer edge of every face, so her outline holds at night. Other cloth gets a soft top rim, not a bright stripe.
function clothSide(img, x0, y0, w, h, face, part) {
    const look = part.look;
    const gown = look === "tier" || look === "hem";
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            const t = face === "north" || face === "south" ? wx : wz;
            let L;
            if (gown) L = 1.6 + clamp((wy - 7) / 16.5, 0, 1) * 1.4 + pleat(t) * 1.15 + FACE_LIGHT[face];
            else L = 3.0 - 1.6 * (h === 1 ? 0.3 : y / (h - 1)) + pleat(t + 0.5) * 0.6 + FACE_LIGHT[face];
            if (!gown && y === 0) L += 0.7; // a soft rim light on the top edge
            let c = band(CLOTH, L, x, y);
            if (!gown && y === h - 1 && 2 < h) c = P.b0; // the shadowed underside
            put(img, x0 + x, y0 + y, c);
        }
    }
    const k = function (x) {
        const [wx, , wz] = worldOf(part, face, x, 0, w, h);
        return Math.floor((face === "north" || face === "south" ? wx : wz) + 256);
    };
    if (gown && 2 < w) {
        // the violet outline down both edges of the face
        for (let y = 0; y < h; y++) {
            glow(img, x0, y0 + y, P.g1);
            glow(img, x0 + w - 1, y0 + y, P.g1);
        }
    }
    if (look === "hem" && 3 < h) {
        // glowing Hollow runes along the very bottom of the hem
        for (let x = 1; x < w - 1; x++) {
            const r = k(x) % 4;
            if (r === 3) put(img, x0 + x, y0 + h - 2, P.v0);
            else glow(img, x0 + x, y0 + h - 2, r === 1 ? P.g3 : P.g2, r === 1 ? GLOW : HALF);
            glow(img, x0 + x, y0 + h - 1, P.g0, HALF);
        }
    }
    // (the sleeve's mouth stays dark: its rags carry the light, a glowing band would be one more horizontal stripe)
    if (look === "mantle") for (let x = 0; x < w; x++) put(img, x0 + x, y0, P.v3);
}
function clothTop(img, x0, y0, w, h, face, part) {
    const R = rng(hash(`${part.share ?? part.name}:${face}`));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            const gown = part.look === "tier" || part.look === "hem"; // the gown's ledges stay dark, so it reads as one bell
            // tops of the mantle, shoulders and sleeves stay mid-dark (a bright top edge reads as a stripe from the front)
            let L = face === "down" ? 0.6 : gown ? 2.0 + (R() - 0.5) * 0.4 : 2.7 + (R() - 0.5) * 0.4;
            if (face === "up" && edge && !gown) L += 0.4;
            put(img, x0 + x, y0 + y, band(CLOTH, L, x, y));
        }
    }
}
// the torn bodice: a ragged opening, pale ribs round a cavity lit cyan by the soul-heart
const RIFT = ["CCCCCCCCCC", "CCCeHHeCCC", "CCeHrrHeCC", "CeHrggrHeC", "eHrgggrrHe", "CeHrggrHeC", "CCeHrrHeCC"];
function rift(img, x0, y0, w, h, part) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ch = (RIFT[y] ?? "")[x] ?? "C";
            const [wx] = worldOf(part, "north", x, y, w, h);
            if (ch === "C") put(img, x0 + x, y0 + y, band(CLOTH, 4.1 - 1.4 * (y / (h - 1)) + pleat(wx + 0.5) * 0.7 + (y === 0 ? 1.2 : 0), x, y));
            else if (ch === "e") put(img, x0 + x, y0 + y, P.v5);
            else if (ch === "H") put(img, x0 + x, y0 + y, P.b0);
            else if (ch === "r") put(img, x0 + x, y0 + y, x < w / 2 ? P.m3 : P.m2, 200);
            else glow(img, x0 + x, y0 + y, P.c1, HALF);
        }
    }
}
function paintCloth(img, x0, y0, w, h, face, part) {
    if (part.look === "rift" && face === "north") return rift(img, x0, y0, w, h, part);
    if (face === "up" || face === "down") return clothTop(img, x0, y0, w, h, face, part);
    return clothSide(img, x0, y0, w, h, face, part);
}

// ------------------------------------------------------------------ hood: a void of shadow in the opening
function paintHood(img, x0, y0, w, h, face, part) {
    if (face !== "north") return paintCloth(img, x0, y0, w, h, face, { ...part, look: undefined });
    // the opening: pure black shadow round the mask, just the cloth's own edge lit
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, x === 0 || x === w - 1 ? (y === 0 ? P.v3 : P.v1) : P.b0);
    }
}

// ------------------------------------------------------------------ rims of the cowl and the brim
function paintRim(img, x0, y0, w, h, face, part) {
    if (part.look === "brim") {
        if (face === "north") {
            // the brim's front: a lit top edge over dark cloth (no trim, no gems: nothing pulls the eye off the mask)
            for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) put(img, x0 + x, y0 + y, y === 0 ? P.v2 : P.v1);
            return;
        }
        if (face === "down") {
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, y < h - 1 ? P.b0 : P.k0);
            return;
        }
        return paintCloth(img, x0, y0, w, h, face, { ...part, look: "mantle_top" });
    }
    if (face === "north") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, y === 0 ? P.v4 : x === 0 || x === w - 1 ? P.v1 : (y + x) % 3 === 0 ? P.v3 : P.v2);
        }
        return;
    }
    if (face === "east" || face === "west") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const deep = x === w - 1 || x === 0;
                put(img, x0 + x, y0 + y, deep ? P.b0 : y === 0 ? P.v3 : P.v1);
            }
        }
        return;
    }
    fillRect(img, x0, y0, w, h, face === "up" ? P.v4 : P.b0);
}

// ------------------------------------------------------------------ the cracked mask, far back in the shadow
// d/b/a = bone from dark to pale, c = crack, E = eye (glow), e = eye socket rim (half glow), T = tear (glow),
// n = shadow, s = side shadow. "b" is the clean two-tone of the face (pale left half, grey right half: lit from
// the left); two narrow cyan slits slant down toward the nose (a glare: dim outer end "e", bright inner end "E");
// one thin crack runs down the right cheek; the top row sits in the brim's shadow, the sides and chin in the cowl's.
const MASK_FACE = ["sdddddd", "sbbbbbs", "seEbEes", "sbEbEbs", "sbbbbcs", "sbbbbcs", "ssdbdss"];
const MASK_SMALL = ["dbbbd", "eEbEe", "bbbcb", "sbbbs"];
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
                const left = x < w / 2;
                if (ch === "a") put(img, px, py, left ? P.m4 : P.m3, PALE);
                else if (ch === "b") put(img, px, py, left ? P.m3 : P.m2, PALE);
                else if (ch === "m") put(img, px, py, P.m2, PALE);
                else if (ch === "d") put(img, px, py, P.m1, 235);
                else if (ch === "s") put(img, px, py, P.m0, 245);
                else if (ch === "c") put(img, px, py, P.b1);
                else if (ch === "n") put(img, px, py, P.b0);
                else if (ch === "e") glow(img, px, py, P.c0, HALF);
                else if (ch === "E") glow(img, px, py, y === 3 ? P.c3 : x === 1 || x === w - 2 ? P.c1 : P.c2);
                else if (ch === "T") glow(img, px, py, y === 4 ? P.c2 : P.c1);
            }
        }
        return;
    }
    const c = face === "up" ? P.m2 : face === "down" ? P.m0 : P.m1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, c, 235);
}

// ------------------------------------------------------------------ small hard parts
function paintBelt(img, x0, y0, w, h, face) {
    // a dark sash (no silver stripe), a violet clasp at the front
    if (face === "up" || face === "down") return fillRect(img, x0, y0, w, h, face === "up" ? P.v1 : P.b0);
    const mid = Math.floor(w / 2);
    for (let x = 0; x < w; x++) {
        put(img, x0 + x, y0, P.v2);
        for (let y = 1; y < h; y++) put(img, x0 + x, y0 + y, P.v0);
    }
    if (face === "north") {
        glow(img, x0 + mid, y0, P.g3);
        glow(img, x0 + mid, y0 + 1, P.g2);
        put(img, x0 + mid - 1, y0 + 1, P.x3);
        put(img, x0 + mid + 1, y0 + 1, P.x3);
    }
}
function paintCore(img, x0, y0, w, h) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
            glow(img, x0 + x, y0 + y, corner ? P.c1 : edge ? P.c2 : P.c3);
        }
    }
}
function paintGem(img, x0, y0, w, h, face) {
    if (face !== "north") return fillRect(img, x0, y0, w, h, P.x1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, x + y === 0 ? P.g3 : x + y === 1 ? P.g2 : P.g1);
}
function paintCrystal(img, x0, y0, w, h, face, part) {
    if (part.look === "tip") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, y === 0 ? P.g3 : P.g2);
        return;
    }
    if (face === "up") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) glow(img, x0 + x, y0 + y, P.g2);
        return;
    }
    if (face === "down") return fillRect(img, x0, y0, w, h, P.x0);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = x === 0 ? (y % 2 === 0 ? P.x4 : P.x3) : y % 2 === 0 ? P.x1 : P.x0;
            if (x === 0 && y === 0) c = P.h0;
            put(img, x0 + x, y0 + y, c);
        }
    }
    // the violet vein: bright at the top, fading down one edge
    for (let y = 0; y < h; y++) {
        if (y < 2) glow(img, x0 + w - 1, y0 + y, y === 0 ? P.g3 : P.g2);
        else if (y % 2 === 0) glow(img, x0 + w - 1, y0 + y, P.g1, HALF);
    }
}
function paintSpectral(img, x0, y0, w, h, face, part) {
    // pale lilac skin drawn half-glowing, so the arms shine faintly at night; cyan veins down the forearms
    const R = rng(hash(`${part.share ?? part.name}:${face}`));
    const top = face === "up" || face === "down";
    const ramp = [P.a0, P.a1, P.a2, P.a3, P.a4];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let L = top ? 2.5 : 3.5 - 2.2 * (h === 1 ? 0.5 : y / (h - 1));
            if (x === 0 && !top) L += 0.7;
            if (x === w - 1 && !top && 1 < w) L -= 0.8;
            if (part.look === "finger" && y === h - 1) L = 0.6;
            put(img, x0 + x, y0 + y, band(ramp, L + (R() - 0.5) * 0.3, x, y), HALF + 60);
        }
    }
    if (part.look === "arm" && !top) {
        let vx = Math.floor(R() * w);
        for (let y = 1; y < h - 1; y++) {
            if (R() < 0.35) vx = clamp(vx + (R() < 0.5 ? -1 : 1), 0, w - 1);
            if (y % 4 !== 3) glow(img, x0 + vx, y0 + y, y < 4 ? P.g2 : P.g1, y < 4 ? GLOW : HALF);
        }
    }
}
function paintClaw(img, x0, y0, w, h, face) {
    // black talons with a violet sheen, their points glowing cyan
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = y < h / 2 ? P.x1 : P.x2;
            if (x === 0 && face !== "south") c = P.x4;
            if (y === h - 1) glow(img, x0 + x, y0 + y, P.c2);
            else if (y === h - 2 && 3 < h) glow(img, x0 + x, y0 + y, P.c1, HALF);
            else put(img, x0 + x, y0 + y, c);
        }
    }
}
function paintBand(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (face === "up" || face === "down") put(img, x0 + x, y0 + y, P.s1);
            else if (y === 0) put(img, x0 + x, y0 + y, P.s3);
            else if (x % 2 === 1) glow(img, x0 + x, y0 + y, P.g2);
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
