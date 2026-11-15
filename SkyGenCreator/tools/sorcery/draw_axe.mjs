// tools/sorcery/draw_axe.mjs - "Skyshear", the Galeborn sorcery axe (sg:sorc_axe).
//   node tools/sorcery/draw_axe.mjs            writes the three outputs below
//   node tools/sorcery/draw_axe.mjs --ascii    also prints the head sprite and the icon as text
// Outputs (all generated, re-run after any change here):
//   RP/textures/sorc/sorc_axe.png              64x64 model texture
//   RP/textures/items/sorc/sorc_axe.png        32x32 inventory icon
//   RP/models/entity/sorc/sorc_axe.geo.json    geometry.sg_sorc_axe
// The blade and the wing are one pixel sprite (1 texel = 1 model unit). The geometry is generated from that
// same sprite: every vertical run of sprite pixels becomes one cube whose faces are 1 texel wide, so the
// extruded head always lines up with its art (and a face's u-direction can never mirror it). The haft, grip
// wrap, copper fittings, lightning-rod finial and storm crystal are ordinary cubes reading small patches whose
// rows are left-right symmetric for the same reason. The icon is the same side profile turned 45 degrees and
// rasterised from the shape functions directly, so it matches the model.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ASCII = process.argv.includes("--ascii");

// ---- palette -------------------------------------------------------------------------------------------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const C = {
    // storm-steel, darkest -> lightest
    st0: hex("#141a29"), st1: hex("#253049"), st2: hex("#3a4a69"), st3: hex("#566d91"), st4: hex("#7f97ba"), st5: hex("#aec2dd"), st6: hex("#e0ebf8"),
    // lightning-blue runes and edge glow
    gl0: hex("#0f3d80"), gl1: hex("#1c6fe3"), gl2: hex("#33aaff"), gl3: hex("#7fe0ff"), gl4: hex("#e2fcff"),
    // pale storm feathers
    fe0: hex("#44557c"), fe1: hex("#7082ab"), fe2: hex("#a8b9d8"), fe3: hex("#d6e2f4"), fe4: hex("#f7fbff"),
    // weathered copper (the Eye of the Gale's pillars): verdigris, and bare copper where hands and lightning polish it
    cu0: hex("#163c36"), cu1: hex("#276253"), cu2: hex("#3b8b74"), cu3: hex("#5cb697"), cu4: hex("#9de0c4"), cuB: hex("#c9773e"), cuL: hex("#f0ad72"),
    // dark ash haft and the undyed-wool grip wrap (a shepherd's cord), with one storm-blue thread
    wd0: hex("#2a1f1b"), wd1: hex("#42322a"), wd2: hex("#5b4637"), wd3: hex("#765d4a"),
    wl0: hex("#54443a"), wl1: hex("#a29174"), wl2: hex("#d6c9ad"), wl3: hex("#f2ead8"),
    // storm crystal
    cr0: hex("#0b2d66"), cr1: hex("#1557c4"), cr2: hex("#2f9bff"), cr3: hex("#8fe3ff"), cr4: hex("#ffffff"),
};

// ---- the design, as a side profile: z across (the edge faces -z), y up, 1 unit = 1 texel ----------------
// The head (socket, blade, wing, finial) is drawn in "head space" and then lowered by HEAD_DY onto the haft,
// which keeps the axe short and quick in the hand. The grip is centred on y = 0 (where the hand holds it).
const HEAD_DY = -2.5;
const CY = 15.5; // head centre height in head space (the socket's middle)
// The crescent: a centre-line arc (centre ARC.z, CY; radius ARC.r) swept from the top tip through the leading
// edge to the bottom tip, with a half-thickness h0 that tapers to a point at both tips. The top horn is longer.
const ARC = { z: 2.0, r: 9.3, h0: 2.45, top: 60, bottom: 52 };
const NECK = { z0: -5.2, z1: -1.5, y0: 14, y1: 17 }; // strap from the crescent to the socket
// The wing, drawn on the 1-texel grid: an up-swept wing whose leading edge climbs at 45 degrees from a copper
// clasp on the socket to the tip, with five feathers (two rows each) whose longer upper rows make a serrated
// trailing edge. Row centre y -> [first z, last z, feather].
const WING_ROWS = new Map([
    [22.5, [7, 7, 0]], [21.5, [6, 7, 0]],
    [20.5, [5, 8, 1]], [19.5, [4, 7, 1]],
    [18.5, [3, 8, 2]], [17.5, [2, 7, 2]],
    [16.5, [2, 7, 3]], [15.5, [2, 6, 3]],
    [14.5, [2, 6, 4]], [13.5, [2, 5, 4]],
]);
// the lightning-bolt rune in the widest part of the blade (sprite pixel centres "z,y")
const BOLT = new Set(["-6,17.5", "-7,16.5", "-8,15.5", "-7,15.5", "-6,15.5", "-7,14.5", "-8,13.5"]);

function crescent(z, y) {
    const dz = z - ARC.z;
    const dy = y - CY;
    if (dz >= 0) return null;
    const theta = (Math.atan2(dy, -dz) * 180) / Math.PI; // 0 at the leading edge, + up, - down
    const lim = theta >= 0 ? ARC.top : ARC.bottom;
    if (Math.abs(theta) > lim) return null;
    const s = Math.abs(theta) / lim;
    const h = ARC.h0 * Math.pow(Math.max(0, 1 - Math.pow(s, 2.2)), 0.75);
    const d = Math.hypot(dz, dy) - ARC.r; // + toward the edge, - toward the haft
    if (Math.abs(d) > h) return null;
    return { part: "blade", dO: h - d, dI: h + d, d, theta };
}
function feather(z, y) {
    // snap to the texel grid, so the icon's wing is exactly the model's
    const zs = Math.round(z);
    const ys = Math.floor(y) + 0.5;
    const r = WING_ROWS.get(ys);
    if (!r || zs < r[0] || zs > r[1]) return null;
    const upper = WING_ROWS.get(ys + 1)?.[2] !== r[2]; // the upper of the feather's two rows
    return { k: r[2], upper, lead: zs === r[0] && ys > 18, tip: zs === r[1], clasp: zs === 2 };
}
// The head only (blade, neck, wing): what the extruded sprite is made of.
function headAt(z, y) {
    const b = crescent(z, y);
    if (b) return b;
    if (z >= NECK.z0 && z <= NECK.z1 && y >= NECK.y0 && y <= NECK.y1) return { part: "neck" };
    if (z > 1.2) {
        const f = feather(z, y);
        if (f) return { part: f.clasp ? "clasp" : "wing", ...f };
    }
    return null;
}
// The whole axe's side profile (for the icon), matching the geometry below. Head parts are looked up in head
// space and come back flagged `head` (their colours are worked out in head space too).
function headSpaceAt(z, y) {
    const az = Math.abs(z);
    if (((y >= 12.4 && y <= 13.3) || (y >= 17.7 && y <= 18.6)) && az <= 1.65) return { part: "band" };
    if (y > 13.3 && y < 17.7 && az <= 1.5) return { part: "socket" }; // (the gem is too small to read at icon size)
    const h = headAt(z, y);
    if (h) return h;
    if (y > 18.6 && y <= 19.3 && az <= 0.8) return { part: "ring" };
    if (y > 19.3 && y <= 20.9 && az <= 0.4) return { part: "rod" };
    if (y > 20.9 && y <= 22.4 && az <= 0.2) return { part: "rod" };
    if (az + Math.abs(y - 22.8) <= 0.6) return { part: "spark" };
    return null;
}
function axeAt(z, y) {
    const h = headSpaceAt(z, y - HEAD_DY);
    if (h) return { ...h, head: true };
    const az = Math.abs(z);
    if (y >= 3.4 && y <= 4.2 && az <= 0.8) return { part: "grip_band" };
    if (y >= -2.6 && y < 3.4 && az <= 0.7) return { part: "wrap", y };
    if (y > 4.2 && y < 12.4 + HEAD_DY && az <= 0.5) return { part: "haft" };
    if (y >= -3.6 && y < -2.6 && az <= 0.9) return { part: "band" };
    // storm crystal: a bipyramid hanging below the cap, widest at y = -4.85
    if (y < -3.6 && y >= -7.4) {
        const hw = y > -4.85 ? 1.45 - ((y + 4.85) / 1.25) * 0.8 : 1.45 * ((y + 7.4) / 2.55);
        if (az <= hw) return { part: "crystal", y };
    }
    return null;
}

// ---- colouring (shared by the sprite and the icon) --------------------------------------------------------
function colourOf(info, z, y) {
    switch (info.part) {
        case "blade": {
            if (BOLT.has(`${z},${y}`)) return y > CY ? C.gl4 : C.gl3;
            // the edge glows (cyan, white-hot at the horn tips, bluer underneath), then a bright bevel, the body,
            // a darker concave back
            if (info.dO < 1.0) return Math.abs(info.theta) > 44 ? C.gl4 : y > CY - 1 ? C.gl3 : C.gl2;
            if (info.dO < 2.0) return y > CY - 1 ? C.st6 : C.st5;
            if (info.dI < 1.0) return y > CY ? C.st3 : C.st2;
            // a dashed rune channel down the middle of each horn
            if (Math.abs(info.d) < 0.55 && Math.abs(info.theta) > 24) {
                const k = Math.floor(Math.abs(info.theta) / 6.5) % 3;
                if (k !== 2) return k === 0 ? C.gl2 : C.gl1;
            }
            return y > CY + 1 ? C.st4 : C.st3;
        }
        case "neck":
            return y > 16 ? C.st5 : y > 15 ? C.st4 : C.st2;
        case "clasp":
        case "wing": {
            if (info.clasp) return info.upper ? C.cu3 : C.cu2; // copper clasp on the socket
            if (info.tip) return info.upper ? C.gl3 : C.gl2; // storm-charged feather tips
            if (info.lead) return C.fe4; // the lit leading edge
            if (info.upper) return C.fe3; // each feather: lit upper row, shaded lower row
            return info.k >= 3 ? C.fe1 : C.fe2;
        }
        case "socket":
            return Math.abs(z) < 0.6 ? C.st5 : C.st3;
        case "gem":
            return info.d < 0.4 ? C.gl4 : info.d < 0.75 ? C.gl3 : C.gl1;
        case "band":
            return C.cu2;
        case "grip_band":
            return C.cuB;
        case "ring":
            return C.cu3;
        case "rod":
            return C.cuL;
        case "spark":
            return C.gl4;
        case "wrap": {
            const k = Math.floor((info.y + 2.6) * 2) % 3;
            return Math.floor((info.y + 2.6) * 2) === 6 ? C.gl2 : k === 0 ? C.wl3 : k === 1 ? C.wl2 : C.wl0;
        }
        case "haft":
            return C.wd2;
        case "crystal":
            return y > -4.3 ? C.cr2 : y > -5.4 ? C.cr3 : y > -6.5 ? C.cr2 : C.cr1;
    }
    return [255, 0, 255, 255];
}
const DARKER = new Map([
    [C.st6, C.st4], [C.st5, C.st3], [C.st4, C.st2], [C.st3, C.st2], [C.st2, C.st1], [C.st1, C.st0],
    [C.fe4, C.fe2], [C.fe3, C.fe1], [C.fe2, C.fe0], [C.fe1, C.fe0],
    [C.wd2, C.wd1], [C.wl3, C.wl1], [C.wl2, C.wl1], [C.cu2, C.cu1], [C.cu3, C.cu2], [C.cr3, C.cr2], [C.cr2, C.cr1],
]);

// ---- 1. the head sprite (blade + neck + wing) at 1 texel per unit -----------------------------------------
const Z0 = -10; // sprite column 0 is centred on z = -10; the haft is column 10
const SW = 19; // columns z = -10 .. +8
const YT = 25; // sprite row 0 covers y 24..25
const SH = 19; // rows down to y = 6
const sprite = [];
for (let r = 0; r < SH; r++) {
    const row = [];
    for (let c = 0; c < SW; c++) {
        const z = Z0 + c;
        const y = YT - r - 0.5;
        const info = Math.abs(z) <= 1 ? null : headAt(z, y); // |z| <= 1 is inside the socket, a real cube
        row.push(info ? { part: info.part, rgba: colourOf(info, z, y) } : null);
    }
    sprite.push(row);
}
// shade the silhouette: body steel and feathers darken one step where they sit over empty space
const lit = sprite.map((row) => row.map((p) => (p ? { ...p } : null)));
for (let r = 0; r < SH; r++) {
    for (let c = 0; c < SW; c++) {
        const p = sprite[r][c];
        if (!p) continue;
        const below = r + 1 >= SH || !sprite[r + 1][c];
        const behind = c + 1 >= SW || !sprite[r][c + 1];
        const glow = [C.gl1, C.gl2, C.gl3, C.gl4, C.st6, C.st5].includes(p.rgba);
        if (!glow && (below || (behind && p.part !== "wing")) && DARKER.has(p.rgba)) lit[r][c].rgba = DARKER.get(p.rgba);
    }
}

// ---- 2. the 64x64 model texture ------------------------------------------------------------------------
const tex = blank(64, 64);
const put = (img, x, y, rgba) => img.px.set(rgba, (y * img.w + x) * 4);
const SX = 1; // sprite position in the texture
const SY = 1;
for (let r = 0; r < SH; r++) for (let c = 0; c < SW; c++) if (lit[r][c]) put(tex, SX + c, SY + r, lit[r][c].rgba);

// Patches for the ordinary cubes. Every row is left-right symmetric, so a face reads the same whichever way
// its u runs.
const patches = {};
function patch(name, x, y, rows) {
    rows.forEach((row, j) => row.forEach((c, i) => put(tex, x + i, y + j, c)));
    patches[name] = { x, y, w: rows[0].length, h: rows.length };
}
const row = (n, c) => Array.from({ length: n }, () => c);
// haft: dark ash, 22 tall, lighter under the head, a few grain rings
patch("haft", 22, 1, Array.from({ length: 22 }, (_, j) => row(1, j % 5 === 2 ? C.wd1 : j < 7 ? C.wd3 : j < 15 ? C.wd2 : C.wd1)));
// grip wrap: 12 rows over 6 units, windings of light / mid / shadow and one storm-blue thread
patch("wrap", 24, 1, Array.from({ length: 12 }, (_, j) => row(2, j === 6 ? C.gl2 : [C.wl3, C.wl2, C.wl0][j % 3])));
// copper, one tone per row: 0 highlight, 1 light, 2 bare polished copper, 3 verdigris, 4 shade, 5 dark
patch("copper", 27, 1, [C.cu4, C.cu3, C.cuB, C.cu2, C.cu1, C.cu0].map((c) => row(4, c)));
// lightning rod: polished copper, brightest at the top
patch("rod", 32, 1, [C.cuL, C.cuB, C.cuB, C.cu2].map((c) => row(2, c)));
// socket (storm-steel): 3-wide sides with a lit middle column, 2-wide front/back, caps
patch("socketSide", 35, 1, [
    [C.st5, C.st6, C.st5],
    [C.st4, C.st5, C.st4],
    [C.st3, C.st4, C.st3],
    [C.st3, C.st4, C.st3],
    [C.st2, C.st3, C.st2],
    [C.st1, C.st2, C.st1],
]);
patch("socketEdge", 39, 1, [C.st5, C.st4, C.st3, C.st3, C.st2, C.st1].map((c) => row(2, c)));
patch("socketCap", 42, 1, [row(3, C.st5), row(3, C.st2)]);
// rune gem: white-hot face, cyan bevels, blue underside
patch("gem", 46, 1, [C.gl4, C.gl3, C.gl2, C.gl1].map((c) => row(2, c)));
// storm crystal, one tone per layer: 0 top (under the cap), 1 widest, 2 lower, 3 tip, 4 glint
patch("crystal", 49, 1, [C.cr2, C.cr3, C.cr2, C.cr1, C.cr4].map((c) => row(2, c)));

// ---- 3. geometry ----------------------------------------------------------------------------------------
const r3 = (v) => Math.round(v * 1000) / 1000;
const face = (u, v, w, h) => ({ uv: [u, v], uv_size: [w, h] });
// A cube whose faces read patch `p`. Side faces start at row o.row (default 0) and are o.rows tall (default:
// the cube height in texels); up/down read o.up / o.down rows (default: first and last side row).
function patchCube(p, origin, size, extra = {}, o = {}) {
    const P = patches[p];
    const fw = (n) => Math.max(1, Math.min(P.w, Math.round(n)));
    const r0 = o.row ?? 0;
    const rows = Math.max(1, Math.min(P.h - r0, o.rows ?? Math.round(size[1])));
    const u = (n) => P.x + Math.floor((P.w - fw(n)) / 2);
    const side = (n) => face(u(n), P.y + r0, fw(n), rows);
    return {
        origin: origin.map(r3),
        size: size.map(r3),
        ...extra,
        uv: {
            north: side(size[0]),
            south: side(size[0]),
            east: side(size[2]),
            west: side(size[2]),
            up: face(u(size[0]), P.y + (o.up ?? r0), fw(size[0]), 1),
            down: face(u(size[0]), P.y + (o.down ?? r0 + rows - 1), fw(size[0]), 1),
        },
    };
}
// extruded sprite runs: one cube per vertical run of same-part pixels in a column
const THICK = { blade: 1.0, neck: 1.6, wing: 0.7, clasp: 1.4 };
function spriteCubes(parts) {
    const cubes = [];
    for (let c = 0; c < SW; c++) {
        let r = 0;
        while (r < SH) {
            const p = sprite[r][c];
            if (!p || !parts.includes(p.part)) {
                r++;
                continue;
            }
            let e = r;
            while (e + 1 < SH && sprite[e + 1][c] && sprite[e + 1][c].part === p.part) e++;
            const t = THICK[p.part];
            const h = e - r + 1;
            const u = SX + c;
            const side = face(u, SY + r, 1, h);
            cubes.push({
                origin: [r3(-t / 2), YT - e - 1, Z0 + c - 0.5],
                size: [t, h, 1],
                uv: { north: side, south: side, east: side, west: side, up: face(u, SY + r, 1, 1), down: face(u, SY + e, 1, 1) },
            });
            r = e + 1;
        }
    }
    return cubes;
}
// a square crystal layer turned 45 degrees about the haft
const crystalLayer = (y0, h, w, row, up) => patchCube("crystal", [-w / 2, y0, -w / 2], [w, h, w], { pivot: [0, y0, 0], rotation: [0, 45, 0] }, { row, rows: 1, up: up ?? row, down: row });

const socket = patchCube("socketSide", [-1, 13.3, -1.5], [2, 4.4, 3], {}, { row: 1, rows: 4 });
socket.uv.north = face(patches.socketEdge.x, patches.socketEdge.y + 1, 2, 4);
socket.uv.south = socket.uv.north;
socket.uv.up = face(patches.socketCap.x, patches.socketCap.y, 2, 1);
socket.uv.down = face(patches.socketCap.x, patches.socketCap.y + 1, 2, 1);
// the rune gem: a diamond through the socket; cyan faces, lit top bevels, blue lower bevels
const gem = patchCube("gem", [-1.25, CY - 0.7, -0.7], [2.5, 1.4, 1.4], { pivot: [0, CY, 0], rotation: [45, 0, 0] }, { row: 1, rows: 1, up: 0, down: 3 });
gem.uv.north = face(patches.gem.x, patches.gem.y + 2, 2, 1);
gem.uv.south = face(patches.gem.x, patches.gem.y, 2, 1);
const bones = [
    // The bound root must own a cube: every working Crusader attachable's bound bone does (the battleaxe keeps a
    // zero-width placeholder), and an empty bound bone appears to be drawn unbound in game (sorc-scythe's finding).
    // This one is a small core hidden inside the grip; its corners stay inside the haft however the haft spins.
    {
        name: "sorc_axe",
        pivot: [0, 0, 0],
        binding: "q.item_slot_to_bone_name(c.item_slot)",
        cubes: [patchCube("haft", [-0.3, -1, -0.3], [0.6, 2, 0.6], {}, { row: 16, rows: 2 })],
    },
    {
        name: "haft",
        parent: "sorc_axe",
        pivot: [0, 0, 0],
        cubes: [
            patchCube("haft", [-0.5, -3, -0.5], [1, 22 + HEAD_DY, 1]),
            patchCube("wrap", [-0.7, -2.6, -0.7], [1.4, 6, 1.4], {}, { rows: 12 }),
            patchCube("copper", [-0.8, 3.4, -0.8], [1.6, 0.8, 1.6], {}, { row: 2, up: 0, down: 4 }),
            patchCube("copper", [-0.9, -3.6, -0.9], [1.8, 1, 1.8], {}, { row: 3, up: 1, down: 5 }),
        ],
    },
    {
        name: "crystal",
        parent: "haft",
        pivot: [0, -4.85, 0],
        cubes: [crystalLayer(-4.3, 0.7, 1.2, 0), crystalLayer(-5.4, 1.1, 2.05, 1, 4), crystalLayer(-6.5, 1.1, 1.5, 2), crystalLayer(-7.4, 0.9, 0.8, 3)],
    },
    {
        name: "head",
        parent: "haft",
        pivot: [0, CY, 0],
        cubes: [
            socket,
            patchCube("copper", [-1.15, 12.4, -1.65], [2.3, 0.9, 3.3], {}, { row: 3, up: 1, down: 5 }),
            patchCube("copper", [-1.15, 17.7, -1.65], [2.3, 0.9, 3.3], {}, { row: 3, up: 0, down: 4 }),
            gem,
            ...spriteCubes(["blade", "neck"]),
        ],
    },
    { name: "wing", parent: "head", pivot: [0, CY, 1.5], cubes: spriteCubes(["wing", "clasp"]) },
    {
        name: "finial",
        parent: "haft",
        pivot: [0, 18.6, 0],
        cubes: [
            patchCube("copper", [-0.8, 18.6, -0.8], [1.6, 0.7, 1.6], {}, { row: 1, up: 0, down: 4 }),
            patchCube("rod", [-0.4, 19.3, -0.4], [0.8, 1.6, 0.8], {}, { row: 1, rows: 2, up: 0 }),
            patchCube("rod", [-0.2, 20.9, -0.2], [0.4, 1.5, 0.4], {}, { row: 0, rows: 1 }),
            patchCube("gem", [-0.3, 22.5, -0.3], [0.6, 0.6, 0.6], { pivot: [0, 22.8, 0], rotation: [45, 45, 0] }, { row: 0, rows: 1, up: 0, down: 1 }),
        ],
    },
];
// lower everything drawn in head space onto the haft
for (const b of bones) {
    if (!["head", "wing", "finial"].includes(b.name)) continue;
    b.pivot = [b.pivot[0], r3(b.pivot[1] + HEAD_DY), b.pivot[2]];
    for (const c of b.cubes) {
        c.origin = [c.origin[0], r3(c.origin[1] + HEAD_DY), c.origin[2]];
        if (c.pivot) c.pivot = [c.pivot[0], r3(c.pivot[1] + HEAD_DY), c.pivot[2]];
    }
}
const geo = {
    format_version: "1.16.0",
    "minecraft:geometry": [
        {
            description: {
                identifier: "geometry.sg_sorc_axe",
                texture_width: 64,
                texture_height: 64,
                visible_bounds_width: 3,
                visible_bounds_height: 3.5,
                visible_bounds_offset: [0, 1, 0],
            },
            bones,
        },
    ],
};

// ---- 4. the 32x32 icon: the same profile turned 45 degrees (haft bottom-left -> top-right, edge up-left) ----
const icon = blank(32, 32);
const S = 1.12; // icon pixels per model unit
const ICX = 7.5; // icon position of the model point (z 0, y 0)
const ICY = 23.4;
const SS = 5; // supersamples per axis
const cell = [];
for (let py = 0; py < 32; py++) {
    const line = [];
    for (let px = 0; px < 32; px++) {
        const votes = new Map();
        let total = 0;
        for (let sy = 0; sy < SS; sy++) {
            for (let sx = 0; sx < SS; sx++) {
                const dx = (px + (sx + 0.5) / SS - ICX) / S;
                const dy = (py + (sy + 0.5) / SS - ICY) / S;
                const y = (dx - dy) / Math.SQRT2;
                const z = (dx + dy) / Math.SQRT2;
                const info = axeAt(z, y);
                if (!info) continue;
                total++;
                const v = votes.get(info.part) ?? { n: 0, z: 0, y: 0 };
                v.n++;
                v.z += z;
                v.y += y;
                votes.set(info.part, v);
            }
        }
        let best = null;
        for (const [part, v] of votes) if (!best || v.n > best.n) best = { part, ...v };
        // thin bright parts win with less coverage so they do not vanish at this size
        const need = best && ["spark", "rod", "gem", "grip_band"].includes(best.part) ? 5 : 11;
        if (!best || total < need) {
            line.push(null);
            continue;
        }
        const z = best.z / best.n;
        const y = best.y / best.n;
        // colour from the part at the sample centroid, snapped to the sprite grid so runes match the model
        const info = axeAt(z, y) ?? { part: best.part, y, d: 0 };
        const zs = Math.round(z);
        const ys = Math.floor(info.head ? y - HEAD_DY : y) + 0.5; // head parts colour in head space
        const snapped = info.part === "blade" && BOLT.has(`${zs},${ys}`) ? C.gl4 : null;
        line.push({ part: info.part, rgba: snapped ?? colourOf(info, zs, ys) });
    }
    cell.push(line);
}
// icon shading: lower-right silhouette pixels darken (light from the top-left), then a dark outline all round
const OUTLINE = hex("#0b1020");
for (let py = 0; py < 32; py++) {
    for (let px = 0; px < 32; px++) {
        const p = cell[py][px];
        if (!p) continue;
        let c = p.rgba;
        const open = !cell[py + 1]?.[px] || !cell[py]?.[px + 1];
        if (p.part === "blade" && c === C.st6) c = C.st5; // a softer bevel at icon size, so the cyan edge leads
        const glow = [C.gl1, C.gl2, C.gl3, C.gl4].includes(c);
        if (open && DARKER.has(c) && !glow) c = DARKER.get(c);
        put(icon, px, py, c);
    }
}
for (let py = 0; py < 32; py++) {
    for (let px = 0; px < 32; px++) {
        if (cell[py][px]) continue;
        if ([cell[py - 1]?.[px], cell[py + 1]?.[px], cell[py]?.[px - 1], cell[py]?.[px + 1]].some(Boolean)) put(icon, px, py, OUTLINE);
    }
}

// ---- write ---------------------------------------------------------------------------------------------
function write(rel, data) {
    const p = path.join(ROOT, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, data);
}
write("RP/textures/sorc/sorc_axe.png", encodePNG(tex));
write("RP/textures/items/sorc/sorc_axe.png", encodePNG(icon));
write("RP/models/entity/sorc/sorc_axe.geo.json", JSON.stringify(geo, null, "\t") + "\n");
const cubeCount = bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0);
console.log(`draw_axe: texture 64x64, icon 32x32, geometry ${cubeCount} cubes in ${bones.length} bones`);

if (ASCII) {
    const glyph = (p) => (!p ? " ." : p.part === "wing" ? "ww" : p.part === "neck" ? "nn" : [C.gl1, C.gl2, C.gl3, C.gl4].includes(p.rgba) ? "##" : "[]");
    console.log("head sprite (z -10 .. +8, y 25 -> 6):");
    for (let r = 0; r < SH; r++) console.log(`${String(YT - r - 1).padStart(3)} ` + sprite[r].map(glyph).join(""));
    console.log("icon:");
    for (let py = 0; py < 32; py++) console.log(cell[py].map((p) => (!p ? " ." : p.part.slice(0, 2))).join(""));
}
