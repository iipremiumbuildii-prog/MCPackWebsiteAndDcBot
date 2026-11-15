// Scratch economy check for the dropper -> break-to-get change. Run from ROOT:
//   node tools/dropper_payback.mjs
// Hand-mining income per gen at level 0 = sell price x vanilla drops per break / respawn seconds.
// Drops per break without fortune (Bedrock): copper ore 2-5 (3.5), redstone 4-5 (4.5), lapis 4-9
// (6.5), everything else 1. The auto miner is not counted (it is 8x slower and sells `product`).
import { DEFAULT_GEN_TYPES } from "../BP/scripts/gens/defaults.js";
const PRICES = {
    "minecraft:cobblestone": 1, "minecraft:coal": 4, "minecraft:raw_copper": 11, "minecraft:raw_iron": 27,
    "minecraft:raw_gold": 70, "minecraft:redstone": 130, "minecraft:lapis_lazuli": 360, "minecraft:diamond": 750,
    "minecraft:emerald": 1800, "minecraft:quartz": 3650, "minecraft:obsidian": 10000, "minecraft:ancient_debris": 14000,
    "minecraft:coal_block": 36, "minecraft:iron_block": 360, "minecraft:gold_block": 945, "minecraft:diamond_block": 6750,
    "minecraft:emerald_block": 16200,
};
const HAND_DROP = { "minecraft:copper_ore": ["minecraft:raw_copper", 3.5], "minecraft:redstone_ore": ["minecraft:redstone", 4.5], "minecraft:lapis_ore": ["minecraft:lapis_lazuli", 6.5] };
const rows = [];
for (const t of DEFAULT_GEN_TYPES) {
    if (!t.price) continue;
    const [item, n] = HAND_DROP[t.block] ?? [t.product, 1];
    const price = PRICES[item];
    if (!price) continue;
    const secs = (t.delay ?? t.interval) / 20;
    const perSec = (price * n) / secs;
    rows.push({ id: t.id, egg: t.price, secs, perSec: Math.round(perSec * 10) / 10, payback: Math.round(t.price / perSec) });
}
rows.sort((a, b) => a.egg - b.egg);
for (const r of rows) console.log(`${r.id.padEnd(16)} egg ${String(r.egg).padStart(9)}  every ${String(r.secs).padStart(4)}s  $${String(r.perSec).padStart(7)}/s  payback ${String(r.payback).padStart(5)}s`);
