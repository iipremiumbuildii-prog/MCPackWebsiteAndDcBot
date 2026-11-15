// tools/boss_gates/render_colossus.mjs - quality check for the Gate of the Seedstone Colossus (sg:gate_colossus).
// 1) validates: the geometry (bones, parents, a root bone owning cubes, cube budget, UVs inside the atlas, no holes on
//    solid faces), the client entity -> geometry / texture / material / render controller / animations / particle
//    files / locators, the animations' bones, and the BP entity's unkillable-prop contract (damage sensor, no AI, not
//    pushable, persistent, fire immune, no gravity, family, no nameable, no griefing); prints the model's size at the
//    client scale next to the collision box, and where the portal is relative to the entity (for the summon);
// 2) renders tools/boss_gates/preview_colossus.png: front (next to a player), 3/4, side, back 3/4 and a 3/4 night
//    shot; a night close-up of the maw, three portal frames (the swirl turning), a top view, the summon burst, the
//    reference image; the atlas and the fx sheet - with the gate's own particles replayed from the fx timeline.
//    Plus preview_colossus_hero.png (big front, 3/4 day and 3/4 night).
// Run: node tools/boss_gates/render_colossus.mjs   (after draw_colossus.mjs)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, blit, decodePNG, encodePNG } from "../img.mjs";
import { Sc, boxFaces, collectFaces, locatorPos, renderPanel, samplePose } from "../bosses_new/colossus_render_lib.mjs";
import { FX, fxId, hashStr, simulate } from "./colossus_gate_fx.mjs";
import { allParts } from "./colossus_gate_model.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (rel) => readFileSync(path.join(ROOT, rel));
const js = (rel) => JSON.parse(rd(rel).toString("utf8"));
const has = (rel) => existsSync(path.join(ROOT, rel));
const problems = [];
const need = (ok, msg) => ok || problems.push(msg);

const CLIENT = "RP/entity/boss_gates/colossus.entity.json";
const BPE = "BP/entities/boss_gates/colossus.json";
const g = js("RP/models/entity/boss_gates/colossus.geo.json")["minecraft:geometry"].find((x) => x.description.identifier === "geometry.sg_gate_colossus");
const tex = decodePNG(rd("RP/textures/boss_gates/colossus.png"));
const fxTex = decodePNG(rd("RP/textures/boss_gates/colossus_fx.png"));
const ANIMS = js("RP/animations/boss_gates/colossus.animation.json").animations;

// ---------------------------------------------------------------- geometry
need(g, "geometry.sg_gate_colossus missing");
need(g.description.texture_width === tex.w && g.description.texture_height === tex.h, `texture ${tex.w}x${tex.h} vs geo ${g.description.texture_width}x${g.description.texture_height}`);
const names = new Set(g.bones.map((b) => b.name));
need(names.size === g.bones.length, "duplicate bone names");
const rootBone = g.bones.find((b) => !b.parent);
need(g.bones.filter((b) => !b.parent).length === 1 && rootBone?.cubes?.length, "exactly one root bone, and it must own cubes");
const holey = new Set(allParts().filter((p) => p.holes).map((p) => JSON.stringify([p.o, p.s])));
let cubes = 0;
for (const b of g.bones) {
    if (b.parent) need(names.has(b.parent), `bone ${b.name}: parent ${b.parent} missing`);
    for (const [i, c] of (b.cubes ?? []).entries()) {
        cubes++;
        const flat = c.size.some((v) => v === 0);
        const faces = Object.entries(c.uv ?? {});
        if (!flat) need(faces.length === 6, `${b.name}#${i}: solid cube with ${faces.length} faces`);
        const mayHole = flat || holey.has(JSON.stringify([c.origin, c.size]));
        for (const [face, { uv, uv_size }] of faces) {
            const [u0, u1] = [Math.min(uv[0], uv[0] + uv_size[0]), Math.max(uv[0], uv[0] + uv_size[0])];
            const [v0, v1] = [Math.min(uv[1], uv[1] + uv_size[1]), Math.max(uv[1], uv[1] + uv_size[1])];
            need(u0 >= 0 && v0 >= 0 && u1 <= tex.w && v1 <= tex.h, `${b.name}#${i}.${face}: uv outside the atlas`);
            if (mayHole) continue;
            let holes = 0;
            for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (tex.px[(y * tex.w + x) * 4 + 3] === 0) holes++;
            need(!holes, `${b.name}#${i}.${face}: ${holes} transparent texel(s) on a solid face`);
        }
    }
}
need(cubes <= 350, `${cubes} cubes (budget 350)`);
let glowTexels = 0;
for (let i = 3; i < tex.px.length; i += 4) if (tex.px[i] > 0 && tex.px[i] < 255) glowTexels++;
const locators = Object.assign({}, ...g.bones.map((b) => b.locators ?? {}));

// ---------------------------------------------------------------- client entity, animations, particles
const d = js(CLIENT)["minecraft:client_entity"].description;
need(d.identifier === "sg:gate_colossus", `client identifier ${d.identifier}`);
need(d.geometry?.default === "geometry.sg_gate_colossus", `client geometry ${d.geometry?.default}`);
need(has(`RP/${d.textures?.default}.png`), `texture ${d.textures?.default} missing`);
need(d.materials?.default === "entity_emissive_alpha", `material ${d.materials?.default}`);
const rcs = js("RP/render_controllers/boss_gates/colossus.render_controllers.json").render_controllers;
for (const rc of d.render_controllers ?? []) need(rcs[rc], `render controller ${rc} missing`);
for (const [short, full] of Object.entries(d.animations ?? {})) need(ANIMS[full], `animation ${short} -> ${full} not defined`);
for (const k of d.scripts?.animate ?? []) need(d.animations?.[typeof k === "string" ? k : Object.keys(k)[0]], `animate ${k}: no animation`);
for (const [name, a] of Object.entries(ANIMS)) {
    for (const bone of Object.keys(a.bones ?? {})) need(names.has(bone), `${name} animates missing bone ${bone}`);
    for (const events of Object.values(a.particle_effects ?? {})) {
        for (const e of [events].flat()) {
            need(d.particle_effects?.[e.effect], `${name}: effect ${e.effect} not in the client entity`);
            need(!e.locator || locators[e.locator], `${name}: locator ${e.locator} not in the geometry`);
        }
    }
}
for (const [short, id] of Object.entries(d.particle_effects ?? {})) {
    const spec = FX.find((s) => fxId(s.id) === id);
    const rel = spec && `RP/particles/boss_gates/colossus_${spec.id}.json`;
    need(spec && has(rel) && js(rel).particle_effect.description.identifier === id, `particle ${short} -> ${id}: no matching file`);
}
for (const s of FX) need(has(`RP/particles/boss_gates/colossus_${s.id}.json`), `particle file for ${s.id} missing`);

// ---------------------------------------------------------------- BP entity: an unkillable, inert, interactive prop
const bp = js(BPE);
const e = bp["minecraft:entity"];
const cmp = e.components;
need(bp.format_version === "1.26.0", `BP format_version ${bp.format_version}`);
need(e.description.identifier === "sg:gate_colossus", `BP identifier ${e.description.identifier}`);
need(e.description.is_summonable === true && e.description.is_spawnable === false, "must be summonable and not spawnable");
const fam = cmp["minecraft:type_family"]?.family ?? [];
need(fam.includes("sg_boss_gate") && fam.includes("inanimate") && !fam.includes("monster") && !fam.includes("mob"), `family ${fam}`);
const ds = cmp["minecraft:damage_sensor"]?.triggers ?? [];
need(ds.some((t) => t.cause === "all" && t.deals_damage === "no" && !t.on_damage?.filters), "damage_sensor must cancel ALL damage");
need(cmp["minecraft:knockback_resistance"]?.value === 1, "knockback_resistance 1");
need(cmp["minecraft:pushable"]?.is_pushable === false && cmp["minecraft:pushable"]?.is_pushable_by_piston === false, "not pushable");
need(cmp["minecraft:persistent"] && cmp["minecraft:fire_immune"], "persistent + fire_immune");
need(cmp["minecraft:physics"]?.has_gravity === false, "physics has_gravity false");
need(!cmp["minecraft:nameable"], "nameable must be absent (no name-tag renaming)");
need(!Object.keys(cmp).some((k) => /behavior\.|movement|navigation|jump|attack|shooter|breathable|rideable|leashable/.test(k)), "no AI, movement or riding components");
need(!e.component_groups || !Object.keys(e.component_groups).length, "no component groups");
need(has(`BP/${cmp["minecraft:loot"]?.table}`), "loot table missing");
const text = JSON.stringify(bp);
for (const bad of ["break_blocks", "explode", "spawn_aoe_cloud", "breaks_blocks", "instant_despawn"]) need(!text.includes(bad), `BP entity has ${bad}`);

// ---------------------------------------------------------------- sizes, collision, portal
const SCALE = Number(d.scripts?.scale ?? 1);
const ROOTM = Sc(SCALE, SCALE, SCALE);
const allFaces = collectFaces(g, {}, ROOTM);
let top = 0;
let wide = 0;
let deep = 0;
let front = 0;
for (const f of allFaces) {
    for (const p of f.pts) {
        top = Math.max(top, p[1]);
        wide = Math.max(wide, Math.abs(p[0]));
        if (p[1] > 6 && p[1] < 29) deep = Math.max(deep, Math.abs(p[0]), Math.abs(p[2])); // 0.4 to 1.8 blocks up: what a walking player bumps into
        front = Math.min(front, p[2]);
    }
}
const B = (v) => ((v * 1) / 16).toFixed(2);
const col = cmp["minecraft:collision_box"];
const portal = locatorPos(g, "portal", {}, ROOTM);
console.log(`geometry: ${g.bones.length} bones, ${cubes} cubes, atlas ${tex.w}x${tex.h} with ${glowTexels} emissive texels`);
console.log(`at scale ${SCALE}: ${B(top)} blocks tall, ${B(wide * 2)} wide, ground footprint (below 2 blocks) +-${B(deep)}, reaches ${B(-front)} forward (horn tips)`);
console.log(`collision box ${col.width} x ${col.height} (+-${(col.width / 2).toFixed(2)}), hit box ${JSON.stringify(cmp["minecraft:custom_hit_test"]?.hitboxes)}`);
console.log(`portal centre: ${B(portal[1])} up, ${B(-portal[2])} forward of the entity origin (along its view direction), ${B(portal[0])} across`);
need(col.width / 2 >= deep / 16 - 0.1, `collision box half-width ${col.width / 2} leaves the ground footprint ${B(deep)} poking out`);
if (problems.length) for (const p of problems) console.log(`PROBLEM ${p}`);
else console.log("validation: 0 problems");

// ---------------------------------------------------------------- renders
const SKY = [[148, 180, 212], [206, 218, 228]];
const DUSK = [[46, 48, 72], [24, 24, 36]];
const NIGHT = [[10, 10, 20], [5, 5, 10]];
const FLOOR = [{ o: [-96, -2, -96], s: [192, 2, 192], c: [92, 104, 86], checker: 12 }];
const PLAYER = [
    { o: [58, 24, -52], s: [8, 8, 8], c: [196, 150, 112] },
    { o: [58, 12, -50], s: [8, 12, 4], c: [40, 150, 160] },
    { o: [66, 12, -50], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [54, 12, -50], s: [4, 12, 4], c: [196, 150, 112] },
    { o: [58.1, 0, -50], s: [3.9, 12, 4], c: [60, 64, 150] },
    { o: [62, 0, -50], s: [3.9, 12, 4], c: [60, 64, 150] },
];
const idle = ANIMS["animation.sg_gate_colossus.idle"];
const fxAnim = ANIMS["animation.sg_gate_colossus.fx"];
function fxSprites(pose, t) {
    const out = [];
    const len = fxAnim.animation_length;
    const cycles = [t % len, (t % len) + len];
    for (const [time, events] of Object.entries(fxAnim.particle_effects)) {
        for (const [ci, c] of cycles.entries()) {
            const since = c - Number(time);
            if (since < 0 || since > t) continue;
            for (const ev of [events].flat()) {
                const id = d.particle_effects[ev.effect].replace("sg:gate_colossus_", "");
                const at = locatorPos(g, ev.locator, pose, ROOTM);
                out.push(...simulate(id, at, since, { seed: hashStr(`${time}:${ev.effect}:${ev.locator}:${ci}`), tex: fxTex }));
            }
        }
    }
    return out;
}
function shot({ t = 3.9, fx = true, extra = [], spawned = [], ...opts }) {
    const pose = samplePose([{ anim: idle, t }]);
    const sprites = fx ? fxSprites(pose, t) : [];
    for (const s of spawned) sprites.push(...simulate(s.id, locatorPos(g, s.locator, pose, ROOTM), s.since, { seed: 7, tex: fxTex }));
    const faces = [...collectFaces(g, pose, ROOTM), ...boxFaces(FLOOR), ...boxFaces(extra)];
    return renderPanel({ tex, faces, sprites, ...opts });
}
const H1 = 420;
const row1 = [
    shot({ extra: PLAYER, w: 420, h: H1, dir: [0, 0.1, -1], focus: [8, 50, 0], scale: 3.6, bg: SKY }),
    shot({ w: 400, h: H1, dir: [0.65, 0.28, -0.72], focus: [0, 50, 0], scale: 3.6, bg: SKY }),
    shot({ w: 330, h: H1, dir: [1, 0.12, 0], focus: [-6, 50, -6], scale: 3.6, bg: SKY }),
    shot({ w: 360, h: H1, dir: [-0.6, 0.3, 0.75], focus: [0, 50, 0], scale: 3.6, bg: DUSK }),
    shot({ t: 4.6, w: 400, h: H1, dir: [-0.6, 0.2, -0.78], focus: [0, 50, 0], scale: 3.6, bg: NIGHT, dark: 0.3 }),
];
const H2 = 300;
const ref = decodePNG(readFileSync(path.join(ROOT, "../../images/18.png")));
const refSmall = blank(300, 300);
for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) refSmall.px.set(ref.px.subarray(((Math.floor((y * ref.h) / 300) * ref.w) + Math.floor((x * ref.w) / 300)) * 4, ((Math.floor((y * ref.h) / 300) * ref.w) + Math.floor((x * ref.w) / 300)) * 4 + 4), (y * 300 + x) * 4);
const row2 = [
    shot({ t: 4.2, w: 360, h: H2, dir: [0.35, 0.05, -0.94], focus: [0, 28, -40], scale: 6.2, bg: NIGHT, dark: 0.3 }),
    ...[0, 0.6, 1.2].map((t) => shot({ t: 5 + t, fx: false, w: 220, h: H2, dir: [0, 0, -1], focus: [0, 26, -40], scale: 6.5, bg: NIGHT, dark: 0.3 })),
    shot({ w: 300, h: H2, dir: [0.01, 1, -0.02], focus: [0, 40, -4], scale: 2.9, bg: SKY }),
    shot({ t: 4.4, fx: false, w: 300, h: H2, dir: [0.4, 0.15, -0.9], focus: [0, 36, -40], scale: 3, bg: DUSK, dark: 0.7, spawned: [{ id: "burst", locator: "portal", since: 0.25 }, { id: "burst_smoke", locator: "portal", since: 0.25 }] }),
    refSmall,
];
const atlasBig = blank(tex.w * 2, tex.h * 2);
blit(atlasBig, tex, 0, 0, 2);
for (let i = 3; i < atlasBig.px.length; i += 4) if (atlasBig.px[i] > 0) atlasBig.px[i] = 255;
const fxBig = blank(fxTex.w * 4, fxTex.h * 4);
blit(fxBig, fxTex, 0, 0, 4);

const PAD = 10;
const W = Math.max(...[row1, row2].map((r) => r.reduce((s, p) => s + p.w + PAD, PAD)));
const y2 = PAD + H1 + PAD;
const y3 = y2 + H2 + PAD;
const H = y3 + atlasBig.h + PAD;
const sheet = blank(W, H);
for (let i = 0; i < W * H; i++) sheet.px.set([56, 56, 64, 255], i * 4);
function paste(img, x, y, checker = false) {
    for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
            if (x + i >= W || y + j >= H) continue;
            const s = (j * img.w + i) * 4;
            const o = ((y + j) * W + x + i) * 4;
            if (img.px[s + 3] < 128) {
                if (checker) sheet.px.set(((i >> 3) + (j >> 3)) & 1 ? [118, 118, 118, 255] : [139, 139, 139, 255], o);
                continue;
            }
            sheet.px.set([img.px[s], img.px[s + 1], img.px[s + 2], 255], o);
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
paste(fxBig, PAD * 2 + atlasBig.w, y3, true);
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_colossus.png"), encodePNG(sheet));
const heroDay = shot({ w: 600, h: 640, dir: [0.6, 0.2, -0.78], focus: [0, 48, -4], scale: 5.4, bg: SKY });
const heroNight = shot({ t: 4.7, w: 600, h: 640, dir: [-0.5, 0.14, -0.86], focus: [0, 48, -4], scale: 5.4, bg: NIGHT, dark: 0.3 });
const heroFront = shot({ w: 600, h: 640, dir: [0, 0.12, -1], focus: [0, 48, -4], scale: 5.4, bg: SKY });
const hero = blank(1820, 640);
blit(hero, heroFront, 0, 0);
blit(hero, heroDay, 610, 0);
blit(hero, heroNight, 1220, 0);
writeFileSync(path.join(ROOT, "tools/boss_gates/preview_colossus_hero.png"), encodePNG(hero));
console.log(`wrote tools/boss_gates/preview_colossus.png ${W}x${H} and preview_colossus_hero.png`);
process.exit(problems.length ? 1 : 0);
