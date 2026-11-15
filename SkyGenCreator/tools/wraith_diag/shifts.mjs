// For every vanilla entity file present in several vanilla_* layers: diff consecutive layers and
// report paths whose JSON TYPE changed (array -> object, number -> string ...) together with the
// format_version bump. These are the schema changes a file declaring the newer format_version must follow.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname;
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
const L = (f) => { try { return JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/\/\/[^\n"]*$/gm, "").replace(/,(\s*[}\]])/g, "$1")); } catch { return null; } };
function flat(v, p, out) {
    out.set(p, t(v));
    if (Array.isArray(v)) v.forEach((x) => flat(x, p + "[]", out));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out);
    return out;
}
// normalise: component path relative to component (strip group name)
function comps(j) {
    const e = j?.["minecraft:entity"]; const m = new Map();
    if (!e) return m;
    for (const [k, v] of Object.entries(e.components ?? {})) m.set(`components|${k}`, v);
    for (const [g, grp] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(grp)) m.set(`${g}|${k}`, v);
    return m;
}
const packs = readdirSync(join(HERE, "ent")).sort(cmp);
const files = new Set(packs.flatMap((p) => readdirSync(join(HERE, "ent", p))));
const found = new Map();
for (const f of files) {
    let prev = null, prevPack = null;
    for (const p of packs) {
        const fp = join(HERE, "ent", p, f);
        if (!existsSync(fp)) continue;
        const j = L(fp);
        if (!j) continue;
        if (prev) {
            const a = comps(prev), b = comps(j);
            for (const [key, v] of b) {
                if (!a.has(key)) continue;
                const fa = flat(a.get(key), "", new Map()), fb = flat(v, "", new Map());
                for (const [path, ty] of fb) if (fa.has(path) && fa.get(path) !== ty) {
                    const comp = key.split("|")[1];
                    const k = `${comp}${path}: ${fa.get(path)} -> ${ty}`;
                    if (!found.has(k)) found.set(k, []);
                    found.get(k).push(`${f} ${prev.format_version}->${j.format_version} (${prevPack}->${p})`);
                }
                // renamed fields: in a, not in b, and b has a new sibling
                for (const [path] of fa) if (!fb.has(path) && path.split(".").length === 2) {
                    const comp = key.split("|")[1];
                    const k = `${comp}${path}: REMOVED`;
                    if (!found.has(k)) found.set(k, []);
                    found.get(k).push(`${f} ${prev.format_version}->${j.format_version} (${prevPack}->${p})`);
                }
            }
        }
        prev = j; prevPack = p;
    }
}
for (const [k, w] of [...found].sort()) console.log(`${k}\n    ${w.slice(0, 3).join("\n    ")}${w.length > 3 ? `\n    ... +${w.length - 3}` : ""}`);
