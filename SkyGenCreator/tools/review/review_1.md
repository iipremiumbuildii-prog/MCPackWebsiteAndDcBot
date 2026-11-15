# Gen review, slice 1 (slices.json index 0, 98 gens: dirt .. dark_oak_fence)

Read-only review. Verdicts are in `review_1.json`, one entry per gen with a `facts` line: name, block, drop x count, tool/tier, seconds, light, rarity/rung/sell price, top art source.
Evidence: `sheet_1_a..e.png` show each top at 6x next to the vanilla up and side faces, and `zoom_1_a..e.png` show 16x close-ups.
Scripts: `gather_1.mjs` (writes `data_1.json`), `sheet_1.mjs`, `zoom_1.mjs`, `names_1.mjs`, `extra_1.mjs`, `probe_1.mjs`, `artscan_1.mjs`, `write_review_1.mjs`. Each takes the slice index, so other reviewers can reuse them.

## Counts
- 98 gens checked: **95 ok, 3 not ok** (1 high, 2 medium).
- Every gen passed these checks:
  - Lang line is "<Name> Generator".
  - Each `sg:genblock_<id>` block file, its `GEN_BLOCKS` entry, terrain_texture key and top PNG exist and point at each other.
  - Every top is 16x16 and opaque, with no magenta. No two tops are pixel-identical across all 486 gens.
  - Drop items and blocks are valid 1.26.51 ids (checked against @minecraft/vanilla-data).
  - `seconds_to_destroy` equals `hardness`, and every value matches vanilla.
  - Tool tags and `requiredTool` match vanilla.
  - RP/blocks.json sound matches the vanilla block's sound.
  - The sell price exists and valuePerBreak = price x count.

## Problems by kind

**art (3)**
1. **glass (high)**: the top reads as an empty inventory slot. 139 of the 144 inner pixels are bare slot grey, and only the two tiny streaks are left.
   - Cause: the pale-blue glass frame sits on the texture's outer 1px ring, and the top's frame and mask overwrite that ring. This also affects the other kinds (the `glassTop` mask is x/y 2..13).
   - Fix, step 1: set `GEN_ART.glass = "block:glass|kind:glass|scale:12"`.
   - Fix, step 2: in make_genblocks, make `resize` sample texel centres, `floor((d + 0.5) * w / n)`. The current nearest 16->12 downscale never samples index 15, so the right and bottom frame would still be lost.
   - Fallback: hand-paint the frame ring at x/y 2..13.
2. **wheat (medium)**: the top shows the Wheat sheaf, but the gen drops **Wheat Seeds**.
   - Fix: set `ART.wheat = "seeds_wheat"` in tools/genblock_rules.mjs and rerun make_genblocks.
   - Why seeds: the catalog item is wheat_seeds, the original gen placed an age-0 crop (which drops only seeds), and the pumpkin and melon stem tops already show seeds.
   - Alternative: switch the product to minecraft:wheat (no other gen makes it) and move its price row.
3. **beetroot (medium)**: the top shows a Beetroot, but the gen drops **Beetroot Seeds**.
   - Fix: set `ART.beetroot = "seeds_beetroot"`.
   - Alternative: product minecraft:beetroot. Its vanilla name "Beetroot" would then match the gen name exactly.

**name**: none. Two gen names are not vanilla names, and both are intended:
- "Wheat Crops" (vanilla lang just says "Crops") is the pack and catalog name.
- "Dead Shrub" is the pack name. It cannot also be called "Dead Bush".

**drop**: none. Two gens share an item with another gen, both deliberately:
- **dead_shrub** gives Dead Bush x2. The USG pack's Dead Shrub gen was `setblock deadbush`, and the roster rule gives a count of 2 when another gen makes the same item. GEN_ART draws it smaller so the two tops differ.
  - If the owner wants a strictly unique product, the only close vanilla item that no gen uses is minecraft:short_dry_grass. That would mean renaming the gen, so it is not recommended.
- **oak_double_slab** gives 2 oak slabs, which is the vanilla double-slab drop.

**tool / hardness**: none. Spot facts that all match vanilla:
- crafting table: 2.5, axe
- oak trapdoor: 3 (next slice)
- wooden button and pressure plate: 0.5, axe
- cactus: 0.4, no tool
- cocoa: 0.2, axe
- snow block: 0.2, shovel required; snow layer: 0.1, shovel required
- clay and gravel: 0.6, shovel
- ice: 0.5, pickaxe, drops by hand as a stand-in
- leaves: 0.2, shears
- fern, dead bush, tall grass, large fern and vines: shears required
- wood, planks, slabs, stairs and fences: 2, axe

**light**: none. The torch emits 14 and the brown mushroom emits 1, both matching vanilla. Nothing else in this slice emits light.

**economy**: none. The slice is common rungs 0-60 and uncommon rungs 61-97, all low prices, with no outliers.
- I checked crafting arbitrage, for example oak_wood 0.21 -> 4 planks worth 1.28 -> 8 slabs worth 7.04. It is not exploitable: `sell.js` only sells gen-lored items, and crafting drops the lore.

**Minor, acceptable: faithful to vanilla, no change needed**
- The dirt and coarse dirt tops look alike.
- The oak, acacia and dark oak leaf tops look alike.
- The brown mushroom block top is a plain brown cap.

## Systematic, likely affects other slices (please forward)
1. **Detail on the vanilla texture's outer 1px ring is lost on every top.** frame(), spriteTop's inside mask and the glassTop mask (x/y 2..13) all overwrite it.
   - Harmless for most blocks.
   - Fatal when the ring *is* the picture:
     - clear **glass** (this slice)
     - **glass_pane** (slice 2): grey plate plus a black cross, with no glass visible
     - stained glass: the colour survives but the frame is gone
2. **The nearest downscale in make_genblocks (`scale:N`) never samples the last texel row or column.**
   - **structure_void** (`scale:12`) keeps only 11 of its 28 red corner pixels. `artscan_1.mjs` flags it as 133/144 bare slot grey.
   - dead_shrub uses `scale:11` and is fine.
   - The centre-sampling fix above repairs both.
3. **Crop gens whose top shows the produce while they drop seeds.** The cause is `ART` in genblock_rules.mjs, which is keyed by block, not product. In the whole roster only wheat and beetroot are affected; nether_wart gives nether wart, which is correct. Reviewers of other slices should check any gen whose `product` differs from its `block` against its top.
