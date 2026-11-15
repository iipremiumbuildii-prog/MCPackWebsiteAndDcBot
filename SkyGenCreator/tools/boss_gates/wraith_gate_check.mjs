// tools/boss_gates/wraith_gate_check.mjs - validation of the Gate of the Hollow Wraith (run by render_wraith.mjs):
// geometry (UVs inside their textures, no cut texel on a solid face, bone parents, a root bone that owns cubes,
// the cube budget), the client entity -> geometries / textures / animations / controller / particles / locators,
// every particle file and its texture, the render controllers' geometry + texture keys, and the behaviour
// entity's unkillable / inert contract (no AI, no movement, no damage, no griefing).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { FILES, ID, GEO_ID, PORTAL_GEO_ID } from "./wraith_gate_json.mjs";

export const CUBE_BUDGET = 350;

export function checkGate(ROOT, geos, textures) {
    const problems = [];
    const json = function (rel) {
        return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
    };
    // ---- geometry
    let cubes = 0;
    for (const [key, g] of Object.entries(geos)) {
        const tex = textures[key];
        const names = new Set(g.bones.map(function (b) { return b.name; }));
        if (g.description.texture_width !== tex.w || g.description.texture_height !== tex.h) problems.push(`${key}: texture size mismatch`);
        if (!g.bones[0].cubes?.length) problems.push(`${key}: root bone ${g.bones[0].name} owns no cubes`);
        for (const b of g.bones) {
            if (b.parent && !names.has(b.parent)) problems.push(`${key}.${b.name}: parent ${b.parent} missing`);
            for (const [i, c] of (b.cubes ?? []).entries()) {
                cubes++;
                const flat = c.size.some(function (v) { return v === 0; });
                const faces = Object.entries(c.uv ?? {});
                if (flat && faces.length !== 1) problems.push(`${key}.${b.name}#${i}: plane with ${faces.length} faces`);
                if (!faces.length) problems.push(`${key}.${b.name}#${i}: no faces`);
                for (const [face, { uv, uv_size }] of faces) {
                    const [u0, u1, v0, v1] = [uv[0], uv[0] + uv_size[0], uv[1], uv[1] + uv_size[1]];
                    if (u0 < 0 || v0 < 0 || tex.w < u1 || tex.h < v1) problems.push(`${key}.${b.name}#${i}.${face}: uv outside the texture`);
                    if (flat) continue;
                    let holes = 0;
                    for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (tex.px[(y * tex.w + x) * 4 + 3] === 0) holes++;
                    if (holes) problems.push(`${key}.${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face`);
                }
            }
        }
    }
    if (CUBE_BUDGET < cubes) problems.push(`${cubes} cubes (budget ${CUBE_BUDGET})`);
    // ---- particles
    const particleIds = new Map();
    const d = json(FILES.client)["minecraft:client_entity"].description;
    for (const [short, pid] of Object.entries(d.particle_effects ?? {})) {
        const rel = FILES.particle(pid);
        if (!existsSync(path.join(ROOT, rel))) {
            problems.push(`particle ${short} -> ${pid}: no file ${rel}`);
            continue;
        }
        const p = json(rel).particle_effect;
        if (p.description.identifier !== pid) problems.push(`${rel}: identifier ${p.description.identifier}`);
        if (!existsSync(path.join(ROOT, "RP", `${p.description.basic_render_parameters.texture}.png`))) problems.push(`${pid}: texture missing`);
        particleIds.set(short, pid);
    }
    // ---- client entity
    if (d.identifier !== ID) problems.push(`client identifier ${d.identifier}`);
    if (d.geometry.default !== GEO_ID || d.geometry.portal !== PORTAL_GEO_ID) problems.push("client geometry keys");
    for (const t of Object.values(d.textures)) if (!existsSync(path.join(ROOT, "RP", `${t}.png`))) problems.push(`texture ${t} missing`);
    const rc = json(FILES.render).render_controllers;
    for (const name of d.render_controllers) {
        const c = rc[name];
        if (!c) problems.push(`render controller ${name} not defined`);
        const gk = c?.geometry.replace("Geometry.", "");
        const tk = c?.textures?.[0]?.replace("Texture.", "");
        if (!d.geometry[gk]) problems.push(`${name}: geometry key ${gk}`);
        if (!d.textures[tk]) problems.push(`${name}: texture key ${tk}`);
    }
    const anims = json(FILES.anim).animations;
    const ctrls = json(FILES.ctrl).animation_controllers;
    const gate = geos.gate;
    const boneNames = new Set(gate.bones.map(function (b) { return b.name; }));
    const locators = new Set(gate.bones.flatMap(function (b) { return Object.keys(b.locators ?? {}); }));
    for (const [short, full] of Object.entries(d.animations)) {
        if (full.startsWith("controller.")) {
            const c = ctrls[full];
            if (!c) problems.push(`controller ${full} not defined`);
            for (const st of Object.values(c?.states ?? {})) {
                for (const e of st.particle_effects ?? []) {
                    if (!particleIds.has(e.effect)) problems.push(`${full}: particle ${e.effect} undeclared`);
                    if (!locators.has(e.locator)) problems.push(`${full}: locator ${e.locator} missing`);
                }
            }
        } else {
            if (!anims[full]) problems.push(`animation ${full} not defined (${short})`);
            for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!boneNames.has(bone)) problems.push(`${full}: animates missing bone ${bone}`);
        }
    }
    for (const n of d.scripts.animate) if (!d.animations[n]) problems.push(`animate ${n} not declared`);
    // ---- behaviour entity: unkillable and inert
    const b = json(FILES.bp)["minecraft:entity"];
    const c = b.components;
    const text = JSON.stringify(b);
    if (b.description.identifier !== ID || b.description.is_spawnable !== false || b.description.is_summonable !== true) problems.push("BP description");
    if (JSON.stringify(c["minecraft:type_family"]?.family) !== JSON.stringify(["sg_boss_gate", "inanimate"])) problems.push("BP family");
    const ds = c["minecraft:damage_sensor"]?.triggers;
    if (!Array.isArray(ds) || ds.length !== 1 || ds[0].cause !== "all" || ds[0].deals_damage !== "no" || ds[0].on_damage) problems.push("damage sensor must cancel every cause");
    if (c["minecraft:knockback_resistance"]?.value !== 1) problems.push("knockback resistance");
    if (c["minecraft:pushable"]?.is_pushable !== false || c["minecraft:pushable"]?.is_pushable_by_piston !== false) problems.push("pushable");
    if (c["minecraft:physics"]?.has_gravity !== false) problems.push("gravity");
    for (const k of ["minecraft:persistent", "minecraft:fire_immune", "minecraft:collision_box"]) if (!c[k]) problems.push(`BP lacks ${k}`);
    for (const k of Object.keys(c)) {
        if (/behavior\.|navigation|movement|jump|nameable|leashable|rideable|despawn|loot|shooter|attack|explode|breedable|tameable/.test(k)) problems.push(`BP has ${k}`);
    }
    if (/explo|catch_fire|breaks_blocks|lava_bucket|fire_affected_by_griefing|monster|queue_command|run_command/.test(text)) problems.push("BP has something griefing or hostile");
    return { problems, cubes, anims };
}
