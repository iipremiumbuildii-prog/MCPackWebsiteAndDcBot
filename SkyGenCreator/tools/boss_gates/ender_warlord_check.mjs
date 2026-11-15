// tools/boss_gates/ender_warlord_check.mjs - validation of the Gate of the Ender Warlord (run by
// render_ender_warlord.mjs): geometry (UVs inside their textures, no cut texel on a solid face, six faces per
// solid cube, bone parents, the cube budget, coplanar overlapping faces that would z-fight); the client entity ->
// geometry / textures / materials / animations / controller / particles / locators; every animated bone exists;
// every particle file parses and names its sheet; the render controllers; the BP entity is the unkillable,
// immovable, script-driven gate the boss system expects.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const BUDGET = 350;
const FACES = ["north", "south", "east", "west", "up", "down"];

/** Axis-aligned face rects of an unrotated cube: [face, axis, plane, [a0, a1, b0, b1]] (model px). */
function faceRects(c) {
    const [ox, oy, oz] = c.origin;
    const [sx, sy, sz] = c.size;
    return [
        ["north", 2, oz, [ox, ox + sx, oy, oy + sy]],
        ["south", 2, oz + sz, [ox, ox + sx, oy, oy + sy]],
        ["east", 0, ox, [oz, oz + sz, oy, oy + sy]],
        ["west", 0, ox + sx, [oz, oz + sz, oy, oy + sy]],
        ["down", 1, oy, [ox, ox + sx, oz, oz + sz]],
        ["up", 1, oy + sy, [ox, ox + sx, oz, oz + sz]],
    ];
}

export function checkGate(ROOT, geos, texs) {
    const problems = [];
    const info = [];
    const rd = function (rel) {
        return readFileSync(path.join(ROOT, rel), "utf8");
    };
    const json = function (rel) {
        return JSON.parse(rd(rel));
    };
    // ---- geometry
    const bonesOf = {};
    for (const [k, g] of Object.entries(geos)) {
        const tex = texs[k];
        const names = new Set(g.bones.map(function (b) { return b.name; }));
        bonesOf[k] = g.bones;
        if (g.description.texture_width !== tex.w || g.description.texture_height !== tex.h) problems.push(`${k}: texture size ${tex.w}x${tex.h} but geometry says ${g.description.texture_width}x${g.description.texture_height}`);
        let cubes = 0;
        const rects = [];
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
                    if (u0 < 0 || v0 < 0 || tex.w < u1 || tex.h < v1) problems.push(`${k}.${b.name}#${i}.${face}: uv outside the texture`);
                    if (flat) continue;
                    let holes = 0;
                    for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) { const o = (y * tex.w + x) * 4; if (tex.px[o + 3] === 0 && tex.px[o] + tex.px[o + 1] + tex.px[o + 2] === 0) holes++; }
                    if (holes) problems.push(`${k}.${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face`);
                }
                if (!flat && !c.rotation) for (const r of faceRects(c)) rects.push([`${b.name}#${i}`, ...r]);
            }
        }
        // z-fighting: two cubes with a face on the same plane, facing the same way, overlapping in area
        for (let a = 0; a < rects.length; a++) {
            for (let b = a + 1; b < rects.length; b++) {
                const [na, fa, axa, pa, ra] = rects[a];
                const [nb, fb, axb, pb, rb] = rects[b];
                if (fa !== fb || axa !== axb || Math.abs(pa - pb) > 1e-6 || na === nb) continue;
                const ov = Math.min(ra[1], rb[1]) - Math.max(ra[0], rb[0]);
                const ow = Math.min(ra[3], rb[3]) - Math.max(ra[2], rb[2]);
                if (ov > 1e-6 && ow > 1e-6) problems.push(`${k}: ${na} and ${nb} share the ${fa} plane at ${pa} (z-fighting ${ov.toFixed(1)}x${ow.toFixed(1)})`);
            }
        }
        if (k === "gate" && BUDGET < cubes) problems.push(`${k}: ${cubes} cubes (budget ${BUDGET})`);
        info.push(`${k}: ${cubes} cubes, ${g.bones.length} bones`);
    }
    // ---- client entity
    const ce = json("RP/entity/boss_gates/ender_warlord.entity.json")["minecraft:client_entity"].description;
    if (ce.identifier !== "sg:gate_ender_warlord") problems.push(`client entity id ${ce.identifier}`);
    const geoIds = new Set(Object.values(geos).map(function (g) { return g.description.identifier; }));
    for (const [k, id] of Object.entries(ce.geometry)) if (!geoIds.has(id)) problems.push(`client geometry.${k} ${id} not generated`);
    for (const [k, t] of Object.entries(ce.textures)) if (!existsSync(path.join(ROOT, "RP", `${t}.png`))) problems.push(`client texture.${k} ${t}.png missing`);
    const anims = json("RP/animations/boss_gates/ender_warlord.animation.json").animations;
    const ctrls = json("RP/animation_controllers/boss_gates/ender_warlord.animation_controllers.json").animation_controllers;
    for (const [k, id] of Object.entries(ce.animations)) if (!anims[id] && !ctrls[id]) problems.push(`animation ${k} -> ${id} missing`);
    for (const a of ce.scripts.animate) if (!ce.animations[typeof a === "string" ? a : Object.keys(a)[0]]) problems.push(`scripts.animate ${a} not in animations`);
    const allBones = new Set(Object.values(bonesOf).flat().map(function (b) { return b.name; }));
    for (const [id, an] of Object.entries(anims)) for (const b of Object.keys(an.bones ?? {})) if (!allBones.has(b)) problems.push(`${id}: bone ${b} not in the geometry`);
    // ---- render controllers
    const rcs = json("RP/render_controllers/boss_gates/ender_warlord.render_controllers.json").render_controllers;
    for (const rc of ce.render_controllers) {
        const r = rcs[rc];
        if (!r) {
            problems.push(`render controller ${rc} missing`);
            continue;
        }
        const g = r.geometry.split(".")[1];
        const t = r.textures[0].split(".")[1];
        const m = Object.values(r.materials[0])[0].split(".")[1];
        if (!ce.geometry[g]) problems.push(`${rc}: Geometry.${g} not declared`);
        if (!ce.textures[t]) problems.push(`${rc}: Texture.${t} not declared`);
        if (!ce.materials[m]) problems.push(`${rc}: Material.${m} not declared`);
    }
    // ---- particles + locators
    const locators = new Set();
    for (const g of Object.values(geos)) for (const b of g.bones) for (const l of Object.keys(b.locators ?? {})) locators.add(l);
    for (const [key, id] of Object.entries(ce.particle_effects ?? {})) {
        const file = `RP/particles/boss_gates/${id.replace("sg:", "")}.json`;
        if (!existsSync(path.join(ROOT, file))) {
            problems.push(`particle ${key} -> ${file} missing`);
            continue;
        }
        const d = json(file).particle_effect.description;
        if (d.identifier !== id) problems.push(`${file}: identifier ${d.identifier}`);
        if (!existsSync(path.join(ROOT, "RP", `${d.basic_render_parameters.texture}.png`))) problems.push(`${file}: texture missing`);
    }
    for (const c of Object.values(ctrls)) {
        for (const s of Object.values(c.states)) {
            for (const p of s.particle_effects ?? []) {
                if (!ce.particle_effects?.[p.effect]) problems.push(`controller effect ${p.effect} not in the client entity`);
                if (p.locator && !locators.has(p.locator)) problems.push(`controller locator ${p.locator} not in the geometry`);
            }
        }
    }
    // ---- BP entity: an unkillable, immovable, script-driven prop
    const bp = json("BP/entities/boss_gates/ender_warlord.json")["minecraft:entity"];
    const C = bp.components;
    const need = function (ok, what) {
        if (!ok) problems.push(`BP: ${what}`);
    };
    need(bp.description.identifier === "sg:gate_ender_warlord", "identifier");
    need(bp.description.is_summonable === true && bp.description.is_spawnable === false, "summonable, not spawnable");
    const trig = [].concat(C["minecraft:damage_sensor"]?.triggers ?? []);
    need(trig.some(function (t) { return t.cause === "all" && (t.deals_damage === "no" || t.deals_damage === false) && !t.on_damage; }), "damage_sensor must cancel ALL damage");
    need(C["minecraft:knockback_resistance"]?.value === 1, "knockback_resistance 1");
    need(C["minecraft:pushable"]?.is_pushable === false && C["minecraft:pushable"]?.is_pushable_by_piston === false, "not pushable");
    need(C["minecraft:persistent"], "persistent");
    need(C["minecraft:fire_immune"], "fire_immune");
    need(C["minecraft:physics"]?.has_gravity === false, "no gravity");
    need(JSON.stringify(C["minecraft:type_family"]?.family) === JSON.stringify(["sg_boss_gate", "inanimate"]), "family [sg_boss_gate, inanimate]");
    need(!C["minecraft:nameable"], "not nameable");
    for (const k of Object.keys(C)) if (/behavior\.|movement|navigation|jump\./.test(k)) problems.push(`BP: has AI / movement component ${k}`);
    need(!bp.component_groups && !Object.keys(bp.events ?? {}).length, "no component groups / events");
    return { problems, info, collision: C["minecraft:collision_box"], hit: C["minecraft:custom_hit_test"]?.hitboxes?.[0], anims };
}
export { FACES };
