# Gen review, slice 2 (slices.json index 1): 98 gens, rungs 98-195

This slice runs from `fence_gate` to `lever`: wooden gates, doors and double slabs, stone, sandstone and brick shapes, coal, iron, 16 wool/carpet gens, bookshelf and lever. No legacy gens are in it.

**Result: 90 ok, 8 with problems** (1 art+name, 1 art, 5 sound, 1 minor name). Every verdict is in `review_2.json`.

## What was checked, and how
- **Art:** `sheet_2_0..4.png` shows each top at 6x beside the vanilla item icon and block face. I looked at every tile. `zoom_2.png` and `pairs_2.png` hold the close-ups. `zoom_2.mjs` checked every top against all 487 tops for near-duplicates, and checked each one for magenta, transparency or blankness. It found none.
- **Ids:** `vdata_2.mjs` found all 98 block ids and product/drop item ids in `@minecraft/vanilla-data` 1.26.51.
- **Wiring:** `wiring_2.mjs` checked all 98. Each has the `sg:genblock_<id>` identifier, `up` = `sg_gen_<id>_top`, terrain_texture keys that point at existing PNGs, and a lang line.
- **Consistency:** `auto_2.mjs` checked the following, and all hold:
  - the lang name is "<name> Generator";
  - hardness equals the block's seconds_to_destroy;
  - drop = product, with count = productAmount;
  - price and rung match out_ladder.json;
  - rungs are contiguous, and valuePerBreak and price rise strictly.
- **Hardness and tool:** checked by hand against vanilla for every product. Examples:
  - fence gates 2 axe, wooden doors and trapdoor 3 axe, sign 1 axe, chest 2.5 axe, bookshelf 1.5 axe;
  - hay 0.5 hoe, farmland 0.6 shovel, dirt path 0.65 shovel;
  - slabs and double slabs 2, walls 2, stone bricks 1.5, stone brick stairs 1.5, sandstone and its stairs 0.8, smooth sandstone 2, furnace 3.5 pickaxe, coal ore and iron ore 3 (iron needs stone tier);
  - wool 0.8 shears (drops by hand), carpet 0.1, glass pane 0.3, bed 0.2, lever 0.5;
  - stone button 0.5 (drops by hand), stone pressure plate 0.5 (pickaxe required).

  All are correct.
- **Light:** nothing in this slice emits light in vanilla (the furnace is unlit), and no block has light_emission. Correct.

## Problems by kind
**art**
- `bed`: the top shows the **red** bed (`genblock_rules.mjs` ITEM_FIRST `bed: "bed#14"`). The gen gives `new ItemStack("minecraft:bed")` = aux 0 = the **White Bed**, and the API cannot give any other colour. Fix: `bed: "bed#0"`, then regenerate `bed_top.png`. Optionally rename the gen "White Bed".
- `dark_oak_double_slab`: its top can't be told apart from the `dark_oak_planks` top (mean diff 1.27/255). Cause: the double_slab seam in `genblock_lib.mjs` shapeTop multiplies row 7 by 0.55, which is already a dark board line in planks, and row 8 by 1.2, which does nothing on dark wood. Fix: paint the seam with fixed colours (row 7 = OUTLINE #1c1919, row 8 a clear highlight), then regenerate all `*_double_slab` tops.

**sound** (not on the checklist, but the owner wants everything right)
- `sandstone_stairs`, `red_sandstone_stairs`, `bricks`, `brick_stairs`, `stone_brick_stairs` all have `"sound": "metal"` in RP/blocks.json. Vanilla uses the stone sound for all five. Fix: `"stone"`.

**name**
- `petrified_oak_double_slab`: "Petrified Double Slab" drops "Oak". Use "Petrified Oak Dbl Slab" (22 chars, fits the 24 cap, same style as "Red Sandstone Dbl Slab"). The source is `tools/roster_data.mjs:233`. Minor.
- `bed`: "Bed" gives a "White Bed" (optional, see art).

**drop / tool / hardness / light / economy:** no problems.
- Ore gens give vanilla counts with Fortune (coal 1, raw iron 1).
- Double slabs give 2 slabs.
- Glass pane, bookshelf, farmland and dirt path give themselves, per the own-product rule.
- Economy: only gen-tagged items sell (`eco/sell.js` isGenItem), so the cheap-input crafting arbitrage (cobblestone to wall/slab, wool to carpet) can't be exploited. Coal and iron sitting below the carpets is the pack's ladder order, not an outlier.

## Systematic issues that probably affect other slices (please forward)
1. **Wrong "metal" sound fallback.** `tools/make_genblocks.mjs:239` does `SOUND[block] ?? blockEntry(v, block)?.sound ?? "metal"`. Many vanilla blocks.json entries have no `sound`, so 31 gen blocks get "metal". Several are clearly wrong:
   - the stone-type stairs and bricks in this slice, plus `quartz_stairs` and `purpur_stairs`: should be stone;
   - `observer`, `redstone_wire`, `enchanting_table`, `ender_chest`, `flower_pot`: should be stone;
   - `tripwire_hook`: probably stone too (the vanilla default). I have not verified this one;
   - `sea_lantern`: vanilla is **glass**. Its blocks.json key is the legacy `"seaLantern"`, and `blockEntry` doesn't map it, only `grass_block`. The same missed key may also affect how its art was found.

   Rails, cauldron and the light weighted plate being metal is correct. Suggested fix: default to "stone", and add legacy keys (e.g. `sea_lantern: "seaLantern"`) to `BLOCKS_JSON_KEY` in `genblock_lib.mjs`.
2. **Weak double-slab seam.** It hits every `*_double_slab` gen: the wooden ones against their planks gens, and stone ones against their full blocks (diff ~3-4). Oak, mangrove, cherry, bamboo, crimson and warped double slabs in other slices will look like their planks. Same fix as above.
3. **Tops that barely differ, seen from this slice:**
   - `trapped_chest` vs `chest`: only a faint red latch outline (mean diff 1.39).
   - `light_gray_stained_glass_pane`: almost a blank grey plate with a cross, very close to the slot plate and to `glass_pane`.

   The reviewers of those slices should look at them.
4. **24-char name cap** (gen_roster.mjs:150) shortens long names ("Dbl"). Lang names come from the same field, so the in-world names are shortened too.

## Notes (ok, no action needed)
- Coal and Iron are named after their mineral, as every ore gen is. The top shows the ore.
- The petrified oak slab tops are greyed on purpose.
- The lever top is the vanilla lever icon (stick only), so it is small.
- Carpets are a thin coloured strip, readable by colour. Light-gray, gray and black carpet have the lowest contrast on the grey plate, but the outline keeps them visible.
