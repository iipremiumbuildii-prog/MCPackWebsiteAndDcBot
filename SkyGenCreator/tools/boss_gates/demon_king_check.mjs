// tools/boss_gates/demon_king_check.mjs - validation of the Gate of the Demon King (run by render_demon_king.mjs):
// the geometry (a root bone owning cubes, parents, UVs inside the atlas, no cut texel on a solid face in ANY
// flipbook frame, the cube budget); the client entity -> textures / geometry / material / render controller /
// animations / controller particles and locators; every particle file and its texture; the behaviour entity's
// promises (unkillable, immovable, no AI, the family, summonable not spawnable, no griefing).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export function checkGate(ROOT, geo, frames, FILES, ID) {
    const problems = [];
    const json = function (rel) {
        return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
    };
    // ---- geometry
    const tex = frames[0];
    const names = new Set(geo.bones.map(function (b) { return b.name; }));
    if (geo.description.texture_width !== tex.w || geo.description.texture_height !== tex.h) problems.push("geometry: texture size mismatch");
    if (!geo.bones[0] || geo.bones[0].parent || !geo.bones[0].cubes?.length) problems.push("geometry: the first (root) bone must own cubes");
    let cubes = 0;
    for (const b of geo.bones) {
        if (b.parent && !names.has(b.parent)) problems.push(`${b.name}: parent ${b.parent} missing`);
        for (const [i, c] of (b.cubes ?? []).entries()) {
            cubes++;
            const flat = c.size.filter(function (v) { return v === 0; }).length;
            const faces = Object.entries(c.uv ?? {});
            if (flat && faces.length !== 1) problems.push(`${b.name}#${i}: plane with ${faces.length} faces`);
            if (!faces.length) problems.push(`${b.name}#${i}: no faces`);
            for (const [face, { uv, uv_size }] of faces) {
                const [u0, u1, v0, v1] = [uv[0], uv[0] + uv_size[0], uv[1], uv[1] + uv_size[1]];
                if (u0 < 0 || v0 < 0 || tex.w < u1 || tex.h < v1) problems.push(`${b.name}#${i}.${face}: uv outside the atlas`);
                if (flat) continue;
                for (const [f, img] of frames.entries()) {
                    let holes = 0;
                    for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (img.px[(y * img.w + x) * 4 + 3] === 0) holes++;
                    if (holes) problems.push(`${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face (frame ${f})`);
                }
            }
        }
    }
    if (350 < cubes) problems.push(`${cubes} cubes (budget 350)`);
    // ---- particles
    const particleIds = new Map();
    const pdir = path.join(ROOT, "RP/particles/boss_gates");
    for (const n of existsSync(pdir) ? readdirSync(pdir) : []) {
        if (!n.startsWith("demon_king_")) continue;
        const d = json(`RP/particles/boss_gates/${n}`).particle_effect.description;
        particleIds.set(d.identifier, d);
        if (!existsSync(path.join(ROOT, "RP", `${d.basic_render_parameters.texture}.png`))) problems.push(`${d.identifier}: texture missing`);
    }
    // ---- client entity, render controller, animations
    const d = json(FILES.client)["minecraft:client_entity"].description;
    if (d.identifier !== ID) problems.push(`client identifier ${d.identifier}`);
    if (d.geometry.default !== geo.description.identifier) problems.push("client geometry id");
    if (d.materials.default !== "entity_emissive_alpha") problems.push("client material");
    for (const [k, t] of Object.entries(d.textures)) if (!existsSync(path.join(ROOT, "RP", `${t}.png`))) problems.push(`texture ${k} -> ${t}.png missing`);
    const rc = json(FILES.rc).render_controllers;
    for (const id of d.render_controllers) {
        const c = rc[id];
        if (!c) {
            problems.push(`render controller ${id} missing`);
            continue;
        }
        for (const t of Object.values(c.arrays?.textures ?? {}).flat()) if (!d.textures[t.replace("Texture.", "")]) problems.push(`${id}: ${t} undeclared`);
    }
    const anims = json(FILES.anim).animations;
    const ctrls = json(FILES.ctrl).animation_controllers;
    const locators = new Set(geo.bones.flatMap(function (b) { return Object.keys(b.locators ?? {}); }));
    for (const [short, full] of Object.entries(d.animations)) {
        if (full.startsWith("controller.")) {
            const c = ctrls[full];
            if (!c) problems.push(`controller ${full} missing`);
            for (const st of Object.values(c?.states ?? {})) {
                for (const e of st.particle_effects ?? []) {
                    if (!d.particle_effects[e.effect]) problems.push(`${full}: particle ${e.effect} undeclared`);
                    else if (!particleIds.has(d.particle_effects[e.effect])) problems.push(`${full}: ${d.particle_effects[e.effect]} has no file`);
                    if (e.locator && !locators.has(e.locator)) problems.push(`${full}: locator ${e.locator} missing`);
                }
            }
        } else {
            if (!anims[full]) problems.push(`animation ${full} missing (${short})`);
            for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!names.has(bone)) problems.push(`${full}: no bone ${bone}`);
        }
    }
    for (const a of d.scripts.animate) if (!d.animations[a]) problems.push(`animate ${a} undeclared`);
    // ---- behaviour entity
    const e = json(FILES.bp)["minecraft:entity"];
    const c = e.components;
    const need = function (ok, msg) {
        if (!ok) problems.push(`BP: ${msg}`);
    };
    need(e.description.identifier === ID, "identifier");
    need(e.description.is_summonable === true && e.description.is_spawnable === false, "summonable, not spawnable");
    need(JSON.stringify(c["minecraft:damage_sensor"]) === JSON.stringify({ triggers: [{ cause: "all", deals_damage: "no" }] }), "damage_sensor must cancel all damage");
    need(c["minecraft:knockback_resistance"]?.value === 1, "knockback_resistance 1");
    need(c["minecraft:pushable"]?.is_pushable === false && c["minecraft:pushable"]?.is_pushable_by_piston === false, "not pushable");
    need(c["minecraft:physics"]?.has_gravity === false, "no gravity");
    need("minecraft:persistent" in c && "minecraft:fire_immune" in c, "persistent + fire immune");
    need(JSON.stringify(c["minecraft:type_family"]?.family) === JSON.stringify(["sg_boss_gate", "inanimate"]), "family");
    need(!("minecraft:nameable" in c), "nameable must be absent");
    const text = JSON.stringify(e);
    need(!/behavior\.|movement|navigation|explode|breaks_blocks|spawn_entity|shooter|attack/.test(text), "no AI, no movement, nothing griefing");
    return { problems, cubes, anims };
}
