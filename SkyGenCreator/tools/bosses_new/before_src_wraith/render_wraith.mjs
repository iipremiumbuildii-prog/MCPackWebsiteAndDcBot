// tools/bosses_new/render_wraith.mjs - quality check for the Hollow Wraith (sg:boss_wraith) and its minion and bolt.
// 1) validates: the three geometries parse, every face UV inside the atlas, no cut texel on a solid cube, bone
//    parents, cube budget; the RP entity files -> geometry / texture / animations / controllers; every
//    animated bone exists; the BP entities and the summon item parse and name each other correctly;
// 2) renders the boss (front, side, back, two 3/4 views, a night view, a head close-up, a top view and four
//    sampled animation poses), the shade, the bolt, the icon and the atlas into tools/bosses_new/preview_wraith.png.
// Run: node tools/bosses_new/render_wraith.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG, blank, blit } from "../img.mjs";
import { collectFaces, renderPanel, addAnim } from "./wraith_raster.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = function (rel) {
    return readFileSync(path.join(ROOT, rel));
};
const json = function (rel) {
    return JSON.parse(rd(rel).toString("utf8"));
};
const tex = decodePNG(rd("RP/textures/bosses_new/wraith.png"));
const icon = decodePNG(rd("RP/textures/items/bosses_new/summon_wraith.png"));
const GEOS = {
    boss: ["RP/models/entity/bosses_new/wraith.geo.json", "geometry.sg_wraith"],
    shade: ["RP/models/entity/bosses_new/wraith_shade.geo.json", "geometry.sg_wraith_shade"],
    bolt: ["RP/models/entity/bosses_new/wraith_bolt.geo.json", "geometry.sg_wraith_bolt"],
};
const problems = [];
const geo = {};
for (const [k, [file, id]] of Object.entries(GEOS)) {
    geo[k] = json(file)["minecraft:geometry"].find(function (x) {
        return x.description.identifier === id;
    });
    if (!geo[k]) throw new Error(`${id} missing in ${file}`);
}

// ------------------------------------------------------------------ geometry validation
for (const [k, g] of Object.entries(geo)) {
    const names = new Set(g.bones.map(function (b) { return b.name; }));
    if (g.description.texture_width !== tex.w || g.description.texture_height !== tex.h) problems.push(`${k}: texture size mismatch`);
    let cubes = 0;
    for (const b of g.bones) {
        if (b.parent && !names.has(b.parent)) problems.push(`${k}.${b.name}: parent ${b.parent} missing`);
        for (const [i, c] of (b.cubes ?? []).entries()) {
            cubes++;
            const flat = c.size.filter(function (v) { return v === 0; }).length;
            const faces = Object.entries(c.uv ?? {});
            if (!flat && faces.length !== 6) problems.push(`${k}.${b.name}#${i}: solid cube with ${faces.length} faces`);
            if (flat && faces.length !== 1) problems.push(`${k}.${b.name}#${i}: plane with ${faces.length} faces`);
            for (const [face, { uv, uv_size }] of faces) {
                const [u0, u1, v0, v1] = [uv[0], uv[0] + uv_size[0], uv[1], uv[1] + uv_size[1]];
                if (u0 < 0 || v0 < 0 || tex.w < u1 || tex.h < v1) problems.push(`${k}.${b.name}#${i}.${face}: uv outside the atlas`);
                if (flat) continue;
                let holes = 0;
                for (let y = v0; y < v1; y++) {
                    for (let x = u0; x < u1; x++) {
                        const o = (y * tex.w + x) * 4;
                        if (tex.px[o + 3] === 0) holes++;
                    }
                }
                if (holes) problems.push(`${k}.${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face`);
            }
        }
    }
    const budget = { boss: 150, shade: 30, bolt: 10 }[k];
    if (budget < cubes) problems.push(`${k}: ${cubes} cubes (budget ${budget})`);
    console.log(`${k}: ${cubes} cubes, ${g.bones.length} bones`);
}

// ------------------------------------------------------------------ cross-references (once the files exist)
const ANIM_FILE = "RP/animations/bosses_new/wraith.animation.json";
const anims = existsSync(path.join(ROOT, ANIM_FILE)) ? json(ANIM_FILE).animations : {};
function checkClient(rel, id, geoKey) {
    if (!existsSync(path.join(ROOT, rel))) return problems.push(`${rel} missing`);
    const d = json(rel)["minecraft:client_entity"].description;
    if (d.identifier !== id) problems.push(`${rel}: identifier ${d.identifier}`);
    if (d.geometry.default !== GEOS[geoKey][1]) problems.push(`${rel}: geometry ${d.geometry.default}`);
    if (d.textures.default !== "textures/bosses_new/wraith") problems.push(`${rel}: texture ${d.textures.default}`);
    if (d.materials.default !== "entity_emissive_alpha") problems.push(`${rel}: material ${d.materials.default}`);
    const ctrlFile = "RP/animation_controllers/bosses_new/wraith.animation_controllers.json";
    const ctrls = existsSync(path.join(ROOT, ctrlFile)) ? json(ctrlFile).animation_controllers : {};
    const names = new Set(geo[geoKey].bones.map(function (b) { return b.name; }));
    for (const [short, full] of Object.entries(d.animations ?? {})) {
        if (full.startsWith("controller.")) {
            const c = ctrls[full];
            if (!c) problems.push(`${rel}: controller ${full} not defined`);
            for (const st of Object.values(c?.states ?? {})) {
                for (const a of st.animations ?? []) {
                    const n = typeof a === "string" ? a : Object.keys(a)[0];
                    if (!d.animations[n]) problems.push(`${full}: state animation ${n} not in ${id}`);
                }
                for (const tr of st.transitions ?? []) for (const s of Object.keys(tr)) if (!c.states[s]) problems.push(`${full}: no state ${s}`);
                for (const s of st.sound_effects ?? []) if (!d.sound_effects?.[s.effect]) problems.push(`${full}: sound ${s.effect} undeclared`);
                for (const s of st.particle_effects ?? []) if (!d.particle_effects?.[s.effect]) problems.push(`${full}: particle ${s.effect} undeclared`);
            }
        } else {
            if (!anims[full]) problems.push(`${rel}: animation ${full} not defined`);
            for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!names.has(bone)) problems.push(`${full}: animates missing bone ${bone}`);
            for (const sfx of Object.values(anims[full]?.sound_effects ?? {})) if (!d.sound_effects?.[sfx.effect]) problems.push(`${full}: sound ${sfx.effect} undeclared`);
            for (const pfx of Object.values(anims[full]?.particle_effects ?? {})) if (!d.particle_effects?.[pfx.effect]) problems.push(`${full}: particle ${pfx.effect} undeclared`);
        }
    }
    for (const e of d.scripts?.animate ?? []) {
        const n = typeof e === "string" ? e : Object.keys(e)[0];
        if (!d.animations[n]) problems.push(`${rel}: animate ${n} not declared`);
    }
}
checkClient("RP/entity/bosses_new/wraith.entity.json", "sg:boss_wraith", "boss");
checkClient("RP/entity/bosses_new/wraith_shade.entity.json", "sg:hollow_shade", "shade");
checkClient("RP/entity/bosses_new/wraith_bolt.entity.json", "sg:wraith_bolt", "bolt");
try {
    const boss = json("BP/entities/bosses_new/wraith.json")["minecraft:entity"];
    const c = boss.components;
    if (boss.description.identifier !== "sg:boss_wraith") problems.push("BP boss identifier");
    if (c["minecraft:health"]?.max !== 2400) problems.push("boss health is not 2400");
    if (c["minecraft:boss"]?.name !== "§5Hollow Wraith" || c["minecraft:boss"]?.hud_range !== 60) problems.push("boss bar");
    if (c["minecraft:loot"]?.table !== "loot_tables/empty.json") problems.push("boss loot table");
    const text = JSON.stringify(boss);
    if (!text.includes("sg:wraith_bolt") || !text.includes("sg:hollow_shade")) problems.push("boss does not name its bolt and shade");
    if (/explo|catch_fire":\s*true|breaks_blocks|lava|fire_affected_by_griefing/.test(text)) problems.push("boss JSON has something griefing");
    const shade = json("BP/entities/bosses_new/wraith_shade.json")["minecraft:entity"];
    if (shade.description.identifier !== "sg:hollow_shade") problems.push("BP shade identifier");
    const bolt = json("BP/entities/bosses_new/wraith_bolt.json")["minecraft:entity"];
    if (bolt.description.identifier !== "sg:wraith_bolt") problems.push("BP bolt identifier");
    if (/catch_fire":\s*true|fire_affected_by_griefing|explo/.test(JSON.stringify(bolt))) problems.push("bolt JSON sets fire or explodes");
    const item = json("BP/items/bosses_new/summon_wraith.json")["minecraft:item"];
    if (item.description.identifier !== "sg:summon_wraith") problems.push("item identifier");
    if (item.components["minecraft:icon"]?.textures?.default !== "sg_summon_wraith") problems.push("item icon key");
    if (!item.components["minecraft:display_name"]?.value) problems.push("item display_name");
} catch (e) {
    problems.push(`BP check failed: ${e.message}`);
}
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log("validation: 0 problems");

// ------------------------------------------------------------------ poses
const A = function (n) {
    return anims[`animation.sg_wraith.${n}`];
};
function pose(extra, t, lt = 0.8) {
    const p = {};
    if (A("idle")) addAnim(p, A("idle"), lt, { lt });
    if (extra) addAnim(p, A(extra), t, { lt: lt + t });
    return p;
}
const DARK = [[34, 30, 50], [16, 14, 26]];
const SKY = [[150, 182, 214], [196, 212, 226]];
const NIGHT = [[8, 8, 18], [2, 2, 8]];
const bossFaces = function (p) {
    return collectFaces(geo.boss, p);
};
const idle = pose();
const F = [0, 27, 0];
const big = function (dir, bg, extra = {}) {
    return renderPanel({ w: 250, h: 520, dir, focus: F, scale: 8.1, bg, faces: bossFaces(extra.pose ?? idle), tex, ambient: extra.ambient ?? 1 });
};
const rowA = [
    big([0, 0.05, -1], DARK),
    big([1, 0.05, 0], SKY),
    big([0, 0.1, 1], DARK),
    big([0.75, 0.4, -0.7], SKY),
    big([-0.7, -0.15, -0.8], DARK),
    big([0.6, 0.2, -0.8], NIGHT, { ambient: 0.28 }),
];
const small = function (name, t, bg) {
    return renderPanel({ w: 200, h: 330, dir: [0.65, 0.2, -0.8], focus: [0, 29, 0], scale: 4.9, bg, faces: bossFaces(pose(name, t)), tex });
};
const rowB = [
    renderPanel({ w: 260, h: 330, dir: [0.55, 0.15, -0.85], focus: [0, 41, -1], scale: 17, bg: DARK, faces: bossFaces(idle), tex }),
    renderPanel({ w: 250, h: 330, dir: [0, 1, -0.02], focus: [0, 30, 0], scale: 9.5, bg: DARK, faces: bossFaces(idle), tex }),
    small("claw", 0.3, SKY),
    small("volley", 0.5, DARK),
    small("summon", 1.2, SKY),
    small("death", 0.7, DARK),
];
const sp = function (g, dir, bg, focus, scale, ambient = 1) {
    return renderPanel({ w: 170, h: 200, dir, focus, scale, bg, faces: collectFaces(g, {}), tex, ambient });
};
const rowC = [
    sp(geo.shade, [0, 0.1, -1], DARK, [0, 9.5, 0], 8.6),
    sp(geo.shade, [0.8, 0.3, -0.6], SKY, [0, 9.5, 0], 8.6),
    sp(geo.shade, [-0.6, 0.2, -0.8], NIGHT, [0, 9.5, 0], 8.6, 0.28),
    sp(geo.bolt, [0.7, 0.4, -0.6], DARK, [0, 3, 0], 16),
];

// ------------------------------------------------------------------ sheet
const PAD = 10;
const iconBig = blank(icon.w * 8, icon.h * 8);
blit(iconBig, icon, 0, 0, 8);
const atlasBig = blank(tex.w * 3, tex.h * 3);
blit(atlasBig, tex, 0, 0, 3);
const rowW = function (row) {
    return row.reduce(function (s, p) { return s + p.w + PAD; }, PAD);
};
const rowCH = Math.max(atlasBig.h, iconBig.h + 120);
const W = Math.max(rowW(rowA), rowW(rowB), rowW(rowC) + iconBig.w + atlasBig.w + 2 * PAD);
const H = PAD + 520 + PAD + 330 + PAD + rowCH + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([60, 60, 68, 255], i * 4);
function paste(img, x, y, checker = false) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            const s = (j * img.w + i) * 4;
            const d = ((y + j) * W + (x + i)) * 4;
            if (img.px[s + 3] === 0 && img.px[s] + img.px[s + 1] + img.px[s + 2] === 0) {
                if (checker) {
                    const c = (Math.floor(i / 6) + Math.floor(j / 6)) % 2 ? 118 : 139;
                    sheet.px.set([c, c, c, 255], d);
                }
                continue;
            }
            sheet.px.set([img.px[s], img.px[s + 1], img.px[s + 2], 255], d);
        }
    }
}
function pasteRow(row, y) {
    let x = PAD;
    for (const p of row) {
        paste(p, x, y);
        x += p.w + PAD;
    }
    return x;
}
pasteRow(rowA, PAD);
pasteRow(rowB, PAD + 520 + PAD);
const y3 = PAD + 520 + PAD + 330 + PAD;
let x3 = pasteRow(rowC, y3);
paste(iconBig, x3, y3, true);
for (const [k, s] of [[0, 1], [1, 2], [2, 3]]) {
    const slot = blank(36 * s, 36 * s);
    for (let i = 0; i < slot.w * slot.h; i++) slot.px.set([139, 139, 139, 255], i * 4);
    const b = blank(icon.w * s, icon.h * s);
    blit(b, icon, 0, 0, s);
    const sx = x3 + [0, 46, 128][k];
    paste(slot, sx, y3 + iconBig.h + 10);
    paste(b, sx + 2 * s, y3 + iconBig.h + 10 + 2 * s);
}
x3 += iconBig.w + PAD;
paste(atlasBig, x3, y3, true);
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_wraith.png"), encodePNG(sheet));
console.log(`wrote tools/bosses_new/preview_wraith.png ${W}x${H}`);
process.exit(problems.length ? 1 : 0);
