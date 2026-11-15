// tools/bosses_new/colossus_paint_parts.mjs - the forged iron, bronze trim, forge glow, loose seedstone chunk and
// sprite painters of the Seedstone Colossus atlas, and paintFace(), the dispatcher draw_colossus.mjs calls.
// Palette, helpers and the stone painter live in colossus_paint.mjs.
import { B, C, G, GLOW_A, I, K, ORES, S, at, blit, field, hash, inF, isSide, paintStone, put, rng, setGlow } from "./colossus_paint.mjs";

// ---------------------------------------------------------------- tapering limbs (colossus_model.mjs limb())
// A limb stretch runs root -> tip along its own +Y, so on its side faces the tip end is the top row and its up face is
// the cap it steps down from; seg [i, n] places the stretch along the limb, so the shading runs on unbroken from a
// dark root to the point. The lit edge (column 0) carries the cold rim light, the far edge falls into shadow.
//   iron spike     : blackened iron, an ice-blue glint on the point                                      (spines)
//   iron hot_spike : near-black iron with a hard ice-white leading edge, the 1-texel point forge-hot (ember
//                    orange over dull red), so the spikes cut a sharp, lit outline by day and still show at night
//                    (pauldron fans, knees, bracer blades)
//   iron stud      : the same as spike, brighter (knuckle spikes)
//   iron fang      : the maw's teeth - black iron, the points red-hot from biting over the heart
//   horn horn      : charred horn with growth rings, paling to dry bone, the point still ember-hot from the forge
//   horn tusk      : yellowed bone, darker at the root
// ember: [glow level of the point's top row (and cap), of the row under it]
const LIMB = {
    spike: { R: I, lo: 1.0, hi: 5.4, point: 7.8, rim: 1.6 },
    hot_spike: { R: I, lo: 0.5, hi: 4.0, rim: 3.0, shade: 1.2, ember: [3, 1], heat: [0, 0.18] },
    stud: { R: I, lo: 3, hi: 6, point: 7.8 },
    fang: { R: I, lo: 0.8, hi: 3.6, point: 6.8, heat: [0, 0.3], ember: [4, 2] },
    horn: { R: K, lo: 1.0, hi: 7.2, rings: true, ember: [4, 2] },
    tusk: { R: K, lo: 5.8, hi: 8.4, point: 8.6 },
};
function paintLimb(img, x0, y0, w, h, face, part, rnd) {
    const cfg = LIMB[part.look];
    const f = field(w, h);
    const [i, n] = part.seg ?? [0, 1];
    const last = i === n - 1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const k = y * w + x;
            const u = face === "up" ? (i + 1) / n : (i + (h - 0.5 - y) / h) / n; // 0 at the root, 1 at the point
            let l = cfg.lo + (cfg.hi - cfg.lo) * u + (rnd() - 0.5) * 0.3;
            if (isSide(face)) {
                if (x === 0) l += cfg.rim ?? 1.2;
                else if (x === w - 1 && w > 1) l -= cfg.shade ?? 0.8;
                if (cfg.rings && !last && (h - 1 - y) % 3 === 2) l -= 1.1;
                if (last && y === 0 && cfg.point) l = cfg.point + (x === 0 ? 0.5 : 0);
            } else l += 0.6;
            f.lum[k] = l;
            if (cfg.heat) f.heat[k] = cfg.heat[0] + (cfg.heat[1] - cfg.heat[0]) * u;
            if (cfg.ember && last && (face === "up" || y <= 1)) setGlow(f, x, y, face === "up" || y === 0 ? cfg.ember[0] : cfg.ember[1]);
        }
    }
    blit(img, x0, y0, f, cfg.R);
}

// ---------------------------------------------------------------- forged iron
function rivet(f, x, y, big) {
    const cells = big ? [[0, 0, 5.5], [1, 0, 4.5], [0, 1, 4.5], [1, 1, 3]] : [[0, 0, 5]];
    for (const [dx, dy, l] of cells) if (inF(f, x + dx, y + dy)) f.ore[(y + dy) * f.w + x + dx] = { c: at(B, l), e: false };
}

function paintIron(img, x0, y0, w, h, face, part, rnd) {
    if (LIMB[part.look]) return paintLimb(img, x0, y0, w, h, face, part, rnd);
    const f = field(w, h);
    const look = part.look;
    const side = isSide(face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let l = (face === "up" ? 4.1 : face === "down" ? 1.8 : 3.4) + (rnd() - 0.5) * 0.45;
            if (side) {
                if (y === 0) l += 2.3;
                else if (y === 1 && h > 3) l += 0.6;
                else if (y === h - 1) l -= 1.1;
                if (x === 0) l += 0.4;
                else if (x === w - 1) l -= 0.5;
                // layered lames on the big plates
                if ((look === "pauldron" || look === "tasset") && h > 4) {
                    const r = y % 3;
                    l += r === 0 ? 1.1 : r === 2 ? -0.9 : 0;
                }
                if (look === "guard") l += x % 2 === 0 ? 0.7 : -0.4;
                if (look === "knee" && w > 3) l += Math.abs(x - (w - 1) / 2) < 1 ? 1 : 0;
                if (look === "chimney") l += 0.9 - Math.abs(x - (w - 1) / 2) * 0.7 + (y < 2 ? -0.8 : 0);
            } else if (x === 0 || y === 0 || x === w - 1 || y === h - 1) l -= 0.7;
            if (look === "claw" && side && y >= h - 1) l += 1.3;
            f.lum[y * w + x] = l;
        }
    }
    // scratches
    if (w >= 6 && h >= 4) {
        for (let k = 0; k < Math.floor((w * h) / 40); k++) {
            let sx = Math.floor(rnd() * w);
            let sy = Math.floor(rnd() * h);
            for (let s = 0; s < 3; s++, sx++, sy++) if (inF(f, sx, sy)) f.lum[sy * w + sx] += 0.9;
        }
    }
    if (side && (look === "plate" || look === "pec" || look === "cheek" || look === "tasset") && w >= 5 && h >= 5) {
        rivet(f, 1, 1, false);
        rivet(f, w - 2, 1, false);
        if (h >= 7) {
            rivet(f, 1, h - 2, false);
            rivet(f, w - 2, h - 2, false);
        }
    }
    if (side && look === "pauldron") for (let y = 0; y < h; y += 3) {
        rivet(f, 1, y, false);
        rivet(f, w - 2, y, false);
    }
    if (side && look === "belt") for (let x = 2; x < w - 1; x += 6) rivet(f, x, 1, false);
    if (side && look === "knee") rivet(f, Math.floor((w - 2) / 2), Math.floor((h - 2) / 2), true);
    if (side && look === "bracer" && h >= 5) {
        // a sunken channel round the wrist with a broken thread of cooling metal in it (ember red, not a bright band),
        // held by two bronze bolts
        for (let x = 0; x < w; x++) {
            f.lum[2 * w + x] = 1.0;
            f.lum[3 * w + x] = 1.4;
            if ((x * 7 + 3) % 5 >= 2 && x > 0 && x < w - 1) setGlow(f, x, 3, (x * 5) % 7 === 0 ? 3 : 2);
        }
        rivet(f, 1, 2, true);
        rivet(f, w - 3, 2, true);
    }
    if (side && look === "collar" && h >= 3) {
        for (let x = 1; x < w - 1; x++) {
            f.lum[w + x] = 1.2;
            if (x % 5 === 2) setGlow(f, x, 1, 2);
        }
    }
    if (look === "brow" && face === "north") for (let x = 1; x < w - 1; x++) setGlow(f, x, h - 1, 1 + ((x * 7) % 3 === 0 ? 1 : 0));
    // the furnace maw's iron: every edge that faces the heart is lit hot orange by it (heat, not glow: the metal itself
    // is black), the rest stays dark so the teeth stand out against the light
    if (face === "north" || face === "up" || face === "down") {
        const hot = (x, y, v) => inF(f, x, y) && (f.heat[y * w + x] = Math.max(f.heat[y * w + x], v));
        for (let x = 0; x < w; x++) {
            if (look === "lintel" && face === "north") {
                hot(x, h - 1, 0.9);
                hot(x, h - 2, 0.35);
            }
            if (look === "sill" && face === "north") {
                hot(x, 0, 0.9);
                hot(x, 1, 0.3);
            }
            if (look === "jaw_top" && face === "north") hot(x, h - 1, 0.7);
            if (look === "jaw_bottom" && face === "north") hot(x, 0, 0.7);
        }
    }
    blit(img, x0, y0, f, I);
}

// ---------------------------------------------------------------- bronze trim
function paintBronze(img, x0, y0, w, h, face, part, rnd) {
    const f = field(w, h);
    const side = isSide(face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let l = (face === "up" ? 3.6 : face === "down" ? 1.5 : 3) + (rnd() - 0.5) * 0.4;
            if (side) {
                if (y === 0) l += 1.6;
                else if (y === h - 1) l -= 1;
                if (x === 0) l += 0.4;
                else if (x === w - 1) l -= 0.5;
            } else if (x === 0 || y === 0) l += 0.8;
            else if (x === w - 1 || y === h - 1) l -= 0.8;
            f.lum[y * w + x] = l;
        }
    }
    if (side && part.look === "rim" && w > 4) for (let x = 1; x < w - 1; x += 3) f.lum[x] = 6;
    if (part.look === "cap" && face === "up") {
        // a soot-black flue round one ember-lit throat texel (kept dim: the head's glow must stay the brighter)
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) f.lum[y * w + x] = 0.4;
        setGlow(f, 2, 2, 3);
    }
    if (part.look === "buckle" && face === "north") {
        // the Everforge sigil: a diamond of dull ember light (kept dim - the chest maw is the one hot focal point)
        const cx = (w - 1) / 2;
        const cy = (h - 1) / 2;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const d = Math.abs(x - cx) + Math.abs(y - cy);
                if (d <= 0.6) setGlow(f, x, y, 2);
                else if (d <= 1.6) setGlow(f, x, y, 1);
                else if (d <= 2.1) f.lum[y * w + x] = 0.8;
            }
        }
    }
    blit(img, x0, y0, f, B);
}

// ---------------------------------------------------------------- forge glow (all emissive)
function paintGlow(img, x0, y0, w, h, face, part, rnd) {
    const look = part.look;
    const tip = look.endsWith("_tip");
    const kind = tip ? look.slice(0, -4) : look;
    const R = kind === "seed" ? C : G;
    const side = isSide(face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let lvl;
            if (look === "core") {
                // the molten diamond round the heart, in hard rings (turned 45 degrees they read as nested diamonds):
                // yellow round the heart, orange, then a deep red rim that sinks into the pit's black edge
                const d = Math.max(Math.abs(x - (w - 1) / 2) / Math.max(1, w / 2), Math.abs(y - (h - 1) / 2) / Math.max(1, h / 2));
                lvl = d < 0.3 ? 6 : d < 0.58 ? 4 : d < 0.86 ? 2 : 0;
                if (lvl >= 2 && d > 0.3 && rnd() < 0.12) lvl -= 1; // a fleck of cooler crust on the melt
            } else if (look === "heart") {
                // a small diamond-cut white-hot heart: a white table, pale yellow bevels
                const e = Math.min(x, y, w - 1 - x, h - 1 - y);
                lvl = e === 0 ? 6 : 7;
            } else if (look === "spark") lvl = 7;
            else if (look === "joint") lvl = face === "up" ? 3 : y === 0 ? 5 : 4;
            // a slit eye: white-hot at the inner end by the nose, burning down to red at the temple (column 0 is the
            // inner end on the left eye; the mirrored right eye flips it)
            else if (look === "eye") lvl = isSide(face) ? Math.max(2, 7 - Math.max(0, x - 1) * 2) : 3;
            else if (face === "up") lvl = tip ? 6 : 5 + (x === (w >> 1) && y === (h >> 1) ? 1 : 0);
            else if (face === "down") lvl = 1;
            else if (tip) {
                // the stepped point: bright top row, lit left facet (never white-hot: that is the heart's)
                lvl = y === 0 ? 6 : x === 0 ? 5 : x === w - 1 ? 3 : 4;
            } else {
                // crystal shaft facets: lit left edge, deeper right edge, brighter toward the tip, dark root,
                // a bright streak down an inner facet and one dark fracture
                const t = y / Math.max(1, h - 1);
                lvl = Math.round(5.4 - t * 2.6) + (x === 0 ? 1 : x === w - 1 ? -1 : 0);
                if (side && w >= 3 && x === 1 && y > 0 && y < h - 2 && rnd() < 0.55) lvl += 1;
                if (h >= 6 && y === Math.floor(h * 0.4) + ((x * 7) % 3 === 0 ? 1 : 0) && x > 0 && x < w - 1) lvl -= 2;
                if (y >= h - 1) lvl = 1;
            }
            put(img, x0 + x, y0 + y, R[Math.max(0, Math.min(7, lvl))], GLOW_A);
        }
    }
}

// ---------------------------------------------------------------- loose seedstone chunks (circling the boss)
function paintChunk(img, x0, y0, w, h, face, part, rnd) {
    const f = field(w, h);
    if (part.look.endsWith("_gem")) {
        // a gem crystal: all glowing ore, dark rim, a bright facet down the lit side
        const [d, m, l] = ORES[part.look.slice(0, -4)];
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const rim = x === w - 1 || y === h - 1;
                const facet = x === 0 || (face === "up" && y === 0) || (y === 0 && x < w - 1);
                f.ore[y * w + x] = { c: rim ? d : facet ? l : m, e: true };
            }
        }
        return blit(img, x0, y0, f, S);
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let l = (face === "up" ? 5 : face === "down" ? 2.4 : 4) + (rnd() - 0.5) * 0.9;
            if (x === 0 || y === 0) l += 0.9;
            if (x === w - 1 || y === h - 1) l -= 1;
            f.lum[y * w + x] = l;
        }
    }
    if (part.look === "seed") {
        // dark seedstone split open over a teal seed core: a cracked diamond of teal light in the middle of the face
        const cx = (w - 1) / 2;
        const cy = (h - 1) / 2;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                f.lum[i] -= 1.6;
                const d = Math.abs(x - cx) + Math.abs(y - cy);
                if (d <= 0.6) f.ore[i] = { c: C[6], e: true };
                else if (d <= 1.6) f.ore[i] = { c: C[4], e: true };
                else if (d <= 2.1 && (x + y) % 2 === 0) f.ore[i] = { c: C[2], e: true };
            }
        }
    } else {
        const [d, m, l] = ORES[part.look];
        // a diagonal vein of glowing ore
        for (let t = 0; t < Math.max(w, h); t++) {
            const x = Math.min(w - 1, t);
            const y = Math.min(h - 1, Math.round((t * (h - 1)) / Math.max(1, w - 1)));
            f.ore[y * w + x] = { c: t % 2 ? m : l, e: true };
            if (inF(f, x + 1, y)) f.ore[y * w + x + 1] = { c: d, e: true };
        }
    }
    blit(img, x0, y0, f, S);
}

// ---------------------------------------------------------------- the spat fireball (sg:colossus_shard)
// Molten magma under a breaking crust: a few crust plates per face (the texels nearest one random seed), split by
// cracks where two plates meet. The cracks burn white-hot in the middle of the face and orange toward its edges; the
// plates are dull red melt in the middle and black-red crust at the edges (the only unlit texels), so every face is a
// white-hot heart inside a red-black rim. look "flare" (the corner-out cube's points) burns a step hotter.
const CRUST = [[26, 8, 6], [44, 14, 8], [66, 22, 10]];
function paintFire(img, x0, y0, w, h, face, part, rnd) {
    const hot = part.look === "flare" ? 1 : 0;
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    const seeds = Array.from({ length: Math.max(3, Math.round((w * h) / 8)) }, () => [rnd() * w - 0.5, rnd() * h - 0.5]);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const d = Math.min(1, Math.max(Math.abs(x - cx) / (w / 2), Math.abs(y - cy) / (h / 2))); // 0 middle, ~1 edge
            let d1 = Infinity;
            let d2 = Infinity;
            for (const [sx, sy] of seeds) {
                const dd = Math.hypot(x - sx, y - sy);
                if (dd < d1) [d1, d2] = [dd, d1];
                else if (dd < d2) d2 = dd;
            }
            const seam = d2 - d1 < 0.85;
            const lvl = seam ? Math.round(7.6 + hot - d * 4.6) : Math.round(4.6 + hot - d * 6.4 + (rnd() - 0.5) * 0.8);
            if (lvl >= 0) put(img, x0 + x, y0 + y, G[Math.min(7, lvl)], GLOW_A);
            else put(img, x0 + x, y0 + y, CRUST[Math.max(0, 2 + lvl)]);
        }
    }
}

// ---------------------------------------------------------------- sprites (alpha-cut planes)
function paintSprite(img, x0, y0, w, h, kind) {
    if (kind !== "chain") return;
    // links of an Everforge chain, the last one snapped open
    for (let y = 0; y < h; y++) {
        const r = y % 4;
        const last = y >= h - 3;
        for (let x = 0; x < w; x++) {
            let c = null;
            if (r === 3) c = x === 1 ? I[5] : null; // a link seen edge-on
            else if (r === 1) c = x === 0 ? I[6] : x === 2 ? I[3] : null;
            else c = x === 0 ? I[6] : x === 1 ? I[5] : I[3];
            if (last && ((y === h - 1 && x !== 0) || (y === h - 2 && x === 2))) c = null;
            if (c) put(img, x0 + x, y0 + y, c);
        }
    }
}

// Faces that never show (S[1]) and the shadowed undersides of stone / iron / bronze parts.
export function paintHidden(img, x0, y0, w, h, mat) {
    const R = mat === "iron" ? I : mat === "bronze" ? B : mat === "horn" ? K : S;
    const base = mat ? 2 : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, R[base - ((x + y) % 3 === 0 && mat ? 1 : 0)]);
}

const PAINTERS = { stone: paintStone, iron: paintIron, bronze: paintBronze, glow: paintGlow, chunk: paintChunk, horn: paintLimb, fire: paintFire };

/** Paints one face of `part` (see colossus_model.mjs) into `img`; `key` seeds its randomness. */
export function paintFace(img, x0, y0, w, h, face, part, key) {
    const rnd = rng(hash(key));
    if (part.plane) return paintSprite(img, x0, y0, w, h, part.sprite);
    const painter = PAINTERS[part.mat];
    if (!painter) throw new Error(`no painter for ${part.mat}`);
    painter(img, x0, y0, w, h, face, part, rnd);
}
