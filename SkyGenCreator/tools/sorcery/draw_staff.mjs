// tools/sorcery/draw_staff.mjs - "The Vesper Lamp", the Starwright's sorcery staff (sg:sorc_staff).
// A midnight-lacquer lamppost in miniature: a starry, brass-banded shaft with a ladder-rest crossbar, a lantern
// of four dark iron posts on a brass floor under a stepped night-blue roof, a caged fallen star (white-hot core
// in three crossed eight-point star planes, warm white/gold - lamplight, not fire), a star finial, and three
// star motes on an orbit bone. The hold animations spin the star and the orbit.
//
// This one script owns the cube list, the per-face UV packing, the 64x64 texture and the 32x32 icon, so the
// geometry's UVs and the painted atlas can never drift apart. Run from anywhere:
//   node tools/sorcery/draw_staff.mjs
// Writes RP/models/entity/sorc/sorc_staff.geo.json, RP/textures/sorc/sorc_staff.png,
//        RP/textures/items/sorc/sorc_staff.png
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT_GEO = "RP/models/entity/sorc/sorc_staff.geo.json";
const OUT_TEX = "RP/textures/sorc/sorc_staff.png";
const OUT_ICON = "RP/textures/items/sorc/sorc_staff.png";
const TEX = 64;

// ---------------------------------------------------------------- palette (RGB)
const PAL = {
    // midnight lacquer / enamel
    n0: [7, 9, 28], n1: [13, 18, 54], n2: [22, 31, 88], n3: [35, 50, 124], n4: [56, 78, 166], n5: [96, 122, 206],
    // brass
    b0: [54, 33, 14], b1: [100, 64, 24], b2: [152, 104, 38], b3: [202, 150, 58], b4: [238, 198, 98], b5: [255, 238, 172],
    // starlight (warm white -> gold), no reds: this is lamplight, not fire
    s0: [255, 170, 36], s1: [255, 198, 58], s2: [255, 224, 108], s3: [255, 243, 178], s4: [255, 255, 236],
    // lantern iron (the posts): near-black midnight so the star inside pops
    i0: [6, 7, 20], i1: [16, 20, 46], i2: [30, 38, 80], i3: [58, 72, 128],
    // grip wrap (dark navy cloth)
    g0: [10, 10, 26], g1: [20, 22, 50], g2: [32, 36, 78], g3: [48, 54, 108],
};

// ---------------------------------------------------------------- tiny helpers
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function hash(str) {
    let h = 2166136261;
    for (const c of str) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
function put(img, x, y, rgb, a = 255) {
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
    img.px.set([rgb[0], rgb[1], rgb[2], a], (y * img.w + x) * 4);
}

// ---------------------------------------------------------------- the model
// Units are model pixels; +Y runs up the staff. The hand holds the grip at the origin (same place the Crusader
// weapons put theirs), so the hold animations can rotate the bound root about [0,0,0] without moving the grip.
const P = PAL;
// The bound root owns the shaft cubes: every working attachable root in the pack (Crusader set, vanilla trident)
// carries cubes, and an empty bound bone looks to be drawn unbound in game (sorc-scythe's finding).
const BONES = [
    { name: "staff", pivot: [0, 0, 0], binding: "q.item_slot_to_bone_name(c.item_slot)" },
    { name: "lantern", parent: "staff", pivot: [0, 12, 0] },
    { name: "star", parent: "lantern", pivot: [0, 16, 0] },
    { name: "orbit", parent: "lantern", pivot: [0, 16, 0] },
];

// A solid cube: { bone, name, o: origin, s: size, mat, look?, rot?, piv? }
// A sprite plane: { bone, name, plane: "x"|"z"|"y", c: centre, w, h, tw, th, sprite }
//   "x" lies in the XY plane (seen from north/south), "z" in the ZY plane (seen from east/west), "y" in the XZ
//   plane (seen from above/below). Planes carry ONE textured face: entity_alphatest draws both sides, and a
//   second coplanar face would z-fight.
const PARTS = [
    // shaft, bottom to top
    { bone: "staff", name: "tip", o: [-0.5, -11, -0.5], s: [1, 1, 1], mat: "brass", look: "tip" },
    { bone: "staff", name:"ferrule", o: [-1.5, -10, -1.5], s: [3, 2, 3], mat: "brass" },
    { bone: "staff", name:"shaft_low", o: [-1, -8, -1], s: [2, 4, 2], mat: "lacquer" },
    { bone: "staff", name:"band_low", o: [-1.5, -4, -1.5], s: [3, 1, 3], mat: "brass" },
    { bone: "staff", name:"grip", o: [-1, -3, -1], s: [2, 6, 2], mat: "grip" },
    { bone: "staff", name:"band_high", o: [-1.5, 3, -1.5], s: [3, 1, 3], mat: "brass" },
    { bone: "staff", name:"shaft_up", o: [-1, 4, -1], s: [2, 6, 2], mat: "lacquer" },
    // the ladder rest: a lamppost crossbar with upturned ends
    { bone: "staff", name:"crossbar", o: [-3.5, 7, -0.5], s: [7, 1, 1], mat: "brass", look: "bar" },
    { bone: "staff", name:"rest_l", o: [-4.5, 7, -0.5], s: [1, 2, 1], mat: "brass", look: "rest" },
    { bone: "staff", name:"rest_r", o: [3.5, 7, -0.5], s: [1, 2, 1], mat: "brass", look: "rest" },
    { bone: "staff", name:"neck", o: [-1.5, 10, -1.5], s: [3, 1, 3], mat: "brass" },
    { bone: "staff", name:"cup", o: [-2, 11, -2], s: [4, 1, 4], mat: "brass" },
    // lantern
    { bone: "lantern", name: "floor", o: [-3, 12, -3], s: [6, 1, 6], mat: "brass", look: "floor" },
    { bone: "lantern", name: "post_nw", o: [-3, 13, -3], s: [1, 6, 1], mat: "iron" },
    { bone: "lantern", name: "post_ne", o: [2, 13, -3], s: [1, 6, 1], mat: "iron" },
    { bone: "lantern", name: "post_sw", o: [-3, 13, 2], s: [1, 6, 1], mat: "iron" },
    { bone: "lantern", name: "post_se", o: [2, 13, 2], s: [1, 6, 1], mat: "iron" },
    { bone: "lantern", name: "roof", o: [-3.5, 19, -3.5], s: [7, 1, 7], mat: "brass", look: "roof" },
    { bone: "lantern", name: "roof_mid", o: [-2.5, 20, -2.5], s: [5, 1, 5], mat: "enamel", look: "mid" },
    { bone: "lantern", name: "roof_top", o: [-1.5, 21, -1.5], s: [3, 1, 3], mat: "enamel", look: "top" },
    { bone: "lantern", name: "finial_x", plane: "x", c: [0, 23.5, 0], w: 3.5, h: 3.5, tw: 7, th: 7, sprite: "finial" },
    { bone: "lantern", name: "finial_z", plane: "z", c: [0, 23.5, 0], w: 3.5, h: 3.5, tw: 7, th: 7, sprite: "finial" },
    // the caged fallen star: a white-hot core where three eight-point star planes cross (one faces every way)
    { bone: "star", name: "core", o: [-0.5, 15.5, -0.5], s: [1, 1, 1], mat: "crystal" },
    { bone: "star", name: "star_x", plane: "x", c: [0, 16, 0], w: 5.5, h: 5.5, tw: 11, th: 11, sprite: "star" },
    { bone: "star", name: "star_z", plane: "z", c: [0, 16, 0], w: 5.5, h: 5.5, tw: 11, th: 11, sprite: "star" },
    { bone: "star", name: "star_y", plane: "y", c: [0, 16, 0], w: 5.5, h: 5.5, tw: 11, th: 11, sprite: "star" },
];
// three star motes, 120 degrees apart at different heights, orbiting the lantern
for (const [i, [ang, y]] of [[0, 17.5], [120, 14.5], [240, 16]].entries()) {
    const r = 5.25;
    const cx = Math.round(Math.cos((ang * Math.PI) / 180) * r * 100) / 100;
    const cz = Math.round(Math.sin((ang * Math.PI) / 180) * r * 100) / 100;
    PARTS.push({ bone: "orbit", name: `mote${i}_x`, plane: "x", c: [cx, y, cz], w: 2.5, h: 2.5, tw: 5, th: 5, sprite: "mote" });
    PARTS.push({ bone: "orbit", name: `mote${i}_z`, plane: "z", c: [cx, y, cz], w: 2.5, h: 2.5, tw: 5, th: 5, sprite: "mote" });
}

// ---------------------------------------------------------------- face painters
// Each painter fills a w x h rect at (x0, y0). `face` is north/south/east/west/up/down.
function ramp(w, hiAt = 0.4) {
    // brass colours across a 1-texel-tall band: dark ends, a bright glint 40% of the way along
    if (w === 1) return [P.b3];
    const out = [];
    const hi = Math.round((w - 1) * hiAt);
    for (let x = 0; x < w; x++) {
        if (x === hi) out.push(P.b4);
        else if (w >= 4 && (x === 0 || x === w - 1)) out.push(P.b2);
        else out.push(P.b3);
    }
    return out;
}

function paintBrass(img, x0, y0, w, h, face, part) {
    const look = part.look;
    if (face === "up" || face === "down") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
                let c;
                if (face === "down") c = edge ? P.b2 : P.b1;
                else if (w === 1 && h === 1) c = P.b4;
                else if (x === 0 || y === 0) c = P.b4; // lit bevel
                else if (x === w - 1 || y === h - 1) c = P.b2;
                else c = P.b3;
                put(img, x0 + x, y0 + y, c);
            }
        }
        // the lantern floor and the roof's underside are lit by the star
        if ((look === "floor" && face === "up") || (look === "roof" && face === "down")) {
            const cx = (w - 1) / 2;
            const cy = (h - 1) / 2;
            for (let y = 1; y < h - 1; y++) {
                for (let x = 1; x < w - 1; x++) {
                    const d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
                    const c = d < 1 ? P.s3 : d < 2 ? P.s1 : P.b4;
                    put(img, x0 + x, y0 + y, c);
                }
            }
        }
        return;
    }
    // side faces
    if (look === "rest") {
        // the crossbar's upturned ends: lit tip, shaded stem
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, y === 0 ? P.b4 : P.b2);
        return;
    }
    if (look === "tip") {
        put(img, x0, y0, P.b2);
        return;
    }
    const row = ramp(w);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = row[x];
            if (h > 1 && y === h - 1) c = c === P.b4 ? P.b3 : c === P.b3 ? P.b2 : P.b1; // underside shade
            put(img, x0 + x, y0 + y, c);
        }
    }
    // the roof's rim gets a bright glint along its top edge so the stepped roof reads from the side
    if (look === "roof") for (let x = 0; x < w; x++) put(img, x0 + x, y0, x === Math.round((w - 1) * 0.4) ? P.b5 : row[x]);
}

function paintLacquer(img, x0, y0, w, h, face, part) {
    if (face === "up" || face === "down") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, P.n1);
        return;
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = x === 0 ? P.n3 : P.n2;
            if (y === 0 || y === h - 1) c = x === 0 ? P.n2 : P.n1; // soft shadow under/over the brass bands
            put(img, x0 + x, y0 + y, c);
        }
    }
    // a scatter of painted stars - the shaft is a strip of night sky
    const rand = rng(hash(`${part.name}:${face}`));
    const count = Math.max(1, Math.floor(h / 3));
    const used = new Set();
    for (let i = 0; i < count; i++) {
        for (let tries = 0; tries < 12; tries++) {
            const x = Math.floor(rand() * w);
            const y = 1 + Math.floor(rand() * Math.max(1, h - 2));
            if (used.has(y) || used.has(y - 1) || used.has(y + 1)) continue;
            used.add(y);
            put(img, x0 + x, y0 + y, rand() < 0.4 ? P.s4 : P.s1);
            break;
        }
    }
}

function paintGrip(img, x0, y0, w, h, face) {
    if (face === "up" || face === "down") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, P.g1);
        return;
    }
    // wound cloth (alternating lit/shadowed turns) tied off with a gold binding in the middle
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let c = y % 2 === 0 ? (x === 0 ? P.g3 : P.g2) : x === 0 ? P.g1 : P.g0;
            if (y === h >> 1) c = x === 0 ? P.b3 : P.b2;
            put(img, x0 + x, y0 + y, c);
        }
    }
}

function paintEnamel(img, x0, y0, w, h, face, part) {
    if (face === "down") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, P.n1);
        return;
    }
    if (face === "up") {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
                let c = x === 0 || y === 0 ? P.n4 : P.n3;
                if (corner && part.look === "mid") c = P.b4; // gold studs on the roof corners
                put(img, x0 + x, y0 + y, c);
            }
        }
        if (part.look === "top") put(img, x0 + (w >> 1), y0 + (h >> 1), P.b3); // the finial's socket
        return;
    }
    // sides: night-blue with a gold stud in the middle of the wider step
    for (let x = 0; x < w; x++) {
        const mid = x === w >> 1;
        let c = mid ? P.n4 : x === 0 || x === w - 1 ? P.n2 : P.n3;
        if (part.look === "mid" && mid) c = P.b4;
        for (let y = 0; y < h; y++) put(img, x0 + x, y0 + y, c);
    }
}

function paintCrystal(img, x0, y0, w, h) {
    // faceted glow: white-hot upper corner, pale gold facets, deeper gold at the lower corner
    const grid = [
        [P.s4, P.s3],
        [P.s3, P.s2],
    ];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, grid[Math.min(y, 1)][Math.min(x, 1)]);
}

function paintIron(img, x0, y0, w, h, face) {
    // lantern posts: dark midnight iron with brass fittings where they meet the floor and the roof
    if (face === "up" || face === "down") {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, P.i1);
        return;
    }
    for (let y = 0; y < h; y++) {
        const c = y === 0 ? P.b3 : y === h - 1 ? P.b2 : y === 1 ? P.i3 : y < h / 2 + 1 ? P.i2 : P.i1;
        for (let x = 0; x < w; x++) put(img, x0 + x, y0 + y, c);
    }
}

// Sprites are alpha-cut: only the star shape is opaque.
function paintSprite(img, x0, y0, w, h, kind) {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    const tone = (v) => (v > 0.85 ? P.s4 : v > 0.66 ? P.s3 : v > 0.46 ? P.s2 : v > 0.26 ? P.s1 : P.s0);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            let v = 0;
            if (kind === "star") {
                // the caged star: long four-point arms, short diagonal arms, a bright diamond core
                if (dy === 0) v = 1 - dx / (cx + 1);
                else if (dx === 0) v = 1 - dy / (cy + 1);
                else if (dx + dy <= 2) v = 0.72;
                else if (dx === dy && dx <= 3) v = 0.52 - (dx - 2) * 0.2;
            } else {
                // a four-pointed twinkle
                if (dy === 0) v = 1 - dx / (cx + 1.2);
                else if (dx === 0) v = 1 - dy / (cy + 1.2);
                else if (dx + dy <= 2 && kind === "finial") v = 0.62;
            }
            if (v > 0.05) put(img, x0 + x, y0 + y, tone(v));
        }
    }
}

const PAINTERS = { brass: paintBrass, lacquer: paintLacquer, grip: paintGrip, enamel: paintEnamel, crystal: paintCrystal, iron: paintIron };

// ---------------------------------------------------------------- UV packing
// Face size in texels = the face's size in model units (1 texel per unit), [width, height].
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
const texels = (v) => Math.max(1, Math.ceil(v - 1e-6));

// Collect one request per distinct painted face (identical faces share a rect).
const requests = new Map(); // key -> { w, h, paint }
const cubeFaces = []; // per part: { part, faces: { face: key } }
for (const part of PARTS) {
    const faces = {};
    if (part.plane) {
        const key = `sprite:${part.sprite}:${part.tw}x${part.th}`;
        if (!requests.has(key)) requests.set(key, { w: part.tw, h: part.th, paint: (img, x, y) => paintSprite(img, x, y, part.tw, part.th, part.sprite) });
        faces[{ x: "north", z: "east", y: "up" }[part.plane]] = key;
    } else {
        for (const face of Object.keys(FACE_DIMS)) {
            const [fw, fh] = FACE_DIMS[face].map((axis) => texels(part.s[axis]));
            // shared looks: every post/crystal face is the same; lacquer faces differ per face (own star scatter)
            const shareName = part.mat === "lacquer" ? part.name : part.look ?? part.mat;
            const sideish = face === "up" || face === "down" ? face : "side";
            const key = part.mat === "lacquer" ? `lacquer:${shareName}:${face}:${fw}x${fh}` : `${part.mat}:${shareName}:${sideish}:${fw}x${fh}`;
            if (!requests.has(key)) {
                const painter = PAINTERS[part.mat];
                requests.set(key, { w: fw, h: fh, paint: (img, x, y) => painter(img, x, y, fw, fh, face, part) });
            }
            faces[face] = key;
        }
    }
    cubeFaces.push({ part, faces });
}

// Shelf packer, tallest first.
const order = [...requests.entries()].sort((a, b) => b[1].h - a[1].h || b[1].w - a[1].w);
let [penX, penY, shelfH] = [0, 0, 0];
for (const [, r] of order) {
    if (penX + r.w > TEX) {
        penX = 0;
        penY += shelfH;
        shelfH = 0;
    }
    r.u = penX;
    r.v = penY;
    penX += r.w;
    shelfH = Math.max(shelfH, r.h);
    if (penY + r.h > TEX) throw new Error(`texture atlas overflow at ${r.w}x${r.h}`);
}

// ---------------------------------------------------------------- paint the atlas
const tex = blank(TEX, TEX);
for (const [, r] of requests) r.paint(tex, r.u, r.v);

// ---------------------------------------------------------------- geometry JSON
const round = (v) => Math.round(v * 1000) / 1000;
const bones = BONES.map((b) => ({ ...b, cubes: [] }));
for (const { part, faces } of cubeFaces) {
    const bone = bones.find((b) => b.name === part.bone);
    const uv = {};
    for (const [face, key] of Object.entries(faces)) {
        const r = requests.get(key);
        uv[face] = { uv: [r.u, r.v], uv_size: [r.w, r.h] };
    }
    let cube;
    if (part.plane === "x") cube = { origin: [part.c[0] - part.w / 2, part.c[1] - part.h / 2, part.c[2]], size: [part.w, part.h, 0] };
    else if (part.plane === "z") cube = { origin: [part.c[0], part.c[1] - part.h / 2, part.c[2] - part.w / 2], size: [0, part.h, part.w] };
    else if (part.plane === "y") cube = { origin: [part.c[0] - part.w / 2, part.c[1], part.c[2] - part.h / 2], size: [part.w, 0, part.h] };
    else cube = { origin: part.o, size: part.s };
    cube.origin = cube.origin.map(round);
    cube.size = cube.size.map(round);
    if (part.rot) {
        cube.pivot = part.piv;
        cube.rotation = part.rot;
    }
    cube.uv = uv;
    bone.cubes.push(cube);
}
for (const b of bones) if (!b.cubes.length) delete b.cubes;

// format 1.16.0: the first version with bone "binding" (the root follows the hand's item slot)
const description = { identifier: "geometry.sg_sorc_staff", texture_width: TEX, texture_height: TEX, visible_bounds_width: 3.5, visible_bounds_height: 4, visible_bounds_offset: [0, 1, 0] };
const geo = { format_version: "1.16.0", "minecraft:geometry": [{ description, bones }] };

// ---------------------------------------------------------------- 32x32 inventory icon
// Drawn on the 45-degree lattice: s = x + y runs across the staff, t = x - y runs along it (bottom-left butt,
// top-right lantern), so every edge is a clean diagonal. The staff body gets a dark outline; the light (caged
// star, finial, motes) is drawn after it, unoutlined, so it reads as glow.
function drawIcon() {
    const N = 32;
    const img = blank(N, N);
    const S0 = 31.5; // axis centre (between s = 31 and s = 32)
    const body = new Uint8Array(N * N);
    const at = (s, t) => [(s + t) / 2, (s - t) / 2];
    const plot = (x, y, c, isBody = true) => {
        if (x < 0 || y < 0 || x >= N || y >= N) return;
        put(img, x, y, c);
        if (isBody) body[y * N + x] = 1;
    };
    // profile along the staff: [t0, t1, K (max |k|), kind]
    const PROFILE = [
        [-30, -29, 0.5, "tip"],
        [-28, -25, 1.5, "brass"],
        [-24, -17, 0.5, "lacquer"],
        [-16, -15, 1.5, "brass"],
        [-14, -7, 0.5, "grip"],
        [-6, -5, 1.5, "brass"],
        [-4, 5, 0.5, "lacquer"],
        [6, 7, 1.5, "brass"],
        [8, 9, 2.5, "brass"],
        [10, 11, 3.5, "floor"],
        [12, 19, 3.5, "cage"],
        [20, 21, 4.5, "roof"],
        [22, 23, 3.5, "enamel"],
        [24, 25, 1.5, "enamel"],
    ];
    const STARS = new Set(["-22:-0.5", "-18:0.5", "-2:-0.5", "4:0.5"]);
    const brassK = (k, K) => (k <= -K + 0.01 ? P.b4 : k >= K - 0.01 && K > 0.5 ? P.b2 : P.b3);
    for (const [t0, t1, K, kind] of PROFILE) {
        for (let t = t0; t <= t1; t++) {
            for (let s = Math.ceil(S0 - K); s <= Math.floor(S0 + K); s++) {
                if ((s + t) & 1) continue;
                const k = s - S0;
                const [x, y] = at(s, t);
                let c;
                if (kind === "tip") c = k < 0 ? P.b3 : P.b1;
                else if (kind === "brass") c = brassK(k, K);
                else if (kind === "lacquer") c = STARS.has(`${t}:${k}`) ? (t % 4 === 0 ? P.s1 : P.s4) : k < 0 ? P.n3 : P.n2;
                else if (kind === "grip") c = t === -11 || t === -10 ? (k < 0 ? P.b4 : P.b2) : t & 1 ? (k < 0 ? P.g3 : P.g2) : P.g1;
                else if (kind === "floor") c = t === t1 && Math.abs(k) < 2.6 ? P.b5 : brassK(k, K);
                else if (kind === "cage") c = Math.abs(k) >= 3.4 ? P.i3 : P.n1; // iron posts round night glass; the star is added below
                else if (kind === "roof") c = t === t0 && Math.abs(k) < 3 ? P.b4 : k < -2.5 ? P.b4 : k > 2.5 ? P.b2 : P.b3;
                else if (kind === "enamel") c = t === t1 && k < 0 ? P.n4 : k < 0 ? P.n3 : P.n2;
                plot(x, y, c);
            }
        }
    }
    // the ladder rest: a thin crossbar across the shaft with upturned ends
    for (let s = 28; s <= 35; s++) {
        for (const t of [0, 1]) {
            if ((s + t) & 1) continue;
            const [x, y] = at(s, t);
            plot(x, y, s <= 29 ? P.b4 : s >= 34 ? P.b2 : P.b3);
        }
    }
    for (const [s, t] of [[28, 2], [35, 3]]) {
        const [x, y] = at(s, t);
        plot(x, y, s < 31 ? P.b4 : P.b3);
    }
    // outline the body
    const OUT = [9, 9, 26];
    const isBody = (x, y) => x >= 0 && y >= 0 && x < N && y < N && body[y * N + x] === 1;
    const edge = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) if (!isBody(x, y) && (isBody(x + 1, y) || isBody(x - 1, y) || isBody(x, y + 1) || isBody(x, y - 1))) edge.push([x, y]);
    }
    for (const [x, y] of edge) put(img, x, y, OUT);
    // the caged star: an eight-point white-gold twinkle in the dark glass
    const [cx, cy] = at(32, 16);
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) plot(cx + dx, cy + dy, P.s1, false);
    for (const [dx, dy, c] of [[0, 0, P.s4], [1, 0, P.s3], [-1, 0, P.s3], [0, 1, P.s3], [0, -1, P.s3], [2, 0, P.s2], [-2, 0, P.s2], [0, 2, P.s2], [0, -2, P.s2]]) plot(cx + dx, cy + dy, c, false);
    // the finial star on the roof
    const [fx, fy] = at(31, 27);
    for (const [dx, dy, c] of [[0, 0, P.s4], [1, 0, P.s2], [-1, 0, P.s2], [0, 1, P.s2], [0, -1, P.s3], [0, -2, P.s1], [2, 0, P.s1]]) plot(fx + dx, fy + dy, c, false);
    // two orbiting motes
    for (const [mx, my] of [[16, 4], [28, 15]]) {
        plot(mx, my, P.s4, false);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) plot(mx + dx, my + dy, P.s1, false);
    }
    return img;
}

// ---------------------------------------------------------------- write
// JSON with number arrays and face UVs kept on one line, like the pack's other geometry files.
function fmt(v, ind = "") {
    if (Array.isArray(v) && v.every((x) => typeof x === "number")) return `[${v.join(", ")}]`;
    if (v && typeof v === "object" && !Array.isArray(v) && "uv_size" in v) return `{"uv": ${fmt(v.uv)}, "uv_size": ${fmt(v.uv_size)}}`;
    const n = `${ind}\t`;
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => n + fmt(x, n)).join(",\n")}\n${ind}]` : "[]";
    if (v && typeof v === "object") return `{\n${Object.entries(v).map(([k, x]) => `${n}${JSON.stringify(k)}: ${fmt(x, n)}`).join(",\n")}\n${ind}}`;
    return JSON.stringify(v);
}
function write(rel, data) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
    console.log(`wrote ${rel}`);
}
write(OUT_GEO, fmt(geo) + "\n");
write(OUT_TEX, encodePNG(tex));
write(OUT_ICON, encodePNG(drawIcon()));
const cubeCount = bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0);
console.log(`${cubeCount} cubes, ${requests.size} painted face rects, atlas used to row ${penY + shelfH} of ${TEX}`);
