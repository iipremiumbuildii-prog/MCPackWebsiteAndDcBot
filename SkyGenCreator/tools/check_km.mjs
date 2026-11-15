#!/usr/bin/env node
// Checks the Ken Maho port (Cinderscribe staffs + spell fx). Run: node tools/check_km.mjs
// Every sg:km_* item: BP item, attachable, icon key + texture, lang line, attachable textures,
// geometry and animations exist. Every km particle: texture exists. Every km sound: defined + ogg exists.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BP = path.join(ROOT, "BP");
const RP = path.join(ROOT, "RP");
let problems = 0;
let checks = 0;
const fail = (m) => { problems++; console.log(`FAIL  ${m}`); };
const ok = (cond, m) => { checks++; if (!cond) fail(m); };
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const texExists = (rel) => [".png", ".tga", ".jpg"].some((e) => existsSync(path.join(RP, rel + e)));
function walk(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".json") ? [path.join(dir, e.name)] : []);
}

// --- index RP definitions --------------------------------------------------------------------------
const attachables = new Map();
for (const f of walk(path.join(RP, "attachables"))) {
    const d = readJson(f)["minecraft:attachable"]?.description;
    if (d?.identifier) attachables.set(d.identifier, d);
}
const geometries = new Set();
for (const f of walk(path.join(RP, "models"))) {
    const j = readJson(f);
    for (const k of Object.keys(j)) if (k.startsWith("geometry.")) geometries.add(k.split(":")[0]);
    for (const g of j["minecraft:geometry"] ?? []) if (g.description?.identifier) geometries.add(g.description.identifier);
}
const animations = new Set();
for (const f of walk(path.join(RP, "animations"))) for (const k of Object.keys(readJson(f).animations ?? {})) animations.add(k);
const iconKeys = readJson(path.join(RP, "textures", "item_texture.json")).texture_data;
const lang = readFileSync(path.join(RP, "texts", "en_US.lang"), "utf8");
const VANILLA_TEX = /^textures\/misc\//;

// --- items -----------------------------------------------------------------------------------------
const kmItems = walk(path.join(BP, "items"))
    .map((f) => ({ f, j: readJson(f) }))
    .filter(({ j }) => j["minecraft:item"]?.description?.identifier?.startsWith("sg:km_"));
ok(kmItems.length === 3, `expected 3 sg:km_* items, found ${kmItems.length}`);
for (const { j } of kmItems) {
    const id = j["minecraft:item"].description.identifier;
    const comps = j["minecraft:item"].components;
    ok(!("minecraft:is_experimental" in comps), `${id}: has removed component minecraft:is_experimental`);
    ok(comps["minecraft:max_stack_size"] === 1, `${id}: max_stack_size is not 1`);
    ok(j["minecraft:item"].description.menu_category?.category === "equipment", `${id}: menu category is not equipment`);
    const icon = comps["minecraft:icon"]?.textures?.default;
    ok(icon === `sg_${id.slice(3)}`, `${id}: icon key is "${icon}", expected "sg_${id.slice(3)}"`);
    ok(icon && iconKeys[icon], `${id}: icon key "${icon}" missing from item_texture.json`);
    if (icon && iconKeys[icon]) ok(texExists(iconKeys[icon].textures), `${id}: icon texture ${iconKeys[icon].textures} missing`);
    ok(lang.includes(`\nitem.${id}.name=`), `${id}: no lang line item.${id}.name`);
    const a = attachables.get(id);
    ok(!!a, `${id}: no attachable`);
    if (!a) continue;
    for (const t of Object.values(a.textures ?? {})) ok(VANILLA_TEX.test(t) || texExists(t), `${id}: attachable texture ${t} missing`);
    for (const g of Object.values(a.geometry ?? {})) ok(geometries.has(g), `${id}: geometry ${g} not defined`);
    for (const an of Object.values(a.animations ?? {})) ok(animations.has(an), `${id}: animation ${an} not defined`);
    for (const m of Object.values(a.materials ?? {})) ok(!m.includes(":") && m !== "outline", `${id}: custom material "${m}" (not ported)`);
}

// --- particles -------------------------------------------------------------------------------------
const kmParticles = walk(path.join(RP, "particles")).filter((f) => path.basename(f).startsWith("km_"));
const particleIds = new Set();
for (const f of kmParticles) {
    const p = readJson(f).particle_effect;
    const id = p?.description?.identifier;
    particleIds.add(id);
    ok(id?.startsWith("sg:km_"), `${path.basename(f)}: identifier "${id}" is not sg:km_*`);
    const tex = p?.description?.basic_render_parameters?.texture;
    ok(tex && texExists(tex), `${id}: particle texture ${tex} missing`);
    ok(!p.components?.["minecraft:emitter_lifetime_looping"], `${id}: looping emitter (never stops when spawned from script)`);
}

// --- fx list + sounds ------------------------------------------------------------------------------
const fx = readJson(path.join(ROOT, "tools", "km_fx.json"));
for (const id of Object.keys(fx.particles)) ok(particleIds.has(id), `km_fx.json lists ${id} but no RP/particles file defines it`);
for (const id of particleIds) ok(id in fx.particles, `${id} is not listed in km_fx.json`);
const defs = readJson(path.join(RP, "sounds", "sound_definitions.json")).sound_definitions;
for (const name of Object.keys(fx.sounds)) {
    ok(!!defs[name], `sound ${name} missing from sound_definitions.json`);
    for (const s of defs[name]?.sounds ?? []) {
        const file = typeof s === "string" ? s : s.name;
        ok(existsSync(path.join(RP, file + ".ogg")), `sound ${name}: ${file}.ogg missing`);
    }
}
for (const [k, v] of Object.entries({ ...fx.particles, ...fx.sounds })) ok(v.trim().split(/\s+/).length === 3, `km_fx.json: "${k}" description is not 3 words`);

console.log(`check_km: ${kmItems.length} staffs, ${kmParticles.length} particles, ${Object.keys(fx.sounds).length} sounds, ${checks} checks, ${problems} problem(s).`);
process.exit(problems ? 1 : 0);
