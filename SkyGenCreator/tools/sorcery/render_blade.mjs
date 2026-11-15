// tools/sorcery/render_blade.mjs - preview + sanity checks for "Echoless" (sg:sorc_blade).
//
// Renders geometry.sg_sorc_blade with its texture (orthographic, z-buffered, alpha-tested, every face mapped
// through its own per-face UV exactly as the geo file says) into tools/sorcery/preview_blade.png:
//   top row:    flat side | 3/4 from the front | 3/4 from the back
//   bottom row: edge-on   | the 32x32 icon x8  | the raw texture x4
// and checks: every UV inside the texture, no invisible faces, cube budget, and that the attachable,
// animation, item and meta files all agree on names. Exit code 1 on any FAIL.
// Run: node tools/sorcery/render_blade.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG, blit } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const at = (rel) => path.join(ROOT, rel);
const readJSON = (rel) => JSON.parse(readFileSync(at(rel), "utf8"));
let problems = 0;
const fail = (m) => {
    problems++;
    console.log(`FAIL  ${m}`);
};
const ok = (m) => console.log(`ok    ${m}`);

const GEO = "RP/models/entity/sorc/sorc_blade.geo.json";
const TEXF = "RP/textures/sorc/sorc_blade.png";
const ICON = "RP/textures/items/sorc/sorc_blade.png";
const ATT = "RP/attachables/sorc_blade.json";
const ANIM = "RP/animations/sorc/sorc_blade.animation.json";
const ITEM = "BP/items/sorc_blade.json";
const META = "tools/sorcery/sorc_blade.meta.json";

const geoFile = readJSON(GEO);
const geo = geoFile["minecraft:geometry"][0];
const tex = decodePNG(readFileSync(at(TEXF)));
const icon = decodePNG(readFileSync(at(ICON)));
const TW = geo.description.texture_width;
const TH = geo.description.texture_height;

// ------------------------------------------------------------------------------------------ static checks
if (tex.w !== TW || tex.h !== TH) fail(`texture is ${tex.w}x${tex.h} but the geo declares ${TW}x${TH}`);
else ok(`texture ${tex.w}x${tex.h} matches the geo`);
if (![16, 32].includes(icon.w) || icon.w !== icon.h) fail(`icon is ${icon.w}x${icon.h} (want 16x16 or 32x32)`);
else ok(`icon ${icon.w}x${icon.h}`);
const allCubes = geo.bones.flatMap((b) => (b.cubes ?? []).map((c) => ({ ...c, bone: b.name })));
if (allCubes.length > 60) fail(`${allCubes.length} cubes (budget ~60)`);
else ok(`${allCubes.length} cubes in ${geo.bones.length} bones`);
const boneNames = new Set(geo.bones.map((b) => b.name));
for (const b of geo.bones) if (b.parent && !boneNames.has(b.parent)) fail(`bone ${b.name} has unknown parent ${b.parent}`);
const bound = geo.bones.filter((b) => b.binding === "q.item_slot_to_bone_name(c.item_slot)");
if (!bound.length) fail("no bone is bound to the item slot");
for (const b of bound) if (!(b.cubes ?? []).length) fail(`bound bone ${b.name} owns no cubes (an empty bound bone may be drawn unbound in game)`);
let faceCount = 0;
for (const c of allCubes) {
    if (c.size.some((s) => s < 0)) fail(`negative cube size in ${c.bone}`);
    for (const [f, uv] of Object.entries(c.uv)) {
        faceCount++;
        const [u, v] = uv.uv;
        const [w, h] = uv.uv_size;
        const u0 = Math.min(u, u + w), u1 = Math.max(u, u + w), v0 = Math.min(v, v + h), v1 = Math.max(v, v + h);
        if (u0 < 0 || v0 < 0 || u1 > TW + 1e-6 || v1 > TH + 1e-6) fail(`${c.bone} ${f} face UV [${u},${v}]+[${w},${h}] leaves the ${TW}x${TH} texture`);
        // a face whose whole UV area is transparent would vanish in game
        let seen = 0;
        const sx = tex.w / TW, sy = tex.h / TH;
        for (let y = Math.floor(v0 * sy); y < Math.ceil(v1 * sy); y++) for (let x = Math.floor(u0 * sx); x < Math.ceil(u1 * sx); x++) if (tex.px[(y * tex.w + x) * 4 + 3] >= 128) seen++;
        if (!seen) fail(`${c.bone} ${f} face samples only transparent texels`);
    }
    const expect = ["north", "south", "east", "west", "up", "down"].filter((f) => !c.uv[f]);
    if (expect.length) console.log(`note  ${c.bone} cube at ${JSON.stringify(c.origin)} has no ${expect.join("/")} face(s)`);
}
ok(`${faceCount} faces checked against the texture`);

// the other files of the weapon
const att = readJSON(ATT)["minecraft:attachable"].description;
const anims = readJSON(ANIM).animations;
const item = readJSON(ITEM)["minecraft:item"];
const meta = readJSON(META);
if (att.identifier !== "sg:sorc_blade") fail(`attachable identifier ${att.identifier}`);
if (att.geometry.default !== geo.description.identifier) fail(`attachable geometry ${att.geometry.default} != ${geo.description.identifier}`);
for (const [k, t] of Object.entries(att.textures)) {
    if (!existsSync(at(`RP/${t}.png`)) && !t.startsWith("textures/misc/")) fail(`attachable texture ${k} -> ${t}.png does not exist`);
}
for (const [short, full] of Object.entries(att.animations)) {
    if (!anims[full]) fail(`attachable animation ${short} -> ${full} is not in ${ANIM}`);
    else for (const bone of Object.keys(anims[full].bones ?? {})) if (!boneNames.has(bone)) fail(`${full} animates bone "${bone}" which the geo does not have`);
}
for (const entry of att.scripts?.animate ?? []) for (const short of Object.keys(entry)) if (!att.animations[short]) fail(`scripts.animate uses unknown animation ${short}`);
if (item.description.identifier !== "sg:sorc_blade") fail(`item identifier ${item.description.identifier}`);
if (item.components["minecraft:icon"]?.textures?.default !== "sg_sorc_blade") fail("item icon key is not sg_sorc_blade");
if (meta.id !== "sg:sorc_blade" || meta.iconKey !== "sg_sorc_blade" || !existsSync(at(`RP/${meta.iconPath}.png`))) fail("meta id/iconKey/iconPath mismatch");
if (problems === 0) ok("attachable, animations, item and meta agree");

// ------------------------------------------------------------------------------------------ renderer
const rad = (d) => (d * Math.PI) / 180;
const mul = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
const apply = (M, p) => [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2]);
const Rx = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rz = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
// Bedrock euler [a, b, c] (x first, then y, then z; x and z turned the Blockbench way round)
const euler = ([a, b, c]) => mul(Rz(rad(-c)), mul(Ry(rad(b)), Rx(rad(-a))));
const rotAbout = (M, pivot, p) => {
    const q = apply(M, [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]]);
    return [q[0] + pivot[0], q[1] + pivot[1], q[2] + pivot[2]];
};
// same face table as draw_blade.mjs: [TL, TR, BL]
function faceCorners(face, [x0, y0, z0], [x1, y1, z1]) {
    switch (face) {
        case "north": return [[x0, y1, z0], [x1, y1, z0], [x0, y0, z0]];
        case "south": return [[x1, y1, z1], [x0, y1, z1], [x1, y0, z1]];
        case "east": return [[x0, y1, z1], [x0, y1, z0], [x0, y0, z1]];
        case "west": return [[x1, y1, z0], [x1, y1, z1], [x1, y0, z0]];
        case "up": return [[x1, y1, z0], [x0, y1, z0], [x1, y1, z1]];
        default: return [[x1, y0, z1], [x0, y0, z1], [x1, y0, z0]];
    }
}
const byName = new Map(geo.bones.map((b) => [b.name, b]));
function boneChain(name) {
    const chain = [];
    for (let b = byName.get(name); b; b = b.parent ? byName.get(b.parent) : null) chain.push(b);
    return chain; // innermost first
}
const quads = []; // { p: [TL, TR, BR, BL] model space, uv: [[u,v] x4] }
for (const b of geo.bones) {
    for (const c of b.cubes ?? []) {
        const from = c.origin;
        const to = c.origin.map((v, k) => v + c.size[k]);
        for (const [f, uv] of Object.entries(c.uv)) {
            let [TL, TR, BL] = faceCorners(f, from, to);
            let BR = [TR[0] + BL[0] - TL[0], TR[1] + BL[1] - TL[1], TR[2] + BL[2] - TL[2]];
            let pts = [TL, TR, BR, BL];
            if (c.rotation) pts = pts.map((p) => rotAbout(euler(c.rotation), c.pivot, p));
            for (const bone of boneChain(b.name)) if (bone.rotation) pts = pts.map((p) => rotAbout(euler(bone.rotation), bone.pivot, p));
            const [u, v] = uv.uv;
            const [w, h] = uv.uv_size;
            quads.push({ p: pts, uv: [[u, v], [u + w, v], [u + w, v + h], [u, v + h]] });
        }
    }
}

function render(W, H, yaw, pitch, scale) {
    const img = blank(W, H);
    const depth = new Float32Array(W * H).fill(-Infinity);
    // camera looks from direction d toward the model; Bedrock x is mirrored first so views match Blockbench
    const d = [Math.cos(rad(pitch)) * Math.sin(rad(yaw)), Math.sin(rad(pitch)), Math.cos(rad(pitch)) * Math.cos(rad(yaw))];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => {
        const l = Math.hypot(...a);
        return a.map((v) => v / l);
    };
    const right = norm(cross([0, 1, 0], d));
    const up = cross(d, right);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // fit: model spans roughly y -4..17 units
    const cy = 6.5;
    const light = norm([-0.35, 1, 0.55]);
    const sxs = tex.w / TW, sys = tex.h / TH;
    for (const q of quads) {
        const P = q.p.map((p) => [-p[0], p[1], p[2]]);
        const nrm = norm(cross([P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]]));
        const shade = 0.62 + 0.38 * Math.abs(dot(nrm, light));
        const S = P.map((p) => [W / 2 + dot(p, right) * scale, H / 2 - (dot(p, up) - cy * (up[1])) * scale, dot(p, d)]);
        for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
            const A = S[a], B = S[b], C = S[c];
            const area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
            if (Math.abs(area) < 1e-9) continue;
            const minX = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0])));
            const maxX = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
            const minY = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1])));
            const maxY = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
            for (let y = minY; y <= maxY; y++) {
                for (let x = minX; x <= maxX; x++) {
                    const px = x + 0.5, py = y + 0.5;
                    const w0 = ((B[0] - px) * (C[1] - py) - (C[0] - px) * (B[1] - py)) / area;
                    const w1 = ((C[0] - px) * (A[1] - py) - (A[0] - px) * (C[1] - py)) / area;
                    const w2 = 1 - w0 - w1;
                    if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
                    const z = w0 * A[2] + w1 * B[2] + w2 * C[2];
                    if (z <= depth[y * W + x]) continue;
                    const u = w0 * q.uv[a][0] + w1 * q.uv[b][0] + w2 * q.uv[c][0];
                    const v = w0 * q.uv[a][1] + w1 * q.uv[b][1] + w2 * q.uv[c][1];
                    const tx = Math.min(tex.w - 1, Math.max(0, Math.floor(u * sxs)));
                    const ty = Math.min(tex.h - 1, Math.max(0, Math.floor(v * sys)));
                    const o = (ty * tex.w + tx) * 4;
                    if (tex.px[o + 3] < 128) continue;
                    depth[y * W + x] = z;
                    const i = (y * W + x) * 4;
                    img.px[i] = Math.round(tex.px[o] * shade);
                    img.px[i + 1] = Math.round(tex.px[o + 1] * shade);
                    img.px[i + 2] = Math.round(tex.px[o + 2] * shade);
                    img.px[i + 3] = 255;
                }
            }
        }
    }
    return img;
}

// ------------------------------------------------------------------------------------------ contact sheet
const PANEL = 420;
const sheet = blank(PANEL * 3, PANEL * 2);
const bg = (x, y) => {
    const t = y / sheet.h;
    return [Math.round(150 - 40 * t), Math.round(156 - 40 * t), Math.round(168 - 38 * t), 255];
};
for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) sheet.px.set(bg(x, y), (y * sheet.w + x) * 4);
function paste(img, ox, oy) {
    for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
            const s = (y * img.w + x) * 4;
            if (img.px[s + 3] === 0) continue;
            const d = ((oy + y) * sheet.w + ox + x) * 4;
            const a = img.px[s + 3] / 255;
            for (let k = 0; k < 3; k++) sheet.px[d + k] = Math.round(img.px[s + k] * a + sheet.px[d + k] * (1 - a));
        }
    }
}
const SC = 18; // px per model unit
paste(render(PANEL, PANEL, 90, 0, SC), 0, 0); // flat side
paste(render(PANEL, PANEL, 50, 22, SC), PANEL, 0); // 3/4
paste(render(PANEL, PANEL, -130, 18, SC), PANEL * 2, 0); // 3/4 from the other side
paste(render(PANEL, PANEL, 0, 12, SC), 0, PANEL); // edge-on
const bigIcon = blank(icon.w * 10, icon.h * 10);
blit(bigIcon, icon, 0, 0, 10);
paste(bigIcon, PANEL + (PANEL - bigIcon.w) / 2, PANEL + (PANEL - bigIcon.h) / 2);
// raw texture on a checkerboard
const T4 = blank(tex.w * 6, tex.h * 6);
for (let y = 0; y < T4.h; y++) for (let x = 0; x < T4.w; x++) {
    const c = ((x / 12) ^ (y / 12)) & 1 ? 90 : 110;
    T4.px.set([c, c, c, 255], (y * T4.w + x) * 4);
}
const t4 = blank(tex.w * 6, tex.h * 6);
blit(t4, tex, 0, 0, 6);
for (let i = 0; i < t4.w * t4.h; i++) if (t4.px[i * 4 + 3] > 0) T4.px.set(t4.px.subarray(i * 4, i * 4 + 4), i * 4);
paste(T4, PANEL * 2 + (PANEL - T4.w) / 2, PANEL + (PANEL - T4.h) / 2);
writeFileSync(at("tools/sorcery/preview_blade.png"), encodePNG(sheet));
console.log("wrote tools/sorcery/preview_blade.png");
console.log(problems ? `\n${problems} problem(s)` : "\nall checks passed");
process.exit(problems ? 1 : 0);
