// tools/bosses_new/draw_colossus.mjs - "The Seedstone Colossus" (sg:boss_colossus), the forge golem the Everforge
// built out of cracked seedstones. This one script owns the geometry of the boss and of its thrown chunk, the per-face
// UV packing, the 128x128 pixel-art atlas they share and the summon item's 32x32 icon, so UVs and paint can never
// drift apart. The cube list lives in colossus_model.mjs, the painters in colossus_paint*.mjs, the icon in
// colossus_icon.mjs. Run from anywhere:
//   node tools/bosses_new/draw_colossus.mjs
// Writes RP/models/entity/bosses_new/colossus.geo.json (geometry.sg_colossus + geometry.sg_colossus_shard),
//        RP/particles/bosses_new/colossus_*.json + RP/textures/bosses_new/colossus_fx.png (colossus_fx.mjs),
//        RP/textures/bosses_new/colossus.png, RP/textures/items/bosses_new/summon_colossus.png
// Then check it with: node tools/bosses_new/render_colossus.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG } from "../img.mjs";
import { allBones, allParts, SHARD_BONES, SHARD_PARTS } from "./colossus_model.mjs";
import { paintFace, paintHidden } from "./colossus_paint_parts.mjs";
import { drawIcon } from "./colossus_icon.mjs";
import { writeFx } from "./colossus_fx.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT_GEO = "RP/models/entity/bosses_new/colossus.geo.json";
const OUT_TEX = "RP/textures/bosses_new/colossus.png";
const OUT_ICON = "RP/textures/items/bosses_new/summon_colossus.png";
const TEX = 128;

// ---------------------------------------------------------------- face requests
// Face size in texels = the face's size in model units (1 texel per unit), [width, height].
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
const texels = (v) => Math.max(1, Math.ceil(v - 1e-6));
const swapEW = (f) => (f === "east" ? "west" : f === "west" ? "east" : f);

const requests = new Map(); // key -> { w, h, paint }
const HIDDEN = "hidden";
requests.set(HIDDEN, { w: 4, h: 4, paint: (img, x, y) => paintHidden(img, x, y, 4, 4) });

// A mirrored (right-side) part reuses its left twin's painted faces: east/west swap and every face flips in U.
function facesOf(part) {
    const faces = {};
    if (part.plane) {
        const key = `sprite:${part.sprite}:${part.w}x${part.h}`;
        if (!requests.has(key)) requests.set(key, { w: part.w, h: part.h, paint: (img, x, y) => paintFace(img, x, y, part.w, part.h, "east", part, key) });
        faces[part.plane === "x" ? "north" : "east"] = { key, flip: !!part.mirrored };
        return faces;
    }
    for (const face of Object.keys(FACE_DIMS)) {
        const own = part.mirrored ? swapEW(face) : face;
        if ((part.hidden ?? []).includes(own)) {
            faces[face] = { key: HIDDEN, flip: false };
            continue;
        }
        // undersides sit in shadow: one small dark rect per material, unless the part shows its bottom (fists, mouth)
        if (own === "down" && !part.showDown && (part.mat === "stone" || part.mat === "iron" || part.mat === "bronze" || part.mat === "horn")) {
            const key = `under:${part.mat}`;
            if (!requests.has(key)) requests.set(key, { w: 4, h: 4, paint: (img, x, y) => paintHidden(img, x, y, 4, 4, part.mat) });
            faces[face] = { key, flip: false };
            continue;
        }
        const [fw, fh] = FACE_DIMS[own].map((axis) => texels(part.s[axis]));
        // share: "pairs" paints the front and back alike and both flanks alike, "sides" all four sides alike
        let kf = own;
        if (part.share === "pairs") kf = own === "north" || own === "south" ? "ns" : own === "east" || own === "west" ? "ew" : own;
        else if (part.share === "sides" && own !== "up" && own !== "down") kf = "side";
        // a stretch of a tapering limb is shaded by its place along the limb (seg), so that is part of its key too
        const key = `${part.mat}:${part.look}${part.seg ? `@${part.seg.join("/")}` : ""}:${kf}:${fw}x${fh}`;
        if (!requests.has(key)) requests.set(key, { w: fw, h: fh, paint: (img, x, y) => paintFace(img, x, y, fw, fh, own, part, key) });
        faces[face] = { key, flip: !!part.mirrored };
    }
    return faces;
}

const bodyParts = allParts().map((part) => ({ part, faces: facesOf(part) }));
const shardParts = SHARD_PARTS.map((part) => ({ part, faces: facesOf(part) }));

// ---------------------------------------------------------------- skyline packer, biggest first
// Every column keeps the height it is filled to; a rect goes where its top edge ends lowest (then leftmost).
const order = [...requests.values()].sort((a, b) => b.h * b.w - a.h * a.w || b.h - a.h);
const sky = new Array(TEX).fill(0);
const area = order.reduce((n, r) => n + r.w * r.h, 0);
for (const r of order) {
    let best = null;
    for (let x = 0; x + r.w <= TEX; x++) {
        let y = 0;
        for (let i = x; i < x + r.w; i++) y = Math.max(y, sky[i]);
        if (!best || y < best.y) best = { x, y };
    }
    if (!best || best.y + r.h > TEX) throw new Error(`texture atlas overflow at ${r.w}x${r.h}: ${area} texels requested of ${TEX * TEX}`);
    r.u = best.x;
    r.v = best.y;
    for (let i = best.x; i < best.x + r.w; i++) sky[i] = best.y + r.h;
}
const usedTo = Math.max(...sky);

const tex = blank(TEX, TEX);
for (const r of requests.values()) r.paint(tex, r.u, r.v);

// ---------------------------------------------------------------- geometry JSON
const round = (v) => Math.round(v * 1000) / 1000;
function buildBones(boneDefs, parts) {
    const bones = boneDefs.map((b) => ({ ...b, cubes: [] }));
    for (const { part, faces } of parts) {
        const bone = bones.find((b) => b.name === part.bone);
        if (!bone) throw new Error(`part ${part.name}: no bone ${part.bone}`);
        const uv = {};
        for (const [face, { key, flip }] of Object.entries(faces)) {
            const r = requests.get(key);
            uv[face] = flip ? { uv: [r.u + r.w, r.v], uv_size: [-r.w, r.h] } : { uv: [r.u, r.v], uv_size: [r.w, r.h] };
        }
        let cube;
        if (part.plane === "x") cube = { origin: [part.c[0] - part.w / 2, part.c[1] - part.h / 2, part.c[2]], size: [part.w, part.h, 0] };
        else if (part.plane === "z") cube = { origin: [part.c[0], part.c[1] - part.h / 2, part.c[2] - part.w / 2], size: [0, part.h, part.w] };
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
    return bones;
}

const colossus = {
    description: { identifier: "geometry.sg_colossus", texture_width: TEX, texture_height: TEX, visible_bounds_width: 8, visible_bounds_height: 8, visible_bounds_offset: [0, 3.5, 0] },
    bones: buildBones(allBones(), bodyParts),
};
const shard = {
    description: { identifier: "geometry.sg_colossus_shard", texture_width: TEX, texture_height: TEX, visible_bounds_width: 1, visible_bounds_height: 1, visible_bounds_offset: [0, 0.25, 0] },
    bones: buildBones(SHARD_BONES, shardParts),
};
const geo = { format_version: "1.16.0", "minecraft:geometry": [colossus, shard] };

// ---------------------------------------------------------------- write
// JSON with number arrays and face UVs kept on one line, like the pack's other geometry files.
function fmt(v, ind = "") {
    if (Array.isArray(v) && v.every((x) => typeof x === "number")) return `[${v.join(", ")}]`;
    if (v && typeof v === "object" && !Array.isArray(v) && "uv_size" in v) return `{"uv": ${fmt(v.uv)}, "uv_size": ${fmt(v.uv_size)}}`;
    // a cube is one line: origin, size, rotation and its face UVs
    if (v && typeof v === "object" && !Array.isArray(v) && ("origin" in v || "north" in v || "east" in v)) {
        return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${fmt(x, ind)}`).join(", ")}}`;
    }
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
const fx = writeFx(ROOT);
console.log(`wrote ${fx.length - 1} particle effects + ${fx[fx.length - 1]}`);
const count = (g) => g.bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0);
console.log(`colossus ${count(colossus)} cubes, shard ${count(shard)} cubes, ${requests.size} painted face rects, atlas filled to row ${usedTo} of ${TEX}, ${area} texels`);
