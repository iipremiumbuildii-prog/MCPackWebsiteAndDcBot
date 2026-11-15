// dfix_pricediff.mjs - which default sell prices moved between ladder V4 and V5
import { OLD_DEFAULT_PRICES_V4 as V4 } from "../../BP/scripts/eco/price_history.js";
import { DEFAULT_PRICES as D } from "../../BP/scripts/eco/price_table.js";
const moved = Object.keys(D).filter((k) => V4[k] !== undefined && V4[k] !== D[k]);
const added = Object.keys(D).filter((k) => V4[k] === undefined);
const dropped = Object.keys(V4).filter((k) => D[k] === undefined);
console.log(`moved ${moved.length}, added ${added.join(" ")}, dropped ${dropped.join(" ")}`);
for (const k of moved) console.log(`  ${k}: ${V4[k]} -> ${D[k]}`);
