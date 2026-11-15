// Deep field-path comparison: every leaf path in our components vs the union of vanilla paths
// (all vanilla layers) for the same component; prints unknown paths and type mismatches, and
// optionally (--show comp) the newest vanilla values for a component.
// Usage: node deep.mjs <entity.json>... [--show minecraft:foo,minecraft:bar]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
function looseJSON(text) {
    let s = "";
    let inStr = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) { s += c; if (c === "\\") s += text[++i] ?? ""; else if (c === '"') inStr = false; continue; }
        if (c === '"') { inStr = true; s += c; }
        else if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; }
        else if (c === "/" && text[i + 1] === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i++; }
        else s += c;
    }
    return JSON.parse(s.replace(/,(\s*[}\]])/g, "$1"));
}
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
function flat(v, p, out) {
    out.push([p, t(v)]);
    if (Array.isArray(v)) for (const x of v) flat(x, p + "[]", out);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out);
    return out;
}

const args = process.argv.slice(2);
const si = args.indexOf("--show");
const show = si >= 0 ? args.splice(si, 2)[1].split(",") : [];
const files = args;

const use = new Map(); // comp -> {paths: Map(path -> Set(types)), newest: [{pack,file,value}]}
for (const p of readdirSync(join(HERE, "ent")).sort(cmp).reverse()) {
    for (const f of readdirSync(join(HERE, "ent", p))) {
        let j;
        try { j = looseJSON(readFileSync(join(HERE, "ent", p, f), "utf8")); } catch { continue; }
        const e = j["minecraft:entity"];
        if (!e) continue;
        const all = [...Object.entries(e.components ?? {})];
        for (const g of Object.values(e.component_groups ?? {})) all.push(...Object.entries(g));
        for (const [k, v] of all) {
            if (!use.has(k)) use.set(k, { paths: new Map(), vals: [] });
            const u = use.get(k);
            for (const [path, ty] of flat(v, "", [])) { if (!u.paths.has(path)) u.paths.set(path, new Set()); u.paths.get(path).add(ty); }
            u.vals.push({ pack: p, file: f, fv: j.format_version, value: v });
        }
    }
}
for (const file of files) {
    const j = looseJSON(readFileSync(file, "utf8"));
    const e = j["minecraft:entity"];
    console.log(`\n######## ${e.description.identifier}`);
    const all = Object.entries(e.components ?? {}).map(([k, v]) => ["components", k, v]);
    for (const [g, grp] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(grp)) all.push([g, k, v]);
    for (const [where, k, v] of all) {
        const u = use.get(k);
        if (!u) { console.log(`!! ${k} [${where}] not in vanilla`); continue; }
        for (const [path, ty] of flat(v, "", [])) {
            if (!u.paths.has(path)) console.log(`!! ${k} [${where}] path ${path || "(root)"}:${ty} never in vanilla`);
            else if (!u.paths.get(path).has(ty)) console.log(`!! ${k} [${where}] path ${path || "(root)"}:${ty} vanilla types ${[...u.paths.get(path)].join("|")}`);
        }
    }
}
for (const k of show) {
    const u = use.get(k);
    console.log(`\n=== ${k}`);
    if (!u) { console.log("  (none)"); continue; }
    const seen = new Set();
    for (const x of u.vals) {
        const s = JSON.stringify(x.value);
        if (seen.has(s)) continue;
        seen.add(s);
        console.log(`  ${x.pack}/${x.file} fv ${x.fv}: ${s.slice(0, 900)}`);
        if (seen.size >= 8) break;
    }
}
