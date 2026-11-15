// tools/boss_gates/shadow_golem_check.mjs - validation of the Gate of the Shadow Golem (run by
// render_shadow_golem.mjs): the geometry (UVs inside the atlas, no cut texel on a solid face, bone parents, the root
// bone owns cubes, the cube budget); the client entity -> geometry / texture / material / animation / controller /
// particles / locators; every particle file parses and its texture exists; the behaviour entity is the unkillable,
// AI-less, immovable prop the gate system expects; nothing griefs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const BUDGET = 350;
export function checkGate(ROOT, FILES, g, tex) {
    const problems = [];
    const json = function (rel) {
        return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
    };
    // ---- geometry
    const names = new Set(g.bones.map(function (b) { return b.name; }));
    if (g.description.texture_width !== tex.w || g.description.texture_height !== tex.h) problems.push("geometry: texture size mismatch");
    let cubes = 0;
    for (const b of g.bones) {
        if (b.parent && !names.has(b.parent)) problems.push(`${b.name}: parent ${b.parent} missing`);
        for (const [i, c] of (b.cubes ?? []).entries()) {
            cubes++;
            const flat = c.size.filter(function (v) { return v === 0; }).length;
            const faces = Object.entries(c.uv ?? {});
            if (!faces.length) problems.push(`${b.name}#${i}: cube with no faces`);
            if (flat && faces.length !== 1) problems.push(`${b.name}#${i}: plane with ${faces.length} faces`);
            for (const [face, { uv, uv_size }] of faces) {
                const [u0, u1, v0, v1] = [uv[0], uv[0] + uv_size[0], uv[1], uv[1] + uv_size[1]];
                if (u0 < 0 || v0 < 0 || tex.w < u1 || tex.h < v1) problems.push(`${b.name}#${i}.${face}: uv outside the atlas`);
                if (flat) continue;
                let holes = 0;
                for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (tex.px[(y * tex.w + x) * 4 + 3] === 0) holes++;
                if (holes) problems.push(`${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face`);
            }
        }
    }
    const root = g.bones.find(function (b) { return !b.parent; });
    if (!root?.cubes?.length) problems.push("the root bone owns no cubes");
    if (BUDGET < cubes) problems.push(`${cubes} cubes (budget ${BUDGET})`);
    const locators = new Set(g.bones.flatMap(function (b) { return Object.keys(b.locators ?? {}); }));
    // ---- particles
    const particleIds = new Map();
    for (const f of readdirSync(path.join(ROOT, "RP/particles/boss_gates"))) {
        if (!f.startsWith("shadow_golem_")) continue;
        try {
            const d = json(`RP/particles/boss_gates/${f}`).particle_effect.description;
            particleIds.set(d.identifier, d);
            if (!existsSync(path.join(ROOT, "RP", `${d.basic_render_parameters.texture}.png`))) problems.push(`${d.identifier}: texture missing`);
        } catch (e) {
            problems.push(`${f}: ${e.message}`);
        }
    }
    // ---- client entity
    const d = json(FILES.client)["minecraft:client_entity"].description;
    if (d.geometry.default !== g.description.identifier) problems.push(`client: geometry ${d.geometry.default}`);
    if (!existsSync(path.join(ROOT, "RP", `${d.textures.default}.png`))) problems.push(`client: texture ${d.textures.default} missing`);
    if (d.materials.default !== "entity_emissive_alpha") problems.push(`client: material ${d.materials.default}`);
    for (const [k, id] of Object.entries(d.particle_effects ?? {})) if (!particleIds.has(id)) problems.push(`client: particle ${k} -> ${id} has no file`);
    const anims = json(FILES.anim).animations;
    const ctrls = json(FILES.ctrl).animation_controllers;
    for (const [short, full] of Object.entries(d.animations)) {
        if (full.startsWith("controller.")) {
            const c = ctrls[full];
            if (!c) problems.push(`controller ${full} missing`);
            for (const st of Object.values(c?.states ?? {})) {
                for (const e of st.particle_effects ?? []) {
                    if (!d.particle_effects?.[e.effect]) problems.push(`${full}: particle ${e.effect} undeclared`);
                    if (e.locator && !locators.has(e.locator)) problems.push(`${full}: locator ${e.locator} not in the geometry`);
                }
            }
        } else {
            if (!anims[full]) problems.push(`animation ${full} missing (${short})`);
            for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!names.has(bone)) problems.push(`${full}: animates missing bone ${bone}`);
        }
    }
    for (const a of d.scripts?.animate ?? []) if (!d.animations[a]) problems.push(`client: animate ${a} undeclared`);
    // ---- behaviour entity
    const be = json(FILES.bp)["minecraft:entity"];
    const c = be.components;
    if (be.description.identifier !== d.identifier) problems.push("BP / RP identifiers differ");
    if (be.description.is_summonable !== true || be.description.is_spawnable !== false) problems.push("BP: must be summonable, not spawnable");
    const fam = c["minecraft:type_family"]?.family ?? [];
    if (fam.join() !== "sg_boss_gate,inanimate") problems.push(`BP: family ${fam}`);
    const all = c["minecraft:damage_sensor"]?.triggers?.find(function (t) { return t.cause === "all"; });
    if (all?.deals_damage !== "no") problems.push("BP: damage_sensor must cancel all damage");
    if (c["minecraft:physics"]?.has_gravity !== false) problems.push("BP: physics must have no gravity");
    if (c["minecraft:knockback_resistance"]?.value !== 1) problems.push("BP: knockback_resistance must be 1");
    const push = c["minecraft:pushable"];
    if (push?.is_pushable !== false || push?.is_pushable_by_piston !== false) problems.push("BP: must not be pushable");
    if (c["minecraft:pushable_by_entity"] || c["minecraft:pushable_by_block"]) problems.push("BP: pushable_by_* present");
    for (const k of ["minecraft:persistent", "minecraft:fire_immune", "minecraft:collision_box", "minecraft:is_collidable"]) if (!c[k]) problems.push(`BP: ${k} missing`);
    if (c["minecraft:nameable"]) problems.push("BP: nameable must be off");
    const text = JSON.stringify(be);
    if (/behavior\.|navigation\.|movement\.|"minecraft:movement"|"minecraft:attack"|monster/.test(text)) problems.push("BP: has AI, movement or monster family");
    if (/explo|catch_fire|breaks_blocks|lava|fire_affected_by_griefing/.test(text)) problems.push("BP: something griefing");
    return { problems, cubes };
}
