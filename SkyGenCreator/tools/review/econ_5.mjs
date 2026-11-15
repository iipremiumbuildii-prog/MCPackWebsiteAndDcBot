// tools/review/econ_5.mjs - READ-ONLY economy checks for review slice 5: u = valuePerBreak / hf (hf = max(1, 0.11 x hardness),
// tools/roster_data.mjs hardnessFactor) along the top of the ladder, and each legacy gen against its `next`.
//   node tools/review/econ_5.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ids = JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[4];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const hf = (h) => Math.max(1, 0.11 * (h ?? 0));
const u = (t) => t.valuePerBreak / hf(t.hardness);
const sold = DEFAULT_GEN_TYPES.filter((t) => !t.legacy).sort((a, b) => a.rung - b.rung);
const RANK = ["common", "uncommon", "rare", "epic", "legendary", "mythic", "secret"];
console.log("-- top of the ladder (rung, id, price, vpb, u, u step vs rung below, price step, own payback s = price / u)");
for (const [i, t] of sold.entries()) {
    if (!ids.includes(t.id)) continue;
    const below = sold[i - 1];
    const d = GEN_DROPS[t.id];
    const exp = d ? (d.min + d.max) / 2 : 1;
    const vCheck = +(DEFAULT_PRICES[d?.item ?? t.product] * exp).toFixed(2);
    console.log(
        `${t.rung} ${t.id.padEnd(24)} $${String(t.price).padStart(8)} vpb ${String(t.valuePerBreak).padStart(6)} (item x count ${vCheck}) u ${u(t).toFixed(0).padStart(5)}  u x${(u(t) / u(below)).toFixed(3)}  price x${(t.price / below.price).toFixed(3)}  payback ${(t.price / u(t)).toFixed(0)}s  ${t.rarity}  delay ${t.delay}`,
    );
}
console.log("\n-- legacy gens vs next (u ratio should be ~1.03 = 1/0.97; rarity, delay, ladderPrice / next price)");
for (const id of ids) {
    const t = byId.get(id);
    if (!t.legacy) continue;
    const n = byId.get(t.next);
    const flags = [];
    const r = u(n) / u(t);
    if (r < 0.95 || r > 1.1) flags.push("VALUE");
    if (RANK.indexOf(n.rarity) !== RANK.indexOf(t.rarity)) flags.push(`rarity ${t.rarity}->${n.rarity}`);
    if (!(DEFAULT_PRICES[GEN_DROPS[id]?.item ?? t.product] > 0)) flags.push("NO SELL PRICE");
    console.log(`${id.padEnd(22)} u ${u(t).toFixed(2).padStart(8)} -> ${t.next.padEnd(30)} u ${u(n).toFixed(2).padStart(8)} x${r.toFixed(3)}  lp/next ${(t.ladderPrice / n.price).toFixed(3)}  ${t.rarity}/${n.rarity} delay ${t.delay}/${n.delay} ${flags.join(" ")}`);
}
