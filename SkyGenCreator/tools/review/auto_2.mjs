// Automatic consistency checks for a slice (reads tools/review/dump_<n>.json from dump_2.mjs):
// name vs catalog name, lang vs name, hardness vs block seconds, drop vs product/amount, rung order,
// valuePerBreak rising, price vs tools/out_ladder.json. Usage: node tools/review/auto_2.mjs [n=2]
import { readFileSync } from "node:fs";

const n = process.argv[2] ?? "2";
const root = new URL("../../", import.meta.url);
const rows = JSON.parse(readFileSync(new URL(`tools/review/dump_${n}.json`, root), "utf8"));
const ladder = new Map(JSON.parse(readFileSync(new URL("tools/out_ladder.json", root), "utf8")).map((r) => [r.id, r]));
let prev;
for (const r of rows) {
    const p = [];
    if (r.cat && r.cat.name !== r.name) p.push(`name "${r.name}" vs catalog "${r.cat.name}"`);
    if (r.lang !== `${r.name} Generator`) p.push(`lang "${r.lang}"`);
    if (r.hardness !== r.bj_secs) p.push(`hardness ${r.hardness} vs block secs ${r.bj_secs}`);
    if (r.drop?.item !== r.product) p.push("drop item != product");
    const amt = r.productAmount ?? 1;
    if (r.drop && (r.drop.min !== amt || r.drop.max !== amt) && !r.drop.fortune) p.push(`drop ${r.drop.min}-${r.drop.max} vs productAmount ${amt}`);
    if (r.cat && r.cat.block !== r.block) p.push(`block ${r.block} vs catalog ${r.cat.block}`);
    if (r.cat && r.cat.item !== r.product) p.push(`product ${r.product} vs catalog item ${r.cat.item}`);
    const L = ladder.get(r.id);
    if (!L) p.push("not in out_ladder.json");
    else if (L.price !== r.price || L.rung !== r.rung) p.push(`ladder price/rung ${L.price}/${L.rung} vs ${r.price}/${r.rung}`);
    if (Math.abs((r.sell ?? 0) * amt - r.vpb) > 0.011 && !r.drop?.fortune) p.push(`sell ${r.sell} x ${amt} != valuePerBreak ${r.vpb}`);
    if (prev && !(r.vpb > prev.vpb)) p.push(`valuePerBreak ${r.vpb} not above previous ${prev.id} ${prev.vpb}`);
    if (prev && !(r.price >= prev.price)) p.push(`price ${r.price} below previous ${prev.id} ${prev.price}`);
    if (prev && r.rung !== prev.rung + 1) p.push(`rung ${r.rung} after ${prev.rung}`);
    if (!r.top) p.push("NO TOP PNG");
    if (p.length) console.log(`${r.id}: ${p.join("; ")}`);
    prev = r;
}
console.log("done");
