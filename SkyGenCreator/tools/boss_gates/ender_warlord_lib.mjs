// tools/boss_gates/ender_warlord_lib.mjs - shared pieces of the Gate of the Ender Warlord generator
// (draw_ender_warlord.mjs): palettes sampled from the vanilla End blocks, the portal-light spill, the face
// collector (per-face hide) on top of the Hollow Wraith atlas tools (tools/bosses_new/wraith_lib.mjs).
//
// EMISSIVE (entity_emissive_alpha, the enderman's material): alpha 0 + black RGB = cut away, alpha 255 = lit
// normally, a coloured texel with a LOW alpha glows (GLOW = fully, HALF = partly).
import { GLOW, HALF, clamp, put, worldOf } from "../bosses_new/wraith_lib.mjs";
export { GLOW, HALF, clamp, put, worldOf };
export { rng, hash, blankImg, mix, line, pack, buildGeometry, fmt, write, ROOT } from "../bosses_new/wraith_lib.mjs";

/** The generated files (relative to the SkyGen root). */
export const FILES = {
    geo: "RP/models/entity/boss_gates/ender_warlord.geo.json",
    tex: "RP/textures/boss_gates/ender_warlord.png",
    portal: "RP/textures/boss_gates/ender_warlord_portal.png",
    fx: "RP/textures/boss_gates/ender_warlord_fx.png",
    anim: "RP/animations/boss_gates/ender_warlord.animation.json",
    ctrl: "RP/animation_controllers/boss_gates/ender_warlord.animation_controllers.json",
};

// ------------------------------------------------------------------ palettes (dark -> light)
// end stone (bricks): vanilla end_bricks + two violet-leaning shadows (End light is cold) and a cream highlight
export const ES = [[72, 62, 78], [112, 102, 98], [150, 140, 110], [172, 164, 118], [196, 190, 138], [212, 213, 150], [222, 229, 166], [233, 244, 179], [242, 250, 206]];
// purpur: vanilla purpur_block + two deep shadows + a pale top light
export const PU = [[60, 34, 70], [88, 56, 98], [116, 78, 120], [144, 101, 144], [160, 113, 160], [172, 123, 172], [180, 136, 180], [192, 156, 192], [210, 182, 210], [230, 208, 232]];
// obsidian: vanilla obsidian + a violet rim light
export const OB = [[3, 1, 8], [8, 5, 16], [16, 11, 30], [27, 19, 47], [40, 29, 64], [58, 40, 86], [84, 60, 118], [118, 92, 160]];
// crying obsidian tears / portal-violet light (glow)
export const CRY = [[43, 1, 120], [80, 6, 160], [118, 14, 214], [150, 52, 238], [190, 110, 255], [230, 184, 255]];
// enderman eyes (glow)
export const EM = [[112, 0, 150], [168, 0, 214], [204, 0, 250], [224, 121, 250], [246, 196, 255], [255, 238, 255]];
// eye of ender (glow): teal shell, green iris, lime spark
export const EE = [[10, 30, 34], [16, 44, 49], [30, 72, 53], [49, 99, 100], [78, 131, 134], [101, 155, 125], [113, 172, 73], [151, 209, 107], [196, 238, 128], [236, 255, 206]];
// chorus plant / flower
export const CH = [[46, 14, 48], [64, 26, 64], [86, 46, 86], [99, 69, 97], [124, 91, 124], [143, 113, 143], [171, 138, 171], [214, 187, 214], [238, 214, 238], [251, 243, 254]];
// end rod (glow) and its grey base
export const ROD = [[138, 131, 125], [178, 174, 169], [246, 226, 205], [255, 246, 230], [255, 255, 255]];

/** Pick from a ramp by a level; a narrow band around each half step is checker-dithered (clean pixel bands). */
export function band(list, L, x, y) {
    const l = clamp(L, 0, list.length - 1);
    const lo = Math.floor(l);
    const f = l - lo;
    let i = lo;
    if (0.62 < f) i = lo + 1;
    else if (0.38 < f && (x + y) % 2 === 0) i = lo + 1;
    return list[Math.min(i, list.length - 1)];
}
/** Deterministic hash of integer coordinates -> [0, 1). */
export function h3(a, b = 0, c = 0, s = 0) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647) ^ Math.imul(s | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ geometry facts shared by painters and parts
/** Bedrock face -> outward normal in model space (x mirrored against Blockbench: "east" is the -X side). */
export const NORMAL = { north: [0, 0, -1], south: [0, 0, 1], east: [-1, 0, 0], west: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
/** Portal: the centre of the maw opening (model px) and the ellipse of the obsidian lips around it. */
export const PORTAL = { c: [0, 34, 0], rx: 27, ry: 24, back: 4 };
/** Level offset per face, on top of the game's own directional entity shading (kept gentle). */
export const FACE_L = { north: 0, south: -0.5, east: -0.25, west: -0.25, up: 0.9, down: -1.4 };

/**
 * Violet light the portal throws on a texel at model point p on a face with outward normal n: 0..1. Only the
 * mouth of the gate (inside and round the lips) catches it, fading with distance from the opening.
 */
export function spill(p, n) {
    const [cx, cy] = PORTAL.c;
    if (34.5 < Math.abs(p[0]) || p[1] < 5 || 63 < p[1] || p[2] < -27 || 7 < p[2]) return 0;
    const d = [cx - p[0], cy - p[1], -6 - p[2]];
    const len = Math.hypot(...d) || 1;
    const facing = (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / len;
    if (facing <= 0.05) return 0;
    // elliptical distance from the opening's centre: 1 at the lips, more outside
    const e = Math.hypot(p[0] / PORTAL.rx, (p[1] - cy) / PORTAL.ry);
    const fall = clamp(1.25 - e * 0.55, 0, 1) * clamp(1 - (p[2] + 26) / 60, 0.45, 1);
    return clamp(facing * fall * 1.15, 0, 1);
}

// ------------------------------------------------------------------ face collection
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
function texels(v) {
    return Math.max(1, Math.ceil(v - 1e-6));
}
/**
 * Face requests for a model's parts (identical paints share one rect). A solid part may list `hide` faces that
 * can never be seen (resting on or buried in another cube): those get one shared 1x1 texel of `hideColour` so
 * every cube still has its six faces. `dens` (texels per pixel, default 1) and per-face `fdens` { face: dens }
 * thin out faces that are seldom seen (backs, undersides). Sprite planes carry one face. Returns { requests, faces }.
 */
export function collect(parts, painters, sprites, requests = new Map()) {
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
                const dens = part.fdens?.[face] ?? part.dens ?? 1;
                if (part.hide?.includes(face)) {
                    const key = `hidden:${part.mat}`;
                    if (!requests.has(key)) {
                        const paint = painters[part.mat];
                        requests.set(key, { w: 1, h: 1, paint: function (img, x, y) { paint.flat(img, x, y); } });
                    }
                    out[face] = key;
                    continue;
                }
                const [fw, fh] = FACE_DIMS[face].map(function (axis) {
                    return texels(part.s[axis] * dens);
                });
                const key = `${part.mat}:${part.look ?? ""}:${share}:${face}:${fw}x${fh}`;
                if (!requests.has(key)) {
                    const paint = painters[part.mat];
                    if (!paint) throw new Error(`no painter ${part.mat}`);
                    requests.set(key, { w: fw, h: fh, paint: function (img, x, y) { paint(img, x, y, fw, fh, face, part); } });
                }
                out[face] = key;
            }
        }
        faces.push({ part, faces: out });
    }
    return { requests, faces };
}

/**
 * Runs `fn(X, Y, Z, i, j)` for every texel of a face rect, with the texel's model-space centre (rotation
 * ignored, like wraith_lib.worldOf) - painters shade in model space so patterns run on across cubes.
 */
export function eachTexel(part, face, w, h, fn) {
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const [X, Y, Z] = worldOf(part, face, i, j, w, h);
            fn(X, Y, Z, i, j);
        }
    }
}
/** Writes a texel; `g` in 0..1 is how much it glows (1 = GLOW, 0 = lit normally). */
export function ink(img, x, y, rgb, g = 0) {
    put(img, x, y, rgb, g <= 0 ? 255 : g >= 1 ? GLOW : Math.round(255 - g * (255 - GLOW)));
}
