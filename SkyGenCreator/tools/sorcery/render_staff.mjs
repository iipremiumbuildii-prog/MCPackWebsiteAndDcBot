// tools/sorcery/render_staff.mjs - quality check for the Vesper Lamp (sg:sorc_staff).
// 1) validates the geometry: parses, identifier, cube count, every face UV inside the texture, no see-through
//    texels on solid cubes, attachable/animation/item cross-references;
// 2) renders the geo + texture (orthographic, z-buffered, per-face UVs, simple lighting, alpha test) from the
//    front, the side, two 3/4 angles and a close-up of the head, plus the icon and the atlas, into
//    tools/sorcery/preview_staff.png.
// Run: node tools/sorcery/render_staff.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (rel) => readFileSync(path.join(ROOT, rel));
const GEO_ID = "geometry.sg_sorc_staff";
const geo = JSON.parse(rd("RP/models/entity/sorc/sorc_staff.geo.json").toString("utf8"));
const tex = decodePNG(rd("RP/textures/sorc/sorc_staff.png"));
const icon = decodePNG(rd("RP/textures/items/sorc/sorc_staff.png"));

// ------------------------------------------------------------------------------------------ validation
const problems = [];
const g = geo["minecraft:geometry"]?.find((x) => x.description?.identifier === GEO_ID);
if (!g) throw new Error(`${GEO_ID} not found`);
const TW = g.description.texture_width;
const TH = g.description.texture_height;
if (TW !== tex.w || TH !== tex.h) problems.push(`texture is ${tex.w}x${tex.h} but the geo says ${TW}x${TH}`);
let cubeCount = 0;
let faceCount = 0;
const boneNames = new Set(g.bones.map((b) => b.name));
for (const b of g.bones) {
    if (b.parent && !boneNames.has(b.parent)) problems.push(`bone ${b.name}: parent ${b.parent} missing`);
    // every working attachable root in the pack owns cubes; an empty bound bone renders unbound in game
    if (b.binding && !(b.cubes ?? []).length) problems.push(`bound bone ${b.name} has no cubes`);
    for (const [i, c] of (b.cubes ?? []).entries()) {
        cubeCount++;
        const flat = c.size.filter((v) => v === 0).length;
        const faces = Object.entries(c.uv ?? {});
        if (!flat && faces.length !== 6) problems.push(`${b.name}#${i}: solid cube with ${faces.length} faces`);
        for (const [face, { uv, uv_size }] of faces) {
            faceCount++;
            const u0 = Math.min(uv[0], uv[0] + uv_size[0]);
            const u1 = Math.max(uv[0], uv[0] + uv_size[0]);
            const v0 = Math.min(uv[1], uv[1] + uv_size[1]);
            const v1 = Math.max(uv[1], uv[1] + uv_size[1]);
            if (u0 < 0 || v0 < 0 || u1 > TW || v1 > TH) problems.push(`${b.name}#${i}.${face}: uv ${u0},${v0}-${u1},${v1} outside ${TW}x${TH}`);
            if (flat) continue;
            let holes = 0;
            for (let y = Math.floor(v0); y < Math.ceil(v1); y++) for (let x = Math.floor(u0); x < Math.ceil(u1); x++) if (tex.px[(y * tex.w + x) * 4 + 3] < 128) holes++;
            if (holes) problems.push(`${b.name}#${i}.${face}: ${holes} transparent texel(s) on a solid face`);
        }
    }
}
if (cubeCount > 60) problems.push(`${cubeCount} cubes (budget ~60)`);
// cross-references: attachable -> geometry/texture/animations, item -> icon key
let holdRot = [0, 0, 0];
try {
    const att = JSON.parse(rd("RP/attachables/sorc_staff.json").toString("utf8"))["minecraft:attachable"].description;
    const anims = JSON.parse(rd("RP/animations/sorc/sorc_staff.animation.json").toString("utf8")).animations;
    holdRot = anims[att.animations.third_person_hold]?.bones?.staff?.rotation ?? holdRot;
    if (att.identifier !== "sg:sorc_staff") problems.push(`attachable id ${att.identifier}`);
    if (att.geometry.default !== GEO_ID) problems.push(`attachable geometry ${att.geometry.default}`);
    if (att.textures.default !== "textures/sorc/sorc_staff") problems.push(`attachable texture ${att.textures.default}`);
    for (const [short, full] of Object.entries(att.animations)) {
        if (!anims[full]) problems.push(`attachable animation ${short} -> ${full} not defined`);
        for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!boneNames.has(bone)) problems.push(`${full} animates missing bone ${bone}`);
    }
    for (const entry of att.scripts.animate) for (const k of Object.keys(entry)) if (!att.animations[k]) problems.push(`animate ${k} has no animation`);
    const item = JSON.parse(rd("BP/items/sorc_staff.json").toString("utf8"))["minecraft:item"];
    if (item.description.identifier !== "sg:sorc_staff") problems.push(`item id ${item.description.identifier}`);
    if (item.components["minecraft:icon"]?.textures?.default !== "sg_sorc_staff") problems.push("item icon key is not sg_sorc_staff");
    const meta = JSON.parse(rd("tools/sorcery/sorc_staff.meta.json").toString("utf8"));
    if (meta.id !== "sg:sorc_staff" || meta.iconKey !== "sg_sorc_staff" || meta.class !== "starwright") problems.push("meta id/iconKey/class mismatch");
    if (!rd(`RP/${meta.iconPath}.png`).length || meta.lore?.length !== 2 || !meta.name || !meta.look) problems.push("meta iconPath/lore/name/look incomplete");
} catch (e) {
    problems.push(`cross-reference check failed: ${e.message}`);
}
console.log(`geo ok: ${cubeCount} cubes, ${faceCount} faces, texture ${tex.w}x${tex.h}, icon ${icon.w}x${icon.h}`);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log("validation: 0 problems");

// ------------------------------------------------------------------------------------------ 3D maths
// Matrices are row-major 4x4 arrays. Geometry is converted to Blockbench space (x mirrored, x/y rotations
// negated), where the face names mean what they say: north = -Z, east = +X, up = +Y.
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    return o;
}
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
function R([rx, ry, rz]) {
    const [a, b, c] = [rx, ry, rz].map((d) => (d * Math.PI) / 180);
    const X = [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
    const Y = [Math.cos(b), 0, Math.sin(b), 0, 0, 1, 0, 0, -Math.sin(b), 0, Math.cos(b), 0, 0, 0, 0, 1];
    const Z = [Math.cos(c), -Math.sin(c), 0, 0, Math.sin(c), Math.cos(c), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mul(Z, mul(Y, X));
}
const ap = (m, [x, y, z], w = 1) => [0, 1, 2].map((r) => m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3] * w);
const bbPivot = (p = [0, 0, 0]) => [-p[0], p[1], p[2]];
const bbRot = (r = [0, 0, 0]) => [-r[0], -r[1], r[2]];
const about = (pivot, rot) => mul(T(...pivot), mul(R(rot), T(-pivot[0], -pivot[1], -pivot[2])));

function boneMatrix(name, pose = {}) {
    const b = g.bones.find((x) => x.name === name);
    const rot = (b.rotation ?? [0, 0, 0]).map((v, i) => v + (pose[name]?.[i] ?? 0));
    const own = about(bbPivot(b.pivot), bbRot(rot));
    return b.parent ? mul(boneMatrix(b.parent, pose), own) : own;
}

// Every textured face as { pts: [TL, TR, BL] world points, n: normal, uv, size, flat }. `root` places the
// whole item (used for the held view).
function collectFaces(pose, root = I()) {
    const out = [];
    for (const b of g.bones) {
        const M = mul(root, boneMatrix(b.name, pose));
        for (const c of b.cubes ?? []) {
            const [ox, oy, oz] = c.origin;
            const [sx, sy, sz] = c.size;
            const x0 = -(ox + sx);
            const x1 = -ox;
            const [y0, y1, z0, z1] = [oy, oy + sy, oz, oz + sz];
            const CM = c.rotation ? mul(M, about(bbPivot(c.pivot), bbRot(c.rotation))) : M;
            const corners = {
                north: [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [0, 0, -1]],
                south: [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [0, 0, 1]],
                east: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [1, 0, 0]],
                west: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [-1, 0, 0]],
                up: [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [0, 1, 0]],
                down: [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [0, -1, 0]],
            };
            const flat = c.size.some((v) => v === 0);
            for (const [face, { uv, uv_size }] of Object.entries(c.uv ?? {})) {
                const [a, bb, cc, n] = corners[face];
                out.push({ pts: [a, bb, cc].map((p) => ap(CM, p)), n: ap(CM, n, 0), uv, size: uv_size, flat });
            }
        }
    }
    return out;
}

// ------------------------------------------------------------------------------------------ rasteriser
const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function texel(u, size, a) {
    const t = u + a * size;
    return size >= 0 ? Math.floor(t) : Math.ceil(t) - 1;
}

// Renders into a w x h panel. `dir` points from the model toward the camera; the model point `focus` lands at
// the panel centre; `scale` is pixels per model unit.
// A plain box-model player (raw Bedrock coordinates) in the vanilla third-person holding pose (right arm
// -18 deg on X), for judging how the staff sits in the hand: its length against the body, where the lantern
// ends up next to the head. The item root is put at the grip point of the hand with the hold rotation from the
// third-person animation; the absolute offset of a bound bone is not reproduced, only the pose.
const ARM_PIVOT = [-5, 22, 0];
const ARM_ROT = [-18, 0, 0];
const HAND = [-6, 13, 0];
const PLAYER = [
    { o: [-4, 24, -4], s: [8, 8, 8], c: [196, 150, 112] }, // head
    { o: [-4, 12, -2], s: [8, 12, 4], c: [40, 150, 160] }, // body
    { o: [4, 12, -2], s: [4, 12, 4], c: [196, 150, 112] }, // left arm
    { o: [-8, 12, -2], s: [4, 12, 4], c: [196, 150, 112], arm: true }, // right arm (the holding one)
    { o: [-3.9, 0, -2], s: [4, 12, 4], c: [60, 64, 150] },
    { o: [-0.1, 0, -2], s: [4, 12, 4], c: [60, 64, 150] },
];
function playerFaces() {
    const armM = about(bbPivot(ARM_PIVOT), bbRot(ARM_ROT));
    const out = [];
    for (const b of PLAYER) {
        const M = b.arm ? armM : I();
        const [ox, oy, oz] = b.o;
        const [sx, sy, sz] = b.s;
        const [x0, x1, y0, y1, z0, z1] = [-(ox + sx), -ox, oy, oy + sy, oz, oz + sz];
        const quads = [
            [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0], [0, 0, -1]],
            [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1], [0, 0, 1]],
            [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1], [1, 0, 0]],
            [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0], [-1, 0, 0]],
            [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [0, 1, 0]],
            [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [0, -1, 0]],
        ];
        for (const [a, bb, cc, n] of quads) out.push({ pts: [a, bb, cc].map((p) => ap(M, p)), n: ap(M, n, 0), color: b.c });
    }
    return out;
}
function heldRoot(holdRot) {
    const armM = about(bbPivot(ARM_PIVOT), bbRot(ARM_ROT));
    const hand = bbPivot(HAND);
    return mul(armM, mul(T(...hand), R(bbRot(holdRot))));
}

function renderPanel({ w, h, dir, focus, scale, bg, pose, held }) {
    const img = blank(w, h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const k = y / h;
            img.px.set([Math.round(bg[0][0] * (1 - k) + bg[1][0] * k), Math.round(bg[0][1] * (1 - k) + bg[1][1] * k), Math.round(bg[0][2] * (1 - k) + bg[1][2] * k), 255], (y * w + x) * 4);
        }
    }
    const zbuf = new Float64Array(w * h).fill(Infinity);
    const f = norm(dir.map((v) => -v));
    const upHint = Math.abs(f[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0];
    const r = norm(cross(f, upHint));
    const u = cross(r, f);
    const light = norm([-0.45, 0.85, -0.55]);
    const proj = (p) => {
        const q = [p[0] - focus[0], p[1] - focus[1], p[2] - focus[2]];
        return [w / 2 + dot(q, r) * scale, h / 2 - dot(q, u) * scale, dot(q, f)];
    };
    const faces = held ? [...collectFaces(pose, heldRoot(held)), ...playerFaces()] : collectFaces(pose);
    for (const face of faces) {
        const [P0, P1, P2] = face.pts.map(proj);
        const e1 = [P1[0] - P0[0], P1[1] - P0[1]];
        const e2 = [P2[0] - P0[0], P2[1] - P0[1]];
        const det = e1[0] * e2[1] - e1[1] * e2[0];
        if (Math.abs(det) < 1e-6) continue;
        const P3 = [P1[0] + e2[0], P1[1] + e2[1]];
        const minX = Math.max(0, Math.floor(Math.min(P0[0], P1[0], P2[0], P3[0])));
        const maxX = Math.min(w - 1, Math.ceil(Math.max(P0[0], P1[0], P2[0], P3[0])));
        const minY = Math.max(0, Math.floor(Math.min(P0[1], P1[1], P2[1], P3[1])));
        const maxY = Math.min(h - 1, Math.ceil(Math.max(P0[1], P1[1], P2[1], P3[1])));
        const ndl = dot(norm(face.n), light);
        const shade = face.flat ? 0.62 + 0.38 * Math.abs(ndl) : Math.max(0.42, 0.66 + 0.34 * ndl);
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const qx = x + 0.5 - P0[0];
                const qy = y + 0.5 - P0[1];
                const a = (qx * e2[1] - qy * e2[0]) / det;
                const b = (e1[0] * qy - e1[1] * qx) / det;
                if (a < 0 || a >= 1 || b < 0 || b >= 1) continue;
                const z = P0[2] + a * (P1[2] - P0[2]) + b * (P2[2] - P0[2]);
                if (z >= zbuf[y * w + x]) continue;
                if (face.color) {
                    zbuf[y * w + x] = z;
                    img.px.set([...face.color.map((v) => Math.round(v * shade)), 255], (y * w + x) * 4);
                    continue;
                }
                const tx = texel(face.uv[0], face.size[0], a);
                const ty = texel(face.uv[1], face.size[1], b);
                if (tx < 0 || ty < 0 || tx >= tex.w || ty >= tex.h) continue;
                const o = (ty * tex.w + tx) * 4;
                if (tex.px[o + 3] < 128) continue;
                zbuf[y * w + x] = z;
                img.px.set([Math.min(255, tex.px[o] * shade), Math.min(255, tex.px[o + 1] * shade), Math.min(255, tex.px[o + 2] * shade), 255].map(Math.round), (y * w + x) * 4);
            }
        }
    }
    return img;
}

// ------------------------------------------------------------------------------------------ sheet
const DARK = [[34, 38, 56], [18, 20, 32]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const panels = [
    renderPanel({ w: 190, h: 460, dir: [0, 0, -1], focus: [0, 7, 0], scale: 11.5, bg: DARK }),
    renderPanel({ w: 190, h: 460, dir: [1, 0, 0], focus: [0, 7, 0], scale: 11.5, bg: SKY }),
    renderPanel({ w: 190, h: 460, dir: [0.75, 0.45, -0.7], focus: [0, 7, 0], scale: 11.5, bg: DARK }),
    renderPanel({ w: 190, h: 460, dir: [-0.6, -0.3, -0.8], focus: [0, 7, 0], scale: 11.5, bg: SKY, pose: { orbit: [0, 60, 0], star: [0, 30, 0] } }),
    renderPanel({ w: 330, h: 460, dir: [0.7, 0.3, -0.7], focus: [0, 17.5, 0], scale: 25, bg: DARK }),
];
const iconBig = blank(icon.w * 8, icon.h * 8);
blit(iconBig, icon, 0, 0, 8);
const atlasBig = blank(tex.w * 4, tex.h * 4);
blit(atlasBig, tex, 0, 0, 4);

const PAD = 10;
const W = panels.reduce((s, p) => s + p.w + PAD, PAD);
const row2 = Math.max(iconBig.h, atlasBig.h);
const H = PAD + 460 + PAD + row2 + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([60, 60, 68, 255], i * 4);
function paste(img, x, y, checker = false) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            const s = (j * img.w + i) * 4;
            const d = ((y + j) * W + (x + i)) * 4;
            if (img.px[s + 3] < 128) {
                if (checker) {
                    const c = ((i >> 3) + (j >> 3)) & 1 ? 118 : 139; // inventory-slot greys
                    sheet.px.set([c, c, c, 255], d);
                }
                continue;
            }
            sheet.px.set([img.px[s], img.px[s + 1], img.px[s + 2], 255], d);
        }
    }
}
let x = PAD;
for (const p of panels) {
    paste(p, x, PAD);
    x += p.w + PAD;
}
const y2 = PAD + 460 + PAD;
paste(iconBig, PAD, y2, true);
// the icon at 1x, 2x and 3x on an inventory-grey slot
for (const [k, s] of [[0, 1], [1, 2], [2, 3]].values()) {
    const slot = blank(36 * s, 36 * s);
    for (let i = 0; i < slot.w * slot.h; i++) slot.px.set([139, 139, 139, 255], i * 4);
    const big = blank(icon.w * s, icon.h * s);
    blit(big, icon, 0, 0, s);
    paste(slot, PAD + iconBig.w + PAD + [0, 46, 128][k], y2);
    paste(big, PAD + iconBig.w + PAD + [0, 46, 128][k] + 2 * s, y2 + 2 * s);
}
paste(atlasBig, W - atlasBig.w - PAD, y2, true);
// third-person hold (approximate): from behind, and from the front-right
const heldPanels = [
    renderPanel({ w: 170, h: row2, dir: [0.35, 0.3, 1], focus: [4, 21, 0], scale: 5.4, bg: SKY, held: holdRot }),
    renderPanel({ w: 170, h: row2, dir: [0.75, 0.2, -0.65], focus: [4, 21, 0], scale: 5.4, bg: SKY, held: holdRot }),
];
heldPanels.forEach((p, i) => paste(p, W - atlasBig.w - PAD - (2 - i) * (170 + PAD), y2));
writeFileSync(path.join(ROOT, "tools/sorcery/preview_staff.png"), encodePNG(sheet));
console.log(`wrote tools/sorcery/preview_staff.png ${W}x${H}`);
process.exit(problems.length ? 1 : 0);
