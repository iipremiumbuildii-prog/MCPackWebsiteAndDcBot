// For every component in the given SkyGen entity files: which vanilla entities (all layers, newest
// layer first) use it, the vanilla field names/types, and our fields that vanilla never uses.
// Usage: node compare.mjs <entity.json>...
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
function looseJSON(text) {
    let s = "";
    let inStr = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) {
            s += c;
            if (c === "\\") s += text[++i] ?? "";
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') { inStr = true; s += c; }
        else if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; }
        else if (c === "/" && text[i + 1] === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i++; }
        else s += c;
    }
    return JSON.parse(s.replace(/,(\s*[}\]])/g, "$1"));
}
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };

// vanilla usage: comp -> [{pack, file, fv, value}]
const use = new Map();
const packs = readdirSync(join(HERE, "ent")).sort(cmp).reverse();
for (const p of packs) {
    for (const f of readdirSync(join(HERE, "ent", p))) {
        let j;
        try { j = looseJSON(readFileSync(join(HERE, "ent", p, f), "utf8")); } catch { continue; }
        const e = j["minecraft:entity"];
        if (!e) continue;
        const fv = j.format_version;
        const add = (k, v) => { if (!use.has(k)) use.set(k, []); use.get(k).push({ pack: p, file: f, fv, value: v }); };
        for (const [k, v] of Object.entries(e.components ?? {})) add(k, v);
        for (const g of Object.values(e.component_groups ?? {})) for (const [k, v] of Object.entries(g)) add(k, v);
    }
}
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);

for (const file of process.argv.slice(2)) {
    const j = looseJSON(readFileSync(file, "utf8"));
    const e = j["minecraft:entity"];
    console.log(`\n######## ${e.description.identifier} (${file.split(/[\\/]/).pop()}, fv ${j.format_version})`);
    const comps = [];
    for (const [k, v] of Object.entries(e.components ?? {})) comps.push(["components", k, v]);
    for (const [g, grp] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(grp)) comps.push([g, k, v]);
    for (const [where, k, v] of comps) {
        const vs = use.get(k) ?? [];
        if (!vs.length) { console.log(`!! ${k} [${where}]: NOT USED BY ANY VANILLA ENTITY`); continue; }
        const newest = vs[0];
        const vf = new Map();
        for (const u of vs) if (u.value && typeof u.value === "object" && !Array.isArray(u.value)) for (const [fk, fvv] of Object.entries(u.value)) { if (!vf.has(fk)) vf.set(fk, new Set()); vf.get(fk).add(t(fvv)); }
        const ours = v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : [];
        const unknown = ours.filter(([fk]) => !vf.has(fk)).map(([fk]) => fk);
        const typeDiff = ours.filter(([fk, fvv]) => vf.has(fk) && !vf.get(fk).has(t(fvv))).map(([fk, fvv]) => `${fk}:${t(fvv)} (vanilla ${[...vf.get(fk)].join("|")})`);
        const users = [...new Set(vs.map((u) => u.file.replace(".json", "")))];
        const flag = unknown.length || typeDiff.length ? "!!" : "ok";
        console.log(`${flag} ${k} [${where}] vanilla users ${users.length} (${users.slice(0, 6).join(",")}) newest ${newest.pack}/${newest.file} fv ${newest.fv}`);
        if (unknown.length) console.log(`     fields never in vanilla: ${unknown.join(", ")}`);
        if (typeDiff.length) console.log(`     type differs: ${typeDiff.join("; ")}`);
    }
    // events: groups referenced must exist
    const groups = new Set(Object.keys(e.component_groups ?? {}));
    const walk = (node, path) => {
        if (!node || typeof node !== "object") return;
        for (const [k, v] of Object.entries(node)) {
            if ((k === "add" || k === "remove") && v?.component_groups) for (const g of v.component_groups) if (!groups.has(g)) console.log(`!! event ${path}: ${k} undefined group ${g}`);
            walk(v, `${path}.${k}`);
        }
    };
    walk(e.events ?? {}, "events");
    // events referenced by components must exist
    const evs = new Set(Object.keys(e.events ?? {}));
    const refs = JSON.stringify(e.components) + JSON.stringify(e.component_groups ?? {});
    for (const m of refs.matchAll(/"event"\s*:\s*"([^"]+)"/g)) if (!evs.has(m[1]) && !m[1].startsWith("minecraft:")) console.log(`!! component references undefined event ${m[1]}`);
}
