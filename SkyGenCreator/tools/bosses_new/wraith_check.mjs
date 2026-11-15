// tools/bosses_new/wraith_check.mjs - validation of the Hollow Wraith art (run by render_wraith.mjs):
// the three geometries (UVs inside the atlas, no cut texel on a solid face, bone parents, cube budgets); the RP
// client entities -> geometry / texture / material / animations / controllers / sounds / particles / locators;
// every particle id resolves to a file under RP/particles and its texture exists; the BP entities and the summon
// item still parse and name each other; nothing griefs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export function checkWraith(ROOT, geo, tex, GEOS) {
    const problems = [];
    const rd = function (rel) {
        return readFileSync(path.join(ROOT, rel));
    };
    const json = function (rel) {
        return JSON.parse(rd(rel).toString("utf8"));
    };
    // ---- geometry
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
                    for (let y = v0; y < v1; y++) for (let x = u0; x < u1; x++) if (tex.px[(y * tex.w + x) * 4 + 3] === 0) holes++;
                    if (holes) problems.push(`${k}.${b.name}#${i}.${face}: ${holes} cut texel(s) on a solid face`);
                }
            }
        }
        const budget = { boss: 150, shade: 40, bolt: 10 }[k];
        if (budget < cubes) problems.push(`${k}: ${cubes} cubes (budget ${budget})`);
        console.log(`${k}: ${cubes} cubes, ${g.bones.length} bones`);
    }
    // ---- particles: every identifier under RP/particles, with its texture
    const particleIds = new Map();
    (function scan(dir) {
        for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
            const rel = `${dir}/${e.name}`;
            if (e.isDirectory()) scan(rel);
            else if (e.name.endsWith(".json")) {
                try {
                    const d = json(rel).particle_effect?.description;
                    if (d?.identifier) particleIds.set(d.identifier, { rel, texture: d.basic_render_parameters?.texture });
                } catch (err) {
                    if (rel.includes("bosses_new")) problems.push(`${rel}: ${err.message}`);
                }
            }
        }
    })("RP/particles");
    for (const [id, p] of particleIds) {
        if (!p.rel.includes("bosses_new/wraith")) continue;
        if (!existsSync(path.join(ROOT, "RP", `${p.texture}.png`))) problems.push(`${id}: texture ${p.texture} missing`);
    }
    // ---- client entities
    const ANIM_FILE = "RP/animations/bosses_new/wraith.animation.json";
    const CTRL_FILE = "RP/animation_controllers/bosses_new/wraith.animation_controllers.json";
    const anims = existsSync(path.join(ROOT, ANIM_FILE)) ? json(ANIM_FILE).animations : {};
    const ctrls = existsSync(path.join(ROOT, CTRL_FILE)) ? json(CTRL_FILE).animation_controllers : {};
    function checkClient(rel, id, geoKey) {
        if (!existsSync(path.join(ROOT, rel))) return problems.push(`${rel} missing`);
        const d = json(rel)["minecraft:client_entity"].description;
        if (d.identifier !== id) problems.push(`${rel}: identifier ${d.identifier}`);
        if (d.geometry.default !== GEOS[geoKey][1]) problems.push(`${rel}: geometry ${d.geometry.default}`);
        if (d.textures.default !== "textures/bosses_new/wraith") problems.push(`${rel}: texture ${d.textures.default}`);
        if (d.materials.default !== "entity_emissive_alpha") problems.push(`${rel}: material ${d.materials.default}`);
        for (const [short, pid] of Object.entries(d.particle_effects ?? {})) {
            if (!pid.startsWith("minecraft:") && !particleIds.has(pid)) problems.push(`${rel}: particle ${short} -> ${pid} has no file`);
        }
        const g = geo[geoKey];
        const names = new Set(g.bones.map(function (b) { return b.name; }));
        const locators = new Set(g.bones.flatMap(function (b) { return Object.keys(b.locators ?? {}); }));
        const usePfx = function (where, e) {
            if (!d.particle_effects?.[e.effect]) problems.push(`${where}: particle ${e.effect} undeclared`);
            if (e.locator && !locators.has(e.locator)) problems.push(`${where}: locator ${e.locator} not in ${GEOS[geoKey][1]}`);
        };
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
                    for (const s of st.particle_effects ?? []) usePfx(full, s);
                }
            } else {
                if (!anims[full]) problems.push(`${rel}: animation ${full} not defined (${short})`);
                for (const bone of Object.keys(anims[full]?.bones ?? {})) if (!names.has(bone)) problems.push(`${full}: animates missing bone ${bone}`);
                for (const sfx of Object.values(anims[full]?.sound_effects ?? {})) if (!d.sound_effects?.[sfx.effect]) problems.push(`${full}: sound ${sfx.effect} undeclared`);
                for (const pfx of Object.values(anims[full]?.particle_effects ?? {})) for (const e of [pfx].flat()) usePfx(full, e);
            }
        }
        for (const e of d.scripts?.animate ?? []) {
            const n = typeof e === "string" ? e : Object.keys(e)[0];
            if (!d.animations[n]) problems.push(`${rel}: animate ${n} not declared`);
        }
        return d;
    }
    const boss = checkClient("RP/entity/bosses_new/wraith.entity.json", "sg:boss_wraith", "boss");
    checkClient("RP/entity/bosses_new/wraith_shade.entity.json", "sg:hollow_shade", "shade");
    checkClient("RP/entity/bosses_new/wraith_bolt.entity.json", "sg:wraith_bolt", "bolt");
    // ---- behaviour side (read only here)
    try {
        const b = json("BP/entities/bosses_new/wraith.json")["minecraft:entity"];
        const c = b.components;
        if (b.description.identifier !== "sg:boss_wraith") problems.push("BP boss identifier");
        if (c["minecraft:boss"]?.name !== "§5Hollow Wraith") problems.push("boss bar");
        const text = JSON.stringify(b);
        if (!text.includes("sg:wraith_bolt") || !text.includes("sg:hollow_shade")) problems.push("boss does not name its bolt and shade");
        if (/explo|catch_fire":\s*true|breaks_blocks|lava|fire_affected_by_griefing/.test(text)) problems.push("boss JSON has something griefing");
        const bolt = json("BP/entities/bosses_new/wraith_bolt.json")["minecraft:entity"];
        if (/catch_fire":\s*true|fire_affected_by_griefing|explo/.test(JSON.stringify(bolt))) problems.push("bolt JSON sets fire or explodes");
        const item = json("BP/items/bosses_new/summon_wraith.json")["minecraft:item"];
        if (item.components["minecraft:icon"]?.textures?.default !== "sg_summon_wraith") problems.push("item icon key");
    } catch (e) {
        problems.push(`BP check failed: ${e.message}`);
    }
    const scale = Number(boss?.scripts?.scale ?? 1);
    return { problems, scale, anims };
}
