// tools/boss_gates/shadow_golem_lib.mjs - shared pieces of the Gate of the Shadow Golem generator
// (draw_shadow_golem.mjs): palette, rune glyphs, noise, and the face-request collector (hidden faces are left out
// of the geometry, per-face texel density). The atlas packer, geometry builder, JSON formatter and writer are the
// Hollow Wraith's generic ones (tools/bosses_new/wraith_lib.mjs), imported read-only.
//
// EMISSIVE: the gate renders with the vanilla material entity_emissive_alpha (the enderman's): a texel with alpha 0
// AND black RGB is cut away, alpha 255 is lit normally, and a coloured texel with a LOW alpha glows (GLOW = 3).
export { GLOW, HALF, rng, hash, blankImg, put, mix, clamp, ramp, worldOf, line, pack, buildGeometry, fmt, write, ROOT } from "../bosses_new/wraith_lib.mjs";
import { hash } from "../bosses_new/wraith_lib.mjs";

// ------------------------------------------------------------------ palette (RGB)
// weathered golem stone: brown-grey (a nod to the Shadow Golem's own brown stone), cool in the shadows, warm in
// the lights; pale tooth stone; moss; rusted iron; black-teal void; the teal rune glow
export const S = [[22, 21, 26], [38, 36, 41], [56, 53, 56], [77, 72, 71], [99, 93, 88], [123, 116, 106], [150, 142, 127], [178, 170, 152]];
export const D = [[6, 8, 11], [12, 15, 19], [20, 24, 28], [30, 34, 38]];
export const T = [[60, 58, 58], [88, 85, 82], [118, 114, 107], [150, 145, 135], [182, 177, 164], [212, 208, 195]];
export const M = [[26, 36, 28], [38, 52, 34], [52, 68, 40], [70, 88, 48], [92, 108, 58], [120, 132, 74]];
export const I = [[20, 19, 22], [36, 34, 38], [56, 52, 56], [82, 76, 78], [118, 112, 112], [160, 156, 156]];
export const RUST = [[70, 38, 24], [104, 56, 30], [142, 80, 40], [176, 108, 56]];
export const P = [[3, 6, 8], [6, 14, 17], [9, 24, 28], [14, 38, 42], [22, 60, 62], [36, 92, 90], [60, 140, 130], [110, 206, 186], [196, 255, 238]];
export const G = [[14, 70, 64], [22, 120, 108], [44, 186, 160], [96, 236, 200], [190, 255, 236], [240, 255, 250]];
export const X = [[8, 12, 16], [16, 26, 32], [26, 44, 52], [42, 72, 80], [70, 116, 120]];
export const SOIL = [[26, 22, 20], [40, 34, 30], [56, 48, 42], [74, 64, 54]];

// ------------------------------------------------------------------ rune glyphs (5 x 7)
const GLYPH_SRC = [
    ["#...#", ".#.#.", "..#..", "..#..", "..#..", ".#.#.", "#...#"],
    ["..#..", ".###.", "#.#.#", "..#..", "..#..", "..#..", ".###."],
    ["..#..", ".#.#.", "#...#", "#.#.#", "#...#", ".#.#.", "..#.."],
    ["####.", "#....", "#....", "####.", "...#.", "...#.", ".###."],
    ["#.#.#", "#.#.#", "#####", "..#..", "..#..", "..#..", "..#.."],
    ["#####", ".....", ".###.", ".....", "#####", "..#..", "..#.."],
    ["#....", "##...", "#.#..", "#..#.", "#...#", "#....", "#####"],
    [".###.", "#...#", "#...#", "#.#.#", "#...#", "#...#", ".###."],
];
/** GLYPHS[n](x, y) -> true where rune n has a stroke (x 0..4, y 0..6). */
export const GLYPHS = GLYPH_SRC.map(function (rows) {
    return function (x, y) {
        return 0 <= x && x < 5 && 0 <= y && y < 7 && rows[y][x] === "#";
    };
});

// ------------------------------------------------------------------ noise
/** A hash of integer lattice coords to [0, 1). */
export function h3(x, y, z, seed = 0) {
    return hash(`${x | 0},${y | 0},${z | 0},${seed}`) / 4294967296;
}
const smooth = function (t) {
    return t * t * (3 - 2 * t);
};
/** 3D value noise in [0, 1). */
export function vnoise(x, y, z, seed = 0) {
    const [x0, y0, z0] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [fx, fy, fz] = [smooth(x - x0), smooth(y - y0), smooth(z - z0)];
    let v = 0;
    for (let k = 0; k < 8; k++) {
        const dx = k & 1;
        const dy = (k >> 1) & 1;
        const dz = (k >> 2) & 1;
        const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
        v += w * h3(x0 + dx, y0 + dy, z0 + dz, seed);
    }
    return v;
}
/** Two-octave fractal noise in [0, 1). */
export function fbm(x, y, z, seed = 0) {
    return (vnoise(x, y, z, seed) * 2 + vnoise(x * 2.1, y * 2.1, z * 2.1, seed + 7)) / 3;
}
/** Ridge lines (cracks) of a noise field: 1 on the ridge, falling to 0 at `width` from it. */
export function ridge(x, y, z, seed, width) {
    const n = fbm(x, y, z, seed);
    return Math.max(0, 1 - Math.abs(n - 0.5) / width);
}

// ------------------------------------------------------------------ face requests
// A part is a solid cube { bone, name, o, s, mat, look?, share?, rot?, piv?, hidden?: [faces], fd?: {face: dens} }
// or a one-sided plane { bone, name, plane: "x" | "z" | "y", c, w, h, sprite, tw?, th?, rot?, piv?, share? }
// ("x" lies in the XY plane, "z" in the ZY plane, "y" in the XZ plane). Hidden faces get no UV, so the game does not
// draw them and they take no atlas space.
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
function texels(v) {
    return Math.max(1, Math.ceil(v - 1e-6));
}
/**
 * painters[mat](face, part, i, j, fw, fh) -> [rgb, alpha] per texel; sprites[name](img, x, y, tw, th, part) paints a
 * whole plane. Identical paints (same mat / look / share / face / size) share one atlas rect.
 */
export function collectRequests(parts, painters, sprites, requests = new Map()) {
    const faces = [];
    for (const part of parts) {
        const out = {};
        const share = part.share ?? part.name;
        if (part.plane) {
            const tw = part.tw ?? texels(part.w);
            const th = part.th ?? texels(part.h);
            const key = `sprite:${part.sprite}:${share}:${tw}x${th}`;
            if (!requests.has(key)) {
                const paint = sprites[part.sprite];
                if (!paint) throw new Error(`no sprite painter ${part.sprite}`);
                requests.set(key, { w: tw, h: th, paint: function (img, x, y) { paint(img, x, y, tw, th, part); } });
            }
            out[{ x: "north", z: "east", y: "up" }[part.plane]] = key;
        } else {
            for (const face of Object.keys(FACE_DIMS)) {
                if (part.hidden?.includes(face)) continue;
                const dens = part.fd?.[face] ?? part.dens ?? 1;
                const [fw, fh] = FACE_DIMS[face].map(function (axis) {
                    return texels(part.s[axis] * dens);
                });
                const key = `${part.mat}:${part.look ?? ""}:${share}:${face}:${fw}x${fh}`;
                if (!requests.has(key)) {
                    const paint = painters[part.mat];
                    if (!paint) throw new Error(`no painter ${part.mat}`);
                    requests.set(key, {
                        w: fw,
                        h: fh,
                        paint: function (img, x, y) {
                            for (let j = 0; j < fh; j++) {
                                for (let i = 0; i < fw; i++) {
                                    const [rgb, a = 255] = paint(face, part, i, j, fw, fh);
                                    img.px.set([rgb[0], rgb[1], rgb[2], a], ((y + j) * img.w + x + i) * 4);
                                }
                            }
                        },
                    });
                }
                out[face] = key;
            }
        }
        faces.push({ part, faces: out });
    }
    return { requests, faces };
}
