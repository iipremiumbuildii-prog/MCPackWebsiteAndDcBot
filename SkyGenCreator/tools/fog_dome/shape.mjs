// tools/fog_dome/shape.mjs - the fog dome's sphere, shared by make.mjs (writes the model and bakes
// the texture) and render.mjs (the preview), so the preview draws exactly the geometry that ships.
//
// The shell is a UV sphere of N x B flat facets. Each facet is an isosceles trapezoid; Bedrock has
// no polygons, so it is a zero-depth cube (a rectangle) whose texture draws only part of it. Every
// facet has TWO faces: north (normal towards the centre, seen from inside) and south (normal
// outwards). See make.mjs for why both are drawn.
//
// SEAMS. Neighbours CROSS-FADE over EDGE_RAMP texels, so the two always add up to the whole fog
// (fog.mjs) and no seam line shows. The rectangle of facet s ends on its +x side at the trapezoid's
// NARROW end (hwMin), so it never reaches past its own +x edge; the sliver of the trapezoid beyond
// that, plus the cross-fade, is drawn by facet s+1 on its -x margin (its own plane carried a little
// past its -x edge - neighbouring planes meet at 2 to 15 degrees, and where they meet at 15 degrees,
// near the equator, the sliver is almost nothing). Why: if the game ever drew the dome with depth
// writes on (the material's extra states ignored), a rectangle's clear corner that stuck out past its
// +x edge would hide the next facet drawn after it - one light line per seam. With nothing past the
// +x edge and the draw order of drawOrder(), only the one seam where the order wraps round could
// show a line in that case. Top and bottom edges of the bands meet exactly.
//
// Conventions (Bedrock model file space, 16 units per block):
//  - cube/bone rotation X by r degrees = right-handed rotation by -r about +X (vanilla pig: its body's
//    +90 lays the 16-high box forward over its legs); rotation Y by r = right-handed rotation by +r.
//    (Blockbench's Bedrock codec negates X and Y and mirrors x on import, which is the same thing.)
//  - per-face UV: north face u runs towards +x, south face u runs towards -x, v runs down (-y).
// Everything below is done in file space. The game draws the model mirrored in x; a mirror of the
// whole sphere keeps every seam matched (and every "drawn before" pair), so nothing here depends on it.

export const UNITS = 16; // model units per block
export const R0_BLOCKS = 16; // the model's own radius; the client scales it by sg:radius / 16
export const R0 = R0_BLOCKS * UNITS;
export const N = 24; // facets around (15 degrees each)
export const B = 12; // bands from pole to pole (15 degrees each)
export const V = 24; // texture variants around: one per facet, so the fog never repeats
export const P = 24; // texture pixels per facet region edge
export const EDGE_RAMP = 6; // texels of cross-fade at each slanted seam
export const MAX_RADIUS_BLOCKS = 64;

const DEG = Math.PI / 180;

export function rotX(p, rDeg) {
    // Bedrock X rotation r = right-handed rotation by -r
    const a = -rDeg * DEG;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

export function rotY(p, rDeg) {
    // Bedrock Y rotation r = right-handed rotation by +r: +z turns towards +x
    const a = rDeg * DEG;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
}

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

// One band's facet in bone space (the bone then turns it to its longitude; +x faces the next facet).
export function bandFacet(b) {
    const half = Math.PI / N;
    const phi0 = (-90 + (b * 180) / B) * DEG;
    const phi1 = (-90 + ((b + 1) * 180) / B) * DEG;
    const rho0 = R0 * Math.cos(phi0) * Math.cos(half);
    const rho1 = R0 * Math.cos(phi1) * Math.cos(half);
    const y0 = R0 * Math.sin(phi0);
    const y1 = R0 * Math.sin(phi1);
    const w0 = 2 * R0 * Math.cos(phi0) * Math.sin(half); // bottom edge (towards the south pole)
    const w1 = 2 * R0 * Math.cos(phi1) * Math.sin(half); // top edge
    const dRho = rho1 - rho0;
    const dy = y1 - y0;
    const h = Math.hypot(dRho, dy);
    const hwMin = Math.min(w0, w1) / 2;
    const hwMax = Math.max(w0, w1) / 2;
    // From the narrow end's +x edge back over the whole trapezoid, the previous facet's +x sliver
    // and an EDGE_RAMP-texel margin: 2 * hwMax + ramp wide.
    const W = (2 * hwMax) / (1 - EDGE_RAMP / P);
    const ramp = (EDGE_RAMP * W) / P;
    const yc = (y0 + y1) / 2;
    const zc = (rho0 + rho1) / 2;
    const r = Math.atan2(-dRho, dy) / DEG; // Bedrock X rotation that lays +y along the meridian
    return { b, w0, w1, W, h, yc, zc, r, ramp, hwMin, hwMax, xLeft: hwMin - W, xRight: hwMin };
}

export const FACETS = Array.from({ length: B }, (_, b) => bandFacet(b));

export function yawOf(s) {
    return (s * 360) / N;
}

// The model-space point of a spot on facet (b, s): lx across it (0 = its meridian), t up it
// (0 = bottom edge, 1 = top edge).
export function facetPoint(b, s, lx, t) {
    const f = FACETS[b];
    const local = { x: lx, y: f.yc - f.h / 2 + t * f.h, z: f.zc };
    const d = rotX({ x: local.x, y: local.y - f.yc, z: 0 }, f.r);
    return rotY({ x: d.x, y: f.yc + d.y, z: f.zc + d.z }, yawOf(s));
}

// How much of the fog at (lx, t) this facet draws (0..1).
//  +x side: full up to hwMin - ramp, fading to 0 at hwMin (the rectangle's edge). The next facet
//           draws the rest: 1 minus this, mirrored across the seam at hw(t).
//  -x side: the complement of the previous facet's +x fade, mirrored here: full up to e = hw - hwMin
//           past the seam at -hw (the previous facet's undrawn sliver), then fading to 0 over ramp.
// Near a pole, where the facet is narrower than the ramps, the two fades overlap and multiply.
export function edgeCover(b, lx, t) {
    const f = FACETS[b];
    const hw = (f.w0 + t * (f.w1 - f.w0)) / 2;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const out = clamp01((f.hwMin - lx) / f.ramp);
    const inStart = -2 * hw + f.hwMin; // full from here on towards +x
    const inn = clamp01((lx - inStart + f.ramp) / f.ramp);
    return out * inn;
}

// Texture atlas: one P x P region per (band, variant, face); face 0 = north (inner), 1 = south (outer).
export const ATLAS_W = V * 2 * P;
export const ATLAS_H = B * P;

export function regionOf(b, v, face) {
    return { u: (v * 2 + face) * P, v: (B - 1 - b) * P };
}

// Where along the facet texture column u (0..1) lands, for the given face.
export function uToLx(b, face, uf) {
    const f = FACETS[b];
    return face === 0 ? f.xLeft + uf * f.W : f.xRight - uf * f.W;
}

// Texel (i, j) of a region -> (lx, t) on its facet, for the given face.
export function texelToFacet(b, face, i, j) {
    return { lx: uToLx(b, face, (i + 0.5) / P), t: 1 - (j + 0.5) / P };
}

// Draw order: every inner face, then every outer face (so, in a renderer that ignored the material's
// states, the far wall is drawn before the near one). Outer faces from the first facet to the last:
// seen from outside, facet s+1's -x margin lies just in FRONT of facet s's fade-out strip, so it must
// come after it. Inner faces from the last to the first: seen from inside that margin lies just
// BEHIND the strip, so it must come first. (With the material as written, order does not matter.)
export function drawOrder() {
    const out = [];
    for (let s = N - 1; s >= 0; s--) out.push({ face: 0, s });
    for (let s = 0; s < N; s++) out.push({ face: 1, s });
    return out;
}

// The Bedrock geometry: root, then one bone per (face, facet column) in drawOrder().
export function geometry() {
    const bones = [{ name: "root", pivot: [0, 0, 0] }];
    for (const { face, s } of drawOrder()) {
        const cubes = FACETS.map((f) => {
            const reg = regionOf(f.b, s % V, face);
            return {
                origin: [round(f.xLeft), round(f.yc - f.h / 2), round(f.zc)],
                size: [round(f.W), round(f.h), 0],
                pivot: [0, round(f.yc), round(f.zc)],
                rotation: [round(f.r), 0, 0],
                uv: { [face === 0 ? "north" : "south"]: { uv: [reg.u, reg.v], uv_size: [P, P] } },
            };
        });
        bones.push({ name: `${face === 0 ? "in" : "out"}${s}`, parent: "root", pivot: [0, 0, 0], rotation: [0, round(yawOf(s)), 0], cubes });
    }
    const bounds = 2 * MAX_RADIUS_BLOCKS + 4;
    return {
        format_version: "1.12.0",
        "minecraft:geometry": [
            {
                description: {
                    identifier: "geometry.sg_fog_dome",
                    texture_width: ATLAS_W,
                    texture_height: ATLAS_H,
                    visible_bounds_width: bounds,
                    visible_bounds_height: bounds,
                    visible_bounds_offset: [0, 0, 0],
                },
                bones,
            },
        ],
    };
}
