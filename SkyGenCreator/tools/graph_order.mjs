// Read-only: print the order in which main.js's static import graph EVALUATES the pack's files
// (depth-first, post-order, cycles skipped - the ES module rule). Used to check that a new static
// import from hud/ does not pull another module's file (and its top-level subscriptions) earlier
// than it loads today.   node tools/graph_order.mjs [marker-file-substring]
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), "../BP/scripts");
const IMPORT = /^\s*import\s+(?:[^"']*?\s+from\s+)?["'](\.[^"']+)["']/gm;
const seen = new Set();
const order = [];

function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(IMPORT)) visit(resolve(dirname(file), m[1]));
    order.push(file.slice(scripts.length + 1).replaceAll("\\", "/"));
}

visit(resolve(scripts, "main.js"));
const mark = process.argv[2];
order.forEach((f, i) => console.log(`${String(i).padStart(3)} ${f}${mark && f.includes(mark) ? "   <==" : ""}`));
