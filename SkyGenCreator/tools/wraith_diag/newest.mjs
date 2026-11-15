// For each leaf path in our entity: the newest vanilla format_version using that path with the same type,
// next to the newest vanilla format_version of the component at all.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname;
const fvn = (s) => String(s ?? "0").split(".").map(Number);
const fcmp = (a, b) => { const x = fvn(a), y = fvn(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const L = (f) => { try { return JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/,(\s*[}\]])/g, "$1")); } catch { return null; } };
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
function flat(v, p, out) { out.push([p, t(v)]); if (Array.isArray(v)) v.forEach((x) => flat(x, p + "[]", out)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out); return out; }
const best = new Map(), compBest = new Map();
for (const p of readdirSync(join(HERE, "ent"))) for (const f of readdirSync(join(HERE, "ent", p))) {
    const j = L(join(HERE, "ent", p, f)); const e = j?.["minecraft:entity"]; if (!e) continue;
    const all = [...Object.entries(e.components ?? {})]; for (const g of Object.values(e.component_groups ?? {})) all.push(...Object.entries(g));
    for (const [k, v] of all) {
        if (!compBest.has(k) || fcmp(j.format_version, compBest.get(k)) > 0) compBest.set(k, j.format_version);
        for (const [path, ty] of flat(v, "", [])) { const key = `${k}${path}:${ty}`; if (!best.has(key) || fcmp(j.format_version, best.get(key)) > 0) best.set(key, j.format_version); }
    }
}
const j = L(process.argv[2]); const e = j["minecraft:entity"];
const all = Object.entries(e.components ?? {}); for (const g of Object.values(e.component_groups ?? {})) all.push(...Object.entries(g));
for (const [k, v] of all) for (const [path, ty] of flat(v, "", [])) {
    if (!path) continue;
    const b = best.get(`${k}${path}:${ty}`), c = compBest.get(k);
    const flag = !b ? "NEVER" : fcmp(b, c) < 0 && fcmp(c, "1.26.10") >= 0 ? "older" : "";
    if (flag) console.log(`${flag.padEnd(6)} ${k}${path}:${ty}  path newest ${b ?? "-"} / component newest ${c}`);
}
