// tools/boss_gates/shadow_golem_paint.mjs - the cube painters of the Gate of the Shadow Golem: each returns
// [rgb, alpha] for texel (i, j) of `face` of `part` (fw x fh texels). Patterns run in model space (worldOf), so
// masonry courses, moss and cracks continue across neighbouring cubes. Glowing texels use a low alpha (GLOW / HALF,
// the entity_emissive_alpha trick); everything else is opaque.
import { GLOW, HALF, clamp, mix, ramp, worldOf, hash } from "./shadow_golem_lib.mjs";
import { S, D, T, M, I, RUST, G, X, SOIL, GLYPHS, h3, fbm, ridge } from "./shadow_golem_lib.mjs";
import { PORTAL } from "./shadow_golem_parts.mjs";

const SIDE = { north: 1, south: 1, east: 1, west: 1 };
const seedOf = function (part) {
    return hash(part.share ?? part.name) % 997;
};
/** The coordinate running along a face horizontally (for masonry) and the world position of the texel. */
function frame(face, part, i, j, fw, fh) {
    const W = worldOf(part, face, i, j, fw, fh);
    const u = face === "east" || face === "west" ? W[2] : W[0];
    return { W, u, v: face === "up" || face === "down" ? W[2] : W[1] };
}

// ------------------------------------------------------------------ moss over stone
function mossOver(face, part, i, j, fw, fh, W, base, amount = 1) {
    const [x, y, z] = W;
    let m = fbm(x / 7, y / 7, z / 7, 11);
    if (face === "up") m += 0.3;
    else if (SIDE[face]) {
        const drip = Math.floor(h3(Math.floor(face === "east" || face === "west" ? z : x), 1, 0, 5) * 6);
        if (j < 2) m += 0.24;
        else if (j < drip) m += 0.14;
    }
    if (y < 4) m += (4 - y) * 0.05;
    m = m * amount;
    if (m < 0.7) return null;
    const lvl = 1 + (m - 0.7) * 9 + (face === "up" ? 1 : 0) + (SIDE[face] && j === 0 ? 1.2 : 0);
    if (m < 0.74) return mix(base, M[1], 0.5);
    return ramp(M, lvl, i, j);
}

// ------------------------------------------------------------------ stone
const LOOK = {
    brick: { base: 3.9, course: 5, moss: 0.95, cracks: 0.6 },
    block: { base: 4.1, course: 0, moss: 0.95, cracks: 1 },
    face: { base: 4.0, course: 12, moss: 0.8, cracks: 1, glow: true },
    carved: { base: 4.5, course: 0, moss: 0.7, cracks: 0.7 },
    nose: { base: 4.5, course: 0, moss: 0.6, cracks: 0.6 },
    key: { base: 4.2, course: 0, moss: 0.5, cracks: 0.5 },
    lip: { base: 2.9, course: 0, moss: 0.4, cracks: 0.5 },
    rubble: { base: 3.3, course: 0, moss: 1.0, cracks: 0.3, soil: true },
    floor: { base: 2.6, course: 0, moss: 0.45, cracks: 0.4, glow: true },
    jawbone: { base: 3.6, course: 0, moss: 0.75, cracks: 0.6, bone: true },
    pebble: { base: 3.8, course: 0, moss: 0, cracks: 0, glowAll: true },
};
function stone(face, part, i, j, fw, fh) {
    const lk = LOOK[part.look] ?? LOOK.block;
    const { W, u } = frame(face, part, i, j, fw, fh);
    const [x, y, z] = W;
    const seed = seedOf(part);
    let L = lk.base;
    if (face === "up") L += 1.0;
    else if (face === "down") L -= 1.4;
    else if (face === "south") L -= 0.3;
    // rim light on the top edge of every side face, a shadow line under it; darker round the corners
    if (SIDE[face]) {
        if (j === 0) L += 1.5;
        else if (j === 1) L += 0.4;
        if (j === fh - 1) L -= 0.9;
        if (i === 0 || i === fw - 1) L -= 0.35;
    } else if (face === "up" && (i === 0 || j === 0 || i === fw - 1 || j === fh - 1)) L += 0.5;
    if (y < 8) L -= ((8 - y) / 8) * 0.9;
    L += (fbm(x / 5, y / 5, z / 5, seed) - 0.5) * 1.6;
    // masonry courses and staggered blocks
    if (lk.course && face !== "up" && face !== "down") {
        const ch = lk.course;
        const yy = Math.floor(y + 200);
        const k = Math.floor(yy / ch);
        const r = yy % ch;
        const bl = lk.course === 12 ? 22 + (k % 2) * 6 : 8 + (hash(`b${k}`) % 4);
        const uu = Math.floor(u + 400 + k * (bl >> 1));
        const c = Math.floor(uu / bl);
        const rc = uu % bl;
        L += (h3(k, c, 0, seed) - 0.5) * 1.3;
        if (r === ch - 1) L += 0.6;
        if (r === 1) L -= 0.3;
        if (r === 0 || rc === 0) L = 1.1 + (h3(x, y, z, 3) < 0.3 ? 0.6 : 0);
        else if (rc === 1) L += 0.35;
    }
    // rough looks: pits and chips
    const n = h3(Math.floor(x * 2), Math.floor(y * 2), Math.floor(z * 2), seed);
    if (n < (lk.soil ? 0.12 : 0.05)) L -= 1.3;
    else if (0.965 < n) L += 0.9;
    // cracks: ridge lines of a noise field, only where a mask noise allows them
    const mask = fbm(x / 16, y / 16, z / 16, seed + 3);
    const cr = ridge(x / 9, y / 9, z / 9, seed + 1, 0.035);
    let crack = 0.62 < mask && 0.55 < cr && lk.cracks * mask > 0.5;
    let rgb = ramp(S, L, i, j);
    if (lk.soil && fbm(x / 4, y / 4, z / 4, 9) < 0.42) rgb = ramp(SOIL, L - 1, i, j);
    if (lk.bone) rgb = mix(rgb, ramp(T, L - 1.2, i, j), 0.45);
    // the glowing cracks of the golem face and the tongue floor (north faces / up faces)
    if (lk.glow && (part.look === "floor" ? face === "up" : face === "north" || face === "south")) {
        const g = ridge(x / 13, y / 13, z / 13, seed + 17, 0.05);
        const gm = fbm(x / 20, y / 20, z / 20, 4);
        if (0.48 < gm && 0.7 < g) return [ramp(G, 2.2 + (g - 0.7) * 6, i, j), GLOW];
        if (0.48 < gm && 0.38 < g) return [mix(ramp(D, 1.5, i, j), G[1], 0.35), HALF];
    }
    // drifting pebbles: a teal seam of glow through each; the nose: two dark nostrils
    if (lk.glowAll && (i + j * 2 + fw) % 5 === 0 && 0 < i && 0 < j && i < fw - 1 && j < fh - 1) return [G[2], GLOW];
    if (part.look === "nose" && face === "north" && fh - 2 <= j && (i === 3 || i === 4 || i === fw - 4 || i === fw - 5)) return [D[j === fh - 1 ? 0 : 1]];
    if (crack) return [ramp(D, 1 + (cr - 0.55) * 2, i, j)];
    // the maw's lips and tongue are lit teal near the portal
    if (part.look === "lip") {
        const inner = part.side === "r" ? "east" : "west";
        const w = PORTAL.a * Math.sqrt(Math.max(0, 1 - ((y - PORTAL.c[1]) / PORTAL.b) ** 2));
        const near = Math.abs(x) - w;
        if (face === inner || face === "down" || (face === "up" && y < PORTAL.c[1])) {
            const k = face === inner ? 0.55 : 0.4;
            return [mix(rgb, G[1], k * (0.8 + 0.4 * h3(x, y, z, 2))), 190];
        }
        if (face === "north" && near < 1.5) return [mix(rgb, G[2], 0.45), 200];
        // a pale rim of lip stone round the opening, darkening outwards to the pillars
        if (face === "north") {
            const rim = near < 4.5 ? 1.7 - (near - 1.5) * 0.25 : 27 < Math.abs(x) ? -0.8 : 0;
            return [ramp(S, L + rim + (near < 2.5 ? 0.6 : 0), i, j)];
        }
    }
    if (part.look === "floor" && face === "up") {
        const k = clamp((z + 26) / 24, 0, 1);
        if (0.2 < k) return [mix(rgb, G[0], k * 0.5), Math.round(255 - k * 90)];
    }
    const moss = mossOver(face, part, i, j, fw, fh, W, rgb, lk.moss);
    if (moss) return [moss];
    return [rgb];
}

// ------------------------------------------------------------------ teeth: pale weathered stone, darker at the root
function tooth(face, part, i, j, fw, fh) {
    const { W } = frame(face, part, i, j, fw, fh);
    const [x, y, z] = W;
    // looks down0..2 / up0..2: the tier from the root (0) to the tip (2)
    const down = part.look.startsWith("down");
    const tier = Number(part.look.slice(-1));
    const t = fh <= 1 ? 0.5 : j / (fh - 1); // 0 at the top row
    let L = 1.8 + tier * 0.9;
    if (SIDE[face]) L += (down ? t : 1 - t) * 1.0;
    if (face === "up") L = 3.4 + tier * 0.6;
    if (face === "down") L = down ? 3.6 + tier * 0.5 : 1.2;
    if (SIDE[face] && (i === 0 || i === fw - 1)) L -= 0.9;
    if (face === "east" || face === "west") L -= 0.4;
    if (face === "north" && i === 1) L += 0.5;
    L += (fbm(x / 3, y / 3, z / 3, 21) - 0.5) * 1.2;
    const n = h3(Math.floor(x * 2), Math.floor(y * 2), Math.floor(z * 2), 7);
    if (n < 0.06) L -= 1.2;
    let rgb = ramp(T, L, i, j);
    // root stain: soil on the lower teeth, dark grime where the fangs leave the lip
    if (tier === 0 && SIDE[face] && ((down && j < 2) || (!down && fh - 3 < j))) rgb = mix(rgb, down ? D[2] : SOIL[1], 0.55);
    return [rgb];
}

// ------------------------------------------------------------------ rusted iron (anchor plates, shackle)
function iron(face, part, i, j, fw, fh) {
    const { W } = frame(face, part, i, j, fw, fh);
    const [x, y, z] = W;
    let L = 2.2 + (fbm(x / 3, y / 3, z / 3, 31) - 0.5) * 1.4;
    if (SIDE[face] && j === 0) L += 1.4;
    if (i === 0 || j === 0 || i === fw - 1 || j === fh - 1) L += 0.5;
    if (face === "up") L += 0.8;
    let rgb = ramp(I, L, i, j);
    // rivets in the corners of the plate, rust running down from them
    if (face === "north" && part.look === "plate") {
        const ri = i === 1 || i === fw - 2;
        const rj = j === 1 || j === fh - 2;
        if (ri && rj) return [j === 1 ? I[5] : I[4]];
        if (ri && 1 < j && h3(i, j, 0, 3) < 0.7) rgb = ramp(RUST, 1.4 + h3(i, j, 1, 4), i, j);
        if (i === (fw >> 1) && 2 <= j && j <= fh - 3) return [j === 2 ? I[1] : I[0]];
    }
    if (fbm(x / 2, y / 2, z / 2, 33) > 0.62) rgb = ramp(RUST, 1 + h3(i, j, 2, 5) * 2, i, j);
    return [rgb];
}

// ------------------------------------------------------------------ the eye sockets, the rune eyes
function socket(face, part, i, j, fw, fh) {
    if (face !== "north") return [ramp(S, 2, i, j)];
    // the eye sits 4 px in from the socket's outer side, rows 3..7 from the top
    const ex = part.side === "r" ? [4, 16] : [4, 16];
    const dx = i < ex[0] ? ex[0] - i : i > ex[1] ? i - ex[1] : 0;
    const dy = j < 3 ? 3 - j : j > 7 ? j - 7 : 0;
    const d = Math.max(dx, dy);
    let L = 1.2 + (j / fh) * 1.4;
    if (j === fh - 1) L = 3.4;
    if (i === 0 || i === fw - 1) L -= 0.4;
    L += (h3(i, j, part.side === "r" ? 1 : 0, 8) - 0.5) * 0.8;
    if (d === 1) return [mix(ramp(D, L, i, j), G[1], 0.55), HALF];
    if (d === 2) return [mix(ramp(D, L, i, j), G[0], 0.4), 200];
    return [ramp(D, L, i, j)];
}
function eye(face, part, i, j, fw, fh) {
    if (face !== "north") return [G[1], GLOW];
    const cx = (fw - 1) / 2;
    const cy = (fh - 1) / 2;
    const dx = Math.abs(i - cx);
    const dy = Math.abs(j - cy);
    let c = G[1];
    if (dx / (fw / 2) + dy / (fh / 2) < 1.05) c = G[2];
    if (dx + dy * 2 <= 3) c = G[3];
    if (dx + dy * 2 <= 1.5) c = G[4];
    if (dx < 0.6 && dy < 0.6) c = G[5];
    if (j === 0 && 1.5 < dx) c = G[0];
    return [c, GLOW];
}

// ------------------------------------------------------------------ rune plates (pillars) and the keystone
function glyphAt(i, j, fw, fh, glyphs, gap = 1) {
    const x0 = Math.floor((fw - 5) / 2);
    const total = glyphs.length * 7 + (glyphs.length - 1) * gap;
    const y0 = Math.floor((fh - total) / 2);
    for (let k = 0; k < glyphs.length; k++) {
        const gy = y0 + k * (7 + gap);
        if (GLYPHS[glyphs[k]](i - x0, j - gy)) return 2;
    }
    for (let k = 0; k < glyphs.length; k++) {
        const gy = y0 + k * (7 + gap);
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (GLYPHS[glyphs[k]](i - x0 + ox, j - gy + oy)) return 1;
    }
    return 0;
}
function runeplate(face, part, i, j, fw, fh) {
    if (face !== "north") return [ramp(S, 2.5, i, j)];
    let L = 1.6 + (h3(i, j, 0, 12) - 0.5) * 0.7;
    if (i === 0 || j === 0) L = 3.6;
    if (i === fw - 1 || j === fh - 1) L = 0.6;
    const g = glyphAt(i, j, fw, fh, part.side === "r" ? [3, 7, 0, 5] : [1, 4, 6, 2]);
    if (g === 2) return [ramp(G, 3 + (j % 7 === 3 ? 1 : 0), i, j), GLOW];
    if (g === 1) return [mix(ramp(D, L, i, j), G[1], 0.5), HALF];
    return [ramp(D, L + 0.6, i, j)];
}
function keystone(face, part, i, j, fw, fh) {
    const base = stone(face, part, i, j, fw, fh);
    if (face !== "north") return base;
    const g = glyphAt(i, j, fw, fh, [7], 0);
    if (g === 2) return [ramp(G, 3.5, i, j), GLOW];
    if (g === 1) return [mix(base[0], G[1], 0.5), HALF];
    return base;
}

// ------------------------------------------------------------------ moss clumps
function moss(face, part, i, j, fw, fh) {
    const { W } = frame(face, part, i, j, fw, fh);
    const [x, y, z] = W;
    let L = 2.4 + (fbm(x / 3, y / 3, z / 3, 41) - 0.5) * 2.2;
    if (face === "up") L += 0.9;
    if (SIDE[face]) L += j === 0 ? 0.6 : -0.6 * j;
    if (face === "down") L -= 1.6;
    const n = h3(Math.floor(x), Math.floor(y), Math.floor(z), 43);
    if (n < 0.1) L -= 1;
    else if (0.93 < n) L += 1.2;
    return [ramp(M, L, i, j)];
}

// ------------------------------------------------------------------ the floating rebirth crystal
function crystal(face, part, i, j, fw, fh) {
    const bright = part.look === "tip" ? 1 : part.look === "shard" ? 0.6 : 0;
    if (face === "up" || face === "down") return [ramp(X, 3 + bright, i, j)];
    const mid = (fw - 1) / 2;
    if (Math.abs(i - mid) < 0.6 && part.look === "core") return [ramp(G, 3 + (j % 3 === 0 ? 1 : 0), i, j), GLOW];
    let L = 1.2 + bright + (1 - j / fh) * 1.3;
    if (i === 0) L += 1.6;
    if (i === fw - 1) L -= 0.6;
    if (part.look === "shard" && j === 0) return [G[3], GLOW];
    if (face === "north" || face === "west") L += 0.4;
    if ((i + j) % 5 === 0 && part.look === "core") return [mix(ramp(X, L, i, j), G[2], 0.5), HALF];
    return [ramp(X, L, i, j)];
}

export const PAINTERS = { stone: function (f, p, i, j, w, h) { return p.look === "key" ? keystone(f, p, i, j, w, h) : stone(f, p, i, j, w, h); }, tooth, iron, socket, eye, runeplate, moss, crystal };
