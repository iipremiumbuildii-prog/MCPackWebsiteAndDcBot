// Writes tools/review/review_2.json (one verdict per gen of slice 2 = index 1) from the manual review
// findings below. Evidence: sheet_2_*.png, pairs_2.png, zoom_2.png, dump_2.json and the *_2.mjs checks.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[1];

const STONE_SOUND = (id, vanilla) => ({
    problems: [
        `sound: RP/blocks.json gives sg:genblock_${id} "sound": "metal" - tools/make_genblocks.mjs:239 falls back to "metal" because the vanilla blocks.json entry for ${vanilla} has no "sound" key; the vanilla block uses the stone sound (a metal clank on every hit/break is wrong)`,
    ],
    fix: { [`RP/blocks.json sg:genblock_${id}.sound`]: "stone", root_cause: 'tools/make_genblocks.mjs:239 fallback "metal" -> "stone" (or list it in genblock_rules.mjs SOUND), then regenerate' },
});

const FINDINGS = {
    bed: {
        problems: [
            'art: the top shows the RED bed icon (tools/genblock_rules.mjs ITEM_FIRST bed: "bed#14" = textures/items/bed_red) but the gen gives new ItemStack("minecraft:bed") (gens/genloot.js:108) = aux 0 = the WHITE bed (vanilla lang item.bed.white.name=White Bed); the Script API cannot give a coloured bed, so the picture promises an item the player never gets',
            'name (minor): "Bed" - the item that lands in the inventory is called "White Bed" in vanilla',
        ],
        fix: {
            art: 'tools/genblock_rules.mjs ITEM_FIRST.bed = "bed#0" (textures/items/bed_white), regenerate RP/textures/blocks/sg_gen/bed_top.png',
            name: 'optional: "White Bed" (lang tile.sg:genblock_bed.name=White Bed Generator)',
        },
    },
    dark_oak_double_slab: {
        problems: [
            "art: the top is practically identical to the dark_oak_planks gen top (mean diff 1.27/255, only 23 of 256 px differ >30 - see tools/review/pairs_2.png row 5). The double_slab seam in genblock_lib.mjs shapeTop multiplies row 7 by 0.55 and row 8 by 1.2: row 7 is already a dark board line in every planks texture and x1.2 of near-black dark oak changes nothing, so the seam vanishes",
        ],
        fix: {
            art: "tools/genblock_lib.mjs shapeTop('double_slab'): paint the seam with fixed colours instead of multiplying - row 7 (x 1..14) = OUTLINE #1c1919 and row 8 = the texel shaded x1.45 (or a fixed #ffffff40-style highlight) - then regenerate every *_double_slab top (the wooden ones all share the weak seam: spruce 2.49, acacia 3.27, birch 5.14 mean diff vs their planks)",
        },
    },
    sandstone_stairs: STONE_SOUND("sandstone_stairs", "sandstone_stairs"),
    red_sandstone_stairs: STONE_SOUND("red_sandstone_stairs", "red_sandstone_stairs"),
    bricks: STONE_SOUND("bricks", "brick_block"),
    brick_stairs: STONE_SOUND("brick_stairs", "brick_stairs"),
    stone_brick_stairs: STONE_SOUND("stone_brick_stairs", "stone_brick_stairs"),
    petrified_oak_double_slab: {
        problems: [
            'name (minor): "Petrified Double Slab" drops "Oak" (catalog: "Petrified Oak Double Slab"; the item it gives is minecraft:petrified_oak_slab). The 24-character cap (tools/gen_roster.mjs:150) allows "Petrified Oak Dbl Slab" (22), the abbreviation the roster already uses for "Red Sandstone Dbl Slab"',
        ],
        fix: { name: "Petrified Oak Dbl Slab", lang: "tile.sg:genblock_petrified_oak_double_slab.name=Petrified Oak Dbl Slab Generator", where: "tools/roster_data.mjs:233 DoubleWoodenSlab, then regenerate" },
    },
};

const NOTES = {
    coal: "ore gen: named after its mineral like every ore gen (Gold, Copper...); gives 1 coal + vanilla ore Fortune, wooden pickaxe, hardness 3; top shows coal ore - fine",
    iron: "ore gen: gives 1 raw iron + vanilla ore Fortune, stone pickaxe or better (block has stone_tier_destructible), hardness 3; name 'Iron' follows the ore-gen convention (item is 'Raw Iron')",
    red_sandstone_double_slab: "name uses 'Dbl' to fit the 24-char gen name cap - acceptable",
    petrified_oak_slab: "top is a greyed oak slab on purpose (source '|stone') so it differs from the oak slab gen; the vanilla item itself looks like an oak slab",
    lever: "top is the vanilla lever icon (stick only, as the game's own inventory icon) - faithful but small",
    glass_pane: "gives the pane itself (vanilla drops nothing without Silk Touch) per the owner's own-product rule",
    bookshelf: "gives the bookshelf itself (vanilla drops 3 books without Silk Touch) per the owner's own-product rule",
    farmland: "gives the farmland item (vanilla drops dirt) per the own-product rule; item exists in 1.26.51",
    grass_path: "gives the grass_path item (display 'Dirt Path'; vanilla drops dirt) per the own-product rule",
    chest: "OK here; note the trapped_chest top (other slice) differs from this one only by a faint red latch outline (mean diff 1.39)",
    standing_sign: "block standing_sign, gives minecraft:oak_sign (Oak Sign) - correct",
    fence_gate: "minecraft:fence_gate is the oak fence gate - correct",
    trapdoor: "minecraft:trapdoor is the oak trapdoor - correct",
};
for (const id of ids) if (/_double_slab$/.test(id) && !NOTES[id] && !FINDINGS[id]) NOTES[id] = "gives 2 of its single slab (vanilla double-slab drop), valuePerBreak = 2 x slab price";

const out = ids.map((id) => {
    const f = FINDINGS[id];
    const e = { id, ok: !f, problems: f ? f.problems : [] };
    if (f) e.fix = f.fix;
    if (NOTES[id]) e.note = NOTES[id];
    return e;
});
writeFileSync(new URL("tools/review/review_2.json", root), JSON.stringify(out, null, 1) + "\n");
console.log(`${out.length} verdicts: ${out.filter((e) => e.ok).length} ok, ${out.filter((e) => !e.ok).length} with problems`);
