// tools/sorcery/render_scythe.mjs - checks the sorcery scythe's files and renders a preview sheet.
//   node tools/sorcery/render_scythe.mjs   (from the pack root) -> tools/sorcery/preview_scythe.png
// Checks: geo parses, cubes only, every face UV inside the texture and not fully transparent; the attachable,
// its animations, the item and the meta file parse and point at things that exist.
// Preview: orthographic views drawn face by face with the per-face UVs. Bedrock model space is mirrored in X
// (the player's right arm sits at -x), so, like Blockbench, x is negated for display; face UV orientation follows
// Blockbench's (Java-style) conventions in display space.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG, setPixel } from "../img.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const P = {
    geo: "RP/models/entity/sorc/sorc_scythe.geo.json",
    tex: "RP/textures/sorc/sorc_scythe.png",
    icon: "RP/textures/items/sorc/sorc_scythe.png",
    att: "RP/attachables/sorc_scythe.json",
    anim: "RP/animations/sorc/sorc_scythe.animation.json",
    item: "BP/items/sorc_scythe.json",
    meta: "tools/sorcery/sorc_scythe.meta.json",
    out: "tools/sorcery/preview_scythe.png",
};
const abs = (rel) => path.join(ROOT, rel);
let problems = 0;
const fail = (msg) => {
    problems++;
    console.log(`PROBLEM: ${msg}`);
};
const readJson = (rel) => {
    try {
        return JSON.parse(readFileSync(abs(rel), "utf8"));
    } catch (e) {
        fail(`${rel}: ${e.message}`);
        return null;
    }
};

// ---- checks -----------------------------------------------------------------------------------------------------
const geoFile = readJson(P.geo);
const tex = decodePNG(readFileSync(abs(P.tex)));
const icon = decodePNG(readFileSync(abs(P.icon)));
const geo = geoFile["minecraft:geometry"][0];
const desc = geo.description;
if (desc.identifier !== "geometry.sg_sorc_scythe") fail(`geometry identifier is ${desc.identifier}`);
if (desc.texture_width !== tex.w || desc.texture_height !== tex.h) fail(`geo says ${desc.texture_width}x${desc.texture_height}, texture is ${tex.w}x${tex.h}`);
if (![[16, 16], [32, 32]].some(([w, h]) => icon.w === w && icon.h === h)) fail(`icon is ${icon.w}x${icon.h}`);
const bones = new Map(geo.bones.map((b) => [b.name, b]));
let cubeCount = 0;
for (const b of geo.bones) {
    if (b.poly_mesh) fail(`bone ${b.name} has a poly_mesh`);
    if (b.parent && !bones.has(b.parent)) fail(`bone ${b.name} has unknown parent ${b.parent}`);
    for (const c of b.cubes ?? []) {
        cubeCount++;
        if (Array.isArray(c.uv)) fail(`bone ${b.name}: box UV cube (expected per-face UV)`);
        for (const [face, f] of Object.entries(c.uv ?? {})) {
            const [u, v] = f.uv;
            const [w, h] = f.uv_size;
            const [ua, ub, va, vb] = [Math.min(u, u + w), Math.max(u, u + w), Math.min(v, v + h), Math.max(v, v + h)];
            if (ua < 0 || va < 0 || ub > tex.w || vb > tex.h) fail(`bone ${b.name} cube ${JSON.stringify(c.origin)} ${face}: uv ${JSON.stringify(f)} leaves the texture`);
            let opaque = 0;
            for (let y = Math.floor(va); y < Math.max(Math.ceil(vb), Math.floor(va) + 1); y++) {
                for (let x = Math.floor(ua); x < Math.max(Math.ceil(ub), Math.floor(ua) + 1); x++) if (tex.px[(y * tex.w + x) * 4 + 3] >= 128) opaque++;
            }
            if (!opaque) fail(`bone ${b.name} cube ${JSON.stringify(c.origin)} ${face}: its UV area is fully transparent (invisible face)`);
        }
    }
}
if (cubeCount > 60) fail(`${cubeCount} cubes (brief: under ~60)`);
if (!bones.get("root_item")?.binding) fail("root_item bone has no binding");
for (const b of geo.bones) if (b.binding && !(b.cubes ?? []).length) fail(`bound bone ${b.name} has no cubes`);

const att = readJson(P.att)?.["minecraft:attachable"]?.description;
const animFile = readJson(P.anim);
if (att) {
    if (att.identifier !== "sg:sorc_scythe") fail(`attachable identifier ${att.identifier}`);
    if (att.geometry?.default !== desc.identifier) fail(`attachable geometry ${att.geometry?.default}`);
    if (!existsSync(abs(`RP/${att.textures?.default}.png`))) fail(`attachable texture ${att.textures?.default} does not exist`);
    if (att.textures?.enchanted !== "textures/misc/enchanted_item_glint") fail("attachable enchanted texture is not the vanilla glint");
    if (att.materials?.default !== "entity_alphatest" || att.materials?.enchanted !== "entity_alphatest_glint") fail(`attachable materials ${JSON.stringify(att.materials)}`);
    if (!att.render_controllers?.includes("controller.render.item_default")) fail("attachable render controller is not controller.render.item_default");
    for (const [key, name] of Object.entries(att.animations ?? {})) {
        const a = animFile?.animations?.[name];
        if (!a) fail(`attachable animation ${key} -> ${name} is not defined in ${P.anim}`);
        for (const bone of Object.keys(a?.bones ?? {})) if (!bones.has(bone)) fail(`${name} animates unknown bone ${bone}`);
    }
    const used = (att.scripts?.animate ?? []).flatMap((e) => Object.keys(e));
    for (const key of used) if (!att.animations?.[key]) fail(`scripts.animate uses ${key}, which is not in animations`);
}
const item = readJson(P.item);
if (item) {
    const it = item["minecraft:item"];
    const comp = it?.components ?? {};
    if (item.format_version !== "1.21.60") fail(`item format_version ${item.format_version}`);
    if (it?.description?.identifier !== "sg:sorc_scythe") fail("item identifier");
    if (it?.description?.menu_category?.category !== "equipment") fail("item menu category");
    if (comp["minecraft:icon"]?.textures?.default !== "sg_sorc_scythe") fail("item icon key");
    if (comp["minecraft:max_stack_size"] !== 1) fail("item max stack");
    if (comp["minecraft:damage"] !== 7) fail("item damage");
    if (comp["minecraft:can_destroy_in_creative"] !== false) fail("item can_destroy_in_creative");
    if (!comp["minecraft:durability"]?.max_durability) fail("item durability");
    if (!comp["minecraft:enchantable"]?.slot) fail("item enchantable slot");
}
const meta = readJson(P.meta);
if (meta) {
    for (const k of ["id", "name", "iconKey", "iconPath", "lore", "class", "look"]) if (meta[k] === undefined) fail(`meta is missing ${k}`);
    if (meta.id !== "sg:sorc_scythe" || meta.iconKey !== "sg_sorc_scythe" || meta.class !== "hollowborn") fail("meta id/iconKey/class");
    if (!existsSync(abs(`RP/${meta.iconPath}.png`))) fail(`meta iconPath ${meta.iconPath} does not exist`);
}

// ---- renderer ---------------------------------------------------------------------------------------------------
// Faces of a display-space box: [P(s, t), normal], s = texture-left -> right, t = texture-top -> bottom.
const boxFaces = (x0, x1, y0, y1, z0, z1) => ({
    north: [(s, t) => [x1 - s * (x1 - x0), y1 - t * (y1 - y0), z0], [0, 0, -1]],
    south: [(s, t) => [x0 + s * (x1 - x0), y1 - t * (y1 - y0), z1], [0, 0, 1]],
    east: [(s, t) => [x1, y1 - t * (y1 - y0), z1 - s * (z1 - z0)], [1, 0, 0]],
    west: [(s, t) => [x0, y1 - t * (y1 - y0), z0 + s * (z1 - z0)], [-1, 0, 0]],
    up: [(s, t) => [x0 + s * (x1 - x0), y1, z0 + t * (z1 - z0)], [0, 1, 0]],
    down: [(s, t) => [x0 + s * (x1 - x0), y0, z0 + t * (z1 - z0)], [0, -1, 0]],
});
const quads = [];
for (const b of geo.bones) {
    for (const c of b.cubes ?? []) {
        const [ox, oy, oz] = c.origin;
        const [sx, sy, sz] = c.size;
        const F = boxFaces(-(ox + sx), -ox, oy, oy + sy, oz, oz + sz);
        for (const [face, f] of Object.entries(c.uv)) quads.push({ at: F[face][0], n: F[face][1], uv: f.uv, size: f.uv_size });
    }
}
const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const LIGHT = norm([-0.35, 0.85, -0.4]);

// Renders `list` (textured quads, or quads with a flat `color`) looking along `fwd` into a w x h image.
function render(list, fwd, w, h, scale, bg) {
    const F = norm(fwd);
    const Rv = norm(cross(F, [0, 1, 0]));
    const U = cross(Rv, F);
    const img = blank(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setPixel(img, x, y, bg(x, y));
    const proj = (p) => [dot(p, Rv) * scale, -dot(p, U) * scale, dot(p, F)];
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of list) {
        for (const [s, t] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const [px, py] = proj(q.at(s, t));
            [minX, minY, maxX, maxY] = [Math.min(minX, px), Math.min(minY, py), Math.max(maxX, px), Math.max(maxY, py)];
        }
    }
    const offX = w / 2 - (minX + maxX) / 2;
    const offY = h / 2 - (minY + maxY) / 2;
    const zbuf = new Float64Array(w * h).fill(Infinity);
    for (const q of list) {
        const A = proj(q.at(0, 0));
        const Bp = proj(q.at(1, 0));
        const D = proj(q.at(0, 1));
        const e1 = [Bp[0] - A[0], Bp[1] - A[1]];
        const e2 = [D[0] - A[0], D[1] - A[1]];
        const det = e1[0] * e2[1] - e1[1] * e2[0];
        if (Math.abs(det) < 1e-6) continue;
        const shade = 0.58 + 0.42 * Math.max(0, dot(q.n, LIGHT)) + (dot(q.n, F) > 0 ? -0.1 : 0);
        const xs = [A[0], Bp[0], D[0], Bp[0] + e2[0]];
        const ys = [A[1], Bp[1], D[1], Bp[1] + e2[1]];
        for (let py = Math.floor(Math.min(...ys) + offY); py <= Math.ceil(Math.max(...ys) + offY); py++) {
            for (let px = Math.floor(Math.min(...xs) + offX); px <= Math.ceil(Math.max(...xs) + offX); px++) {
                if (px < 0 || py < 0 || px >= w || py >= h) continue;
                const dx = px + 0.5 - offX - A[0];
                const dy = py + 0.5 - offY - A[1];
                const s = (dx * e2[1] - dy * e2[0]) / det;
                const t = (e1[0] * dy - e1[1] * dx) / det;
                if (s < 0 || s > 1 || t < 0 || t > 1) continue;
                const depth = A[2] + s * (Bp[2] - A[2]) + t * (D[2] - A[2]);
                const i = py * w + px;
                if (depth >= zbuf[i] - 1e-4) continue;
                let rgb = q.color;
                if (!rgb) {
                    const u = Math.min(tex.w - 1, Math.floor(q.uv[0] + Math.min(s, 0.9999) * q.size[0]));
                    const v = Math.min(tex.h - 1, Math.floor(q.uv[1] + Math.min(t, 0.9999) * q.size[1]));
                    const o = (v * tex.w + u) * 4;
                    if (tex.px[o + 3] < 128) continue;
                    rgb = tex.px.subarray(o, o + 3);
                }
                zbuf[i] = depth;
                setPixel(img, px, py, [0, 1, 2].map((k) => Math.min(255, Math.round(rgb[k] * shade))).concat(255));
            }
        }
    }
    return img;
}

// ---- held preview (third person). This is MY READING of the attachable binding drawn on a plain player, not the
// game's renderer: the bound root lands at the rightItem pivot + (0, -24, 0) + the hold position (under this reading
// the crusader and vanilla trident numbers both put their grip in the fist), turns about its pivot, and the right
// arm carries the vanilla "holding" tilt of -18 degrees. Bedrock rotation -> display: Rz(z) Ry(-y) Rx(-x); x negated.
const rad = (d) => (d * Math.PI) / 180;
const Rx = (d) => [[1, 0, 0], [0, Math.cos(rad(d)), -Math.sin(rad(d))], [0, Math.sin(rad(d)), Math.cos(rad(d))]];
const Ry = (d) => [[Math.cos(rad(d)), 0, Math.sin(rad(d))], [0, 1, 0], [-Math.sin(rad(d)), 0, Math.cos(rad(d))]];
const Rz = (d) => [[Math.cos(rad(d)), -Math.sin(rad(d)), 0], [Math.sin(rad(d)), Math.cos(rad(d)), 0], [0, 0, 1]];
const mm = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const mv = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const bedrockRot = ([x, y, z]) => mm(Rz(z), mm(Ry(-y), Rx(-x)));
function heldQuads() {
    const hold = animFile?.animations?.["animation.sg_sorc_scythe.third_person_hold"]?.bones?.root_item;
    if (!hold) return quads;
    const armPivot = [5, 22, 0];
    const armR = bedrockRot([-18, 0, 0]);
    const arm = (p) => add(armPivot, mv(armR, sub(p, armPivot)));
    const itemR = bedrockRot(hold.rotation);
    const grip = add([6, 15 - 24, 1], [-hold.position[0], hold.position[1], hold.position[2]]);
    const list = quads.map((q) => ({ ...q, at: (s, t) => arm(add(grip, mv(itemR, q.at(s, t)))), n: mv(mm(armR, itemR), q.n) }));
    const box = (b, color, moved) => {
        for (const [at, n] of Object.values(boxFaces(...b))) list.push({ at: moved ? (s, t) => arm(at(s, t)) : at, n: moved ? mv(armR, n) : n, color });
    };
    const [skin, shirt, pants] = [[196, 150, 120], [70, 118, 150], [58, 62, 118]];
    box([-4, 4, 24, 32, -4, 4], skin);
    box([-4, 4, 12, 24, -2, 2], shirt);
    box([4, 8, 12, 24, -2, 2], shirt, true);
    box([-8, -4, 12, 24, -2, 2], shirt);
    box([0, 4, 0, 12, -2, 2], pants);
    box([-4, 0, 0, 12, -2, 2], pants);
    return list;
}

const dark = (x, y) => [34 + (y >> 5), 37 + (y >> 5), 46 + (y >> 4), 255];
const sky = (x, y) => [150 + (y >> 3), 186 + (y >> 4), 222, 255];
const slot = () => [139, 139, 139, 255];
const PW = 330;
const PH = 380;
const views = [
    render(quads, [1, 0, 0], PW, PH, 8, dark), // from -x: blade on the left
    render(quads, [-1, 0, 0], PW, PH, 8, dark), // from +x
    render(quads, [0, -0.25, 1], PW, PH, 8, dark), // from the front (-z), slightly above
    render(quads, [0.8, -0.35, 0.45], PW, PH, 8, dark), // 3/4 front-left, above
    render(quads, [-0.7, -0.3, -0.62], PW, PH, 8, sky), // 3/4 back-right, on a light sky
];
const held = heldQuads();
const heldViews = [
    render(held, [-1, 0, 0], 300, PH, 5, sky), // player's right side, facing right
    render(held, [-0.6, -0.3, 0.75], 300, PH, 5, sky), // front-right, above
    render(held, [-0.25, -0.35, -1], 300, PH, 5, sky), // behind, like the F5 camera
];
const sheet = blank(PW * 5 + 24, PH * 2 + 20);
for (let i = 0; i < sheet.w * sheet.h; i++) sheet.px.set([24, 24, 30, 255], i * 4);
views.forEach((v, i) => blit(sheet, v, 4 + i * (PW + 4), 4));
// second row: icon on an inventory slot at 8x and 2x, and the texture atlas at 4x
const panel = (w, h, fill) => {
    const p = blank(w, h);
    for (let i = 0; i < w * h; i++) p.px.set(fill, i * 4);
    return p;
};
const iconBig = panel(icon.w * 8 + 16, icon.h * 8 + 16, slot());
const iconLayer = blank(icon.w * 8, icon.h * 8);
blit(iconLayer, icon, 0, 0, 8);
const put = (dst, src, x, y) => {
    for (let j = 0; j < src.h; j++) {
        for (let i = 0; i < src.w; i++) {
            const o = (j * src.w + i) * 4;
            if (src.px[o + 3] >= 128) setPixel(dst, x + i, y + j, src.px.subarray(o, o + 4));
        }
    }
};
put(iconBig, iconLayer, 8, 8);
blit(sheet, iconBig, 4, PH + 12);
const iconSmall = panel(icon.w * 2 + 8, icon.h * 2 + 8, slot());
const small = blank(icon.w * 2, icon.h * 2);
blit(small, icon, 0, 0, 2);
put(iconSmall, small, 4, 4);
blit(sheet, iconSmall, icon.w * 8 + 28, PH + 12);
const atlas = panel(tex.w * 4, tex.h * 4, [60, 60, 70, 255]);
const atlasLayer = blank(tex.w * 4, tex.h * 4);
blit(atlasLayer, tex, 0, 0, 4);
put(atlas, atlasLayer, 0, 0);
blit(sheet, atlas, icon.w * 8 + icon.w * 2 + 48, PH + 12);
heldViews.forEach((v, i) => blit(sheet, v, 636 + i * 304, PH + 12));
writeFileSync(abs(P.out), encodePNG(sheet));

console.log(`render_scythe: ${cubeCount} cubes, ${quads.length} faces, texture ${tex.w}x${tex.h}, icon ${icon.w}x${icon.h} -> ${P.out}`);
console.log(`check: ${problems} problem(s)`);
process.exit(problems ? 1 : 0);
