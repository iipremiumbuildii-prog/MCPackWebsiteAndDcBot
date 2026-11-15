// dfix_list.mjs - list every flagged gen from review_N.json (data fixer helper)
import fs from "node:fs";
const want = process.argv.slice(2).length ? process.argv.slice(2) : ["1", "2", "3", "4", "5"];
for (const n of want) {
  const p = new URL(`./review_${n}.json`, import.meta.url);
  if (!fs.existsSync(p)) { console.log(`review_${n}.json missing`); continue; }
  const arr = JSON.parse(fs.readFileSync(p, "utf8"));
  const list = Array.isArray(arr) ? arr : arr.gens ?? Object.values(arr);
  console.log(`=== review_${n}: ${list.length} entries`);
  for (const g of list) {
    const probs = g.problems ?? [];
    if (g.ok !== false && probs.length === 0) continue;
    console.log(`-- ${g.id} [${g.severity ?? ""}]`);
    for (const pr of probs) console.log("   P: " + (typeof pr === "string" ? pr : JSON.stringify(pr)));
    if (g.fix) console.log("   F: " + JSON.stringify(g.fix));
  }
}
