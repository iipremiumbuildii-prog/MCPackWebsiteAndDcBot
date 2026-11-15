// tools/boss_gates/shadow_golem_sprites.mjs - the plane painters of the Gate of the Shadow Golem:
// sprites[name](img, x, y, tw, th, part) paints a whole tw x th rect at (x, y). Texels left untouched stay alpha 0
// and black, which entity_emissive_alpha cuts away. The portal layers glow (low alpha); chains and vines are lit.
import { GLOW, HALF, clamp, ramp, put, h3 } from "./shadow_golem_lib.mjs";
import { P, G, I, RUST, M, GLYPHS, fbm } from "./shadow_golem_lib.mjs";

const TAU = Math.PI * 2;
function polar(i, j, tw, th) {
    const dx = i + 0.5 - tw / 2;
    const dy = j + 0.5 - th / 2;
    return { r: Math.hypot(dx, dy), a: Math.atan2(dy, dx), dx, dy };
}

// the void behind everything: smoky black at the rim, deep teal in the middle (an ellipse the lips hide the edge of)
function voidPlane(img, x, y, tw, th) {
    for (let j = 0; j < th; j++) {
        for (let i = 0; i < tw; i++) {
            const ex = (i + 0.5 - tw / 2) / (tw / 2);
            const ey = (j + 0.5 - th / 2) / (th / 2);
            const e = Math.hypot(ex, ey);
            if (1 < e) continue;
            const a = Math.atan2(ey, ex);
            const smoke = fbm(Math.cos(a + e * 3) * 2.2 + 5, Math.sin(a + e * 3) * 2.2 + 5, e * 3, 61);
            const L = 3.6 * (1 - e) + (smoke - 0.5) * 2.4;
            put(img, x + i, y + j, ramp(P, clamp(L, 0, 4.4), i, j), GLOW);
        }
    }
}
// smoke arms spiralling in: `arms` arms, `twist` radians per texel of radius, `sign` sets the chirality
function swirl(arms, twist, sign, thresh, bright) {
    return function (img, x, y, tw, th) {
        const R = tw / 2 - 1;
        for (let j = 0; j < th; j++) {
            for (let i = 0; i < tw; i++) {
                const { r, a } = polar(i, j, tw, th);
                if (R < r || r < 1.5) continue;
                const k = r / R;
                const s = Math.sin(arms * (a + sign * r * twist));
                const n = fbm(i / 5, j / 5, 0, 70 + arms);
                const v = s + (n - 0.5) * 0.9 - thresh - k * k * 0.55;
                if (v < 0) continue;
                const L = bright - k * 2.4 + v * 2.2;
                put(img, x + i, y + j, ramp(P, clamp(L, 2, 7.6), i, j), GLOW);
            }
        }
    };
}
// the bright heart of the portal: a small star that pulses
function core(img, x, y, tw, th) {
    for (let j = 0; j < th; j++) {
        for (let i = 0; i < tw; i++) {
            const { r, dx, dy } = polar(i, j, tw, th);
            const ray = Math.min(Math.abs(Math.abs(dx) - Math.abs(dy)), Math.min(Math.abs(dx), Math.abs(dy)));
            let L = -1;
            if (r < 2) L = 8;
            else if (r < 3.5) L = 7;
            else if (r < 5.2 && (i + j) % 2 === 0) L = 6;
            else if (ray < 0.8 && r < 8.5) L = 7 - r * 0.35;
            if (L < 0) continue;
            put(img, x + i, y + j, ramp(P, L, i, j), GLOW);
        }
    }
}
// eight runes round a dotted circle; the ring turns slowly, so the runes drift round the portal
function runeRing(img, x, y, tw, th) {
    const cx = tw / 2;
    const cy = th / 2;
    const R = tw / 2 - 5;
    for (let j = 0; j < th; j++) {
        for (let i = 0; i < tw; i++) {
            const { r, a } = polar(i, j, tw, th);
            if (Math.abs(r - (tw / 2 - 1.5)) < 0.5 && Math.floor(((a + Math.PI) / TAU) * 96) % 3 === 0) put(img, x + i, y + j, G[1], GLOW);
        }
    }
    for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * TAU + 0.2;
        const gx = Math.round(cx + Math.cos(ang) * R - 2.5);
        const gy = Math.round(cy + Math.sin(ang) * R - 3.5);
        const glyph = GLYPHS[k];
        for (let v = -1; v < 8; v++) {
            for (let u = -1; u < 6; u++) {
                const on = glyph(u, v);
                const near = !on && (glyph(u + 1, v) || glyph(u - 1, v) || glyph(u, v + 1) || glyph(u, v - 1));
                if (on) put(img, x + gx + u, y + gy + v, v % 3 === 0 ? G[4] : G[3], GLOW);
                else if (near) put(img, x + gx + u, y + gy + v, G[0], HALF);
            }
        }
    }
}
// a heavy rusted chain seen from the front: face-on rings alternating with edge-on links (7 texels per link)
function chainSprite(broken) {
    return function (img, x, y, tw, th, part) {
        const cx = (tw - 1) / 2;
        const links = Math.floor((th - 2) / 7);
        for (let k = 0; k < links; k++) {
            const y0 = k * 7;
            const last = broken && k === links - 1;
            for (let v = 0; v < 9 && y0 + v < th; v++) {
                for (let u = 0; u < tw; u++) {
                    let on = false;
                    let L = 2.4;
                    if (k % 2 === 0) {
                        const ex = (u - cx) / (tw / 2 - 0.3);
                        const ey = (v - 4) / 4.5;
                        const e = Math.hypot(ex, ey);
                        on = 0.5 < e && e < 1.12;
                        if (last && v >= 4 && u >= cx) on = false; // the broken ring: its lower right quarter snapped off
                        L = 3.6 - ey * 1.4 - (u > cx ? 0.8 : 0) + (e < 0.75 ? -0.6 : 0.3);
                    } else {
                        on = Math.abs(u - cx) < 1.1 || (Math.abs(u - cx) < 2.1 && (v === 0 || v === 8));
                        L = (u < cx ? 4.2 : 3.2) - v * 0.15;
                    }
                    if (!on) continue;
                    const rust = h3(u, y0 + v, 0, 90 + (part.share?.length ?? 0)) < 0.28;
                    put(img, x + u, y + y0 + v, rust ? ramp(RUST, 1.2 + h3(u, v, k, 3), u, v) : ramp(I, L, u, v));
                }
            }
        }
    };
}
// hanging vines: a few strands with leaves, thinning downwards
function vine(img, x, y, tw, th, part) {
    const seed = part.name.length * 7;
    const strands = Math.max(2, Math.round(tw / 2.2));
    for (let s = 0; s < strands; s++) {
        let u = Math.floor(h3(s, 0, 0, seed) * tw);
        const len = Math.round(th * (0.45 + h3(s, 1, 0, seed) * 0.55));
        for (let v = 0; v < len; v++) {
            if (h3(s, v, 2, seed) < 0.18) u = clamp(u + (h3(s, v, 3, seed) < 0.5 ? -1 : 1), 0, tw - 1);
            const L = 3.4 - (v / th) * 1.6 + (h3(s, v, 4, seed) - 0.5);
            put(img, x + u, y + v, ramp(M, L, u, v));
            if (h3(s, v, 5, seed) < 0.3) {
                const lu = clamp(u + (h3(s, v, 6, seed) < 0.5 ? -1 : 1), 0, tw - 1);
                put(img, x + lu, y + v, ramp(M, L + 1, lu, v));
            }
        }
    }
    for (let u = 0; u < tw; u++) put(img, x + u, y, ramp(M, 2 + h3(u, 0, 9, seed) * 2, u, 0));
}

export const SPRITES = {
    void: voidPlane,
    swirl_a: swirl(3, 0.12, 1, 0.1, 6.4),
    swirl_b: swirl(2, 0.17, -1, 0.5, 7.2),
    core,
    rune_ring: runeRing,
    chain: chainSprite(false),
    chain_broken: chainSprite(true),
    vine,
};
