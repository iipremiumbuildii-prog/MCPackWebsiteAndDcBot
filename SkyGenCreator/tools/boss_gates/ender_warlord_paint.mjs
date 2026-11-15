// tools/boss_gates/ender_warlord_paint.mjs - the face painters (solid cubes) of the Gate of the Ender Warlord
// atlas. Everything is shaded in MODEL space (eachTexel) and mirrored on |x|, so brick courses, purpur tiles and
// the carved chorus panels run on across cubes and the two towers are mirror images. Light comes from the top;
// every face near the maw catches the portal's violet light (lib.spill) and partly glows with it.
// Sprites (alpha-cut planes), the portal void and the particle sheet are in ender_warlord_sprites.mjs.
import { ES, PU, OB, CRY, EM, EE, CH, ROD, NORMAL, FACE_L, band, h3, spill, eachTexel, ink, mix, clamp } from "./ender_warlord_lib.mjs";
import { RELIEF } from "./ender_warlord_parts.mjs";

const mod = function (a, n) {
    return ((a % n) + n) % n;
};
const VERT = function (face) {
    return face !== "up" && face !== "down";
};
/** The two in-plane coordinates of a texel: `a` along the face (|x| or z), `b` up the face (y, or z on top). */
function planeAB(face, AX, Y, Z) {
    if (!VERT(face)) return [AX, Z];
    return [face === "north" || face === "south" ? AX : Z, Y];
}
/** Top rim light and bottom contact shadow on vertical faces (in levels). */
function edgeLight(face, part, Y, rim = 1, ao = 0.45) {
    if (!VERT(face)) return 0;
    const top = part.o[1] + part.s[1];
    let L = 0;
    if (top - Y < 1) L += rim;
    const up = Y - part.o[1];
    if (up < 3) L -= (3 - up) * ao;
    return L;
}
/** Mixes in the portal light: returns [colour, glow]. */
function lit(c, X, Y, Z, face, k = 0.6, gk = 0.55) {
    const s = spill([X, Y, Z], NORMAL[face]);
    if (s < 0.03) return [c, 0];
    return [mix(c, s < 0.5 ? CRY[2] : CRY[3], s * k), s * gk];
}

// ------------------------------------------------------------------ end stone bricks (+ carved chorus panels)
const STEM = new Set();
for (const path of RELIEF.stems) {
    for (let k = 1; k < path.length; k++) {
        const [a, b] = [path[k - 1], path[k]];
        const [u0, u1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
        const [v0, v1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
        for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (const du of [-1, 0]) STEM.add(`${u + du},${v}`);
    }
}
const stemAt = function (u, v) {
    return STEM.has(`${u},${v}`);
};
/** The carved panel on a tower front: returns [colour, glow] or null outside the panel and the window. */
function relief(X, Y) {
    const u = Math.floor(Math.abs(X) - RELIEF.cx);
    const v = Math.floor(Y);
    const { panel, window: win } = RELIEF;
    // End-city window: magenta glass in a dark frame, arched top
    const wu = Math.abs(Math.abs(X) - RELIEF.cx);
    if (win.v0 <= Y && Y < win.v1 + 1 && wu < win.u + 1) {
        const arch = Y > win.v1 - 2 ? win.u - (Y - (win.v1 - 2)) * 0.9 : win.u;
        if (wu > arch + 0.8) return null;
        if (wu > arch - 0.2 || Y < win.v0 + 1) return [OB[4], 0];
        const pane = Math.floor(Y) === Math.floor((win.v0 + win.v1) / 2) || wu < 0.5;
        return pane ? [CRY[1], 0.7] : [Y > win.v1 - 2.5 ? EM[4] : EM[3], 1];
    }
    if (Math.abs(u + 0.5) > panel.u + 0.5 || v < panel.v0 || v > panel.v1) return null;
    // recessed panel frame: shadow on the top / centre-side edge, light on the bottom / outer edge
    if (v === panel.v1) return [ES[2], 0];
    if (v === panel.v0) return [ES[7], 0];
    if (u === -panel.u - 1) return [ES[3], 0];
    if (u === panel.u) return [ES[6], 0];
    if (stemAt(u, v)) {
        const top = !stemAt(u, v + 1);
        const bottom = !stemAt(u, v - 1);
        const knot = RELIEF.stems.some(function (p) { return p.some(function (q) { return q[0] === u && q[1] === v; }); });
        if (knot) return [CH[6], 0.25];
        return [top ? CH[5] : bottom ? CH[2] : CH[4 - ((u + v) & 1)], 0];
    }
    // cast shadow of the raised stems (light from top-left)
    if (stemAt(u - 1, v + 1) || stemAt(u, v + 1)) return [ES[4], 0];
    const n = h3(u + 50, v, 3);
    return [ES[n < 0.1 ? 5 : n > 0.93 ? 7 : 6], 0];
}
// cracks on the back wall that the portal's light leaks through: random walks out from behind the vortex, in
// 2-px cells (the back wall is painted at half density)
const CRACK = new Map();
for (let k = 0; k < 6; k++) {
    let [cx, cy] = [0, 16];
    let dir = (k / 6) * Math.PI * 2 + 0.4;
    for (let s = 0; s < 16; s++) {
        dir += (h3(k, s, 61) - 0.5) * 1.1;
        cx += Math.round(Math.cos(dir) * 1.2);
        cy += Math.round(Math.sin(dir) * 1.2);
        const heat = 1 - s / 16;
        const key = `${cx},${cy}`;
        CRACK.set(key, Math.max(CRACK.get(key) ?? 0, heat));
    }
}
function crackAt(X, Y) {
    const q = CRACK.get(`${Math.floor(X / 2)},${Math.floor(Y / 2)}`);
    if (q !== undefined) return [q > 0.55 ? CRY[4] : q > 0.25 ? CRY[3] : CRY[2], 1];
    let near = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) near = Math.max(near, CRACK.get(`${Math.floor(X / 2) + dx},${Math.floor(Y / 2) + dy}`) ?? 0);
    return near > 0.3 ? [null, near * 0.5] : null;
}
function esb(img, x0, y0, w, h, face, part) {
    const look = part.look;
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        const AX = Math.abs(X);
        if (look === "back" && face === "south") {
            const c = crackAt(X, Y);
            if (c && c[0]) {
                ink(img, x0 + i, y0 + j, c[0], c[1]);
                return;
            }
            if (c) {
                ink(img, x0 + i, y0 + j, mix(ES[3], CRY[2], c[1]), c[1]);
                return;
            }
        }
        if (look === "tower" && face === "north") {
            const r = relief(X, Y);
            if (r) {
                ink(img, x0 + i, y0 + j, r[0], r[1]);
                return;
            }
        }
        const [a, b] = planeAB(face, AX, Y, Z);
        if (look === "rubble") {
            // rough end stone: pale, pitted, darker underneath
            const n = h3(Math.floor(AX + 500), Math.floor(Y), Math.floor(Z), 13);
            let L = 5.4 + FACE_L[face] + (n < 0.14 ? -1.4 : n < 0.3 ? -0.6 : n > 0.9 ? 0.8 : 0) + edgeLight(face, part, Y, 1, 0.3);
            ink(img, x0 + i, y0 + j, band(ES, L, i, j));
            return;
        }
        const row = Math.floor(b / 4);
        const off = (row & 1) * 4;
        const fa = mod(Math.floor(a + off), 8);
        const fb = mod(Math.floor(b), 4);
        const brick = h3(Math.floor((a + off) / 8), row, VERT(face) ? (face === "north" || face === "south" ? 1 : 2) : 3);
        let L = 5.2 + (brick - 0.5) * 1.3 + FACE_L[face];
        if (fb === 3) L += 0.7;
        else if (fb === 1) L -= 0.3;
        if (fa === 7) L -= 0.35;
        const n = h3(Math.floor(AX + 200), Math.floor(Y), Math.floor(Z), 7);
        if (n < 0.07) L -= 1.1;
        else if (0.96 < n) L += 0.8;
        if (fb === 0 || fa === 0) L = 2.5 + FACE_L[face] * 0.5;
        // a few chipped / cracked bricks
        if (brick > 0.9 && fb === 2 && fa > 2 && fa < 6) L -= 1.2;
        L += edgeLight(face, part, Y);
        if (look === "plinth" && face === "up") L += 0.3;
        const [c, g] = lit(band(ES, L, i, j), X, Y, Z, face, 0.5, 0.4);
        ink(img, x0 + i, y0 + j, c, g);
    });
}
esb.flat = function (img, x, y) {
    ink(img, x, y, ES[4]);
};

// ------------------------------------------------------------------ purpur block / purpur pillar
function pur(img, x0, y0, w, h, face, part) {
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        const AX = Math.abs(X);
        const [a, b] = planeAB(face, AX, Y, Z);
        const fa = mod(Math.floor(a), 8);
        const fb = mod(Math.floor(b), 8);
        const tile = h3(Math.floor(a / 8), Math.floor(b / 8), 11);
        let L = 5.0 + (tile - 0.5) * 0.9 + FACE_L[face];
        if (fb === 7 || fa === 0) L += 1.1;
        else if (fb === 0 || fa === 7) L -= 1.3;
        else if (fb === 6 || fa === 1) L += 0.4;
        const n = h3(Math.floor(AX + 300), Math.floor(Y), Math.floor(Z), 9);
        if (n < 0.06) L -= 0.8;
        L += edgeLight(face, part, Y, 1.1, 0.35);
        if (part.look === "coping" && face === "up") L += 0.4;
        const [c, g] = lit(band(PU, L, i, j), X, Y, Z, face, 0.4, 0.3);
        ink(img, x0 + i, y0 + j, c, g);
    });
}
pur.flat = function (img, x, y) {
    ink(img, x, y, PU[4]);
};
function pil(img, x0, y0, w, h, face, part) {
    const cx = part.o[0] + part.s[0] / 2;
    const cz = part.o[2] + part.s[2] / 2;
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        let L;
        if (VERT(face)) {
            const a = face === "north" || face === "south" ? Math.abs(X) : Z;
            const g = mod(Math.floor(a), 4);
            L = 5.2 + [-1.4, 1.0, 0.35, 0][g] + FACE_L[face];
            L += edgeLight(face, part, Y, 1.2, 0.5);
            if (part.o[1] + part.s[1] - Y < 2 && 1 <= part.o[1] + part.s[1] - Y) L -= 0.5; // a groove under the rim
        } else {
            const ring = Math.floor(Math.max(Math.abs(X - cx), Math.abs(Z - cz)));
            L = 5.6 + (ring % 2 ? -0.6 : 0.5) + FACE_L[face];
        }
        ink(img, x0 + i, y0 + j, band(PU, L, i, j));
    });
}
pil.flat = pur.flat;

// ------------------------------------------------------------------ end rod (glowing) and its grey base
function rod(img, x0, y0, w, h, face, part) {
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        if (part.look === "base") {
            ink(img, x0 + i, y0 + j, face === "up" ? ROD[1] : ROD[0]);
            return;
        }
        const top = part.o[1] + part.s[1] - Y;
        ink(img, x0 + i, y0 + j, top < 1 ? ROD[4] : (Math.floor(Y) % 3 === 0 ? ROD[2] : ROD[3]), 1);
    });
}
rod.flat = function (img, x, y) {
    ink(img, x, y, ROD[3], 1);
};

// ------------------------------------------------------------------ obsidian (head, jaw, lips, fangs)
const EYE_RECT = { x0: 8, x1: 28, y0: 67, y1: 72 };
/** End-crystal fang ramp (lilac shadow -> white). */
const XT = [[70, 44, 100], [108, 78, 148], [150, 120, 190], [192, 166, 224], [224, 208, 246], [246, 240, 255]];
/** Crying-obsidian tears running from under the Enderman eyes (columns in |x|, with their lengths). */
const TEARS = [[10, 7], [13, 4], [17, 9], [21, 5], [25, 8]];
function obs(img, x0, y0, w, h, face, part) {
    const look = part.look;
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        const AX = Math.abs(X);
        if (look === "tip") {
            // glowing crying-obsidian fang points: hot at the very tip
            const t = h3(Math.floor(AX * 2), Math.floor(Y * 2), Math.floor(Z), 5);
            ink(img, x0 + i, y0 + j, CRY[t < 0.3 ? 3 : t < 0.8 ? 4 : 5], 1);
            return;
        }
        if (look === "fang" || look === "fang2") {
            // pale end-crystal fangs: lilac-white facets, a shadowed side, violet light from the portal, the
            // middle segment faintly glowing (they read against the black lips like the reference's white teeth)
            const t = h3(Math.floor(AX * 2), Math.floor(Y * 2), Math.floor(Z), 6);
            let L = 3.1 + FACE_L[face] * 1.4 + (t < 0.15 ? -0.6 : t > 0.9 ? 0.6 : 0);
            if (VERT(face) && j === 0) L += 0.8;
            if (face === "north" && i === w - 1 && w > 2) L -= 0.9;
            if (face === "north" && i === 0) L += 0.5;
            if (look === "fang2") L += 0.6;
            let [c, g] = lit(band(XT, L, i, j), X, Y, Z, face, 0.45, 0.4);
            if (look === "fang2") g = Math.max(g, 0.35);
            ink(img, x0 + i, y0 + j, c, g);
            return;
        }
        const cell = h3(Math.floor(AX / 2), Math.floor(Y / 2), Math.floor(Z / 2), 21);
        const fine = h3(Math.floor(AX + 400), Math.floor(Y), Math.floor(Z), 22);
        let L = 2.1 + (cell - 0.5) * 1.8 + FACE_L[face] * 0.7;
        if (0.94 < fine) L += 1.8;
        else if (fine < 0.1) L -= 0.8;
        L += edgeLight(face, part, Y, 1.6, 0.3);
        if (VERT(face) && (i === 0 || i === w - 1) && w > 2) L += 0.6;
        if (look === "lip" || look === "fang") {
            // the voxels' top edges catch the light, their sides a little: one sculpted mass, not loose blocks
            if (VERT(face) && j === 0) L += face === "north" ? 2.4 : 1.4;
            else if (face === "north" && (i === 0 || i === w - 1)) L += 0.5;
            if (face === "up") L += 0.8;
        }
        let c = band(OB, L, i, j);
        let g = 0;
        [c, g] = lit(c, X, Y, Z, face, 0.75, 0.85);
        if ((look === "head" && face === "north") || (look === "brow" && (face === "down" || face === "north"))) {
            // the eyes' magenta light on the face, and the crying tears below them
            const dx = Math.max(EYE_RECT.x0 - AX, 0, AX - EYE_RECT.x1);
            const dy = Math.max(EYE_RECT.y0 - Y, 0, Y - EYE_RECT.y1);
            const d = Math.hypot(dx, dy);
            if (d < 3.5) {
                c = mix(c, EM[1], (1 - d / 3.5) * 0.55);
                g = Math.max(g, (1 - d / 3.5) * 0.5);
            }
            for (const [tx, len] of TEARS) {
                if (Math.floor(AX) !== tx) continue;
                const below = EYE_RECT.y0 - Y;
                if (0 < below && below < len) {
                    c = below > len - 1.5 ? CRY[4] : CRY[below % 3 < 1 ? 3 : 2];
                    g = 1;
                }
            }
        }
        if ((look === "lip" || look === "fang") && g < 0.2 && h3(Math.floor(AX), Math.floor(Y / 3), Math.floor(Z), 31) > 0.9) {
            // a few crying veins on the outer lips too
            c = CRY[1];
            g = 0.8;
        }
        ink(img, x0 + i, y0 + j, c, g);
    });
}
obs.flat = function (img, x, y) {
    ink(img, x, y, OB[2]);
};

// ------------------------------------------------------------------ Enderman eyes (glow)
function emaw(img, x0, y0, w, h, face, part) {
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        const t = (Math.abs(X) - EYE_RECT.x0) / (EYE_RECT.x1 - EYE_RECT.x0); // 0 at the nose, 1 at the temple
        const row = Math.floor(EYE_RECT.y1 - Y); // 0 = top row
        let k;
        if (face !== "north") k = 1;
        else if (row === 2) k = t < 0.12 ? 3 : t < 0.5 ? 5 : t < 0.8 ? 4 : 2;
        else if (row === 1 || row === 3) k = t < 0.1 ? 2 : t < 0.55 ? 4 : t < 0.85 ? 3 : 1;
        else k = t < 0.85 ? 2 : 0;
        ink(img, x0 + i, y0 + j, EM[k], 1);
    });
}
emaw.flat = function (img, x, y) {
    ink(img, x, y, EM[1], 1);
};

// ------------------------------------------------------------------ Eye of Ender (glow)
function eeye(img, x0, y0, w, h, face, part) {
    const c = (w - 1) / 2;
    const r0 = w / 2;
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const r = Math.hypot(i - c, j - c) / r0;
            let k;
            if (face === "north") {
                if (Math.abs(i - c) < 0.6 && Math.abs(j - c) < w * 0.26) k = -1; // the slit pupil
                else if (r < 0.62) k = r < 0.4 ? 8 : 7;
                else if (r < 0.95) k = 5;
                else k = 3;
                if (i === Math.round(c - r0 * 0.45) && j === Math.round(c - r0 * 0.45)) k = 9;
            } else {
                const n = h3(i, j, w, face.length);
                k = r > 1.05 ? 2 : n < 0.3 ? 3 : n < 0.8 ? 4 : 5;
                if (face === "up") k += 1;
                if (face === "down") k -= 1;
            }
            ink(img, x0 + i, y0 + j, k < 0 ? [6, 16, 14] : EE[clamp(k, 0, EE.length - 1)], 1);
        }
    }
}
eeye.flat = function (img, x, y) {
    ink(img, x, y, EE[4], 1);
};

// ------------------------------------------------------------------ chorus flower bulbs (half glow) and stems
function chorus(img, x0, y0, w, h, face, part) {
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            // pale petals, a darker seam down the middle, shadowed bottom / right edge, bright top-left
            let k = 8;
            if (j === h - 1 || i === w - 1) k = 6;
            else if (j === 0 || i === 0) k = 9;
            if (w > 3 && i === Math.floor(w / 2) && 0 < j && j < h - 1) k = 5;
            if (face === "up") k = i === Math.floor(w / 2) || j === Math.floor(h / 2) ? 7 : 9;
            if (face === "down") k = 4;
            ink(img, x0 + i, y0 + j, CH[k], k >= 8 ? 0.55 : 0.2);
        }
    }
}
chorus.flat = function (img, x, y) {
    ink(img, x, y, CH[6]);
};
function stem(img, x0, y0, w, h, face, part) {
    eachTexel(part, face, w, h, function (X, Y, Z, i, j) {
        const node = mod(Math.floor(Y), 5) === 0;
        let k = i === 0 ? 5 : i === w - 1 ? 2 : 4;
        if (node) k += 1;
        if (face === "up") k = 5;
        ink(img, x0 + i, y0 + j, CH[k]);
    });
}
stem.flat = function (img, x, y) {
    ink(img, x, y, CH[3]);
};

export const PAINTERS = { esb, pur, pil, rod, obs, emaw, eeye, chorus, stem };
