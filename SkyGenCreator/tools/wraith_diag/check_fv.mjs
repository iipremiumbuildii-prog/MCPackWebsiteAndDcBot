// Format-version-aware schema check against the game's own vanilla history.
// A "migration" = a vanilla entity file whose format_version was bumped between two vanilla_* layers
// and, in the same component, a field path changed type (e.g. [1,4] -> {min,max}) or disappeared while
// a sibling appeared. A pack entity declaring format_version F must not use the OLD shape of a
// migration whose new format_version <= F (the game only upgrades files that declare an older version).
// Usage: node check_fv.mjs <entity.json | dir>...
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmpPack = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const fvn = (s) => String(s ?? "0").split(".").map(Number);
const fcmp = (a, b) => { const x = fvn(a), y = fvn(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
const L = (f) => { try { return JSON.parse(readFileSync(f, "utf8").replace(/^﻿/, "").replace(/,(\s*[}\]])/g, "$1")); } catch { return null; } };
const t = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
function flat(v, p, out) { out.set(p, t(v)); if (Array.isArray(v)) v.forEach((x) => flat(x, p + "[]", out)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) flat(x, p + "." + k, out); return out; }
function comps(j) {
    const e = j?.["minecraft:entity"]; const m = new Map(); if (!e) return m;
    for (const [k, v] of Object.entries(e.components ?? {})) m.set(`components|${k}`, [k, v]);
    for (const [g, gr] of Object.entries(e.component_groups ?? {})) for (const [k, v] of Object.entries(gr)) m.set(`${g}|${k}`, [k, v]);
    return m;
}

// migrations: comp -> [{path, from, to, fv, where}]
const migrations = new Map();
const packs = readdirSync(join(HERE, "ent")).sort(cmpPack);
const files = new Set(packs.flatMap((p) => readdirSync(join(HERE, "ent", p))));
for (const f of files) {
    let prev = null, pp = null;
    for (const p of packs) {
        const fp = join(HERE, "ent", p, f); if (!existsSync(fp)) continue; const j = L(fp); if (!j) continue;
        if (prev && fcmp(j.format_version, prev.format_version) > 0) {
            const a = comps(prev);
            for (const [key, [k, v]] of comps(j)) {
                if (!a.has(key)) continue;
                const fa = flat(a.get(key)[1], "", new Map()), fb = flat(v, "", new Map());
                for (const [path, ty] of fa) {
                    const nt = fb.get(path);
                    if (nt && nt !== ty) {
                        if (!migrations.has(k)) migrations.set(k, []);
                        migrations.get(k).push({ path, from: ty, to: nt, fv: j.format_version, where: `${p}/${f} (${prev.format_version} -> ${j.format_version})` });
                    }
                }
            }
        }
        prev = j; pp = p;
    }
}

function walk(x, out = []) { if (statSync(x).isDirectory()) { for (const n of readdirSync(x)) walk(join(x, n), out); } else if (x.endsWith(".json")) out.push(x); return out; }
let bad = 0;
for (const arg of process.argv.slice(2)) for (const file of walk(arg)) {
    const j = L(file); const e = j?.["minecraft:entity"]; if (!e) continue;
    const F = j.format_version;
    const lines = [];
    for (const [key, [k, v]] of comps(j)) {
        for (const [path, ty] of flat(v, "", new Map())) {
            for (const m of migrations.get(k) ?? []) {
                if (m.path === path && m.from === ty && fcmp(m.fv, F) <= 0) lines.push(`  ${key}${path}: ${ty}, but vanilla migrated it to ${m.to} at format_version ${m.fv} [${m.where}]`);
            }
        }
    }
    const uniq = [...new Set(lines)];
    console.log(`${uniq.length ? "!!" : "ok"} ${e.description?.identifier} (fv ${F}) ${file.split(/[\\/]/).slice(-2).join("/")}`);
    for (const l of uniq) console.log(l);
    bad += uniq.length ? 1 : 0;
}
console.log(`\n${bad} file(s) use a shape the declared format_version no longer accepts (per vanilla migrations).`);
