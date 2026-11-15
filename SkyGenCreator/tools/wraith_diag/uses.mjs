// Lists every vanilla use of a component (all layers), with pack, file, format_version and value.
// Usage: node uses.mjs <component> [minFv]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
const [comp, minFv = "0"] = process.argv.slice(2);
const fvn = (s) => String(s ?? "0").split(".").map(Number);
const fcmp = (a, b) => { const x = fvn(a), y = fvn(b); for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };
function looseJSON(text) {
    return JSON.parse(text.replace(/^﻿/, "").replace(/\/\/[^\n"]*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
}
const rows = [];
for (const p of readdirSync(join(HERE, "ent"))) {
    for (const f of readdirSync(join(HERE, "ent", p))) {
        let j;
        try { j = looseJSON(readFileSync(join(HERE, "ent", p, f), "utf8")); } catch { continue; }
        const e = j["minecraft:entity"];
        if (!e) continue;
        if (fcmp(j.format_version, minFv) < 0) continue;
        const all = [["components", e.components ?? {}], ...Object.entries(e.component_groups ?? {})];
        for (const [g, obj] of all) if (obj[comp] !== undefined) rows.push([j.format_version, `${p}/${f} [${g}]`, JSON.stringify(obj[comp])]);
    }
}
rows.sort((a, b) => fcmp(b[0], a[0]));
const seen = new Set();
for (const [fv, w, v] of rows) {
    const k = `${fv}|${w.split("/")[1]}|${v}`;
    if (seen.has(k)) continue;
    seen.add(k);
    console.log(`fv ${fv}  ${w}: ${v.slice(0, 700)}`);
}
