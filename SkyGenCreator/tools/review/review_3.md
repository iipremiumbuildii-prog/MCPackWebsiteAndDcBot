# Gen review, slice 3 (slices.json[2]): 98 gens, redstone_torch ... gray_stained_glass_pane

**87 ok, 11 with problems.** There are 2 real vanilla mismatches (piston and sticky piston hardness). The other 9 are minor naming, art-readability and Auto Miner rounding issues. Every gen has an entry in `review_3.json`, which holds its problems, fix, deliberate-choice notes and the values that were checked.

How I checked:
- **Art:** I built contact sheets with `sheet_3.mjs`, showing each top at 6x next to the vanilla up-face. They are `sheet_3_p1..p5.png`. I looked at every one and zoomed on the doubtful ones with `zoom_3.mjs`.
- **Automatic checks** (in `sheet_3.mjs` and `make_review_3.mjs`):
  - top present, 16x16, fully opaque, no magenta, not near-blank
  - no top byte-identical to any of the 486 gens
  - the `sg_gen_<id>_top` terrain key and file
  - the block JSON's up and side textures
  - `GEN_BLOCKS` wiring
  - the lang entry equals `<name> Generator`
  - `seconds_to_destroy` equals hardness
  - the drops.js item equals the product
- **Near-duplicates:** `near_3.mjs`.
- **Vanilla facts:** checked against the installed 1.26.51 `en_US.lang` (`tools/usg/vanilla_en_US.lang`) and minecraft.wiki.

## Problems by kind

### Hardness (2, real)
- **piston, sticky_piston:** hardness is 0.5 but should be **1.5**. Bedrock 1.20.30 (Preview 1.20.20.21) raised piston and sticky piston hardness and blast resistance from 0.5 to 1.5, the same as Java 1.16.
  - Source of the error: `tools/roster_data.mjs` H `piston: 0.5, sticky_piston: 0.5`, and the comment "Bedrock where it differs from Java, e.g. piston 0.5", which is out of date.
  - Fix: set both to 1.5, then rerun `gen_roster.mjs --write` and `make_genblocks.mjs`.
  - Economy is unaffected: hf = max(1, 0.11 × 1.5) stays 1.

### Name (6, minor)
- **gold, lapis, redstone, quartz:** these keep their legacy names ("Gold", "Lapis", "Redstone", "Quartz"). Those match neither the vanilla block nor the USG catalog name.
  - Use "Gold Ore", "Lapis Lazuli Ore", "Redstone Ore" and "Nether Quartz Ore".
  - Add `NAME_OVERRIDE` entries keyed by fn: GoldOre, LapisLazuliOre, RedstoneOre, NetherQuartzOre. `NAME_OVERRIDE` beats the legacy name, and ids are untouched.
  - "Redstone Generator" next to "Redstone Dust Generator" is confusing, because both give Redstone Dust.
- **daylight_detector:** the name "Daylight Sensor" is out of date. Bedrock renamed it "Daylight Detector" in 1.21.30, and the 1.26.51 lang has `tile.daylight_detector.name=Daylight Detector`, which is also the catalog name.
  - Fix: set `NAME_OVERRIDE.DaylightSensor` to "Daylight Detector".
  - **daylight_detector_inverted** should then follow: use "Inv. Daylight Detector" (22 chars). The vanilla "Daylight Detector Inverted" is 26 chars, over the cap.
- **unpowered_comparator:** Bedrock 1.26 names the item plain "Comparator" (`item.comparator.name`). Java and the USG pack say "Redstone Comparator". This is the owner's call.

### Art (2, minor)
The rest of the art is correct: every top is the right product and matches vanilla.
- **nether_brick_fence:** the fence silhouette covers nearly the whole window. Nether brick is about as dark as the outline, so at 16x16 it reads as a dark square with a few grey dots, not a fence.
- **nether_brick_double_slab:** it looks the same as nether_bricks. The mean pixel difference is only 2.0/255, because the double-slab seam is dark on dark.
- Fix for both is in `tools/genblock_lib.mjs`: use a light outline or seam for dark materials, then regenerate.

### Drop, tool, light
No problems.
- Every product is unique, except deliberate pairs:
  - nether_brick_double_slab gives 2 nether brick slabs.
  - daylight_detector_inverted gives 2 daylight detectors.
  - redstone_wire gives 1 redstone, shared with the redstone ore gen; redstone dust is that block's only item.
- Ore counts and Fortune are vanilla: gold → raw gold 1 (ore Fortune), lapis → 4-9 (ore Fortune), redstone → 4-5 (Fortune +level), quartz → 1 (ore Fortune).
- Tool tiers and tags are right: gold and redstone iron, lapis stone, the rest wooden.
- Blocks that drop by hand: rails, pistons.
- Web is shears only, hoe for the sponges and nether wart block, axe for note block, jukebox and daylight detectors.
- Light values are right: redstone torch 7, glowstone 15, magma 3. Nothing else in the slice emits light in vanilla.

### Economy (2, minor)
- **lapis, redstone:** `productAmount` is floor(E), so 6 for lapis and 4 for redstone. The Auto Miner (`gens/levels.js` `productOf` feeding the accrual) banks 6 or 4 per break. Hand-mining averages 6.5 and 4.5, and valuePerBreak and `eco/genshop.js` price the gen at those averages. So the Auto Miner earns 7.7% (lapis) and 11% (redstone) less than advertised.
  - Fix: have the Auto Miner bank the drop rule's mean with a fractional carry. Rounding `productAmount` up would overpay instead.
- **Rarity and price positions:** no clear outliers. The colored glass, panes and concrete sit in legendary above the gold, lapis and redstone ore gens, but that is the USG pack's own order, which is intended.

## Deliberate choices checked and left alone (notes in the JSON)
- **24-character name cap:** it is real. The lore line in `core/genitem.js` is a 16-char prefix + name + " Generator", and it must fit in 50 chars.
- **Shortened names:** "Lt Blue/Lt Gray Concrete Powder" (vanilla is 26 chars) and "Light Pressure Plate" (vanilla is 29) are forced by the cap.
- **"X Glass Pane" for "X Stained Glass Pane":** this is a blanket roster rule. The White, Lime, Pink and Gray vanilla names (23-24 chars) would fit the cap if the owner wants exact names.
- **"Coal Block" for "Block of Coal":** this comes from the roster's "Block of X" → "X Block" rule. "Block of Coal" would fit.
- **One-product rule:** glowstone gives the block rather than dust, and nether wart gives 1 rather than 2-4. Both follow the one-product rule, and counts are only held to vanilla for ores.
- **Mapped by name:** the original pack's slab and powder data-value mix-ups (nether_brick_slab placed quartz, cyan_concrete_powder placed light gray) are correctly mapped by name.
- **dropper and dispenser tops:** they differ only by the mouth, exactly as in vanilla.

## Probably affects other slices too (please forward)
1. **Legacy ore names:** the ore gens that reuse legacy ids show the legacy names, for example "Coal", "Iron", "Diamond", "Emerald", and the not-sold "Copper" and "Nether Gold". None match the vanilla "X Ore" or the catalog. Same `NAME_OVERRIDE` fix.
2. **Auto Miner rounding:** it floors `productAmount` for every gen whose drop range has a .5 mean. That is lapis and redstone here, and the not-sold copper (2-5 → 3 vs 3.5).
3. **Hardness table:** `tools/roster_data.mjs` H should be re-checked against post-1.20.30 Bedrock. Piston was the only wrong value I found in the whole table, but its comment claims Bedrock-specific values that are no longer true.
4. **Dark-material shapes:**
   - The dark-on-dark shape outline and double-slab seam also hurt dark_oak_fence (slice 1).
   - It likely also affects any other dark double slab, wall or fence: blackstone, deepslate and the like in slices 4-5. Check that each double slab's top differs from its full block's.
5. **"Daylight Sensor" → "Daylight Detector":** this is the only wording in `NAME_OVERRIDE` that current vanilla has renamed away from.

Tools I used, all under `tools/review/`: `dump_3.mjs`, `sheet_3.mjs`, `zoom_3.mjs`, `vref_3.mjs`, `ascii_3.mjs`, `near_3.mjs`, `make_review_3.mjs`. Rebuild with `node tools/review/dump_3.mjs 2 && node tools/review/make_review_3.mjs`.
