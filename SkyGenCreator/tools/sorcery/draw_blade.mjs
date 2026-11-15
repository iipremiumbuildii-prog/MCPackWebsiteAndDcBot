// tools/sorcery/draw_blade.mjs - "Echoless", the Hushblade's sorcery dagger (item sg:sorc_blade).
//
// This one script owns the dagger's geometry AND its art, so the per-face UVs and the painted texture can
// never drift apart. It writes:
//   RP/models/entity/sorc/sorc_blade.geo.json   geometry.sg_sorc_blade - cubes only, per-face UV
//   RP/textures/sorc/sorc_blade.png             model texture, 64x64, 2 texels per model unit
//   RP/textures/items/sorc/sorc_blade.png       32x32 inventory icon
// Run:  node tools/sorcery/draw_blade.mjs   then   node tools/sorcery/render_blade.mjs  (preview + checks)
//
// Frame: y runs up the blade, the blade is flat in the y-z plane and x is its thickness. The grip sits where
// the Crusader sword's handle does (y -1..4 units, centred on x = z = 0), so the Crusader sword's hold
// transforms (RP/animations/sorc/sorc_blade.animation.json) put it in the hand the same way.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG, pixel, setPixel } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
function out(rel, data) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
    console.log(`wrote ${rel}`);
}

// ------------------------------------------------------------------------------------------ palette
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const P = {
    // blackened steel, cold and a little violet
    steel0: hex("#0e0b16"), steel1: hex("#1a1725"), steel2: hex("#252131"), steel3: hex("#322d42"), steel4: hex("#4b4662"),
    edge: hex("#8a86a6"), edgeHi: hex("#c9c6de"),
    // the rune glow (violet)
    glow0: hex("#341862"), glow1: hex("#5e2bb0"), glow2: hex("#8c4ef0"), glow3: hex("#b98bff"), glow4: hex("#f1e6ff"),
    // gunmetal: guard, ferrules, key-ring pommel
    metal0: hex("#13111a"), metal1: hex("#272532"), metal2: hex("#403e50"), metal3: hex("#635f78"), metal4: hex("#9994b0"),
    // the grip: Hush-grey cloth wound over dark leather
    wrap0: hex("#17141d"), wrap1: hex("#3d3b47"), wrap2: hex("#5c5a67"), wrap3: hex("#83818f"),
};
const mix = (a, b, t) => [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)).concat(255);
// deterministic per-texel noise in [0, 1)
function noise(...v) {
    let h = 2166136261;
    for (const n of v) h = Math.imul(h ^ (Math.round(n * 2) + 1013), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------------------------------ model
// Every size here is in TEXELS; the geometry gets size / TX model units.
const TX = 2;
const span = (w) => [-w / 2, w / 2];
// The bound root OWNS the grip cubes: every working Crusader attachable's bound bone owns cubes, and an empty
// bound bone looked like it was drawn unbound in game (sorc-scythe's finding), so the root is never empty.
const BONES = [
    { name: "sorc_blade", pivot: [0, 0, 0], binding: "q.item_slot_to_bone_name(c.item_slot)" },
    { name: "pommel", parent: "sorc_blade", pivot: [0, -4.5, 0] },
    { name: "guard", parent: "sorc_blade", pivot: [0, 9, 0] },
    { name: "gem", parent: "guard", pivot: [0, 9, 0] },
    { name: "blade", parent: "sorc_blade", pivot: [0, 10, 0] },
];
const cubes = [];
function add(bone, mat, x, y, z, opts = {}) {
    cubes.push({ bone, mat, from: [x[0], y[0], z[0]], to: [x[1], y[1], z[1]], ...opts });
}
// The blade, bottom to top: [y0, y1, width]. Odd widths keep the rune channel on the centre texel.
const BLADE = [
    [10, 14, 3], // neck, rising out of the crescent
    [14, 25, 5], // body
    [25, 29, 3], // taper
    [29, 33, 1], // needle point
];
for (const [y0, y1, w] of BLADE) add("blade", "steel", span(1), [y0, y1], span(w));
add("blade", "rune", span(1.6), [10, 28], span(1)); // raised spine carrying the rune channel
// Crescent guard: a bar whose ends sweep up into two horns (a moon on its back).
add("guard", "metal", span(2.5), [8, 10], span(5));
for (const s of [-1, 1]) {
    const side = (a, b) => (s < 0 ? [-b, -a] : [a, b]);
    add("guard", "metal", span(2), [9, 11], side(2.5, 3.5));
    add("guard", "horn", span(1.5), [10, 12], side(3.5, 4.5));
}
// The seedstone: a 3x3 square turned 45 degrees about x, so it shows as a diamond on both faces.
add("gem", "gem", span(3.1), [7.5, 10.5], span(3), { rotation: [45, 0, 0], pivot: [0, 9, 0] });
// Wrapped grip between two ferrules (the core ends inside the ferrules: no coplanar faces).
add("sorc_blade", "wrap", span(2), [-1.5, 7.5], span(2));
add("sorc_blade", "metal", span(2.5), [7, 8], span(2.5));
add("sorc_blade", "metal", span(2.5), [-2, -1], span(2.5));
// Key-ring pommel: an octagonal ring with an open hole ("knives and keys").
add("pommel", "ring", span(1.5), [-3, -2], span(3));
add("pommel", "ring", span(1.5), [-7, -6], span(3));
add("pommel", "ring", span(1.5), [-6, -3], [-2.5, -1.5]);
add("pommel", "ring", span(1.5), [-6, -3], [1.5, 2.5]);
const RING_CENTRE = [0, -4.5, 0];

// ------------------------------------------------------------------------------------------ faces + UV layout
const FACES = ["north", "south", "east", "west", "up", "down"];
// [TL, TR, BL] of a face: u runs TL->TR, v runs TL->BL. Blockbench's Bedrock convention (Bedrock x is
// mirrored against Blockbench's, so "east" is the -x face here); render_blade.mjs uses the same table.
function faceCorners(face, [x0, y0, z0], [x1, y1, z1]) {
    switch (face) {
        case "north": return [[x0, y1, z0], [x1, y1, z0], [x0, y0, z0]];
        case "south": return [[x1, y1, z1], [x0, y1, z1], [x1, y0, z1]];
        case "east": return [[x0, y1, z1], [x0, y1, z0], [x0, y0, z1]];
        case "west": return [[x1, y1, z0], [x1, y1, z1], [x1, y0, z0]];
        case "up": return [[x1, y1, z0], [x0, y1, z0], [x1, y1, z1]];
        default: return [[x1, y0, z1], [x0, y0, z1], [x1, y0, z0]]; // down
    }
}
const NORMAL = { north: [0, 0, -1], south: [0, 0, 1], east: [-1, 0, 0], west: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const TEX = 64;
const rects = [];
for (const c of cubes) {
    for (const f of FACES) {
        const [TL, TR, BL] = faceCorners(f, c.from, c.to);
        const w = dist(TL, TR);
        const h = dist(TL, BL);
        rects.push({ c, f, w, h, cw: Math.ceil(w - 1e-6), ch: Math.ceil(h - 1e-6) });
    }
}
// shelf-pack, tallest first, one texel of padding around every face (extruded later against mip bleed)
{
    const order = [...rects].sort((a, b) => b.ch - a.ch || b.cw - a.cw);
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (const r of order) {
        const bw = r.cw + 2;
        const bh = r.ch + 2;
        if (x + bw > TEX) {
            x = 0;
            y += rowH;
            rowH = 0;
        }
        r.u = x + 1;
        r.v = y + 1;
        x += bw;
        rowH = Math.max(rowH, bh);
    }
    if (y + rowH > TEX) throw new Error(`UV layout needs ${y + rowH} rows, texture has ${TEX}`);
}

// ------------------------------------------------------------------------------------------ painting
const halfWidthAt = (y) => {
    for (const [y0, y1, w] of BLADE) if (y >= y0 && y < y1) return w / 2;
    return 0;
};
// Rune glyphs along the spine: texel row -> which side(s) of the channel carry a glyph arm.
const ARMS = new Map([[15, "L"], [16, "R"], [19, "LR"], [22, "R"], [23, "L"]]);
const HOT = new Set([15, 19, 23]); // one white-hot texel per glyph; the rest of the channel only smoulders
function channel(row) {
    if (row < 14) return row === 11 ? P.glow2 : P.glow1; // neck: the glow rising out of the seedstone
    if (row >= 25) return row === 25 ? P.glow1 : P.glow0; // fading out into the taper
    if (HOT.has(row)) return P.glow4;
    if (ARMS.has(row)) return P.glow2;
    return P.glow0; // between glyphs the groove is dark: the runes glow, not the whole spine
}
const sideRows = (j, h, top, mid, bottom) => (j === 0 ? top : j === h - 1 && h > 1 ? bottom : mid);

function paint(mat, face, pos, { i, j, w, h, c }) {
    const [x, y, z] = pos;
    const row = Math.floor(y);
    const n = noise(x, y, z);
    const flat = face === "east" || face === "west";
    switch (mat) {
        case "steel": {
            if (flat) {
                // blackened flats; only the bevel along the edge catches light
                const hw = halfWidthAt(y);
                const d = hw - Math.abs(z); // 0.5 on the outermost texel
                if (hw <= 0.5) return row >= 31 ? P.edgeHi : row >= 30 ? P.edge : P.steel4; // needle point
                if (d < 1) return row % 6 === 3 ? P.edge : P.steel4; // bevel, with a glint now and then
                if (d < 2) {
                    const arms = ARMS.get(row);
                    if (arms && hw >= 2.5 && arms.includes(z < 0 ? "L" : "R")) return P.glow1;
                    return n < 0.3 ? P.steel3 : P.steel2;
                }
                return P.glow0; // under the spine, never seen
            }
            if (face === "north" || face === "south") return row % 6 === 3 || row >= 29 ? P.edgeHi : P.edge; // the honed edge
            return face === "up" ? P.steel4 : P.steel1;
        }
        case "rune":
            if (flat) return channel(row);
            return face === "north" || face === "south" ? P.glow0 : P.glow1;
        case "metal":
        case "horn": {
            if (face === "up") return mat === "horn" ? P.glow2 : w >= 3 && (i === 0 || i === w - 1) ? P.metal2 : P.metal3;
            if (face === "down") return P.metal1;
            if (mat === "horn" && j === 0) return P.glow1; // the crescent's tips catch the rune light
            const base = n < 0.2 ? P.metal3 : P.metal2;
            return sideRows(j, h, mat === "horn" ? P.metal4 : P.metal3, base, P.metal1);
        }
        case "gem": {
            if (!flat) return (i + j) % 2 ? P.glow1 : P.glow0;
            const k = i + j; // diagonal ramp: after the 45 degree turn it reads as light from above
            return [P.glow4, P.glow3, P.glow2, P.glow1, P.glow0][Math.min(k, 4)];
        }
        case "wrap": {
            if (face === "up" || face === "down") return P.wrap0;
            // perimeter coordinate around the 2x2 grip, so the wrap winds as one helix across all four faces
            let p;
            if (face === "north") p = x + 1;
            else if (face === "west") p = 2 + (z + 1);
            else if (face === "south") p = 4 + (1 - x);
            else p = 6 + (1 - z);
            const s = (((Math.floor(y + p) % 4) + 4) % 4);
            return [P.wrap0, P.wrap2, P.wrap3, P.wrap2][s]; // one dark gap per turn of cloth
        }
        case "ring": {
            // faces that look into the hole are in shadow
            const nrm = NORMAL[face];
            const toCentre = [RING_CENTRE[0] - x, RING_CENTRE[1] - y, RING_CENTRE[2] - z];
            const inward = nrm[0] * toCentre[0] + nrm[1] * toCentre[1] + nrm[2] * toCentre[2] > 0.4;
            if (inward) return P.metal1;
            if (face === "up") return P.metal4;
            if (face === "down") return P.metal1;
            return sideRows(j, h, P.metal3, n < 0.3 ? P.metal3 : P.metal2, P.metal1);
        }
        default:
            return [255, 0, 255, 255];
    }
}

const tex = blank(TEX, TEX);
for (const r of rects) {
    const [TL, TR, BL] = faceCorners(r.f, r.c.from, r.c.to);
    for (let j = 0; j < r.ch; j++) {
        for (let i = 0; i < r.cw; i++) {
            const a = Math.min((i + 0.5) / r.w, 0.999);
            const b = Math.min((j + 0.5) / r.h, 0.999);
            const pos = [0, 1, 2].map((k) => TL[k] + a * (TR[k] - TL[k]) + b * (BL[k] - TL[k]));
            setPixel(tex, r.u + i, r.v + j, paint(r.c.mat, r.f, pos, { i, j, w: r.cw, h: r.ch, c: r.c }));
        }
    }
    // extrude the face's border into its padding ring
    for (let j = -1; j <= r.ch; j++) {
        for (let i = -1; i <= r.cw; i++) {
            if (i >= 0 && j >= 0 && i < r.cw && j < r.ch) continue;
            const si = Math.min(Math.max(i, 0), r.cw - 1);
            const sj = Math.min(Math.max(j, 0), r.ch - 1);
            setPixel(tex, r.u + i, r.v + j, [...pixel(tex, r.u + si, r.v + sj)]);
        }
    }
}
out("RP/textures/sorc/sorc_blade.png", encodePNG(tex));

// ------------------------------------------------------------------------------------------ geometry
const U = (v) => Math.round((v / TX) * 10000) / 10000;
const R4 = (v) => Math.round(v * 10000) / 10000;
const geo = {
    format_version: "1.16.0",
    "minecraft:geometry": [
        {
            description: {
                identifier: "geometry.sg_sorc_blade",
                texture_width: TEX,
                texture_height: TEX,
                visible_bounds_width: 3,
                visible_bounds_height: 3.5,
                visible_bounds_offset: [0, 1.25, 0],
            },
            bones: BONES.map((b) => {
                const bone = { name: b.name };
                if (b.parent) bone.parent = b.parent;
                bone.pivot = b.pivot.map(U);
                if (b.binding) bone.binding = b.binding;
                const own = cubes.filter((c) => c.bone === b.name);
                if (own.length) {
                    bone.cubes = own.map((c) => {
                        const cube = { origin: c.from.map(U), size: c.to.map((v, k) => U(v - c.from[k])) };
                        if (c.rotation) {
                            cube.pivot = c.pivot.map(U);
                            cube.rotation = c.rotation;
                        }
                        cube.uv = {};
                        for (const r of rects.filter((q) => q.c === c)) cube.uv[r.f] = { uv: [r.u, r.v], uv_size: [R4(r.w), R4(r.h)] };
                        return cube;
                    });
                }
                return bone;
            }),
        },
    ],
};
// tabs like the pack's other geo files, but number arrays and per-face UVs kept on one line
const geoText = JSON.stringify(geo, null, "\t")
    .replace(/\[\s*(-?[\d.]+(?:,\s*-?[\d.]+)*)\s*\]/g, (_, list) => `[${list.split(/,\s*/).join(", ")}]`)
    .replace(/\{\s*"uv": (\[[^\]]*\]),\s*"uv_size": (\[[^\]]*\])\s*\}/g, '{"uv": $1, "uv_size": $2}');
out("RP/models/entity/sorc/sorc_blade.geo.json", geoText + "\n");

// ------------------------------------------------------------------------------------------ icon (32x32)
// Drawn along the diagonal like a vanilla sword, pommel bottom-left, point top-right. Each pixel (x, y) sits
// on diagonal row d = x + 31 - y (0 = bottom-left corner, 62 = top-right; one row = half a pixel along the
// dagger) at q = x + y - 31 across it (q < 0 = upper-left, the lit side; d and q always share parity).
function iconColor(d, q, x, y) {
    const aq = Math.abs(q);
    const lit = q < 0;
    // key-ring pommel: an octagon ring round (3.5, 27.5) with an open 2x2 hole
    if (x >= 2 && x <= 5 && y >= 26 && y <= 29) {
        const corner = (x === 2 || x === 5) && (y === 26 || y === 29);
        const hole = (x === 3 || x === 4) && (y === 27 || y === 28);
        if (hole) return null;
        if (!corner) return x + y < 31 ? P.metal4 : x + y === 31 ? P.metal3 : P.metal2;
    }
    // ferrules either end of the grip, the wound grip between
    if ((d === 10 && aq <= 2) || (d === 11 && aq <= 1) || (d === 23 && aq <= 3)) return lit ? P.metal4 : q > 0 ? P.metal2 : P.metal3;
    if (d >= 12 && d <= 22 && aq <= 1) return [P.wrap3, P.wrap2, P.wrap0][(((d - q) % 3) + 3) % 3];
    // the seedstone, where guard meets blade
    const g = Math.abs(x - 13) + Math.abs(y - 18);
    if (g === 0) return P.glow4;
    if (g === 1) return x < 13 || y < 18 ? P.glow3 : P.glow1;
    // crescent guard: a bar across the blade, its ends rising into two horns with violet tips
    if (d >= 24 && d <= 26 && aq <= (d === 25 ? 5 : 4)) return d === 26 ? P.metal4 : d === 25 ? (lit ? P.metal4 : P.metal3) : lit ? P.metal3 : P.metal2;
    if (d >= 26 && d <= 30 && (aq === 5 || aq === 6)) return aq === 5 ? P.metal4 : lit ? P.metal3 : P.metal2;
    if (d === 31 && aq === 5) return P.glow2;
    // blade: neck, body, taper, needle
    let half = -1;
    if (d >= 27 && d <= 29) half = 1;
    else if (d >= 30 && d <= 47) half = 2;
    else if (d >= 48 && d <= 53) half = 1;
    else if (d >= 54 && d <= 60) half = 0;
    if (aq > half) return null;
    if (half === 0) return d >= 58 ? P.edgeHi : P.edge;
    if (aq === half) return lit ? P.edgeHi : P.edge;
    if (q === 0) {
        if (d >= 46) return P.glow1; // the channel fades before the point
        return d === 34 || d === 40 ? P.glow4 : d % 6 === 0 ? P.glow1 : P.glow2;
    }
    if ((d === 33 && lit) || (d === 35 && !lit) || (d === 39 && lit) || (d === 41 && !lit)) return P.glow1; // rune arms
    return lit ? P.steel3 : P.steel2;
}
{
    const S = 32;
    const icon = blank(S, S);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const c = iconColor(x + 31 - y, x + y - 31, x, y);
            if (c) setPixel(icon, x, y, c);
        }
    }
    // dark outline around the whole silhouette so it reads on any slot background (the ring's hole stays open)
    const filled = (x, y) => x >= 0 && y >= 0 && x < S && y < S && pixel(icon, x, y)[3] > 0;
    const edge = [];
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            if (filled(x, y) || ((x === 3 || x === 4) && (y === 27 || y === 28))) continue;
            if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) edge.push([x, y]);
        }
    }
    for (const [x, y] of edge) setPixel(icon, x, y, P.steel0);
    out("RP/textures/items/sorc/sorc_blade.png", encodePNG(icon));
}
console.log(`${cubes.length} cubes, ${rects.length} faces, texture ${TEX}x${TEX}`);
