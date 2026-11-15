// tools/bosses_new/colossus_paint_parts.mjs - the forged iron, bronze trim, forge glow, loose seedstone chunk and
// sprite painters of the Seedstone Colossus atlas, and paintFace(), the dispatcher draw_colossus.mjs calls.
// Palette, helpers and the stone painter live in colossus_paint.mjs.
import { B, C, G, GLOW_A, I, ORES, S, at, blit, crack, field, hash, inF, isSide, paintStone, put, rng, setGlow } from "./colossus_paint.mjs";

// ---------------------------------------------------------------- forged iron
function rivet(f, x, y, big) {
    const cells = big ? [[0, 0, 5.5], [1, 0, 4.5], [0, 1, 4.5], [1, 1, 3]] : [[0, 0, 5]];
    for (const [dx, dy, l] of cells) if (inF(f, x + dx, y + dy)) f.ore[(y + dy) * f.w + x + dx] = { c: at(B, l), e: false };
}

function paintIron(img, x0, y0, w, h, face, part, rnd) {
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
            if (look === "ridge" && face === "up" && Math.abs(x - (w - 1) / 2) < 1.5 && Math.abs(x - (w - 1) / 2) >= 0.5) l += 1.6;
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
    if (look === "step" && side) for (let x = 0; x < w; x++) f.lum[x] += 0.6;
    if (look === "ridge" && face === "up") for (let y = 1; y < h - 1; y++) if (y % 3 !== 0) setGlow(f, Math.floor((w - 1) / 2), y, 2);
    if (look === "brow" && face === "north") for (let x = 1; x < w - 1; x++) setGlow(f, x, h - 1, 1 + ((x * 7) % 3 === 0 ? 1 : 0));
    if (look === "gen" && w >= 3 && h >= 3) {
        // an embedded seedstone: the generator block's dark frame round a glowing teal seed core
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
                f.lum[y * w + x] = edge ? (x === 0 || y === 0 ? 5 : 1) : 2;
            }
        }
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) f.ore[y * w + x] = { c: (x + y) % 2 ? C[3] : C[2], e: true };
        f.ore[Math.floor(h / 2) * w + Math.floor(w / 2)] = { c: C[5], e: true };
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
    if (side && (part.look === "frame_h" || part.look === "rim") && w > 4) for (let x = 1; x < w - 1; x += 3) f.lum[x] = 6;
    if (side && part.look === "frame_v" && h > 4) for (let y = 1; y < h - 1; y += 3) f.lum[y * w] = 6;
    if (part.look.startsWith("horn") && side) {
        // ringed bronze horns, darker at the root, the tip still glowing from the forge
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const k = y * w + x;
                const ring = part.look === "horn" ? x % 2 === 0 : y % 2 === 1;
                f.lum[k] += ring ? -0.9 : 0.4;
                if (part.look === "horn_base") f.lum[k] -= 0.6;
            }
        }
        // the horn pales toward its point, and the point still glows from the forge (orange, not white: white-hot is
        // kept for the heart, eyes and fist seams)
        if (part.look === "horn_tip") for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f.lum[y * w + x] += 0.8 - y * 0.2;
        if (part.look === "horn_point") for (let x = 0; x < w; x++) {
            setGlow(f, x, 0, 4);
            setGlow(f, x, 1, 2);
        }
    }
    if (part.look === "horn_point" && face === "up") for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setGlow(f, x, y, 4);
    if (part.look === "tusk") {
        // pale worn bronze, darker at the root
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f.lum[y * w + x] += side ? 1.9 - y * 0.5 : 1.6;
    }
    if (part.look === "cap" && face === "up") {
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) setGlow(f, x, y, x === 2 && y === 2 ? 4 : 2);
    }
    if (part.look === "buckle" && face === "north") {
        // the Everforge sigil: a glowing diamond with a white-hot heart
        const cx = (w - 1) / 2;
        const cy = (h - 1) / 2;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const d = Math.abs(x - cx) + Math.abs(y - cy);
                if (d <= 0.6) setGlow(f, x, y, 5);
                else if (d <= 1.6) setGlow(f, x, y, 3);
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
                const d = Math.max(Math.abs(x - (w - 1) / 2) / Math.max(1, w / 2), Math.abs(y - (h - 1) / 2) / Math.max(1, h / 2));
                lvl = Math.round(7.4 - d * 3.2);
                if (d > 0.5 && rnd() < 0.18) lvl = 3;
            } else if (look === "heart") {
                // a diamond-cut white-hot heart: a bright table, darker bevels
                const e = Math.min(x, y, w - 1 - x, h - 1 - y);
                lvl = e === 0 ? 5 : 7;
            } else if (look === "spark") lvl = 7;
            else if (look === "joint") lvl = face === "up" ? 3 : y === 0 ? 5 : 4;
            else if (look === "eye") lvl = y === 0 ? (x === 0 ? 6 : 7) : x === w - 1 ? 4 : x === 0 ? 5 : 6;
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

// ---------------------------------------------------------------- loose seedstone chunks (orbit + thrown rock)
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
    if (part.look === "rock") {
        crack(f, rnd, Math.floor(w / 2), 0, 0, 1, h + 1, 5);
        crack(f, rnd, 0, Math.floor(h / 2), 1, 0, w - 1, 4);
    } else if (part.look === "seed") {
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
    const R = mat === "iron" ? I : mat === "bronze" ? B : S;
    const base = mat ? 2 : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, R[base - ((x + y) % 3 === 0 && mat ? 1 : 0)]);
}

const PAINTERS = { stone: paintStone, iron: paintIron, bronze: paintBronze, glow: paintGlow, chunk: paintChunk };

/** Paints one face of `part` (see colossus_model.mjs) into `img`; `key` seeds its randomness. */
export function paintFace(img, x0, y0, w, h, face, part, key) {
    const rnd = rng(hash(key));
    if (part.plane) return paintSprite(img, x0, y0, w, h, part.sprite);
    const painter = PAINTERS[part.mat];
    if (!painter) throw new Error(`no painter for ${part.mat}`);
    painter(img, x0, y0, w, h, face, part, rnd);
}
