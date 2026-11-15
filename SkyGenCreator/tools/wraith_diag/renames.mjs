// For consecutive layers of the same vanilla file where format_version went UP to >= 1.26.10: per
// component, paths that disappeared and paths that appeared (renames / reshapes at that version).
// Only components named on the command line.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const HERE = import.meta.dirname;
const comps = new Set(process.argv.slice(2));
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const fvn = (s) => String(s ?? "0").split(".").map(Number);
const fcmp = (a, b) => { const x = fvn(a), y = fvn(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const L = (f) => { try { return JSON.parse(readFileSync(f, "utf8").replace(/,(\s*[}\]])/g, "$1")); } catch { return null; } };
function flat(v, p, out) { if (Array.isArray(v)) { out.add(p + ":array"); v.forEach((x) => flat(x, p + "[]", out)); } else if (v && typeof v === "object") { out.add(p + ":object"); for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out); } else out.add(p + ":" + typeof v); return out; }
const packs = readdirSync(join(HERE, "ent")).sort(cmp);
const files = new Set(packs.flatMap((p) => readdirSync(join(HERE, "ent", p))));
const seen = new Set();
for (const f of files) {
    let prev = null, pp = null;
    for (const p of packs) {
        const fp = join(HERE, "ent", p, f); if (!existsSync(fp)) continue; const j = L(fp); if (!j) continue;
        if (prev && fcmp(j.format_version, prev.format_version) > 0 && fcmp(j.format_version, "1.26.10") >= 0) {
            const g = (x) => { const e = x["minecraft:entity"]; const m = []; for (const [k, v] of Object.entries(e.components ?? {})) m.push([`c|${k}`, k, v]); for (const [gn, gr] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(gr)) m.push([`${gn}|${k}`, k, v]); return m; };
            const a = new Map(g(prev).map(([key, k, v]) => [key, [k, v]]));
            for (const [key, k, v] of g(j)) {
                if (!comps.has(k) || !a.has(key)) continue;
                const fa = flat(a.get(key)[1], "", new Set()), fb = flat(v, "", new Set());
                const gone = [...fa].filter((x) => !fb.has(x)), added = [...fb].filter((x) => !fa.has(x));
                if (!gone.length && !added.length) continue;
                const sig = `${k} ${prev.format_version}->${j.format_version} -[${gone}] +[${added}]`;
                if (seen.has(sig)) continue; seen.add(sig);
                console.log(`${f} ${pp}->${p}: ${sig}`);
            }
        }
        prev = j; pp = p;
    }
}
