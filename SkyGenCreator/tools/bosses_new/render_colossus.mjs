// tools/bosses_new/render_colossus.mjs - quality check for the Seedstone Colossus (sg:boss_colossus).
// 1) validates: geometry (bones, parents, cube budget, every face UV inside the atlas, no holes on solid faces), the
//    icon (32x32, opaque), and the cross-references between the BP entities, the RP client entities, animations,
//    animation controllers, render controller, item and loot table; every particle effect, its file and locator;
//    prints the model's size at the client scale next to the BP hit box;
// 2) renders tools/bosses_new/preview_colossus.png: front (next to a player for scale), side, two 3/4 views, a night
//    close-up of the glowing chest and head, eleven animation poses sampled from the real animation file (the throw
//    pose with a shot leaving the maw: the fireball, its trail and the cone of fire the script spits), the fireball
//    shard, the icon (8x and in slots) and the atlas - with the Colossus's own particles replayed from the
//    timelines (colossus_fx_sim.mjs); plus preview_colossus_hero.png and preview_colossus_poses.png.
//    The before/after sheet is compare_colossus.mjs.
// Run: node tools/bosses_new/render_colossus.mjs   (after draw_colossus.mjs)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG } from "../img.mjs";
import { Sc, boxFaces, collectFaces, locatorPos, renderPanel, samplePose, T } from "./colossus_render_lib.mjs";
import { fxSprites } from "./colossus_fx_sim.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (rel) => readFileSync(path.join(ROOT, rel));
const js = (rel) => JSON.parse(rd(rel).toString("utf8"));
const has = (rel) => existsSync(path.join(ROOT, rel));
const problems = [];

const geoFile = js("RP/models/entity/bosses_new/colossus.geo.json");
const tex = decodePNG(rd("RP/textures/bosses_new/colossus.png"));
const icon = decodePNG(rd("RP/textures/items/bosses_new/summon_colossus.png"));
const geos = Object.fromEntries(geoFile["minecraft:geometry"].map((g) => [g.description.identifier, g]));
const g = geos["geometry.sg_colossus"];
const gs = geos["geometry.sg_colossus_shard"];
if (!g || !gs) throw new Error("geometry.sg_colossus / geometry.sg_colossus_shard missing");

// ---------------------------------------------------------------- geometry
for (const geo of [g, gs]) {
    const id = geo.description.identifier;
    if (geo.description.texture_width !== tex.w || geo.description.texture_height !== tex.h) problems.push(`${id}: texture is ${tex.w}x${tex.h}, geo says ${geo.description.texture_width}x${geo.description.texture_height}`);
    const names = new Set(geo.bones.map((b) => b.name));
    if (names.size !== geo.bones.length) problems.push(`${id}: duplicate bone names`);
    let cubes = 0;
    for (const b of geo.bones) {
        if (b.parent && !names.has(b.parent)) problems.push(`${id} bone ${b.name}: parent ${b.parent} missing`);
        for (const [i, c] of (b.cubes ?? []).entries()) {
            cubes++;
            const flat = c.size.filter((v) => v === 0).length;
            const faces = Object.entries(c.uv ?? {});
            if (!flat && faces.length !== 6) problems.push(`${id} ${b.name}#${i}: solid cube with ${faces.length} faces`);
            for (const [face, { uv, uv_size }] of faces) {
                const u0 = Math.min(uv[0], uv[0] + uv_size[0]);
                const u1 = Math.max(uv[0], uv[0] + uv_size[0]);
                const v0 = Math.min(uv[1], uv[1] + uv_size[1]);
                const v1 = Math.max(uv[1], uv[1] + uv_size[1]);
                if (u0 < 0 || v0 < 0 || u1 > tex.w || v1 > tex.h) problems.push(`${id} ${b.name}#${i}.${face}: uv outside the atlas`);
                if (flat) continue;
                let holes = 0;
                for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (tex.px[(y * tex.w + x) * 4 + 3] === 0) holes++;
                if (holes) problems.push(`${id} ${b.name}#${i}.${face}: ${holes} transparent texel(s) on a solid face`);
            }
        }
    }
    if (id === "geometry.sg_colossus" && cubes > 150) problems.push(`${cubes} cubes (budget 150)`);
    console.log(`${id}: ${geo.bones.length} bones, ${cubes} cubes`);
}
let glowTexels = 0;
for (let i = 3; i < tex.px.length; i += 4) if (tex.px[i] > 0 && tex.px[i] < 255) glowTexels++;
if (icon.w !== 32 || icon.h !== 32) problems.push(`icon is ${icon.w}x${icon.h}`);
for (let i = 3; i < icon.px.length; i += 4) if (icon.px[i] !== 0 && icon.px[i] !== 255) problems.push("icon has half-transparent texels");

// ---------------------------------------------------------------- cross-references
const boneSet = new Set(g.bones.map((b) => b.name));
let ANIMS = {};
function checkClient(rel, id, geoId, anims) {
    if (!has(rel)) return problems.push(`missing ${rel}`);
    const d = js(rel)["minecraft:client_entity"].description;
    if (d.identifier !== id) problems.push(`${rel}: identifier ${d.identifier}`);
    if (d.geometry?.default !== geoId) problems.push(`${rel}: geometry ${d.geometry?.default}`);
    if (d.textures?.default !== "textures/bosses_new/colossus") problems.push(`${rel}: texture ${d.textures?.default}`);
    if (d.materials?.default !== "entity_emissive_alpha") problems.push(`${rel}: material ${d.materials?.default}`);
    for (const [short, full] of Object.entries(d.animations ?? {})) {
        if (full.startsWith("controller.")) continue;
        if (!anims[full]) problems.push(`${rel}: animation ${short} -> ${full} not defined`);
    }
    for (const e of d.scripts?.animate ?? []) for (const k of typeof e === "string" ? [e] : Object.keys(e)) if (!d.animations?.[k]) problems.push(`${rel}: animate ${k} has no animation`);
    return d;
}
try {
    // the animations are split over two files (each under 500 lines); the game loads both
    for (const rel of ["RP/animations/bosses_new/colossus.animation.json", "RP/animations/bosses_new/colossus_heavy.animation.json"]) {
        if (!has(rel)) problems.push(`missing ${rel}`);
        else Object.assign(ANIMS, js(rel).animations);
    }
    const shardBones = new Set(gs.bones.map((b) => b.name));
    for (const [name, a] of Object.entries(ANIMS)) {
        const bones = name.includes("shard_spin") ? shardBones : boneSet;
        for (const bone of Object.keys(a.bones ?? {})) if (!bones.has(bone)) problems.push(`${name} animates missing bone ${bone}`);
    }
    const ctrls = has("RP/animation_controllers/bosses_new/colossus.animation_controllers.json") ? js("RP/animation_controllers/bosses_new/colossus.animation_controllers.json").animation_controllers : {};
    const boss = checkClient("RP/entity/bosses_new/colossus.entity.json", "sg:boss_colossus", "geometry.sg_colossus", ANIMS);
    checkClient("RP/entity/bosses_new/colossus_death.entity.json", "sg:colossus_death", "geometry.sg_colossus", ANIMS);
    checkClient("RP/entity/bosses_new/colossus_shard.entity.json", "sg:colossus_shard", "geometry.sg_colossus_shard", ANIMS);
    for (const [cname, c] of Object.entries(ctrls)) {
        const owner = boss?.animations && Object.values(boss.animations).includes(cname) ? boss : js("RP/entity/bosses_new/colossus_death.entity.json")["minecraft:client_entity"].description;
        for (const [sname, st] of Object.entries(c.states)) {
            for (const a of st.animations ?? []) for (const k of typeof a === "string" ? [a] : Object.keys(a)) if (!owner.animations?.[k]) problems.push(`${cname}.${sname}: animation ${k} not in its client entity`);
            for (const tr of st.transitions ?? []) for (const k of Object.keys(tr)) if (!c.states[k]) problems.push(`${cname}.${sname}: transition to missing state ${k}`);
        }
    }
    const rcs = js("RP/render_controllers/bosses_new/colossus.render_controllers.json").render_controllers;
    for (const rel of ["RP/entity/bosses_new/colossus.entity.json", "RP/entity/bosses_new/colossus_death.entity.json", "RP/entity/bosses_new/colossus_shard.entity.json"]) {
        for (const rc of js(rel)["minecraft:client_entity"].description.render_controllers ?? []) if (!rcs[rc]) problems.push(`${rel}: render controller ${rc} missing`);
    }
    for (const [rel, id] of [["BP/entities/bosses_new/colossus.json", "sg:boss_colossus"], ["BP/entities/bosses_new/colossus_death.json", "sg:colossus_death"], ["BP/entities/bosses_new/colossus_shard.json", "sg:colossus_shard"]]) {
        const e = js(rel)["minecraft:entity"];
        if (e.description.identifier !== id) problems.push(`${rel}: identifier ${e.description.identifier}`);
        const loot = e.components["minecraft:loot"]?.table;
        if (loot && !has(`BP/${loot}`)) problems.push(`${rel}: loot table ${loot} missing`);
        const text = JSON.stringify(e);
        for (const bad of ["minecraft:break_blocks", "\"explode\"", "catch_fire\":true", "\"spawn_aoe_cloud\"", "fire_affected_by_griefing", "breaks_blocks", "\"minecraft:explode\""]) if (text.includes(bad)) problems.push(`${rel}: griefing component ${bad}`);
        for (const [ev, def] of Object.entries(e.events ?? {})) {
            for (const grp of JSON.stringify(def).match(/"component_groups":\[[^\]]*\]/g) ?? []) for (const n of JSON.parse(`{${grp}}`).component_groups) if (!e.component_groups?.[n]) problems.push(`${rel}: event ${ev} uses missing group ${n}`);
        }
        for (const m of text.matchAll(/"event":"([^"]+)"/g)) if (!e.events?.[m[1]] && !m[1].startsWith("minecraft:")) problems.push(`${rel}: event ${m[1]} not defined`);
    }
    const item = js("BP/items/bosses_new/summon_colossus.json")["minecraft:item"];
    if (item.description.identifier !== "sg:summon_colossus") problems.push("item id");
    if (item.components["minecraft:icon"]?.textures?.default !== "sg_summon_colossus") problems.push("item icon key is not sg_summon_colossus");
    if (!item.components["minecraft:display_name"]?.value) problems.push("item has no minecraft:display_name");
} catch (e) {
    problems.push(`cross-reference check failed: ${e.message}`);
}
// ---------------------------------------------------------------- particles
// every effect a client entity maps resolves (own ones to a file under RP/particles/bosses_new with that identifier
// and an existing texture), every timeline event names a mapped effect and a real locator, and no file is orphaned
const CLIENTS = { boss: "RP/entity/bosses_new/colossus.entity.json", death: "RP/entity/bosses_new/colossus_death.entity.json", shard: "RP/entity/bosses_new/colossus_shard.entity.json" };
const FXMAP = {};
try {
    const used = new Set();
    const ctrlFile = js("RP/animation_controllers/bosses_new/colossus.animation_controllers.json").animation_controllers;
    for (const [who, rel] of Object.entries(CLIENTS)) {
        const d = js(rel)["minecraft:client_entity"].description;
        FXMAP[who] = d.particle_effects ?? {};
        for (const [short, id] of Object.entries(FXMAP[who])) {
            if (!id.startsWith("sg:colossus_")) continue;
            const file = `RP/particles/bosses_new/${id.slice(3)}.json`;
            used.add(file);
            if (!has(file)) {
                problems.push(`${rel}: particle ${short} -> ${id}: no ${file}`);
                continue;
            }
            const p = js(file).particle_effect;
            if (p.description.identifier !== id) problems.push(`${file}: identifier ${p.description.identifier}`);
            if (!has(`RP/${p.description.basic_render_parameters.texture}.png`)) problems.push(`${file}: texture missing`);
        }
        const geo = geos[d.geometry.default];
        const locs = new Set(geo.bones.flatMap((b) => Object.keys(b.locators ?? {})));
        const names = Object.values(d.animations ?? {}).flatMap((full) => (full.startsWith("controller.") ? Object.values(ctrlFile[full]?.states ?? {}).flatMap((s) => (s.animations ?? []).map((a) => d.animations[typeof a === "string" ? a : Object.keys(a)[0]])) : [full]));
        for (const full of new Set(names)) {
            for (const events of Object.values(ANIMS[full]?.particle_effects ?? {})) {
                for (const e of [events].flat()) {
                    if (!FXMAP[who][e.effect]) problems.push(`${rel}: ${full} fires ${e.effect}, not in its particle_effects`);
                    if (e.locator && !locs.has(e.locator)) problems.push(`${rel}: ${full} fires ${e.effect} at missing locator ${e.locator}`);
                }
            }
        }
    }
    const dir = path.join(ROOT, "RP/particles/bosses_new");
    for (const f of existsSync(dir) ? readdirSync(dir) : []) if (f.startsWith("colossus_") && !used.has(`RP/particles/bosses_new/${f}`)) problems.push(`orphan particle file ${f}`);
    console.log(`particles: ${used.size} own effects mapped`);
} catch (e) {
    problems.push(`particle check failed: ${e.message}`);
}
// the model's reach vs the BP hit box (the client scale grows the model, not the box)
{
    const bp = js("BP/entities/bosses_new/colossus.json")["minecraft:entity"].components;
    const hit = bp["minecraft:custom_hit_test"]?.hitboxes?.[0];
    const SC = Number(js(CLIENTS.boss)["minecraft:client_entity"].description.scripts?.scale ?? 1);
    let top = 0;
    let wide = 0;
    for (const f of collectFaces(g)) for (const p of f.pts) {
        if (p[1] > top && !f.flat) top = p[1];
        if (Math.abs(p[0]) > wide) wide = Math.abs(p[0]);
    }
    console.log(`model at scale ${SC}: ${((top * SC) / 16).toFixed(2)} blocks to the crest, ${((wide * 2 * SC) / 16).toFixed(2)} wide; hit box ${hit?.width} x ${hit?.height}, collision ${bp["minecraft:collision_box"].width} x ${bp["minecraft:collision_box"].height}`);
}
console.log(`atlas ${tex.w}x${tex.h}, ${glowTexels} emissive texels; ${Object.keys(ANIMS).length} animations`);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log("validation: 0 problems");

// ---------------------------------------------------------------- renders
const DUSK = [[44, 46, 70], [22, 22, 34]];
const SKY = [[148, 180, 212], [200, 214, 226]];
const NIGHT = [[12, 12, 22], [6, 6, 12]];
// a stone floor (1-block checker) and a 2-block-tall player next to the boss, for scale
const FLOOR = [{ o: [-48, -2, -40], s: [96, 2, 80], c: [92, 104, 86], checker: 6 }];
const PLAYER = [
    { o: [36, 24, -4], s: [8, 8, 8], c: [196, 150, 112] },
    { o: [36, 12, -2], s: [8, 12, 4], c: [40, 150, 160] },
    { o: [44, 12, -2], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [32, 12, -2], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [36.1, 0, -2], s: [3.9, 12, 4], c: [60, 64, 150] },
    { o: [40, 0, -2], s: [3.9, 12, 4], c: [60, 64, 150] },
];
// the client entity scales the model (scripts.scale); floor and player stay life size
const SCALE = Number(js(CLIENTS.boss)["minecraft:client_entity"].description.scripts?.scale ?? 1);
const ROOTM = Sc(SCALE, SCALE, SCALE);
const fxTex = decodePNG(rd("RP/textures/bosses_new/colossus_fx.png"));
const anim = (n) => ANIMS[`animation.sg_colossus.${n}`];
// a panel of the posed model: `list` is [[animation, time, weight?]]; its timelines' own particles are replayed
// (the death prop maps its own effects); `fx: false` leaves the particles out. `fired` (seconds since a shot left the
// maw) adds what BP/scripts/bosses/colossus_shots.js does on a shot: the fireball flying out of the maw (at the shard's
// speed, straight ahead, tumbling and trailing fire) and the cone of fire it spits after it, at the shard's centre.
const SHOT_SPEED = 28 * 16; // model units per second (1.4 blocks a tick)
const SHARD_UP = 0.225 * 16; // the shard's centre above its feet (half its 0.45 box), where the cone starts
function shotFx(pose, fired) {
    const maw = locatorPos(g, "maw", pose, ROOTM);
    const at = [maw[0], maw[1] + SHARD_UP, maw[2] - SHOT_SPEED * fired];
    const shardRoot = T(at[0], at[1] - 3, at[2]); // the shard bone's pivot (its centre) is 3 units up
    const spin = samplePose([{ anim: ANIMS["animation.sg_colossus.shard_spin"], t: 0.2 + fired }]);
    const trail = fxSprites({ g: gs, pose: spin, root: shardRoot, list: [{ anim: ANIMS["animation.sg_colossus.shard_fx"], t: 0.3 + fired }], effects: FXMAP.shard, tex: fxTex });
    const cone = fxSprites({ g, pose, root: ROOTM, list: [], effects: FXMAP.boss, tex: fxTex, spawned: [{ id: "blast_cone", locator: "maw", offset: [0, SHARD_UP, 0], since: fired, aim: [0, -0.06, -1] }] });
    return { faces: collectFaces(gs, spin, shardRoot), sprites: [...trail, ...cone] };
}
function shot({ list = [], extra = [], fx = true, fired, ...opts }) {
    const L = list.map(([n, t, weight]) => ({ anim: anim(n), t, weight }));
    const pose = samplePose(L);
    const effects = list.some(([n]) => n === "death") ? FXMAP.death : FXMAP.boss;
    const sprites = fx ? fxSprites({ g, pose, root: ROOTM, list: L, effects, tex: fxTex }) : [];
    const faces = [...collectFaces(g, pose, ROOTM), ...boxFaces(FLOOR), ...boxFaces(extra)];
    if (fired !== undefined) {
        const s = shotFx(pose, fired);
        faces.push(...s.faces);
        sprites.push(...s.sprites);
    }
    return renderPanel({ tex, faces, sprites, ...opts });
}
// idle with the ambient fx loop, `t` seconds into the boss's life (past one loop, so the older particles show too)
const amb = (t = 3.9, more = []) => [["idle", t], ["fx", t], ...more];
const idle = (t) => ["idle", t];

const H1 = 360;
const row1 = [
    shot({ list: amb(), extra: PLAYER, w: 330, h: H1, dir: [0, 0.08, -1], focus: [-8, 39, 0], scale: 3.7, bg: SKY }),
    shot({ list: amb(), w: 230, h: H1, dir: [1, 0.08, 0], focus: [0, 39, 0], scale: 3.7, bg: SKY }),
    shot({ list: amb(), w: 260, h: H1, dir: [0.7, 0.3, -0.7], focus: [0, 39, 0], scale: 3.7, bg: DUSK }),
    shot({ list: amb(), w: 260, h: H1, dir: [-0.6, 0.25, 0.8], focus: [0, 39, 0], scale: 3.7, bg: DUSK }),
    shot({ list: amb(4.3), w: 280, h: H1, dir: [0.45, -0.05, -0.9], focus: [0, 52, -10], scale: 7, bg: NIGHT, dark: 0.55 }),
];
const POSES = [
    ["flex 4.3s", [idle(4.3), ["flex", 4.3]]],
    ["walk 0.1s", [idle(0.45), ["walk", 0.1]]],
    ["walk 0.9s", [idle(1.35), ["walk", 0.9]]],
    ["attack 0.45s", [idle(0.45), ["attack", 0.45]]],
    ["attack 0.8s", [idle(0.75), ["attack", 0.8]]],
    ["slam 0.9s", [idle(0.8), ["slam", 0.9]]],
    ["slam 1.3s", [idle(1.2), ["slam", 1.3]]],
    ["throw 1.0s + blast", [idle(0.55), ["throw", 1.0], ["blast", 0.06]], { fired: 0.06 }],
    ["rise 1.1s", [["rise", 1.1]]],
    ["death 2.4s", [["death", 2.4]]],
    ["death 3.75s", [["death", 3.75]]],
];
const H2 = 250;
const row2 = POSES.map(([, list, more]) => shot({ list, ...more, w: 122, h: H2, dir: [0.75, 0.2, -0.65], focus: [0, 40, 0], scale: 2.2, bg: DUSK }));

const shardFaces = [...collectFaces(gs, samplePose([{ anim: ANIMS["animation.sg_colossus.shard_spin"], t: 0.3 }]), T(0, 0, 0))];
const shardTrail = fxSprites({ g: gs, pose: {}, root: T(0, 0, 0), list: [{ anim: ANIMS["animation.sg_colossus.shard_fx"], t: 0.45 }], effects: FXMAP.shard, tex: fxTex });
const shardPanel = renderPanel({ tex, faces: shardFaces, sprites: shardTrail, w: 140, h: 140, dir: [0.7, 0.4, -0.6], focus: [0, 3, 0], scale: 12, bg: NIGHT, dark: 0.7 });
const iconBig = blank(icon.w * 6, icon.h * 6);
blit(iconBig, icon, 0, 0, 6);
const atlasBig = blank(tex.w * 3, tex.h * 3);
blit(atlasBig, tex, 0, 0, 3);
for (let i = 3; i < atlasBig.px.length; i += 4) if (atlasBig.px[i] > 0) atlasBig.px[i] = 255; // show emissive texels solid

const PAD = 10;
const W = Math.max(row1.reduce((s, p) => s + p.w + PAD, PAD), row2.reduce((s, p) => s + p.w + PAD, PAD));
const y2 = PAD + H1 + PAD;
const y3 = y2 + H2 + PAD;
const H = y3 + atlasBig.h + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([56, 56, 64, 255], i * 4);
function paste(img, x, y, checker = false) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            const s = (j * img.w + i) * 4;
            const d = ((y + j) * W + (x + i)) * 4;
            if (x + i >= W || y + j >= H) continue;
            if (img.px[s + 3] < 128) {
                if (checker) {
                    const c = ((i >> 3) + (j >> 3)) & 1 ? 118 : 139;
                    sheet.px.set([c, c, c, 255], d);
                }
                continue;
            }
            sheet.px.set([img.px[s], img.px[s + 1], img.px[s + 2], 255], d);
        }
    }
}
let x = PAD;
for (const p of row1) {
    paste(p, x, PAD);
    x += p.w + PAD;
}
x = PAD;
for (const p of row2) {
    paste(p, x, y2);
    x += p.w + PAD;
}
paste(atlasBig, PAD, y3, true);
let cx = PAD + atlasBig.w + PAD;
paste(iconBig, cx, y3, true);
for (const [k, s] of [1, 2, 3].entries()) {
    const slot = blank(36 * s, 36 * s);
    for (let i = 0; i < slot.w * slot.h; i++) slot.px.set([139, 139, 139, 255], i * 4);
    const big = blank(icon.w * s, icon.h * s);
    blit(big, icon, 0, 0, s);
    const sx = cx + [0, 46, 128][k];
    paste(slot, sx, y3 + iconBig.h + PAD);
    paste(big, sx + 2 * s, y3 + iconBig.h + PAD + 2 * s);
}
cx += iconBig.w + PAD;
paste(shardPanel, cx, y3);
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_colossus.png"), encodePNG(sheet));
// a big 3/4 hero shot in daylight and at night, to judge the pixel art at in-game-like size
const heroDay = shot({ list: amb(), w: 560, h: 640, dir: [0.62, 0.18, -0.78], focus: [0, 47, 0], scale: 6, bg: SKY });
const heroNight = shot({ list: amb(4.6), w: 560, h: 640, dir: [-0.55, 0.12, -0.83], focus: [0, 47, 0], scale: 6, bg: NIGHT, dark: 0.5 });
const hero = blank(1130, 640);
blit(hero, heroDay, 0, 0);
blit(hero, heroNight, 570, 0);
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_colossus_hero.png"), encodePNG(hero));
// key animation frames from the side, big enough to check ground contact (fists, knees)
const KEY = [
    [[idle(0.69), ["attack", 0.45]], [1, 0.15, -0.25]],
    [[idle(0.69), ["attack", 0.76]], [0.8, 0.15, -0.6]],
    [[idle(0.9), ["slam", 0.9]], [0.8, 0.15, -0.6]],
    [[idle(1.15), ["slam", 1.3]], [0.7, 0.35, -0.6]],
    [[idle(0.35), ["throw", 1.0], ["blast", 0.08]], [0.5, 0.2, -0.85], { fired: 0.08 }],
    [[["rise", 2.1]], [0.6, 0.15, -0.8]],
    [[["death", 1.3]], [1, 0.15, -0.25]],
    [[["death", 3.7]], [0.9, 0.3, -0.4]],
];
const keyPanels = KEY.map(([list, dir, more]) => shot({ list, ...more, w: 250, h: 360, dir, focus: [0, 42, -8], scale: 2.7, bg: SKY }));
const poses = blank(KEY.length * 255, 360);
keyPanels.forEach((p, i) => blit(poses, p, i * 255, 0));
writeFileSync(path.join(ROOT, "tools/bosses_new/preview_colossus_poses.png"), encodePNG(poses));
console.log(`wrote tools/bosses_new/preview_colossus.png ${W}x${H} (poses: ${POSES.map((p) => p[0]).join(", ")})`);
process.exit(problems.length ? 1 : 0);
