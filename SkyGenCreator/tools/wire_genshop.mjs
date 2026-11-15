import { readFileSync, writeFileSync } from "node:fs";
function patch(file, edits) {
    let t = readFileSync(file, "utf8");
    for (const [a, b] of edits) {
        if (t.split(a).length !== 2) throw new Error(`${file}: no unique match for ${a.slice(0, 60)}`);
        t = t.replace(a, () => b);
    }
    writeFileSync(file, t);
}
patch("BP/scripts/eco/index.js", [
    ['import { listPrices, setPrice } from "./prices.js";', 'import { listPrices, migrateEconomyV2, setPrice } from "./prices.js";\nimport { openGenShop } from "./genshop.js";'],
    ["    init() {\n        initRanks();\n    },", "    init() {\n        initRanks();\n        const moved = migrateEconomyV2(); // once per world: untouched prices move to the new ladder\n        if (moved) console.warn(`[SkyGen] economy v2: ${moved} sell prices moved to the new gen ladder.`);\n    },"],
    ['        { text: "Shop", icon: "textures/ui/icon_trade", open: openShop },', '        { text: "Gen Shop", icon: "textures/items/egg", group: "economy", open: openGenShop },\n        { text: "Shop", icon: "textures/ui/icon_trade", open: openShop },'],
]);
patch("BP/scripts/eco/shop.js", [
    ['import { getGenTypes, makeGenEgg } from "../gens/registry.js";\n', 'import { makeGenEgg } from "../gens/registry.js";\nimport { openGenShop } from "./genshop.js";\n'],
    [
        `// Gen Eggs is not stored - it always mirrors the live gen type table (defaults + admin-made types).
function genEggCategory() {
    const entries = getGenTypes()
        .filter((t) => t.price > 0 && t.enabled !== false)
        .map((t) => ({ genTypeId: t.id, name: \`\${t.name} Gen Egg\`, amount: 1, price: t.price }));
    return { id: "__gen_eggs", name: "Gen Eggs", icon: "textures/items/egg", entries };
}

function allCategories() {
    return [genEggCategory(), ...categories()];
}`,
        `// Gen eggs are sold in the Gen Shop (eco/genshop.js), sorted by rarity; it mirrors the live gen type
// table, so nothing about gens is stored here.
function allCategories() {
    return categories();
}`,
    ],
    ['    if (cat.id === "__gen_eggs") return "every generator you can place";\n', ""],
    [
        '            { text: "§lBlocks§r\n§8buy any block in the game", icon: "textures/blocks/cobblestone", run: () => openBlockShop(player, () => openShop(player, back)) },',
        '            { text: "§l§6Gen Shop§r\n§8every generator, by rarity", icon: "textures/items/egg", run: () => openGenShop(player, () => openShop(player, back)) },\n            { text: "§lBlocks§r\n§8buy any block in the game", icon: "textures/blocks/cobblestone", run: () => openBlockShop(player, () => openShop(player, back)) },',
    ],
]);
console.log("wired");
