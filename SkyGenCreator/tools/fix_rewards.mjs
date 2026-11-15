// One-off edit of core/rewards.js: local give helper, and the kits snapshot field names.
import { readFileSync, writeFileSync } from "node:fs";
const f = "BP/scripts/core/rewards.js";
let t = readFileSync(f, "utf8");
const swaps = [
    ['import { giveStackTo } from "./give.js";\n', ""],
    ["//   { type: \"item\", item: <kits.snapshotItem() shape: id, amount, name?, lore?, enchants?> }", "//   { type: \"item\", item: <kits.snapshotItem() shape: typeId, amount, nameTag?, lore?, enchants?> }"],
    ["const name = it.name || prettyId(it.id ?? \"?\");", "const name = it.nameTag || prettyId(it.typeId ?? \"?\");"],
    [
        "function quoteName(player) {",
        "// Put a stack in the player's inventory; whatever does not fit is dropped at their feet.\nfunction giveStackTo(player, stack) {\n    const container = player.getComponent(\"minecraft:inventory\")?.container;\n    const left = container ? container.addItem(stack) : stack;\n    if (left) player.dimension.spawnItem(left, player.location);\n}\n\nfunction quoteName(player) {",
    ],
];
for (const [a, b] of swaps) {
    if (!t.includes(a)) throw new Error("anchor missing: " + a.slice(0, 50));
    t = t.replace(a, b);
}
writeFileSync(f, t);
console.log("rewards.js patched");
