// Splits every default gen into 5 review slices (ladder order, legacy gens last) -> tools/review/slices.json
import { writeFileSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const sold = DEFAULT_GEN_TYPES.filter((t) => !t.legacy).sort((a, b) => (a.rung ?? 0) - (b.rung ?? 0));
const legacy = DEFAULT_GEN_TYPES.filter((t) => t.legacy);
const all = [...sold, ...legacy].map((t) => t.id);
const n = 5;
const size = Math.ceil(all.length / n);
const slices = Array.from({ length: n }, (_, i) => all.slice(i * size, (i + 1) * size));
writeFileSync(new URL("./slices.json", import.meta.url), JSON.stringify(slices, null, 1) + "\n");
console.log(`${all.length} gens -> ${slices.map((s) => s.length).join(" / ")}`);
