// tools/sorcery/draw_scythe.mjs - "Sevenfold Echo", the Hollowborn sorcery scythe (sg:sorc_scythe).
// One model description drives everything, so the geometry and its texture cannot drift apart:
//   RP/models/entity/sorc/sorc_scythe.geo.json  geometry.sg_sorc_scythe - cubes only, per-face UV, 64x64
//   RP/textures/sorc/sorc_scythe.png            the model texture (palette pixel art)
//   RP/textures/items/sorc/sorc_scythe.png      32x32 inventory icon
// Model space copies the Crusader battleaxe so its proven hold animations fit: the haft runs along +Y with the hand
// at y = 0, x is the thin axis, and the blade lies in the YZ plane reaching toward -Z (the battleaxe's main-bit side).
// The blade is cut into 1-px columns, so each column's texels read the same whichever way the game runs U on a face.
// Usage (from the pack root): node tools/sorcery/draw_scythe.mjs [--ascii]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG, setPixel } from "../img.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_GEO = "RP/models/entity/sorc/sorc_scythe.geo.json";
const OUT_TEX = "RP/textures/sorc/sorc_scythe.png";
const OUT_ICON = "RP/textures/items/sorc/sorc_scythe.png";

// ---- palette ----------------------------------------------------------------------------------------------------
const PAL = {
    // hollow-stone: pale, cool grey
    s0: [52, 54, 64], s1: [88, 92, 104], s2: [122, 127, 140], s3: [156, 161, 173], s4: [186, 191, 201], s5: [216, 220, 228], s6: [238, 241, 246],
    // echo glow: deep cyan to white; gs is the faint cyan-grey halo just inside the cutting edge
    g0: [20, 76, 90], g1: [38, 132, 150], g2: [72, 196, 214], g3: [146, 236, 248], g4: [228, 253, 255], gs: [178, 214, 222],
    // haft: violet-black wood
    h0: [18, 14, 24], h1: [32, 26, 40], h2: [46, 38, 56], h3: [62, 52, 74], h4: [84, 72, 100],
    // grip cloth: mist grey
    c0: [40, 42, 50], c1: [66, 70, 80], c2: [94, 99, 110], c3: [124, 129, 140],
    // crying-obsidian charm - the class colour (light purple) lives in its tears
    o0: [14, 8, 22], o1: [32, 17, 50], o2: [56, 29, 88], o3: [150, 72, 230], o4: [228, 152, 255],
    // the grey nothing behind the door, mist pooling at the threshold
    m0: [84, 86, 98], m1: [126, 129, 142], m2: [172, 176, 188],
    // chain, icon outline
    i0: [34, 36, 44], i1: [70, 74, 84], i2: [118, 124, 136], ol: [22, 16, 30],
};
const rgba = (k) => (k === "_" ? [0, 0, 0, 0] : [...PAL[k], 255]);
const GLOW = new Set(["g2", "g3", "g4"]);

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), a | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---- the crescent: cells within half the local thickness of a cubic Bezier spine -----------------------------------
function bezier(P, t) {
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((k) => w.reduce((s, wi, i) => s + wi * P[i][k], 0));
}
function bezierTangent(P, t) {
    const u = 1 - t;
    const w = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t];
    return [0, 1].map((k) => w.reduce((s, wi, i) => s + wi * P[i][k], 0));
}
// Returns Map "a,b" -> { a, b, t, f }: f = signed distance across the blade in half-thicknesses, + = outer spine
// side, - = inner cutting edge. `outerSign` says which side of travel is outer in this coordinate system.
function crescent(P, thick, box, outerSign) {
    const S = [];
    for (let i = 0; i <= 600; i++) S.push({ t: i / 600, p: bezier(P, i / 600), d: bezierTangent(P, i / 600) });
    const probe = (a, b) => {
        const q = [a + 0.5, b + 0.5];
        let best = S[0];
        let bd = Infinity;
        for (const s of S) {
            const d = (q[0] - s.p[0]) ** 2 + (q[1] - s.p[1]) ** 2;
            if (d < bd) [bd, best] = [d, s];
        }
        const half = thick(best.t) / 2;
        const dist = Math.sqrt(bd);
        const cross = best.d[0] * (q[1] - best.p[1]) - best.d[1] * (q[0] - best.p[0]);
        return { a, b, t: best.t, dist, half, f: Math.max(-1, Math.min(1, (outerSign * Math.sign(cross) * dist) / half)) };
    };
    const cells = new Map();
    for (let a = box[0]; a <= box[2]; a++) {
        for (let b = box[1]; b <= box[3]; b++) {
            const c = probe(a, b);
            if (c.dist <= c.half) cells.set(`${a},${b}`, c);
        }
    }
    // Cells touching only at a corner would render as separate floating cubes: bridge each such pair with the
    // in-box neighbour that lies closer to the spine.
    const inBox = (a, b) => a >= box[0] && a <= box[2] && b >= box[1] && b <= box[3];
    for (const c of [...cells.values()]) {
        for (const [da, db] of [[1, 1], [1, -1]]) {
            if (!cells.has(`${c.a + da},${c.b + db}`) || cells.has(`${c.a + da},${c.b}`) || cells.has(`${c.a},${c.b + db}`)) continue;
            const options = [probe(c.a + da, c.b), probe(c.a, c.b + db)].filter((o) => inBox(o.a, o.b));
            if (!options.length) continue;
            const pick = options.reduce((p, q) => (q.dist < p.dist ? q : p));
            cells.set(`${pick.a},${pick.b}`, pick);
        }
    }
    return cells;
}
// Colours every cell: rim and glowing edge on the boundary, a faint halo inside the edge, lit spine, speckled
// hollow-stone body, and `runes` echo runes (the seven voices) spaced along the middle.
function paintCrescent(cells, P, thick, outerSign, solid, runes, seed) {
    const rand = rng(seed);
    const has = (a, b) => cells.has(`${a},${b}`) || solid(a, b);
    for (const c of cells.values()) {
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([da, db]) => !has(c.a + da, c.b + db));
        // the cutting edge and the last stretch of the point glow; the spine keeps a dark rim
        if (edge) c.key = c.f < 0 || c.t > 0.86 ? ((c.a + c.b) % 3 === 0 ? "g3" : "g4") : c.t < 0.08 ? "s2" : "s1";
        else if (c.f < -0.5) c.key = "gs";
        else if (c.f >= 0.45) c.key = "s5";
        else if (c.f >= 0.1) c.key = "s4";
        else c.key = rand() < 0.05 ? "s2" : "s3";
        c.edge = edge;
    }
    let placed = 0;
    for (let k = 0; k < runes.count; k++) {
        const t = runes.from + (k * (runes.to - runes.from)) / (runes.count - 1);
        const p = bezier(P, t);
        const d = bezierTangent(P, t);
        const len = Math.hypot(d[0], d[1]);
        const n = outerSign < 0 ? [d[1] / len, -d[0] / len] : [-d[1] / len, d[0] / len];
        for (const off of [0.12, 0, 0.24, -0.1]) {
            const q = [p[0] + n[0] * off * thick(t), p[1] + n[1] * off * thick(t)];
            const c = cells.get(`${Math.floor(q[0])},${Math.floor(q[1])}`);
            if (c && !c.edge && !c.rune && c.key !== "gs") {
                c.key = k % 2 ? "g3" : "g4";
                c.rune = true;
                placed++;
                break;
            }
        }
    }
    return placed;
}

// ---- model blade, in (z, y): leaves the head at -Z, arcs up, then hooks down toward the grip ----------------------
const BLADE_SPINE = [[-1.5, 22.3], [-7.5, 27.6], [-14.5, 27.2], [-18.5, 14.5]];
const bladeThick = (t) => 7.4 * Math.pow(1 - t, 0.9) + 0.6;
const HEAD = { z0: -2, z1: 2, y0: 19, y1: 25 };
const inHead = (z, y) => z >= HEAD.z0 && z < HEAD.z1 && y >= HEAD.y0 && y < HEAD.y1;
const blade = crescent(BLADE_SPINE, bladeThick, [-24, 0, -3, 34], -1);
const runesPlaced = paintCrescent(blade, BLADE_SPINE, bladeThick, -1, inHead, { count: 7, from: 0.15, to: 0.74 }, 7);
if (runesPlaced !== 7) throw new Error(`only ${runesPlaced} of the 7 echo runes fit on the blade`);

const zs = [...blade.values()].map((c) => c.a);
const ys = [...blade.values()].map((c) => c.b);
const B = { zMin: Math.min(...zs), zMax: Math.max(...zs), yMin: Math.min(...ys), yMax: Math.max(...ys) };

// ---- texture atlas (64x64): every region is listed here and checked for overlap below --------------------------
const TEX = blank(64, 64);
const regions = [];
const region = (name, x, y, w, h) => (regions.push({ name, x, y, w, h }), { x, y, w, h });
const R = {
    blade: region("blade", 0, 0, B.zMax - B.zMin + 1, B.yMax - B.yMin + 1),
    haft: region("haft", 20, 0, 2, 27),
    wrap: region("wrap", 23, 0, 12, 6),
    headEW: region("headEW", 23, 7, 4, 6),
    headNS: region("headNS", 28, 7, 3, 6),
    headUp: region("headUp", 32, 7, 3, 4),
    headDn: region("headDn", 36, 7, 3, 4),
    collar: region("collar", 23, 14, 4, 1),
    collarGlow: region("collarGlow", 23, 16, 4, 1),
    collarCap: region("collarCap", 28, 14, 4, 4),
    ringGlow: region("ringGlow", 33, 14, 3, 1),
    ring: region("ring", 33, 16, 3, 1),
    ringCap: region("ringCap", 37, 14, 3, 3),
    crystal: region("crystal", 23, 19, 4, 4),
    capSide: region("capSide", 28, 19, 2, 1),
    capTop: region("capTop", 31, 19, 2, 2),
    finial: region("finial", 34, 19, 1, 2),
    chain: region("chain", 36, 19, 1, 4),
    doorEW: region("doorEW", 40, 0, 4, 6),
    doorNS: region("doorNS", 45, 0, 1, 6),
    doorUp: region("doorUp", 47, 0, 1, 4),
    doorDn: region("doorDn", 49, 0, 1, 4),
};
for (const a of regions) {
    if (a.x < 0 || a.y < 0 || a.x + a.w > 64 || a.y + a.h > 64) throw new Error(`region ${a.name} leaves the 64x64 texture`);
    for (const b of regions) {
        if (a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) throw new Error(`regions ${a.name} and ${b.name} overlap`);
    }
}
// Paints rows of space-separated palette keys ("_" = transparent) into a region.
function paint(r, rows) {
    rows.forEach((row, v) => row.trim().split(/\s+/).forEach((k, u) => setPixel(TEX, r.x + u, r.y + v, rgba(k))));
}

// blade: painted exactly as the side view shows it (u = z - zMin, v = yMax - y)
for (const c of blade.values()) setPixel(TEX, R.blade.x + c.a - B.zMin, R.blade.y + B.yMax - c.b, rgba(c.key));

// haft: violet-black wood, lit texel + shade texel, grain, and faint echo inlay spiralling up the upper haft
{
    const rand = rng(11);
    for (let v = 0; v < 27; v++) {
        const y = 18 - v;
        let left = rand() < 0.2 ? "h4" : "h3";
        let right = rand() < 0.25 ? "h1" : "h2";
        if (y >= 5 && y <= 17 && (y - 5) % 4 === 0) [left, right] = (y - 5) % 8 === 0 ? ["g1", right] : [left, "g1"];
        if (y === -6 || y === -7) [left, right] = ["h2", "h1"];
        paint({ x: R.haft.x, y: R.haft.y + v }, [`${left} ${right}`]);
    }
}
// grip: diagonal cloth bands that run on round all four faces
{
    const band = ["c0", "c1", "c2", "c3"];
    const rows = [];
    for (let v = 0; v < 6; v++) rows.push(Array.from({ length: 12 }, (_, u) => band[(u + v) % 4]).join(" "));
    paint(R.wrap, rows);
}
// head: hollow-stone with a glowing door-slit on each flat side, mist pooling bright at its foot
paint(R.headEW, ["s5 s5 s5 s4", "s4 g1 g1 s3", "s4 g2 g2 s3", "s4 g3 g3 s2", "s4 g4 g4 s2", "s2 s1 s1 s1"]);
paint(R.headNS, ["s5 s5 s4", "s4 s3 s3", "s4 s3 s2", "s4 s2 s3", "s3 s3 s2", "s1 s1 s1"]);
paint(R.headUp, ["s6 s5 s4", "s5 s5 s4", "s5 s4 s4", "s4 s4 s3"]);
paint(R.headDn, ["s2 s2 s1", "s2 s1 s1", "s2 s1 s1", "s1 s1 s0"]);
// collars and rings
paint(R.collar, ["s3 s5 s4 s2"]);
paint(R.collarGlow, ["s3 g3 g4 s2"]);
paint(R.collarCap, ["s5 s5 s4 s4", "s5 s3 s3 s3", "s4 s3 s3 s2", "s4 s3 s2 s2"]);
paint(R.ringGlow, ["s4 g3 s2"]);
paint(R.ring, ["s4 s3 s2"]);
paint(R.ringCap, ["s5 s4 s4", "s4 s3 s3", "s4 s3 s2"]);
// echo crystal (pommel, back gem): bright core top-left, deep cyan at the foot
paint(R.crystal, ["g4 g4 g3 g2", "g3 g4 g3 g1", "g2 g3 g2 g1", "g1 g2 g1 g0"]);
paint(R.capSide, ["s5 s3"]);
paint(R.capTop, ["s6 s5", "s5 s4"]);
paint(R.finial, ["g4", "g2"]);
paint(R.chain, ["i2", "i0", "i2", "i1"]);
// the charm: a crying-obsidian Door With No House, arched (transparent corners), grey mist inside, one violet tear
paint(R.doorEW, ["_ o2 o2 _", "o1 m0 m0 o2", "o2 m0 m1 o3", "o1 m1 m1 o4", "o2 m2 m2 o1", "o0 o2 o1 o0"]);
paint(R.doorNS, ["_", "o2", "o1", "o3", "o1", "o0"]);
paint(R.doorUp, ["_", "o2", "o2", "_"]);
paint(R.doorDn, ["o0", "o0", "o0", "o0"]);

// ---- geometry --------------------------------------------------------------------------------------------------
const uvAt = (r, u, v, w, h) => ({ uv: [r3(r.x + u), r3(r.y + v)], uv_size: [w, h] });
// faces: { north|east|south|west|up|down: uv } ; `sides` = the same uv on all four side faces
const sides = (uv) => ({ north: uv, east: uv, south: uv, west: uv });
const cube = (origin, size, uv) => ({ origin: origin.map(r3), size: size.map(r3), uv });

const haftCubes = [
    cube([-1, -8, -1], [2, 27, 2], sides(uvAt(R.haft, 0, 0, 2, 27))),
    cube([-1.5, -3, -1.5], [3, 6, 3], {
        north: uvAt(R.wrap, 0, 0, 3, 6), east: uvAt(R.wrap, 3, 0, 3, 6), south: uvAt(R.wrap, 6, 0, 3, 6), west: uvAt(R.wrap, 9, 0, 3, 6),
    }),
    cube([-2, -4, -2], [4, 1, 4], { ...sides(uvAt(R.collar, 0, 0, 4, 1)), up: uvAt(R.collarCap, 0, 0, 4, 4), down: uvAt(R.collarCap, 0, 0, 4, 4) }),
    cube([-2, 3, -2], [4, 1, 4], { ...sides(uvAt(R.collar, 0, 0, 4, 1)), up: uvAt(R.collarCap, 0, 0, 4, 4), down: uvAt(R.collarCap, 0, 0, 4, 4) }),
    cube([-1.5, 10, -1.5], [3, 1, 3], { ...sides(uvAt(R.ringGlow, 0, 0, 3, 1)), up: uvAt(R.ringCap, 0, 0, 3, 3), down: uvAt(R.ringCap, 0, 0, 3, 3) }),
    cube([-2, 18, -2], [4, 1, 4], { ...sides(uvAt(R.collarGlow, 0, 0, 4, 1)), up: uvAt(R.collarCap, 0, 0, 4, 4), down: uvAt(R.collarCap, 0, 0, 4, 4) }),
    cube([-1.5, -9, -1.5], [3, 1, 3], { ...sides(uvAt(R.ring, 0, 0, 3, 1)), up: uvAt(R.ringCap, 0, 0, 3, 3), down: uvAt(R.ringCap, 0, 0, 3, 3) }),
    cube([-1, -11, -1], [2, 2, 2], { ...sides(uvAt(R.crystal, 0, 0, 2, 2)), down: uvAt(R.crystal, 1, 1, 2, 2) }),
    cube([-0.5, -12, -0.5], [1, 1, 1], { ...sides(uvAt(R.crystal, 0, 0, 1, 1)), down: uvAt(R.crystal, 1, 0, 1, 1) }),
];
const headCubes = [
    cube([-1.5, HEAD.y0, HEAD.z0], [3, HEAD.y1 - HEAD.y0, HEAD.z1 - HEAD.z0], {
        north: uvAt(R.headNS, 0, 0, 3, 6), south: uvAt(R.headNS, 0, 0, 3, 6), east: uvAt(R.headEW, 0, 0, 4, 6), west: uvAt(R.headEW, 0, 0, 4, 6),
        up: uvAt(R.headUp, 0, 0, 3, 4), down: uvAt(R.headDn, 0, 0, 3, 4),
    }),
    cube([-1, 25, -1], [2, 1, 2], { ...sides(uvAt(R.capSide, 0, 0, 2, 1)), up: uvAt(R.capTop, 0, 0, 2, 2) }),
    cube([-0.5, 26, -0.5], [1, 2, 1], { ...sides(uvAt(R.finial, 0, 0, 1, 2)), up: uvAt(R.finial, 0, 0, 1, 1) }),
    cube([-1, 21, 2], [2, 2, 1], {
        south: uvAt(R.crystal, 0, 0, 2, 2), east: uvAt(R.crystal, 2, 0, 1, 2), west: uvAt(R.crystal, 2, 0, 1, 2),
        up: uvAt(R.crystal, 0, 0, 2, 1), down: uvAt(R.crystal, 0, 3, 2, 1),
    }),
];
// blade: one cube per vertical run of cells in each 1-px column; the thicker spine (2 px) rides the outer rows
function columnCubes(pick, x0, width) {
    const cols = new Map();
    for (const c of blade.values()) if (pick(c)) (cols.get(c.a) ?? cols.set(c.a, []).get(c.a)).push(c.b);
    const out = [];
    for (const [z, list] of [...cols].sort((p, q) => p[0] - q[0])) {
        list.sort((p, q) => p - q);
        for (let i = 0; i < list.length; ) {
            let j = i;
            while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
            const [y0, y1] = [list[i], list[j]];
            const col = z - B.zMin;
            const face = uvAt(R.blade, col, B.yMax - y1, 1, y1 - y0 + 1);
            out.push(cube([x0, y0, z], [width, y1 - y0 + 1, 1], {
                ...sides(face), up: uvAt(R.blade, col, B.yMax - y1, 1, 1), down: uvAt(R.blade, col, B.yMax - y0, 1, 1),
            }));
            i = j + 1;
        }
    }
    return out;
}
const bladeCubes = [...columnCubes(() => true, -0.5, 1), ...columnCubes((c) => c.f >= 0.15 && c.t <= 0.72, -1, 2)];

// the charm hangs on a short chain from the blade's underside, inside the crescent
const CHAIN_Z = -6;
const chainTop = Math.min(...[...blade.values()].filter((c) => c.a === CHAIN_Z - 1 || c.a === CHAIN_Z).map((c) => c.b));
const charmCubes = [
    cube([-0.5, chainTop - 4, CHAIN_Z - 0.5], [1, 4, 1], sides(uvAt(R.chain, 0, 0, 1, 4))),
    cube([-0.5, chainTop - 10, CHAIN_Z - 2], [1, 6, 4], {
        east: uvAt(R.doorEW, 0, 0, 4, 6), west: uvAt(R.doorEW, 0, 0, 4, 6), north: uvAt(R.doorNS, 0, 0, 1, 6), south: uvAt(R.doorNS, 0, 0, 1, 6),
        up: uvAt(R.doorUp, 0, 0, 1, 4), down: uvAt(R.doorDn, 0, 0, 1, 4),
    }),
];

const geo = {
    format_version: "1.16.0",
    "minecraft:geometry": [{
        description: {
            identifier: "geometry.sg_sorc_scythe", texture_width: 64, texture_height: 64,
            visible_bounds_width: 3, visible_bounds_height: 3.5, visible_bounds_offset: [0, 0.5, 0],
        },
        // The bound bone OWNS the haft cubes, like every Crusader attachable that works in game. With an empty
        // bound root (the first version: root_item with no cubes, haft as its child) the game drew the scythe with
        // neither the hand binding nor the root's hold animation - the owner's first-person screenshot is exactly
        // that model on the player's centre line, eye inside the head (tools/holds/sorc_scythe_fpcam.mjs shot).
        bones: [
            { name: "root_item", pivot: [0, 0, 0], binding: "q.item_slot_to_bone_name(c.item_slot)", cubes: haftCubes },
            { name: "head", parent: "root_item", pivot: [0, HEAD.y0, 0], cubes: headCubes },
            { name: "blade", parent: "head", pivot: [0, 22, -2], cubes: bladeCubes },
            { name: "charm", parent: "head", pivot: [0, chainTop, CHAIN_Z], cubes: charmCubes },
        ],
    }],
};
const compact = (json) => json
    .replace(/\[\s*(-?[\d.]+(?:,\s*-?[\d.]+)*)\s*\]/g, (_, inner) => `[${inner.split(/,\s*/).join(", ")}]`)
    .replace(/\{\s*"uv": (\[[^\]]*\]),\s*"uv_size": (\[[^\]]*\])\s*\}/g, '{"uv": $1, "uv_size": $2}');

// ---- icon (32x32): the same weapon on the diagonal, pommel bottom-left, blade sweeping over the top ----------------
function drawIcon() {
    const N = 32;
    const grid = Array.from({ length: N }, () => Array(N).fill(null));
    const put = (x, y, k) => x >= 0 && y >= 0 && x < N && y < N && (grid[y][x] = k);
    // axis through pixel centres on x + y = 32.5 gives a clean 2-px band; `a` runs along it, `r` > 0 = upper-left (lit)
    const A0 = [4.5, 28];
    const S = Math.SQRT1_2;
    const along = (x, y) => (x + 0.5 - A0[0]) * S - (y + 0.5 - A0[1]) * S;
    const across = (x, y) => -(x + 0.5 - A0[0]) * S - (y + 0.5 - A0[1]) * S;
    const at = (a, r) => [A0[0] + (a - r) * S, A0[1] - (a + r) * S];
    // blade: leaves the head's upper-left face, sweeps left along the top and hooks down (drawn first)
    const P = [[19.7, 10.1], [15.2, 2.9], [7.5, 1.8], [3.0, 10.5]];
    const thick = (t) => 3.9 * Math.pow(1 - t, 0.8) + 0.6;
    const cells = crescent(P, thick, [0, 0, N - 1, N - 1], +1);
    paintCrescent(cells, P, thick, +1, () => false, { count: 5, from: 0.2, to: 0.7 }, 3);
    for (const c of cells.values()) put(c.a, c.b, c.key);
    const stone = (r) => (r > 0.7 ? "s5" : r > 0 ? "s4" : r > -0.7 ? "s3" : "s2");
    const grip = (a, r) => ["c3", "c2", "c1", "c2"][Math.floor(a * 1.42 + (r > 0 ? 0 : 1)) % 4];
    // [from, to, max |r|, colour(a, r)] along the axis, first match wins
    const FEATURES = [
        [-1.6, 1.2, 1.5, (a, r) => (Math.abs(r) + Math.abs(a + 0.2) * 0.8 >= 1.5 ? null : a < -0.4 ? "g4" : r > 0 ? "g3" : "g2")], // pommel crystal
        [1.2, 2.2, 1.1, (a, r) => stone(r)], // pommel cap
        [4.3, 5.3, 1.1, (a, r) => stone(r)], // lower collar
        [5.3, 9.4, 1.1, grip], // cloth grip
        [9.4, 10.4, 1.1, (a, r) => stone(r)], // upper collar
        [14.6, 15.5, 1.1, (a, r) => (Math.abs(r) < 0.5 ? "g3" : stone(r))], // echo ring
        [20.6, 21.6, 1.2, (a, r) => (Math.abs(r) < 0.5 ? "g4" : stone(r))], // neck collar
        [21.6, 25.4, 1.6, (a, r) => (Math.abs(r) < 0.4 && a > 22.3 && a < 24.8 ? (a < 23.2 ? "g4" : "g2") : stone(r - 1.2))], // head
        [25.4, 26.3, 0.8, (a, r) => stone(r)], // cap
        [26.3, 28.4, 0.5, (a) => (a > 27.4 ? "g4" : "g3")], // finial
        [2.2, 20.6, 0.5, (a, r) => (r > 0 ? "h3" : "h2")], // haft
    ];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const a = along(x, y);
            const r = across(x, y);
            const f = FEATURES.find(([a0, a1, rm]) => a >= a0 && a < a1 && Math.abs(r) < rm);
            const k = f && f[3](a, r);
            if (k) put(x, y, k);
        }
    }
    // echo inlay on the upper haft
    for (const a of [12.2, 17.8]) {
        const [x, y] = at(a, 0.3).map(Math.floor);
        put(x, y, "g1");
    }
    // the charm: a short chain from the blade's underside, then the little crying-obsidian door, inside the curve
    const CX = 10;
    const low = Math.max(...[...cells.values()].filter((c) => c.a === CX).map((c) => c.b));
    for (let i = 1; i <= 3; i++) put(CX, low + i, i % 2 ? "i2" : "i1");
    const door = ["_ o2 o2 _", "o1 m0 m0 o2", "o2 m1 m1 o3", "o1 m1 m2 o4", "o0 m2 m2 o0"];
    door.forEach((row, dy) => row.split(" ").forEach((k, dx) => k !== "_" && put(CX - 1 + dx, low + 4 + dy, k)));
    // outline: dark violet, or deep cyan where it borders the glow so the glow seems to bleed
    const img = blank(N, N);
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            let k = grid[y][x];
            if (!k) {
                const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => grid[y + dy]?.[x + dx]).filter(Boolean);
                if (nb.length) k = nb.some((n) => GLOW.has(n)) ? "g0" : "ol";
            }
            if (k) setPixel(img, x, y, rgba(k));
        }
    }
    return img;
}

// ---- write -------------------------------------------------------------------------------------------------------
function write(rel, data) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
}
write(OUT_GEO, compact(JSON.stringify(geo, null, "\t")) + "\n");
write(OUT_TEX, encodePNG(TEX));
write(OUT_ICON, encodePNG(drawIcon()));

const count = haftCubes.length + headCubes.length + bladeCubes.length + charmCubes.length;
console.log(`sorc_scythe: ${count} cubes (blade ${bladeCubes.length}), blade z ${B.zMin}..${B.zMax} y ${B.yMin}..${B.yMax}, chain top y ${chainTop}, runes ${runesPlaced}`);
if (process.argv.includes("--ascii")) {
    for (let y = B.yMax + 3; y >= B.yMin - 1; y--) {
        let line = `${String(y).padStart(3)} `;
        for (let z = B.zMin - 1; z <= 3; z++) {
            const c = blade.get(`${z},${y}`);
            line += c ? (c.rune ? "*" : c.key.startsWith("g") ? "~" : c.f >= 0.15 && c.t <= 0.72 ? "S" : "#") : inHead(z, y) ? "H" : z >= -1 && z < 1 && y < HEAD.y0 ? "|" : ".";
        }
        console.log(line);
    }
}
