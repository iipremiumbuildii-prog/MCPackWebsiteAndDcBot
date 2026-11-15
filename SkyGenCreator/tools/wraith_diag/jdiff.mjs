// Leaf-level diff of two entity JSON files. Usage: node jdiff.mjs a.json b.json
import { readFileSync } from "node:fs";
const L = (f) => JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/,(\s*[}\]])/g, "$1"));
function flat(v, p, out) {
    if (v && typeof v === "object") { const e = Object.entries(v); if (!e.length) out.set(p, JSON.stringify(v)); for (const [k, x] of e) flat(x, p + "." + k, out); }
    else out.set(p, JSON.stringify(v));
    return out;
}
const [a, b] = process.argv.slice(2).map((f) => flat(L(f), "", new Map()));
for (const [k, v] of a) if (!b.has(k)) console.log(`- ${k} = ${v}`); else if (b.get(k) !== v) console.log(`~ ${k}: ${v} -> ${b.get(k)}`);
for (const [k, v] of b) if (!a.has(k)) console.log(`+ ${k} = ${v}`);
