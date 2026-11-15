// tools/sorcery/render_axe.mjs - preview of the sorcery axe: geometry + texture + hold animations -> one PNG.
//   node tools/sorcery/render_axe.mjs
//   node tools/sorcery/render_axe.mjs --geo <geo.json> --tex <png> --anim <anim.json> --prefix <animation.x> --out <png>
// Panels: side view, 3/4 view, back 3/4 view (orthographic), then a first-person and a third-person hold using the
// attachable's own hold animations on a stand-in player, then the icon (x4) and the texture sheet (x2).
// Without --geo it also validates sg:sorc_axe end to end (geometry, UVs, attachable, animations, item, meta) and
// exits non-zero on any problem.
// Conventions follow Blockbench's Bedrock display (which matches the game): model X is mirrored, bone and cube
// rotations are Euler ZYX with X and Y negated, animation positions have X negated. An item bound with
// q.item_slot_to_bone_name sits with its model origin 24 units below the rightItem pivot (so y = 24 is the hand),
// which is what the vanilla spyglass/trident and the Crusader set's offsets of ~22-26 imply.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const arg = (name, dflt) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : dflt;
};
const GEO = arg("geo", path.join(ROOT, "RP/models/entity/sorc/sorc_axe.geo.json"));
const TEX = arg("tex", path.join(ROOT, "RP/textures/sorc/sorc_axe.png"));
const ANIM = arg("anim", path.join(ROOT, "RP/animations/sorc/sorc_axe.animation.json"));
const PREFIX = arg("prefix", "animation.sg_sorc_axe");
const ICON = arg("icon", path.join(ROOT, "RP/textures/items/sorc/sorc_axe.png"));
const OUT = arg("out", path.join(ROOT, "tools/sorcery/preview_axe.png"));

// ---- matrices (4x4, row-major, column vectors) ------------------------------------------------------------
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    return o;
}
const M = (...ms) => ms.reduce((a, b) => mul(a, b));
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const Sc = (s) => (Array.isArray(s) ? [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1] : [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);
const rad = (d) => (d * Math.PI) / 180;
const Rx = (d) => [1, 0, 0, 0, 0, Math.cos(rad(d)), -Math.sin(rad(d)), 0, 0, Math.sin(rad(d)), Math.cos(rad(d)), 0, 0, 0, 0, 1];
const Ry = (d) => [Math.cos(rad(d)), 0, Math.sin(rad(d)), 0, 0, 1, 0, 0, -Math.sin(rad(d)), 0, Math.cos(rad(d)), 0, 0, 0, 0, 1];
const Rz = (d) => [Math.cos(rad(d)), -Math.sin(rad(d)), 0, 0, Math.sin(rad(d)), Math.cos(rad(d)), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const R = ([x, y, z]) => M(Rz(z), Ry(-y), Rx(-x)); // a Bedrock rotation, in display space
const V = ([x, y, z]) => [-x, y, z]; // a Bedrock point/offset, in display space
const ap = (m, p) => [0, 1, 2].map((r) => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
};

// ---- geometry -> textured quads ----------------------------------------------------------------------------
function num(v) {
    return typeof v === "number" ? v : 0; // molang strings (spins etc.) preview at their t = 0 value
}
function boneMatrices(bones, anim, rootParent) {
    const byName = new Map(bones.map((b) => [b.name.toLowerCase(), b]));
    const out = new Map();
    const get = (key) => {
        if (out.has(key)) return out.get(key);
        const b = byName.get(key);
        const parent = b.parent ? get(b.parent.toLowerCase()) : rootParent;
        const pv = V(b.pivot ?? [0, 0, 0]);
        const a = anim?.[key] ?? {};
        const pick = (ch) => {
            const v = a[ch];
            if (v === undefined) return undefined;
            if (!Array.isArray(v) && typeof v === "object") return Object.values(v)[0]; // keyframes: first one
            return v;
        };
        const ar = pick("rotation");
        const apos = pick("position");
        const asc = pick("scale");
        const rot = [0, 1, 2].map((i) => (b.rotation?.[i] ?? 0) + num(ar?.[i]));
        const pos = apos ? V(apos.map(num)) : [0, 0, 0];
        const m = M(parent, T(pv[0] + pos[0], pv[1] + pos[1], pv[2] + pos[2]), R(rot), Sc(asc ?? 1), T(-pv[0], -pv[1], -pv[2]));
        out.set(key, m);
        return m;
    };
    for (const b of bones) get(b.name.toLowerCase());
    return out;
}
// corners (Bedrock coords) of each face as TL, TR, BL, BR of its UV rectangle
function faceCorners(x0, y0, z0, x1, y1, z1) {
    return {
        north: [[x0, y1, z0], [x1, y1, z0], [x0, y0, z0], [x1, y0, z0]],
        south: [[x1, y1, z1], [x0, y1, z1], [x1, y0, z1], [x0, y0, z1]],
        east: [[x1, y1, z0], [x1, y1, z1], [x1, y0, z0], [x1, y0, z1]],
        west: [[x0, y1, z1], [x0, y1, z0], [x0, y0, z1], [x0, y0, z0]],
        up: [[x0, y1, z1], [x1, y1, z1], [x0, y1, z0], [x1, y1, z0]],
        down: [[x0, y0, z0], [x1, y0, z0], [x0, y0, z1], [x1, y0, z1]],
    };
}
function boxUV(u, v, [w, h, d]) {
    const f = (a, b, c, e) => ({ uv: [a, b], uv_size: [c, e] });
    return { east: f(u, v + d, d, h), north: f(u + d, v + d, w, h), west: f(u + d + w, v + d, d, h), south: f(u + 2 * d + w, v + d, w, h), up: f(u + d, v, w, d), down: f(u + d + w, v, w, d) };
}
function quads(geo, tex, anim, rootParent, tint) {
    const mats = boneMatrices(geo.bones, anim, rootParent);
    const out = [];
    // UVs are in texture_width/height units; the PNG may be larger (a hi-res texture), so scale to its pixels
    const ku = tex.w / (geo.description.texture_width ?? tex.w);
    const kv = tex.h / (geo.description.texture_height ?? tex.h);
    for (const b of geo.bones) {
        const bm = mats.get(b.name.toLowerCase());
        for (const c of b.cubes ?? []) {
            const inf = c.inflate ?? 0;
            const o = c.origin.map((v) => v - inf);
            const s = c.size.map((v) => v + 2 * inf);
            const cp = V(c.pivot ?? [0, 0, 0]);
            const cm = c.rotation ? M(bm, T(...cp), R(c.rotation), T(-cp[0], -cp[1], -cp[2])) : bm;
            const uvs = Array.isArray(c.uv) ? boxUV(c.uv[0], c.uv[1], c.size) : c.uv ?? {};
            const corners = faceCorners(o[0], o[1], o[2], o[0] + s[0], o[1] + s[1], o[2] + s[2]);
            for (const [name, pts] of Object.entries(corners)) {
                const f = uvs[name];
                if (!f) continue;
                const u = f.uv[0] * ku;
                const v = f.uv[1] * kv;
                const w = (f.uv_size?.[0] ?? 0) * ku;
                const h = (f.uv_size?.[1] ?? 0) * kv;
                const P = pts.map((p) => ap(cm, V(p)));
                const box = [Math.min(u, u + w), Math.max(u, u + w), Math.min(v, v + h), Math.max(v, v + h)];
                out.push({ P, UV: [[u, v], [u + w, v], [u, v + h], [u + w, v + h]], box, tex, tint });
            }
        }
    }
    return out;
}
function boxQuads(min, max, m, rgba) {
    // a plain coloured box (stand-in player parts), given in display space
    const cs = faceCorners(min[0], min[1], min[2], max[0], max[1], max[2]);
    return Object.values(cs).map((pts) => ({ P: pts.map((p) => ap(m, p)), UV: null, rgba }));
}

// ---- rasteriser ---------------------------------------------------------------------------------------------
function sample(tex, u, v) {
    const x = Math.floor(u);
    const y = Math.floor(v);
    if (x < 0 || y < 0 || x >= tex.w || y >= tex.h) return null;
    const o = (y * tex.w + x) * 4;
    if (tex.px[o + 3] < 128) return null;
    return tex.px.subarray(o, o + 4);
}
function render(qs, cam, W, H, bg) {
    const img = blank(W, H);
    for (let i = 0; i < W * H; i++) img.px.set(bg, i * 4);
    const zb = new Float64Array(W * H).fill(Infinity);
    const light = norm(cam.light ?? [0.35, 0.8, -0.45]);
    for (const q of qs) {
        const n = norm(cross(sub(q.P[1], q.P[0]), sub(q.P[2], q.P[0])));
        const shade = 0.58 + 0.42 * Math.abs(dot(n, light));
        const pr = q.P.map((p) => cam.project(p));
        if (pr.some((p) => !p)) continue;
        const tris = [[0, 1, 3], [0, 3, 2]];
        for (const t of tris) {
            const [a, b, c] = t.map((k) => pr[k]);
            const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
            if (Math.abs(area) < 1e-9) continue;
            const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
            const maxX = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
            const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
            const maxY = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
            const uvA = q.UV?.[t[0]];
            const uvB = q.UV?.[t[1]];
            const uvC = q.UV?.[t[2]];
            for (let y = minY; y <= maxY; y++) {
                for (let x = minX; x <= maxX; x++) {
                    const px = x + 0.5;
                    const py = y + 0.5;
                    let w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
                    let w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
                    let w2 = 1 - w0 - w1;
                    if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
                    // perspective-correct weights
                    const iw = w0 / a.w + w1 / b.w + w2 / c.w;
                    const p0 = w0 / a.w / iw;
                    const p1 = w1 / b.w / iw;
                    const p2 = w2 / c.w / iw;
                    const depth = p0 * a.z + p1 * b.z + p2 * c.z;
                    const k = y * W + x;
                    if (depth >= zb[k]) continue;
                    let col;
                    if (q.UV) {
                        const u = p0 * uvA[0] + p1 * uvB[0] + p2 * uvC[0];
                        const v = p0 * uvA[1] + p1 * uvB[1] + p2 * uvC[1];
                        // clamp into the face's own UV rectangle so an edge sample never reads the neighbouring texel
                        const uu = Math.min(Math.max(u, q.box[0]), q.box[1] - 1e-6);
                        const vv = Math.min(Math.max(v, q.box[2]), q.box[3] - 1e-6);
                        const s = sample(q.tex, uu, vv);
                        if (!s) continue;
                        col = s;
                    } else col = q.rgba;
                    zb[k] = depth;
                    const f = shade * (q.tint ?? 1);
                    img.px[k * 4] = Math.min(255, col[0] * f);
                    img.px[k * 4 + 1] = Math.min(255, col[1] * f);
                    img.px[k * 4 + 2] = Math.min(255, col[2] * f);
                    img.px[k * 4 + 3] = 255;
                }
            }
        }
    }
    return img;
}
function orthoCam(qs, yaw, pitch, W, H, margin = 12) {
    const fwd = norm([Math.sin(rad(yaw)) * Math.cos(rad(pitch)), -Math.sin(rad(pitch)), Math.cos(rad(yaw)) * Math.cos(rad(pitch))]);
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of qs) for (const p of q.P) {
        const a = dot(p, right);
        const b = dot(p, up);
        x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    }
    const s = Math.min((W - 2 * margin) / (x1 - x0), (H - 2 * margin) / (y1 - y0));
    const cx = W / 2 - s * (x0 + x1) / 2;
    const cy = H / 2 + s * (y0 + y1) / 2;
    return { light: [-right[0] * 0.4 + up[0] - fwd[0] * 0.5, -right[1] * 0.4 + up[1] - fwd[1] * 0.5, -right[2] * 0.4 + up[2] - fwd[2] * 0.5], project: (p) => ({ x: cx + s * dot(p, right), y: cy - s * dot(p, up), z: dot(p, fwd), w: 1 }) };
}
function perspCam(eye, target, fovY, W, H) {
    const fwd = norm(sub(target, eye));
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const f = H / 2 / Math.tan(rad(fovY) / 2);
    return {
        light: [up[0] - fwd[0] * 0.6, up[1] - fwd[1] * 0.6, up[2] - fwd[2] * 0.6],
        project: (p) => {
            const d = sub(p, eye);
            const z = dot(d, fwd);
            if (z < 0.5) return null;
            return { x: W / 2 + (f * dot(d, right)) / z, y: H / 2 - (f * dot(d, up)) / z, z, w: z };
        },
    };
}

// ---- stand-in player (display space: faces -Z, right arm at +X) ------------------------------------------
const SKIN = [196, 150, 118, 255];
const SHIRT = [62, 120, 160, 255];
const PANTS = [58, 60, 110, 255];
function player(pose) {
    const qs = [];
    const body = pose.body ?? I();
    qs.push(...boxQuads([-4, 12, -2], [4, 24, 2], body, SHIRT));
    if (!pose.firstPerson) {
        qs.push(...boxQuads([-4, 24, -4], [4, 32, 4], body, SKIN));
        qs.push(...boxQuads([-4, 0, -2], [0, 12, 2], I(), PANTS));
        qs.push(...boxQuads([0, 0, -2], [4, 12, 2], I(), PANTS));
        qs.push(...boxQuads([-8, 12, -2], [-4, 24, 2], M(body, T(-5, 22, 0), Rx(4), T(5, -22, 0)), SHIRT));
    }
    qs.push(...boxQuads([4, 12, -2], [8, 24, 2], pose.arm, SKIN));
    return qs;
}
function armMatrix(body, rotB, posB) {
    const pv = [5, 22, 0];
    const p = V(posB);
    return M(body, T(pv[0] + p[0], pv[1] + p[1], pv[2] + p[2]), R(rotB), T(-pv[0], -pv[1], -pv[2]));
}
// the attachable's root parent: rightItem (pivot 6,15,1 in display space, child of the arm) with the model
// origin 24 below it
function itemParent(arm, itemPosB = [0, 0, 0]) {
    const p = V(itemPosB);
    return M(arm, T(p[0], p[1], p[2]), T(6, 15 - 24, 1));
}

// ---- main ---------------------------------------------------------------------------------------------------
const geoJson = JSON.parse(readFileSync(GEO, "utf8"));
const geo = geoJson["minecraft:geometry"][0];
const tex = decodePNG(readFileSync(TEX));
let anims = {};
try {
    anims = JSON.parse(readFileSync(ANIM, "utf8")).animations;
} catch {
    console.log(`(no animation file at ${ANIM}; hold panels use no offsets)`);
}
const lower = (bones) => Object.fromEntries(Object.entries(bones ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
const fp = lower(anims[`${PREFIX}.first_person_hold`]?.bones);
const tp = lower(anims[`${PREFIX}.third_person_hold`]?.bones);

const BG = [58, 66, 82, 255];
const PW = 256;
const sheet = blank(PW * 3, PW * 2 + 144);
for (let i = 0; i < sheet.w * sheet.h; i++) sheet.px.set([40, 45, 56, 255], i * 4);
const paste = (img, x, y) => {
    for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) {
        const s = (j * img.w + i) * 4;
        const d = ((y + j) * sheet.w + x + i) * 4;
        sheet.px.set(img.px.subarray(s, s + 4), d);
    }
};
const itemOnly = quads(geo, tex, {}, I());
paste(render(itemOnly, orthoCam(itemOnly, 90, 0, PW, PW), PW, PW, BG), 0, 0); // side: the model's east (+X) faces, edge (-Z) on the left
paste(render(itemOnly, orthoCam(itemOnly, 35, 22, PW, PW), PW, PW, BG), PW, 0);
paste(render(itemOnly, orthoCam(itemOnly, -145, 18, PW, PW), PW, PW, BG), PW * 2, 0);

// first person: body = camera frame, camera looks +Z from eye height (the head is turned 180 in first person)
{
    const arm = armMatrix(I(), [95, -45, 115], [13.5, -10, 12]);
    const qs = [...player({ firstPerson: true, arm }), ...quads(geo, tex, fp, itemParent(arm, [0, 0, -1]))].filter((q) => q.rgba !== SHIRT);
    const W = 384;
    const H = 216;
    const img = render(qs, perspCam([0, 25.9, 0], [0, 25.9, 10], 70, W, H), W, H, [96, 150, 200, 255]);
    paste(img, 0, PW);
}
// third person: holding pose (right arm forward 18 degrees), seen from the front-right
{
    const arm = armMatrix(I(), [-18, 0, 0], [0, 0, 0]);
    const qs = [...player({ arm }), ...quads(geo, tex, tp, itemParent(arm))];
    const img = render(qs, perspCam([46, 30, -46], [2, 17, -8], 45, 384, 256), 384, 256, [96, 150, 200, 255]);
    paste(img, 384, PW);
}
// icon x8 and texture x4 along the bottom strip
{
    let icon;
    try {
        icon = decodePNG(readFileSync(ICON));
    } catch {
        icon = null;
    }
    const strip = blank(sheet.w, 144);
    for (let i = 0; i < strip.w * strip.h; i++) strip.px.set([40, 45, 56, 255], i * 4);
    const put = (img, x, y, s) => {
        for (let j = 0; j < img.h * s; j++) for (let i = 0; i < img.w * s; i++) {
            const o = (Math.floor(j / s) * img.w + Math.floor(i / s)) * 4;
            if (img.px[o + 3] < 8) continue;
            const d = ((y + j) * strip.w + x + i) * 4;
            if (x + i >= strip.w || y + j >= strip.h) continue;
            strip.px.set(img.px.subarray(o, o + 4), d);
        }
    };
    if (icon) put(icon, 8, 8, Math.max(1, Math.floor(128 / icon.h)));
    put(tex, 160, 8, Math.max(1, Math.floor(128 / tex.h)));
    paste(strip, 0, PW * 2);
}
writeFileSync(OUT, encodePNG(sheet));
console.log(`render_axe: ${geo.description.identifier}, ${itemOnly.length} faces -> ${OUT}`);

// ---- validation (default run only) -------------------------------------------------------------------------
if (!process.argv.includes("--geo")) {
    const problems = [];
    const bad = (m) => problems.push(m);
    const readJson = (rel) => {
        try {
            return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
        } catch (e) {
            bad(`${rel}: ${e.message}`);
            return null;
        }
    };
    // geometry: identifier, texture size, cube budget, every face UV inside the texture and not fully transparent
    const d = geo.description;
    if (d.identifier !== "geometry.sg_sorc_axe") bad(`geometry identifier is ${d.identifier}`);
    if (d.texture_width !== tex.w || d.texture_height !== tex.h) bad(`texture is ${tex.w}x${tex.h}, geometry says ${d.texture_width}x${d.texture_height}`);
    if (geoJson.format_version < "1.12.0") bad(`geometry format ${geoJson.format_version} is older than 1.12.0`);
    let cubes = 0;
    let faces = 0;
    const boneNames = new Set(geo.bones.map((b) => b.name.toLowerCase()));
    for (const b of geo.bones) {
        if (b.parent && !boneNames.has(b.parent.toLowerCase())) bad(`bone ${b.name}: parent ${b.parent} missing`);
        for (const c of b.cubes ?? []) {
            cubes++;
            if (c.poly_mesh) bad(`bone ${b.name}: poly_mesh`);
            if (Array.isArray(c.uv)) {
                bad(`bone ${b.name}: box UV cube (expected per-face UVs)`);
                continue;
            }
            for (const [name, f] of Object.entries(c.uv ?? {})) {
                faces++;
                const [u, v] = f.uv;
                const [w, h] = f.uv_size;
                const u0 = Math.min(u, u + w), u1 = Math.max(u, u + w), v0 = Math.min(v, v + h), v1 = Math.max(v, v + h);
                if (u0 < 0 || v0 < 0 || u1 > d.texture_width || v1 > d.texture_height) bad(`bone ${b.name} ${name}: uv ${JSON.stringify(f)} outside ${d.texture_width}x${d.texture_height}`);
                let opaque = 0;
                for (let y = Math.floor(v0); y < Math.ceil(v1); y++) for (let x = Math.floor(u0); x < Math.ceil(u1); x++) if (tex.px[(y * tex.w + x) * 4 + 3] >= 128) opaque++;
                if (!opaque) bad(`bone ${b.name} ${name}: uv ${JSON.stringify(f)} is fully transparent`);
            }
        }
    }
    if (cubes > 60) bad(`${cubes} cubes (budget ~60)`);
    if (!geo.bones[0].binding) bad("root bone has no binding");
    // attachable -> geometry, texture, animations; animations -> bones
    const att = readJson("RP/attachables/sorc_axe.json")?.["minecraft:attachable"]?.description;
    if (att) {
        if (att.identifier !== "sg:sorc_axe") bad(`attachable identifier ${att.identifier}`);
        if (att.geometry?.default !== d.identifier) bad(`attachable geometry ${att.geometry?.default}`);
        try {
            decodePNG(readFileSync(path.join(ROOT, "RP", `${att.textures.default}.png`)));
        } catch (e) {
            bad(`attachable texture ${att.textures?.default}: ${e.message}`);
        }
        if (att.render_controllers?.[0] !== "controller.render.item_default") bad("attachable render controller");
        if (att.materials?.default !== "entity_alphatest" || att.materials?.enchanted !== "entity_alphatest_glint") bad("attachable materials");
        for (const [key, name] of Object.entries(att.animations ?? {})) {
            if (!anims[name]) bad(`attachable animation ${key} -> ${name} is not in the animation file`);
            for (const bone of Object.keys(anims[name]?.bones ?? {})) if (!boneNames.has(bone.toLowerCase())) bad(`${name} animates missing bone ${bone}`);
        }
        for (const entry of att.scripts?.animate ?? []) for (const key of Object.keys(entry)) if (!att.animations?.[key]) bad(`scripts.animate uses unknown ${key}`);
    }
    // item + meta
    const item = readJson("BP/items/sorc_axe.json")?.["minecraft:item"];
    if (item) {
        const c = item.components ?? {};
        if (item.description?.identifier !== "sg:sorc_axe") bad(`item identifier ${item.description?.identifier}`);
        if (c["minecraft:icon"]?.textures?.default !== "sg_sorc_axe") bad("item icon key");
        if (c["minecraft:max_stack_size"] !== 1 || c["minecraft:damage"] !== 7 || c["minecraft:can_destroy_in_creative"] !== false) bad("item stack/damage/creative components");
        if (c["minecraft:enchantable"]?.slot !== "axe") bad("item enchant slot");
        if (!(c["minecraft:durability"]?.max_durability >= 900)) bad("item durability");
    }
    const meta = readJson("tools/sorcery/sorc_axe.meta.json");
    if (meta) {
        try {
            decodePNG(readFileSync(path.join(ROOT, "RP", `${meta.iconPath}.png`)));
        } catch (e) {
            bad(`meta iconPath ${meta.iconPath}: ${e.message}`);
        }
        if (meta.iconKey !== "sg_sorc_axe" || meta.id !== "sg:sorc_axe" || meta.class !== "galeborn" || meta.lore?.length !== 2) bad("meta fields");
    }
    console.log(`check: ${cubes} cubes, ${faces} faces, texture ${tex.w}x${tex.h} - ${problems.length ? `${problems.length} problem(s)` : "all good"}`);
    for (const p of problems) console.log(`  PROBLEM ${p}`);
    if (problems.length) process.exitCode = 1;
}
