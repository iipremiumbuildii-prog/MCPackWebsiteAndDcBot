// tools/boss_gates/vanilla_check_shadow_golem.mjs - checks the Gate of the Shadow Golem against the INSTALLED game's
// own vanilla definitions (the .brarchive bundles): every BP component + field,
// every client-entity description key is used by some vanilla file, and every particle component + field by a
// particle of this pack that already works in game (UNSEEN = worth a look, not always wrong).
// Run: node tools/boss_gates/vanilla_check_shadow_golem.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { readArchive } from "../brarchive.mjs";
import { ROOT } from "./shadow_golem_lib.mjs";
import { FILES } from "./draw_shadow_golem.mjs";
import { FX } from "./shadow_golem_fx.mjs";

const DATA = "C:/XboxGames/Minecraft for Windows_1/Content/data";
const loose = function (t) {
    return JSON.parse(t.replace(/^\uFEFF/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
};
function archives(kind, name) {
    const dir = path.join(DATA, kind);
    const out = [];
    for (const pack of readdirSync(dir).filter(function (d) { return d.startsWith("vanilla") || d.startsWith("experimental"); })) {
        const arc = path.join(dir, pack, "__brarchive", name);
        if (!existsSync(arc)) continue;
        for (const [entry, buf] of readArchive(arc)) {
            try {
                out.push([`${pack}/${entry}`, loose(buf.toString("utf8"))]);
            } catch {
                // comment-heavy or non-JSON entries are skipped
            }
        }
    }
    return out;
}
function fieldsOf(o, out = new Set()) {
    if (!o || typeof o !== "object") return out;
    if (Array.isArray(o)) {
        for (const x of o) fieldsOf(x, out);
        return out;
    }
    for (const [k, v] of Object.entries(o)) {
        out.add(k);
        fieldsOf(v, out);
    }
    return out;
}
function note(seen, comps) {
    for (const [name, body] of Object.entries(comps ?? {})) {
        if (!seen.has(name)) seen.set(name, new Set());
        for (const f of fieldsOf(body)) seen.get(name).add(f);
    }
}
let unseen = 0;
function compare(label, seen, comps) {
    for (const [name, body] of Object.entries(comps)) {
        if (!seen.has(name)) {
            unseen++;
            console.log(`UNSEEN ${label}: ${name}`);
            continue;
        }
        for (const f of fieldsOf(body)) {
            if (!seen.get(name).has(f)) {
                unseen++;
                console.log(`UNSEEN ${label}: ${name}.${f}`);
            }
        }
    }
}
// ---- behaviour entity components
const bpSeen = new Map();
for (const [, j] of archives("behavior_packs", "entities.brarchive")) {
    const e = j["minecraft:entity"];
    if (!e) continue;
    note(bpSeen, e.components);
    for (const g of Object.values(e.component_groups ?? {})) note(bpSeen, g);
}
const bp = JSON.parse(readFileSync(path.join(ROOT, FILES.bp), "utf8"))["minecraft:entity"];
compare("BP", bpSeen, bp.components);
console.log(`BP: ${Object.keys(bp.components).length} components checked against ${bpSeen.size} vanilla component names`);
// ---- particles: vanilla ships them compiled (binary), so compare with the pack's own particles that already work in
// game (the ported bosses and the Hollow Wraith / Colossus sets); gradient stops are map keys, not fields
const pSeen = new Map();
for (const dir of ["RP/particles/bosses", "RP/particles/bosses_new"]) {
    (function scan(rel) {
        for (const e of readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
            if (e.isDirectory()) scan(`${rel}/${e.name}`);
            else if (e.name.endsWith(".json")) note(pSeen, loose(readFileSync(path.join(ROOT, rel, e.name), "utf8")).particle_effect?.components);
        }
    })(dir);
}
for (const [name, def] of Object.entries(FX)) {
    const comps = JSON.parse(JSON.stringify(def.particle_effect.components));
    const tint = comps["minecraft:particle_appearance_tinting"];
    if (tint?.color?.gradient) tint.color.gradient = {};
    compare(`particle ${name}`, pSeen, comps);
}
console.log(`particles: ${Object.keys(FX).length} effects checked against ${pSeen.size} particle components of the pack's working particles`);
// ---- client entity description keys
const cSeen = new Set();
for (const [, j] of archives("resource_packs", "entity.brarchive")) for (const k of Object.keys(j["minecraft:client_entity"]?.description ?? {})) cSeen.add(k);
const ce = JSON.parse(readFileSync(path.join(ROOT, FILES.client), "utf8"))["minecraft:client_entity"].description;
for (const k of Object.keys(ce)) if (!cSeen.has(k)) (unseen++, console.log(`UNSEEN client description key: ${k}`));
console.log(`${unseen} unseen`);
