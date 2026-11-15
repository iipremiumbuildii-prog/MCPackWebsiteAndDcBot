// tools/boss_gates/wraith_gate_paint.mjs - face painters of the Gate of the Hollow Wraith atlas. Every pattern is
// laid out in MODEL space (worldOf), so masonry courses, arch joints and tracery run on across neighbouring cubes.
// Light comes from above and the front-left; shadows lean violet, lights lean ivory; the faces round the maw
// catch the portal's light (spill: tinted and partly emissive); glowing texels use the emissive alpha code.
import { BONE, DARK, CYAN, VIO, MASK, IRON, BLACK, GLOW, HALF, put, mix, clamp, band, h01, worldOf, NORMAL } from "./wraith_gate_lib.mjs";
import { inOpening, archR, SPRING, ARC_C, R_IN, R_OUT } from "./wraith_gate_parts.mjs";

const FACE_L = { north: 0.35, south: 0.1, east: -0.25, west: -0.25, up: 0.9, down: -1.2 };
const SIDE = { north: true, south: true, east: true, west: true };

/** Calls fn(world, x, y) for each texel; fn returns [rgb, alpha] or rgb; portal spill is applied after. */
function each(img, x0, y0, w, h, face, part, fn) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const wp = worldOf(part, face, x, y, w, h);
            let out = fn(wp, x, y);
            if (!Array.isArray(out[0])) out = [out, 255];
            if (part.spill && out[1] > 60) out = spill(face, wp, out[0], out[1], part.spill === "soft");
            put(img, x0 + x, y0 + y, out[0], out[1]);
        }
    }
}

// ------------------------------------------------------------------ portal light on the maw
function openDist(x, y) {
    if (inOpening(x, y)) return 0;
    let best = 9;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (inOpening(x + dx, y + dy)) best = Math.min(best, Math.hypot(dx, dy));
    return best;
}
function spill(face, [wx, wy, wz], rgb, a, soft = false) {
    const n = NORMAL[face];
    const d = [clamp(wx, -11, 11) - wx, clamp(wy, 16, 64) - wy, -wz];
    const len = Math.hypot(...d) || 1;
    const facing = (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / len;
    const od = openDist(wx, wy);
    let k = 0;
    if (face === "north" || face === "south") k = soft ? 0 : clamp(1 - od / 3.2, 0, 1) * 0.6;
    else k = clamp(facing, 0, 1) * clamp(1.15 - len / 16, 0, 1) * clamp(1 - od / 6, 0.3, 1);
    if (soft) k *= 0.45;
    if (k <= 0.02) return [rgb, a];
    const cy = clamp(1 - Math.abs(wy - 40) / 24, 0, 1) * 0.65 * h01(Math.floor(wx / 3), Math.floor(wy / 3), 5);
    const col = mix(VIO[3], CYAN[3], cy);
    return [mix(rgb, col, k * 0.72), Math.round(clamp(255 - k * 210, 50, 255))];
}

// ------------------------------------------------------------------ bone stone
/** Ashlar masonry at a texel: { lvl } adjustments for joints, bevels and per-block variation. */
function ashlar(hc, vy, courseH, blockL, seed) {
    const cy = Math.floor(vy / courseH);
    const fy = vy - cy * courseH;
    const off = cy % 2 ? blockL / 2 : 0;
    const bx = Math.floor((hc + off) / blockL);
    const fx = hc + off - bx * blockL;
    let lvl = (h01(bx, cy, seed) - 0.5) * 0.7;
    const joint = fy < 1 || (blockL < 99 && fx < 1);
    if (joint) return { lvl: -1.55, joint, bx, cy, fx, fy };
    if (courseH - 1 < fy) lvl += 0.65; // lit top row of the block
    else if (fy < 2) lvl -= 0.35; // shade above the joint below
    if (blockL < 99 && fx < 2) lvl += 0.25; // lit left edge
    if (blockL < 99 && blockL - 1 < fx) lvl -= 0.3;
    // a hairline crack in some blocks
    if (h01(bx, cy, seed + 9) < 0.14) {
        const t = h01(bx, cy, seed + 3) * 0.8 + 0.4;
        if (Math.abs(fx - 1.5 - (courseH - fy) * t) < 0.5) lvl -= 1.6;
    }
    return { lvl, joint, bx, cy, fx, fy };
}
function bonePlain(face, x, y, w, h, base = 4.85) {
    let L = base + FACE_L[face];
    if (SIDE[face] && y === 0) L += 0.55;
    if (SIDE[face] && y === h - 1 && 2 < h) L -= 0.45;
    if (face === "up" && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) L += 0.3;
    return L;
}
function stoneLevel(face, part, [wx, wy, wz], x, y, w, h) {
    const look = part.look;
    let L = bonePlain(face, x, y, w, h) + (h01(wx * 7, wy * 5, wz * 3) - 0.5) * 0.35;
    L -= clamp((12 - wy) / 12, 0, 1) * 0.5; // ground occlusion
    const hc = face === "east" || face === "west" ? wz : wx;
    if (face === "up" || face === "down") {
        const cell = look === "flag" ? 9 : 6;
        const a = ashlar(wx + 40, wz + 40, cell, cell, 11);
        return L + a.lvl * 0.8;
    }
    if (look === "vous" && face === "north" && Math.abs(wx) < 10.5 && 69 < wy) L -= 1.5 - Math.abs(wx) * 0.06; // the mask's shadow
    if (look === "vous" && (face === "north" || face === "south")) {
        const cx = wx < 0 ? ARC_C : -ARC_C;
        const r = Math.hypot(wx - cx, wy - SPRING);
        const phi = Math.atan2(wy - SPRING, wx - cx);
        const step = (10 * Math.PI) / 180;
        const k = Math.round(phi / step);
        const dj = Math.abs(phi - k * step) * r;
        if (dj < 0.55) return L - 1.55;
        if (Math.abs(r - (R_IN + 1.5)) < 0.5 || Math.abs(r - (R_OUT - 1.5)) < 0.5) return L - 1.2; // roll mouldings
        if (Math.abs(r - (R_IN + 2.5)) < 0.5 || Math.abs(r - (R_OUT - 0.5)) < 0.5) return L + 0.5;
        return L + (h01(k, 3) - 0.5) * 0.7 + (dj < 1.6 ? 0.3 : 0);
    }
    if (look === "shaft") {
        const a = ashlar(hc, wy, 6.5, 999, 21);
        const flute = Math.floor(hc + 64) % 2 ? -0.18 : 0.12;
        return L + a.lvl + flute;
    }
    const courseH = look === "tymp" ? 4 : look === "flag" || look === "step" || look === "sill" ? 3 : 5;
    const blockL = look === "tymp" ? 7 : look === "flag" ? 11 : 9;
    return L + ashlar(hc + 64, wy + (look === "tymp" ? 0 : 1), courseH, blockL, look === "rubble" ? 31 : 17).lvl;
}
// gothic tracery painted on the wall: quatrefoils either side of the mask (front), a rose window (back)
function tracery(face, wx, wy) {
    if (face === "north") {
        // a shadowed pointed niche behind the mask, so the pale face stands off the pale wall
        const half = wy < 92 ? 10.5 : 10.5 * (1 - (wy - 92) / 9);
        const d = half - Math.abs(wx);
        if (70 < wy && 0 <= d) {
            if (d < 1) return [VIO[2], HALF];
            if (d < 2) return DARK[3];
            return (Math.floor(wx) + Math.floor(wy)) % 5 === 0 ? DARK[2] : DARK[1];
        }
        if (70 < wy && -1 <= d) return DARK[4];
    } else if (face === "south") {
        const dx = wx;
        const dy = wy - 80;
        const r = Math.hypot(dx, dy);
        const a = (Math.atan2(dy, dx) * 180) / Math.PI + 360;
        if (r < 10.5) {
            if (9.2 < r) return [DARK[3], 255];
            if (r < 1.6) return [CYAN[3], GLOW];
            if (r < 2.4 || a % 45 < 7) return [DARK[1], 255];
            return [r < 6 ? CYAN[2] : VIO[2], r < 6 ? HALF : 110];
        }
        if (r < 11.5) return [DARK[5], 255];
    }
    return null;
}
function lancetWindow(wx, wy, cx, bottom, top, half) {
    // a pointed lancet, glowing violet at the rim and cyan at the heart; returns a colour or null
    const dx = Math.abs(wx - cx);
    const shoulder = top - half * 1.6;
    const lim = wy < shoulder ? half : half * (1 - (wy - shoulder) / (top - shoulder));
    if (wy < bottom || top < wy || lim < dx - 0.5) return null;
    if (lim - 1 < dx - 0.5 || wy < bottom + 1) return [DARK[1], 255];
    const t = clamp((wy - bottom) / (top - bottom), 0, 1);
    return [t < 0.25 ? VIO[2] : t < 0.7 ? CYAN[2 + (dx < 0.6 ? 1 : 0)] : VIO[3], GLOW];
}
function paintBone(img, x0, y0, w, h, face, part) {
    if (part.look === "fang") return paintFang(img, x0, y0, w, h, face, part);
    each(img, x0, y0, w, h, face, part, function (wp, x, y) {
        const [wx, wy, wz] = wp;
        const look = part.look;
        if (look === "tymp") {
            const t = tracery(face, wx, wy);
            if (t) return t;
        }
        if (look === "lancet" && SIDE[face]) {
            const cx = face === "north" || face === "south" ? Math.sign(wx) * 43 : 0;
            const c = lancetWindow(face === "north" || face === "south" ? wx : wz, wy, cx, 44, 59, face === "north" || face === "south" ? 2.5 : 2);
            if (c) return c;
        }
        if (look === "arcade" && SIDE[face]) {
            const hc = (face === "north" || face === "south" ? wx : wz) + 64;
            const f = hc - Math.floor(hc / 4) * 4;
            if (1 <= f && f < 3 && 66 <= wy && wy < 70.5 - (f < 2 ? 0 : 0.5)) return wy < 67 ? [VIO[1], HALF] : [DARK[0], 255];
        }
        if ((look === "step" || look === "sill") && SIDE[face]) {
            const mid = look === "step" ? 4.5 : 7.5;
            if (Math.abs(wy - mid) < 0.5) {
                const hc = (face === "north" || face === "south" ? wx : wz) + 64;
                const g = Math.floor(hc) % 4;
                if (g === 3) return DARK[2];
                return look === "sill" ? [g === 1 ? CYAN[3] : CYAN[2], GLOW] : [g === 1 ? VIO[3] : VIO[2], g === 1 ? GLOW : HALF];
            }
        }
        let L = stoneLevel(face, part, wp, x, y, w, h);
        if (look === "knob") L = bonePlain(face, x, y, w, h, 4.9);
        if (look === "rubble") L -= 0.5;
        return band(BONE, L, x, y);
    });
}

// ------------------------------------------------------------------ fangs: dark root -> ivory tip
function paintFang(img, x0, y0, w, h, face, part) {
    const { axis, root, tip } = part.fang;
    each(img, x0, y0, w, h, face, part, function (wp, x, y) {
        const t = clamp((wp[axis] - root) / (tip - root), 0, 1);
        let L = 3.6 + t * 3.3 + FACE_L[face] * 0.6 + (h01(wp[0] * 5, wp[1] * 5, wp[2] * 5) - 0.5) * 0.3;
        const along = Math.abs(wp[axis] - root);
        if (Math.floor(along) % 3 === 2 && t < 0.7) L -= 0.35; // growth rings
        const edge = axis === 1 ? (face === "up" || face === "down" ? false : x === 0 || x === w - 1) : y === 0 || y === h - 1;
        if (edge && 2 < (axis === 1 ? w : h)) L -= 0.45;
        if (0.88 < t) L = 7;
        return band(BONE, L, x, y);
    });
}

// ------------------------------------------------------------------ violet-black tracery stone
function paintDark(img, x0, y0, w, h, face, part) {
    const look = part.look;
    each(img, x0, y0, w, h, face, part, function ([wx, wy, wz], x, y) {
        const hc = (face === "east" || face === "west" ? wz : wx) + 64;
        let L = 2.1 + FACE_L[face] * 0.8 + (h01(wx * 7, wy * 7, wz * 7) - 0.5) * 0.5;
        if (face === "up") L = 3.3 + (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 0.8 : 0);
        if (SIDE[face]) {
            if (y === 0) L += 1.7; // lilac rim light
            if (y === h - 1 && 2 < h) L -= 0.6;
        }
        if (look === "cap" && SIDE[face]) {
            const f = Math.floor(hc) % 3;
            const r = 46 - wy; // rows from the top of the capital
            if (r < 1) L = f === 1 ? 5.4 : 4.2; // leaf tips
            else if (r < 2.2) L = f === 1 ? 3.6 : 1.2;
            else if (r < 3) L = f === 0 ? 2.6 : 1.5;
            else L = 3.4; // astragal ring
        }
        if (look === "slate" && SIDE[face]) {
            const row = Math.floor((wy + 64) / 2);
            const f = Math.floor(hc + (row % 2 ? 1.5 : 0)) % 3;
            const fy = wy + 64 - row * 2;
            L = fy < 1 ? 1.0 : 2.6 + (f === 0 ? -0.6 : 0.2) + (h01(row, Math.floor(hc / 3)) - 0.5) * 0.6;
            if (y === 0) L += 1.6;
        }
        if ((look === "plain" || look === "coping") && SIDE[face] && 0 < y) {
            const a = ashlar(hc, wy + 64, 6, 10, 41);
            if (a.joint) L -= 0.9;
            else if (look === "plain" && h01(a.bx, a.cy, 44) < 0.04 && Math.abs(a.fx - a.fy - 1) < 0.5) return [VIO[2], HALF]; // glowing vein
        }
        if (look === "crocket") L += face === "down" ? -0.6 : 1.1;
        return band(DARK, L, x, y);
    });
}

// ------------------------------------------------------------------ bramble gum of the maw
function paintGum(img, x0, y0, w, h, face, part) {
    each(img, x0, y0, w, h, face, part, function ([wx, wy, wz], x, y) {
        const u = face === "east" || face === "west" ? wz : wx;
        const v = face === "up" || face === "down" ? wz : wy;
        const s1 = Math.sin((u + v) * 1.25 + Math.sin(v * 0.7) * 1.4);
        const s2 = Math.sin((u - v) * 1.1 + 1.3);
        let L = 1.4 + FACE_L[face] * 0.5 + (s1 > 0.55 ? 1.6 : s1 > 0 ? 0.7 : 0) + (s2 > 0.8 ? 0.8 : 0);
        if (s1 < -0.6) L = 0.3;
        if (h01(Math.floor(wx), Math.floor(wy), Math.floor(wz)) < 0.05) L = 5.2; // thorn nubs
        return band(DARK, L, x, y);
    });
}

// ------------------------------------------------------------------ the porcelain mask
const CRACK = [[-0.5, 96], [-1.8, 92], [-3.2, 89.2], [-4.1, 87], [-4.6, 84], [-5.6, 81], [-6.8, 78.6]];
const CRACK2 = [[-1.8, 92], [0.4, 90.6], [1.6, 90.9]];
function nearPolyline(pts, x, y) {
    let best = 9;
    for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
        best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
    }
    return best;
}
function paintMask(img, x0, y0, w, h, face, part) {
    each(img, x0, y0, w, h, face, part, function ([wx, wy], x, y) {
        const front = face === "north";
        let L = 3.2 + FACE_L[face] * 0.8;
        if (front) {
            L = 4.5 - Math.abs(wx) * 0.13 - Math.abs(wy - 86) * 0.05;
            if (part.look === "brow") L = 4.9;
            if (part.look === "nose") L = 4.6 + (wx < 0 ? 0.4 : -0.3);
            // eye sockets (the glowing eyes sit just in front)
            const ex = Math.abs(wx) - 3.75;
            if (Math.abs(ex) < 2.3 && 83.8 < wy && wy < 87.2 && Math.abs(ex) < 2.3 - Math.abs(wy - 85.5) * 0.45) return BLACK;
            if (Math.abs(ex) < 2.6 && 83.4 < wy && wy < 87.6) L -= 1.4;
            // cyan tears of light below the eyes
            if (Math.abs(wx - 4.2) < 0.5 && 77.5 < wy && wy < 83.6) return [wy < 80 ? CYAN[1] : CYAN[2], wy < 80 ? HALF : GLOW];
            if (Math.abs(wx + 3.3) < 0.5 && 79 < wy && wy < 83.6) return [CYAN[2], HALF];
            // the chip knocked out of the brow, dark with a violet ember inside
            if (wx < -4.5 && 89.2 < wy && wy < 92.5 && wy - 89.2 < (-4.5 - wx) * 1.1) return (wx + wy) % 3 < 1 ? [VIO[2], HALF] : BLACK;
            const c = Math.min(nearPolyline(CRACK, wx, wy), nearPolyline(CRACK2, wx, wy));
            if (c < 0.5) return MASK[0];
            if (c < 1.1) L -= 0.9;
        }
        if (face === "up") L = 4.8;
        if (SIDE[face] && y === 0) L += 0.5;
        return band(MASK, L, x, y);
    });
}
function paintEye(img, x0, y0, w, h, face) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const centre = Math.abs(x - (w - 1) / 2) < 0.8;
            put(img, x0 + x, y0 + y, face === "north" ? (centre ? CYAN[4] : x === 0 || x === w - 1 ? CYAN[2] : CYAN[3]) : CYAN[1], GLOW);
        }
    }
}

// ------------------------------------------------------------------ cyan crystals
function paintCrystal(img, x0, y0, w, h, face, part) {
    const core = part.look === "core";
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c;
            let a = GLOW;
            if (face === "up") c = CYAN[4];
            else if (face === "down") c = CYAN[1];
            else {
                const t = 1 - y / Math.max(1, h - 1); // 1 at the top
                const mid = Math.abs(x - (w - 1) / 2) < 0.6 || (core && x === 1);
                let L = 1.2 + t * 2.2 + (mid ? 0.9 : 0) + (x === 0 ? -0.7 : 0);
                if (face === "south" || face === "west") L -= 0.4;
                c = band(CYAN, L, x, y);
                if (L < 1.4) a = 110;
            }
            put(img, x0 + x, y0 + y, c, a);
        }
    }
}

// ------------------------------------------------------------------ iron: banner rods, knobs, chain links
function paintIron(img, x0, y0, w, h, face, part) {
    each(img, x0, y0, w, h, face, part, function (wp, x, y) {
        let L = 2.0 + FACE_L[face] + (SIDE[face] && y === 0 ? 1.2 : 0);
        if (part.look === "linkA" && (face === "north" || face === "south")) L = (x + y) % 2 ? 3.1 : 2.2;
        if (part.look === "linkB") L += 0.6;
        if (part.look === "knob") L += 0.8;
        if (part.look === "circlet") {
            if ((face === "north" || face === "south") && Math.abs(x - (w - 1) / 2) < 1) return [CYAN[x % 2 ? 3 : 4], GLOW];
            L = 3.2 + (y === 0 ? 0.8 : 0) + (face === "up" ? 0.6 : 0);
        }
        return band(IRON, L, x, y);
    });
}

export const PAINTERS = { bone: paintBone, dark: paintDark, gum: paintGum, mask: paintMask, eye: paintEye, crystal: paintCrystal, iron: paintIron };
