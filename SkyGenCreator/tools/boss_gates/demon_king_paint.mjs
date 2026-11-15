// tools/boss_gates/demon_king_paint.mjs - the face painters (solid cubes) of the Gate of the Demon King atlas.
// Light comes from the top-front; shadows lean cold, lights lean warm; everything that glows uses the emissive
// alpha code of the pack (wraith_lib: alpha GLOW = full glow, a middle alpha glows partly, 255 = lit normally).
// Surfaces are shaded in MODEL space (worldOf) so patterns run on across neighbouring cubes. The atlas is painted
// once per flipbook frame (setFrame): only the glowing parts (lava cracks, the maw's inner light, the eye, the
// lanterns) change between frames, so the render controller's texture flipbook makes them pulse and flicker.
import { GLOW, rng, hash, put, clamp, worldOf, mix } from "../bosses_new/wraith_lib.mjs";
export { SPRITES } from "./demon_king_sprites.mjs";
import { MAW } from "./demon_king_parts.mjs";
import { F, NF, pulse, vnoise, pick } from "./demon_king_sprites.mjs";
export { setFrame, NF } from "./demon_king_sprites.mjs";

// ------------------------------------------------------------------ palette ramps (dark -> light)
export const RED = [[30, 4, 8], [58, 8, 12], [94, 13, 17], [132, 21, 23], [166, 33, 29], [200, 56, 42], [232, 104, 78]];
export const BLACK = [[6, 5, 8], [13, 10, 14], [22, 18, 23], [33, 27, 33], [48, 39, 46], [68, 55, 62], [96, 78, 84]];
export const IRON = [[16, 16, 20], [30, 30, 36], [47, 47, 55], [70, 70, 80], [100, 100, 110], [142, 140, 150], [192, 190, 198]];
export const TILE = [[13, 12, 17], [23, 21, 29], [35, 32, 42], [49, 45, 57], [67, 61, 75], [90, 82, 98], [120, 110, 126]];
export const BONE = [[52, 40, 32], [86, 70, 54], [126, 108, 86], [168, 152, 124], [204, 192, 164], [232, 224, 200], [252, 249, 236]];
export const GUMS = [[40, 4, 10], [72, 8, 18], [110, 16, 30], [148, 30, 42], [182, 54, 64], [214, 92, 96]];
export const SKIN = [[7, 6, 8], [13, 11, 14], [21, 18, 22], [31, 27, 31], [43, 37, 41], [58, 50, 54], [78, 67, 70]];
export const BASALT = [[11, 10, 12], [20, 18, 21], [30, 27, 30], [42, 38, 41], [57, 51, 53], [76, 68, 68], [100, 90, 88]];
export const LAVA = [[92, 8, 4], [150, 20, 6], [204, 48, 10], [240, 98, 20], [255, 156, 48], [255, 212, 108], [255, 244, 196]];
const FL = { north: 0.4, south: -0.55, east: -0.2, west: -0.2, up: 0.85, down: -1.4 };
const SIDE = { north: 1, south: 1, east: 1, west: 1 };

/** Shade a face texel on a ramp: base + face light + top rim + bottom shadow + grain. */
function lvl(base, face, x, y, w, h, R, grain = 0.35) {
    let L = base + FL[face] + (R() - 0.5) * grain;
    if (SIDE[face]) {
        if (y === 0 && 2 < h) L += 0.9;
        else if (y === h - 1 && 2 < h) L -= 0.6;
    } else if (face === "up" && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) L += 0.45;
    return L;
}
const seeded = function (part, face, tag = "") {
    return rng(hash(`${part.name}:${face}:${tag}`));
};
/** Glow texel: colour from the lava ramp at `heat` (0..6), alpha lower = brighter glow. */
function lava(img, x, y, heat, strength = 1) {
    const c = pick(LAVA, heat);
    const a = Math.round(clamp(255 - strength * 252, GLOW, 255));
    put(img, x, y, c, a);
}

// ------------------------------------------------------------------ basalt plinth: flagstones + lava cracks
function crackAt(wx, wz) {
    // ridged noise lines in the ground plane, denser near the maw's mouth (x 0, z -14)
    const n = Math.abs(vnoise(wx * 0.07 + 11, wz * 0.07 + 3) - 0.5);
    const near = clamp(1 - Math.hypot(wx, (wz + 14) * 1.4) / 60, 0, 1);
    return n < 0.028 + near * 0.05 ? near : -1;
}
function basalt(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            let L;
            if (face === "up") {
                // flagstones 12 x 10 px, rows offset; mortar lines darker
                const row = Math.floor((wz + 64) / 10);
                const col = Math.floor((wx + 64 + (row % 2) * 6) / 12);
                const sr = rng(hash(`stone${row}:${col}:${part.look}`));
                const mx = (wx + 64 + (row % 2) * 6) % 12;
                const mz = (wz + 64) % 10;
                L = 2.4 + sr() * 1.3 + (R() - 0.5) * 0.5;
                if (mx < 1.2 || mz < 1.2) L = 0.9;
                else if (mx < 2.4 || mz < 2.4) L += 0.7; // bevel light on the stone's near edge
                const heat = crackAt(wx, wz);
                if (0 <= heat && part.look !== "step") {
                    lava(img, x0 + x, y0 + y, 1.5 + heat * 2.2 + pulse(wx * 0.05 + wz * 0.03) * 1.2, 0.55 + heat * 0.4);
                    continue;
                }
            } else {
                L = lvl(2.2, face, x, y, w, h, R, 0.6);
                // vertical joints between the stone blocks of the plinth's face
                const t = face === "north" || face === "south" ? wx : wz;
                if (Math.abs(((t + 64 + (wy > 3 ? 5 : 0)) % 10) - 0) < 1.1) L -= 0.9;
            }
            put(img, x0 + x, y0 + y, pick(BASALT, L, x, y));
        }
    }
}

// ------------------------------------------------------------------ the maw's lips: charred demon hide, lit from
// the portal inside (the tunnel walls glow deeper in; the front glows along the rim of the hole)
const holeD = function (wx, wy) {
    return Math.hypot(wx / MAW.rx, (wy - MAW.cy) / MAW.ry);
};
function veinAt(wx, wy) {
    // a few thin molten veins in the black lips
    return Math.abs(vnoise(wx * 0.16 + 40, wy * 0.16 + 7) - 0.5) < 0.022;
}
function lip(img, x0, y0, w, h, face, part, gum = false) {
    const R = seeded(part, face);
    const ramp = gum ? GUMS : SKIN;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            const d = holeD(wx, wy);
            // the tunnel walls (faces looking into the hole) glow, brightest at the portal
            if (face !== "north" && face !== "south" && d < 1.12) {
                const deep = clamp((wz - (MAW.z0 - 4)) / (2 - (MAW.z0 - 4)), 0, 1);
                if (0.3 < deep) {
                    lava(img, x0 + x, y0 + y, 0.4 + deep * 3 + pulse(wx * 0.2 + wy * 0.1) * 0.8, 0.35 + deep * 0.55);
                    continue;
                }
            }
            let L;
            if (gum) {
                // wet crimson flesh: lighter toward the hole, a glint here and there, the edge caught by the fire
                L = lvl(1.6, face, x, y, w, h, R, 0.2) + Math.sin(wx * 1.1 + wy * 0.3) * 0.15 + clamp(1.25 - d, 0, 0.25) * 5;
                if (face === "north" && R() < 0.02) L = 4;
                if (face === "north" && d < 1.06) {
                    lava(img, x0 + x, y0 + y, 1.6 + pulse(wx * 0.3) * 0.6, 0.55);
                    continue;
                }
            } else {
                // black hide, wrinkles running round the maw; each ring rolls lighter toward its inner edge
                const q = Math.hypot(wx / MAW.RX, (wy - MAW.cy) / MAW.RY);
                const rim = part.name.startsWith("rim");
                const band = rim ? clamp((q - 0.8) / 0.2, 0, 1) : clamp((d - 1) / 0.35, 0, 1);
                L = lvl(2.2, face, x, y, w, h, R, 0.6) + ((q * 13) % 1 < 0.18 ? -0.8 : 0) + vnoise(wx * 0.35, wy * 0.35) * 0.5;
                if (face === "north") L += 1.1 - band * 1.6;
                if (face === "north" && veinAt(wx, wy)) {
                    lava(img, x0 + x, y0 + y, 1.2 + pulse(wx * 0.1 + wy * 0.1) * 0.7, 0.45);
                    continue;
                }
                // a dark crimson rim light round the maw's outer edge, so the black lips hold against a dark sky
                if (rim && face !== "north" && face !== "south" && 0.85 < q) {
                    put(img, x0 + x, y0 + y, mix(pick(ramp, L + 1, x, y), RED[2], 0.35));
                    continue;
                }
            }
            put(img, x0 + x, y0 + y, pick(ramp, L, x, y));
        }
    }
}

// ------------------------------------------------------------------ teeth (ivory, darker and stained at the root)
function tooth(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    const [t0, t1] = part.t ?? [0, 1];
    const dir = part.dir ?? -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            // position along the tooth: 0 at the root, 1 at the point
            let f;
            if (part.look === "side") f = t0 + ((x + 0.5) / w) * (t1 - t0);
            else if (SIDE[face]) f = dir < 0 ? t0 + ((y + 0.5) / h) * (t1 - t0) : t1 - ((y + 0.5) / h) * (t1 - t0);
            else f = face === (dir < 0 ? "down" : "up") ? t1 : t0;
            let L = 4.1 + f * 2.1 + FL[face] * 0.9 + (R() - 0.5) * 0.3;
            if (SIDE[face] && x === 0 && 1 < w) L += 0.7; // rim light down the left edge
            if (SIDE[face] && x === w - 1 && 2 < w) L -= 1.1; // and a shadowed right edge (a rounded tooth)
            let c = pick(BONE, L, x, y);
            if (f < 0.1) c = mix(c, GUMS[2], 0.5); // blood-dark root
            if ((part.look === "fang" || part.look === "tusk") && 0.8 < f && R() < 0.35) c = mix(c, RED[2], 0.6);
            put(img, x0 + x, y0 + y, c);
        }
    }
}

// ------------------------------------------------------------------ lacquer (red / black) and iron
function lacquer(img, x0, y0, w, h, face, part, ramp, rim) {
    const R = seeded(part, face);
    const look = part.look;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            let L = lvl(3, face, x, y, w, h, R, 0.3);
            if (look === "pillar" && SIDE[face]) {
                // a round-ish shaft: dark edges, a bright streak a third of the way across
                const u = (x + 0.5) / w;
                L = 2.9 + FL[face] * 0.8 - Math.abs(u - 0.5) * 2.4 + (Math.abs(u - 0.3) < 0.1 ? 1.6 : 0) + (R() - 0.5) * 0.3;
                L += ((wy * 0.37 + wx) % 7 < 0.4 ? -0.5 : 0) + clamp((wy - 13) / 54, 0, 1) * 0.4;
            } else if ((look === "beam" || look === "nuki" || look === "tip") && SIDE[face]) {
                const v = (y + 0.5) / h;
                L = 3.4 + FL[face] - v * 1.8 + (y === 0 ? 1.1 : 0) + (R() - 0.5) * 0.3;
            } else if (look === "bracket" && SIDE[face]) {
                L = 2.4 + FL[face] + (Math.floor(wy) % 2 === 0 ? 0.8 : -0.4) + (y === 0 ? 0.8 : 0);
            } else if (look === "band" && SIDE[face]) {
                L = 2.4 + FL[face] + (y === 0 ? 1 : y === h - 1 ? -0.8 : 0);
                // iron studs every 3 px round the band
                const t = face === "north" || face === "south" ? wx : wz;
                if (y === Math.floor(h / 2) && Math.abs(((t + 64) % 3) - 1.5) < 0.6) {
                    put(img, x0 + x, y0 + y, IRON[5]);
                    continue;
                }
            } else if (look === "ridge") {
                if (face === "up" && Math.abs(wz) < 1.6) {
                    put(img, x0 + x, y0 + y, pick(RED, 4 + (R() - 0.5), x, y));
                    continue;
                }
                if (SIDE[face] && y === 0) L += 0.5;
            }
            let c = pick(ramp, L, x, y);
            if (rim && SIDE[face] && (x === 0 || x === w - 1) && 3 < h) c = mix(c, RED[3], 0.28); // red rim light on black
            if (ramp === RED && R() < 0.018) c = BLACK[2]; // worn lacquer
            put(img, x0 + x, y0 + y, c);
        }
    }
}
function iron(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            let L = lvl(part.look === "stud" ? 4.2 : 2.6, face, x, y, w, h, R, 0.5);
            if (part.look === "foot" && SIDE[face]) {
                const t = face === "north" || face === "south" ? wx : wz;
                if (y === 1 && Math.abs(((t + 64) % 4) - 2) < 0.6) L = 5.5; // rivet heads
                if (y === 2 && Math.abs(((t + 64) % 4) - 2) < 0.6) L = 1;
            }
            let c = pick(IRON, L, x, y);
            if (part.look !== "stud" && R() < 0.07) c = mix(c, [96, 46, 24], 0.5); // rust
            put(img, x0 + x, y0 + y, c);
        }
    }
}

// ------------------------------------------------------------------ roof tiles
function tile(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy, wz] = worldOf(part, face, x, y, w, h);
            let c;
            if (face === "up") {
                // round tiles in columns running down the slope; a darker lap line every 8 px
                const along = Math.abs(wx) > Math.abs(wz) * 1.5 ? wz : wx; // the hip corners turn the columns
                const ph = ((along + 64) % 6) / 6;
                let L = 2.6 + (ph < 0.25 ? -1.4 : ph < 0.6 ? 0.9 : 0) + (R() - 0.5) * 0.4;
                const lap = Math.abs(wx) > Math.abs(wz) * 1.5 ? wx : wz;
                if ((lap + 64) % 8 < 1.1) L -= 0.8;
                if (x === 0 || y === 0 || x === w - 1 || y === h - 1) L += 0.9;
                c = pick(TILE, L, x, y);
            } else if (face === "down") {
                // rafters under the eaves, red-tipped at the edge
                const along = face === "down" ? wx : wz;
                const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
                c = (along + 64) % 4 < 2 ? BLACK[3] : BLACK[1];
                if (edge === 0 && (along + 64) % 4 < 2) c = RED[3];
            } else {
                // tile ends: round caps along the top, the eave board (red on the lowest tier) below
                const t = face === "north" || face === "south" ? wx : wz;
                const ph = ((t + 64) % 6) / 6;
                const v = (y + 0.5) / h;
                let L = 3 + FL[face] + (ph < 0.2 ? -1.6 : ph < 0.55 ? 1 : 0) - v * 1.2;
                c = pick(TILE, L, x, y);
                if (part.look === "eave" && 0.55 < v) c = pick(RED, 3.4 + FL[face] - (v > 0.85 ? 1.2 : 0), x, y);
                if (part.look === "corner") c = pick(TILE, 3.4 + FL[face] - v, x, y);
            }
            put(img, x0 + x, y0 + y, c);
        }
    }
}

// ------------------------------------------------------------------ horns: black-red root to ivory point, ridged
function horn(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    const [t0, t1] = part.t ?? [0, 1];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [, wy] = worldOf(part, face, x, y, w, h);
            const f = SIDE[face] ? t1 - ((y + 0.5) / h) * (t1 - t0) : face === "up" ? t1 : t0;
            let c;
            const ridge = Math.floor(wy) % 3 === 0 ? -0.8 : 0;
            if (f < 0.5) c = mix(pick(BLACK, 2.6 + FL[face] + ridge + (x === 0 ? 1 : 0), x, y), RED[2], f * 0.9);
            else c = pick(BONE, 1.5 + (f - 0.5) * 8 + FL[face] + ridge + (x === 0 ? 0.8 : 0) + (R() - 0.5) * 0.4, x, y);
            put(img, x0 + x, y0 + y, c);
        }
    }
}

// ------------------------------------------------------------------ oni-gawara: a demon face tile at each ridge end
const ONI = ["hh....hh", "hH....Hh", ".kkkkkk.", "kEk..kEk", "kkkkkkkk", "kTkTTkTk", "kkkkkkkk", ".kkkkkk."];
function oni(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    const out = worldOf(part, face, 0, 0, w, h)[0];
    const showsFace = face === "north" || face === "south" || (face === "west" && out > 0) || (face === "east" && out < 0);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = pick(BLACK, lvl(2.8, face, x, y, w, h, R, 0.5), x, y);
            if (showsFace && SIDE[face]) {
                const ch = ONI[Math.min(7, Math.floor((y / h) * 8))][Math.min(7, Math.floor((x / w) * 8))];
                if (ch === "E") {
                    lava(img, x0 + x, y0 + y, 3.5 + pulse(0) * 1.5, 1);
                    continue;
                }
                if (ch === "T") c = BONE[5];
                else if (ch === "H" || ch === "h") c = ch === "H" ? BONE[4] : BONE[2];
                else if (ch === "k") c = pick(RED, 2.6 + FL[face] + (y === 0 ? 1 : 0), x, y);
            }
            put(img, x0 + x, y0 + y, c);
        }
    }
}

// ------------------------------------------------------------------ the crest: gable shield, skull, eye
function gable(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx] = worldOf(part, face, x, y, w, h);
            // black lacquer planks, the edges picked out in red with iron studs at the corners
            let c = pick(BLACK, lvl(3, face, x, y, w, h, R, 0.4) + (Math.abs(((wx + 64) % 4) - 0) < 0.6 ? -0.8 : 0), x, y);
            if (SIDE[face] && (x === 0 || x === w - 1 || y === 0)) c = pick(RED, 4 + FL[face], x, y);
            if (face === "up") c = pick(RED, 3.6, x, y);
            if (face === "north" && y === 1 && (x === 1 || x === w - 2)) c = IRON[5];
            put(img, x0 + x, y0 + y, c);
        }
    }
}
function bone(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    const look = part.look;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [wx, wy] = worldOf(part, face, x, y, w, h);
            let L = lvl(3.1, face, x, y, w, h, R, 0.45) + (SIDE[face] && face !== "north" ? -0.5 : 0);
            if (look === "brow") L -= 0.7;
            // the bone darkens round the great eye socket and under the cheekbones
            if (look === "cheek" && face === "north") L += 0.5 - (Math.abs(wx) < 6.6 ? 1.2 : 0);
            if (look === "cheek_lo") L -= Math.abs(wx) < 6.6 ? 1.6 : 0.7; // in the shadow of the cheekbones
            if (look === "cranium" && face === "north") L += Math.abs(wx) < 5.5 && wy < 93 ? -1.2 : 0.2;
            let c = pick(BONE, L, x, y);
            if (face === "north" && look === "muzzle") {
                // nose slots near the top, the lip line, then a row of teeth
                const v = (y + 0.5) / h;
                if (v < 0.35 && Math.abs(Math.abs(wx) - 1.5) < 0.9) c = BLACK[1];
                else if (0.35 <= v && v < 0.5) c = BLACK[1];
                else if (0.5 <= v) c = Math.floor(wx + 64) % 2 === 0 ? BONE[6] : v > 0.8 ? BONE[2] : BONE[3];
            }
            // hairline cracks
            if (face === "north" && Math.abs(vnoise(wx * 0.45 + 7, wy * 0.45) - 0.5) < 0.018) c = BONE[2];
            put(img, x0 + x, y0 + y, c);
        }
    }
}
function socket(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            if (face === "north" && rim) lava(img, x0 + x, y0 + y, 2.4 + pulse(x * 0.3) * 1.2, 0.9);
            else put(img, x0 + x, y0 + y, BLACK[0]);
        }
    }
}
function eye(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (face !== "north") {
                lava(img, x0 + x, y0 + y, 2 + pulse(0) * 0.8, 0.9);
                continue;
            }
            const r = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2; // 0 centre .. 1.4 corner
            const heat = 6.2 - r * 4.2 + pulse(r) * 0.9;
            lava(img, x0 + x, y0 + y, heat, 1);
        }
    }
}
function pupil(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, face === "north" && 0 < y && y < h - 1 ? BLACK[0] : RED[1]);
}

// ------------------------------------------------------------------ chains and lanterns
function chain(img, x0, y0, w, h, face, part) {
    const R = seeded(part, face);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const hole = SIDE[face] && 2 < w && x === Math.floor(w / 2) && 0 < y && y < h - 1;
            put(img, x0 + x, y0 + y, hole ? BLACK[0] : pick(IRON, lvl(3, face, x, y, w, h, R, 0.5) + (x === 0 ? 1 : 0), x, y));
        }
    }
}
function lantern(img, x0, y0, w, h, face, part) {
    const R = rng(hash(`${part.name}:${face}:${F()}`)); // the fire flickers frame to frame
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const bar = !SIDE[face] || x === 0 || x === w - 1 || x === Math.floor(w / 2) || y === 0 || y === h - 1;
            if (bar) put(img, x0 + x, y0 + y, pick(IRON, 2.4 + FL[face] + (y === 0 ? 1 : 0), x, y));
            else lava(img, x0 + x, y0 + y, 2.6 + (1 - y / h) * 2.4 + R() * 1.4, 1);
        }
    }
}

export const PAINTERS = {
    basalt,
    lip: function (img, x0, y0, w, h, face, part) {
        lip(img, x0, y0, w, h, face, part, false);
    },
    gum: function (img, x0, y0, w, h, face, part) {
        lip(img, x0, y0, w, h, face, part, true);
    },
    tooth,
    red: function (img, x0, y0, w, h, face, part) {
        lacquer(img, x0, y0, w, h, face, part, RED, false);
    },
    black: function (img, x0, y0, w, h, face, part) {
        lacquer(img, x0, y0, w, h, face, part, BLACK, true);
    },
    iron,
    tile,
    horn,
    oni,
    gable,
    bone,
    socket,
    eye,
    pupil,
    chain,
    lantern,
};
export { NF as FRAMES };
