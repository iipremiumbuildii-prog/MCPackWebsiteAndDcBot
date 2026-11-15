// Format-version-aware shape check: for every leaf path in our components, the newest vanilla
// format_version that used the SAME type at that path, vs the newest that used ANOTHER type.
// Flags paths where vanilla switched shape at a newer format_version than the last use of ours
// (e.g. an array became {min,max}) - the game upgrades old files, but a file DECLARING the new
// format_version must use the new shape. Also lists newest-fv usage for every component.
// Usage: node shape.mjs <entity.json>...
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
const fvn = (s) => String(s ?? "0").split(".").map(Number);
const fcmp = (a, b) => { const x = fvn(a), y = fvn(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const fmax = (a, b) => (a === undefined || fcmp(b, a) > 0 ? b : a);
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
function flat(v, p, out) {
    out.push([p, t(v)]);
    if (Array.isArray(v)) for (const x of v) flat(x, p + "[]", out);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out);
    return out;
}
// comp -> path -> type -> {fv, where}
const shapes = new Map();
for (const p of readdirSync(join(HERE, "ent"))) {
    for (const f of readdirSync(join(HERE, "ent", p))) {
        let j;
        try { j = looseJSON(readFileSync(join(HERE, "ent", p, f), "utf8")); } catch { continue; }
        const e = j["minecraft:entity"];
        if (!e) continue;
        const all = [...Object.entries(e.components ?? {})];
        for (const g of Object.values(e.component_groups ?? {})) all.push(...Object.entries(g));
        for (const [k, v] of all) {
            if (!shapes.has(k)) shapes.set(k, new Map());
            const m = shapes.get(k);
            for (const [path, ty] of flat(v, "", [])) {
                if (!m.has(path)) m.set(path, new Map());
                const pm = m.get(path);
                const cur = pm.get(ty);
                if (!cur || fcmp(j.format_version, cur.fv) > 0) pm.set(ty, { fv: j.format_version, where: `${p}/${f}` });
            }
        }
    }
}
for (const file of process.argv.slice(2)) {
    const j = looseJSON(readFileSync(file, "utf8"));
    const e = j["minecraft:entity"];
    const ourFv = j.format_version;
    console.log(`\n######## ${e.description.identifier} (fv ${ourFv})`);
    const all = Object.entries(e.components ?? {}).map(([k, v]) => ["components", k, v]);
    for (const [g, grp] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(grp)) all.push([g, k, v]);
    for (const [where, k, v] of all) {
        const m = shapes.get(k);
        if (!m) continue;
        let newestComp;
        for (const pm of m.values()) for (const x of pm.values()) newestComp = fmax(newestComp, x.fv);
        const notes = [];
        for (const [path, ty] of flat(v, "", [])) {
            const pm = m.get(path);
            if (!pm) { notes.push(`${path}:${ty} NEVER`); continue; }
            const mine = pm.get(ty);
            for (const [oty, o] of pm) {
                if (oty === ty) continue;
                if (!mine || fcmp(o.fv, mine.fv) > 0) notes.push(`${path}: ours ${ty} (vanilla last at fv ${mine?.fv ?? "never"}) but vanilla ${oty} at fv ${o.fv} (${o.where})`);
            }
        }
        const tag = notes.length ? "!!" : "  ";
        console.log(`${tag} ${k} [${where}] newest vanilla fv using it: ${newestComp}`);
        for (const n of notes) console.log(`      ${n}`);
    }
}
