// tools/review/write_review_1.mjs - writes tools/review/review_1.json from data_1.json (gather_1.mjs) plus
// the findings of the slice-1 review (sheets sheet_1_a..e.png, zooms zoom_1_*.png). READ-ONLY on the packs.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(here, "data_1.json"), "utf8"));

const FINDINGS = {
    glass: {
        severity: "high",
        problems: [
            "art: the top reads as an EMPTY inventory slot - 139 of the 144 inner pixels are bare slot grey #8b8b8b; only 5 glass pixels (the two tiny streaks) survive. Vanilla glass is identified by its pale-blue frame (#d0eae9 / #a8d0d9 / #8bc1cd, 60 px), which lies entirely on the texture's outer 1px ring - exactly the ring spriteTop's inside-mask and frame() overwrite. (Art kind is also 'sprite' while ice and all stained glass use 'glass'.)",
        ],
        fix: {
            "tools/genblock_rules.mjs GEN_ART.glass": "block:glass|kind:glass|scale:12",
            "tools/make_genblocks.mjs resize()/cropScale()":
                "sample texel centres: Math.floor(((dx + 0.5) * w) / n) (same for dy) instead of Math.floor((dx * w) / n) - the current nearest downscale 16->12 never samples index 15, so the right/bottom frame would still be lost",
            then: "rerun tools/make_genblocks.mjs; expected top: slot plate with the pale-blue glass frame as a ring at x,y 2..13 plus the two streaks (reads as the vanilla glass icon). If the resize change is unwanted: hand-paint that ring (#d0eae9 top/left, #8bc1cd bottom/right, #a8d0d9 corners) on the current top.",
        },
    },
    wheat: {
        severity: "medium",
        problems: [
            "art: the top shows the Wheat item (sheaf; tools/genblock_rules.mjs ART.wheat = \"wheat\") but the gen drops Wheat Seeds (minecraft:wheat_seeds in defaults product + GEN_DROPS). The player sees wheat and gets seeds.",
        ],
        fix: {
            "tools/genblock_rules.mjs ART.wheat": "seeds_wheat",
            then: "rerun tools/make_genblocks.mjs (top = item:seeds_wheat, kind sprite). Recommended: keeps drop, price and catalog (catalog item = minecraft:wheat_seeds; the original USG gen set an age-0 crop, which drops only seeds) and matches pumpkin_stem/melon_stem, whose tops already show their seeds.",
            alternative:
                "give the produce instead: product + GEN_DROPS.item = minecraft:wheat (a mature wheat crop drops 1 wheat; no other gen makes minecraft:wheat) and move the 0.37 price row from minecraft:wheat_seeds to minecraft:wheat, via tools/gen_roster.mjs + sync_prices.mjs - the art is then already right.",
        },
    },
    beetroot: {
        severity: "medium",
        problems: [
            "art: the top shows the Beetroot item (tools/genblock_rules.mjs ART.beetroot = \"beetroot\") but the gen drops Beetroot Seeds (minecraft:beetroot_seeds). The player sees a beetroot and gets seeds.",
        ],
        fix: {
            "tools/genblock_rules.mjs ART.beetroot": "seeds_beetroot",
            then: "rerun tools/make_genblocks.mjs (top = item:seeds_beetroot, kind sprite). Recommended for the same reasons as wheat (catalog item = beetroot_seeds, original gen gave seeds).",
            alternative:
                "give the produce: product + GEN_DROPS.item = minecraft:beetroot (mature beetroot drops 1 beetroot; unused by any other gen; vanilla item name is exactly 'Beetroot', so the gen name would match the item too) and move the 0.41 price row from minecraft:beetroot_seeds to minecraft:beetroot via tools/gen_roster.mjs.",
        },
    },
};

const NOTES = {
    dirt: ["art: top is close to coarse_dirt's (index 1) - both are the unmodified vanilla textures, which are themselves near-identical; acceptable."],
    coarse_dirt: ["art: see dirt - faithful to vanilla, the two tops differ only in speckle pattern."],
    deadbush: ["drop: same item as dead_shrub (minecraft:deadbush); the tops differ (dead_shrub draws the bush smaller) - see dead_shrub."],
    dead_shrub: [
        "known compromise, not a defect: the USG pack's Dead Shrub gen was `setblock deadbush` (catalog: DUPLICATE of Dead Bush), so it gives minecraft:deadbush x2 by the roster rule 'a gen whose item another gen also makes gives a count of 2' (valuePerBreak 0.4 = 2 x 0.20 ok), and GEN_ART draws it smaller so the tops differ.",
        "name 'Dead Shrub' is not a vanilla English name (vanilla: tile.tallgrass.shrub = 'Shrub'; it gives 'Dead Bush') but it is the owner's pack name and cannot also be 'Dead Bush'.",
        "only if the lead wants a strictly unique product: minecraft:short_dry_grass ('Short Dry Grass', hardness 0, shears for the item, exists in 1.26.51 vanilla-data, used by no gen) - that would need a rename, so the current state is recommended.",
    ],
    oak_leaves: ["art: oak / acacia / dark oak leaf tops are all mid-green and differ only in pattern - that is the vanilla carried look; acceptable."],
    acacia_leaves: ["art: see oak_leaves (similar to oak / dark oak, faithful to vanilla)."],
    dark_oak_leaves: ["art: see oak_leaves (similar to oak / acacia, faithful to vanilla)."],
    brown_mushroom: ["light 1 is set - correct, vanilla brown mushroom emits light level 1."],
    torch: ["light 14 - correct (vanilla torch 14)."],
    brown_mushroom_block: ["art: plain brown window - that is vanilla's brown cap skin (no spots in vanilla); acceptable."],
    wheat: ["name 'Wheat Crops' is the pack/catalog name (vanilla block lang is just 'Crops'); fine."],
    oak_double_slab: ["drop 2 x minecraft:oak_slab = vanilla double-slab drop (intended duplicate of oak_slab's item); top shows a planks block with a slab seam, distinct from oak_planks and oak_slab."],
    oak_slab: ["drop: same item as oak_double_slab (x2 there) - intended."],
};

const tl = (n) => (n ? `${n.tier > 1 ? ["", "", "stone ", "iron ", "diamond "][n.tier] : ""}${n.kind}` : "none");
const out = data.map((r) => {
    const f = FINDINGS[r.id];
    const e = {
        id: r.id,
        ok: !f,
        ...(f ? { severity: f.severity } : {}),
        problems: f?.problems ?? [],
        fix: f?.fix ?? null,
        ...(NOTES[r.id] ? { notes: NOTES[r.id] } : {}),
        facts: `"${r.lang}" | block ${r.block} | drops ${r.drop.item} x${r.drop.min === r.drop.max ? r.drop.min : `${r.drop.min}-${r.drop.max}`}${r.drop.fortune ? ` fortune:${r.drop.fortune}` : ""} | tool ${tl(r.toolFor)} (needed: ${tl(r.requiredTool)}) tag ${r.json.tags.map((t) => t.replace("tag:minecraft:is_", "").replace("_item_destructible", "")).join(",") || "none"} | ${r.json.seconds}s (hardness ${r.hardness}) | light ${r.json.light ?? 0} | ${r.rarity} rung ${r.rung} sell ${r.sellPrice} | top ${r.art.kind} ${r.art.source}`,
    };
    return e;
});
writeFileSync(join(here, "review_1.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`${out.length} entries, ${out.filter((e) => !e.ok).length} not ok`);
