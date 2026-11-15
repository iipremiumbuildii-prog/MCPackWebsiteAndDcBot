// Checks that every id a client entity references exists: geometry (RP models), animations and
// animation controllers (RP or vanilla RP), textures (RP file), render controllers, materials and
// particles (RP or vanilla RP). Also lists bones each animation / controller touches vs the geometry.
// Usage: node rpcheck.mjs <client entity json>...
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname;
const RP = join(HERE, "..", "skygen", "RP");
const VRP = join(HERE, "..", "vanilla", "rp");
const L = (f) => { try { return JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/\/\/[^\n"]*$/gm, "").replace(/,(\s*[}\]])/g, "$1")); } catch (e) { return { __err: e.message }; } };
function walk(d, out = []) { if (!existsSync(d)) return out; for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (n.endsWith(".json") || n.endsWith(".material")) out.push(p); } return out; }
const ids = { geo: new Map(), anim: new Map(), ctrl: new Map(), rc: new Set(), mat: new Set(), part: new Set() };
for (const root of [RP, VRP]) {
    for (const f of walk(join(root, "models"))) { const j = L(f); for (const g of j["minecraft:geometry"] ?? []) ids.geo.set(g.description?.identifier, g); for (const k of Object.keys(j)) if (k.startsWith("geometry.")) ids.geo.set(k.split(":")[0], j[k]); }
    for (const f of walk(join(root, "animations"))) { const j = L(f); for (const [k, v] of Object.entries(j.animations ?? {})) ids.anim.set(k, v); }
    for (const f of walk(join(root, "animation_controllers"))) { const j = L(f); for (const [k, v] of Object.entries(j.animation_controllers ?? {})) ids.ctrl.set(k, v); }
    for (const f of walk(join(root, "render_controllers"))) { const j = L(f); for (const k of Object.keys(j.render_controllers ?? {})) ids.rc.add(k); }
    for (const f of walk(join(root, "materials"))) { const j = L(f); for (const k of Object.keys(j.materials ?? {})) ids.mat.add(k.split(":")[0]); }
    for (const f of walk(join(root, "particles"))) { const j = L(f); const id = j.particle_effect?.description?.identifier; if (id) ids.part.add(id); }
}
console.log(`index: geo ${ids.geo.size} anim ${ids.anim.size} ctrl ${ids.ctrl.size} rc ${ids.rc.size} mat ${ids.mat.size} particles ${ids.part.size}`);
for (const file of process.argv.slice(2)) {
    const j = L(file);
    const d = j["minecraft:client_entity"].description;
    console.log(`\n## ${d.identifier} (fv ${j.format_version})`);
    const miss = (what, id, ok) => console.log(`${ok ? "ok" : "!! MISSING"} ${what} ${id}`);
    for (const [k, v] of Object.entries(d.materials ?? {})) miss("material", v, ids.mat.has(v) || ids.mat.size === 0);
    for (const [k, v] of Object.entries(d.textures ?? {})) miss("texture", v, existsSync(join(RP, v + ".png")) || existsSync(join(RP, v + ".tga")));
    const geo = [];
    for (const [k, v] of Object.entries(d.geometry ?? {})) { miss("geometry", v, ids.geo.has(v)); if (ids.geo.has(v)) geo.push(ids.geo.get(v)); }
    for (const v of d.render_controllers ?? []) { const id = typeof v === "string" ? v : Object.keys(v)[0]; miss("render_controller", id, ids.rc.has(id)); }
    const bones = new Set();
    for (const g of geo) for (const b of g.bones ?? []) bones.add(b.name);
    for (const [k, v] of Object.entries(d.animations ?? {})) {
        if (v.startsWith("controller.")) { miss(`controller ${k}`, v, ids.ctrl.has(v)); const c = ids.ctrl.get(v); if (c) for (const [sn, s] of Object.entries(c.states ?? {})) for (const a of s.animations ?? []) { const an = typeof a === "string" ? a : Object.keys(a)[0]; if (!(an in (d.animations ?? {}))) console.log(`!! controller ${v} state ${sn} plays "${an}" not in the entity's animations`); } }
        else { miss(`animation ${k}`, v, ids.anim.has(v)); const a = ids.anim.get(v); if (a) { const nb = Object.keys(a.bones ?? {}).filter((b) => !bones.has(b)); if (nb.length) console.log(`   (anim ${v} animates bones not in geometry: ${nb.join(",")})`); } }
    }
    for (const [k, v] of Object.entries(d.particle_effects ?? {})) miss(`particle ${k}`, v, ids.part.has(v));
    for (const a of d.scripts?.animate ?? []) { const an = typeof a === "string" ? a : Object.keys(a)[0]; if (!(an in (d.animations ?? {}))) console.log(`!! scripts.animate "${an}" not in animations`); }
}
