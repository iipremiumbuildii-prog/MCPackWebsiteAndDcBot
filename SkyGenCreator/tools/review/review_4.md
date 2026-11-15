# Gen review - slice 4 (slices.json[3], 98 gens, rungs 294-391)

Light Gray Concrete ... Light Gray Shulker Box (concrete / stained glass / panes, quartz, iron, prismarine,
glazed terracotta, precious blocks, the End, rare items, infested blocks, shulker boxes 1-9).

**Result: 54 ok, 44 flagged: 3 major, 4 medium (look-alike art), 37 minor only (names, sound, economy, shulker art).**
Per-gen verdicts and exact fixes are in `review_4.json` (every gen, with a `severity` field).

## What passed for all 98

- The block and product ids are valid in 1.26.51 (checked against `@minecraft/vanilla-data` 1.26.51).
- GEN_DROPS item = product, and the drop block = the gen's block.
- valuePerBreak = sell price x count.
- Each top is 16x16, fully opaque, has no magenta, and is registered in terrain_texture.json. No top in the pack is pixel-identical to another.
- The lang line is "<name> Generator". RP/blocks.json has an entry for every gen.
- Tool kind, pickaxe tier (iron block: stone; gold block, diamond and emerald: iron; lapis block: stone; redstone block: any) and required-tool rules match vanilla. So do the block JSON tool tags and hand-drop exceptions (packed ice, frosted ice, shulker boxes).
- Only diamond and emerald use Fortune, with count 1.
- The shared items follow the agreed rule: quartz/purpur double slab x2 and standing/wall banner.
- Light matches vanilla: sea lantern 15, end rod 14, brewing stand 1, enchanting table 7.
- Every catalog "ORIGINAL MISMATCH" (quartz slab, prismarine bricks, dark prismarine, purpur pillar, purpur slab, quartz double slab) is mapped by name, correctly.

Sheets: `sheet_4.png` (all 98 gens) and `sheet_4_p1..p4.png`. Each gen shows our top x6, then the vanilla up face and item icon x3. `pairs_4*.png` show the look-alikes and `proposal_4.png` previews two of the fixes.

## Problems by kind

### Hardness (major, vanilla fact: Java values in tools/roster_data.mjs `H`)
- **end_bricks**: 3 -> **0.8**. Bedrock End Stone Bricks have destroy time 0.8; 3 is the Java value. hf stays 1, so no price changes.
- **infested_cobblestone**: 1 -> **0.75**. In Bedrock all six infested blocks were the one legacy block `monster_egg`, with a single destroy time of 0.75. 1.0 is Java's.

### Art
- **standing_banner (major)**: the top is a WHITE banner, but `new ItemStack("minecraft:banner")` is data 0, which is a **Black Banner** in Bedrock (banner data 0 = black, 15 = white; catalog_b says the same).
  - Fix: `ART.standing_banner = "block:black_wool|shape:banner"` and `ART.wall_banner = "block:black_wool|shape:wall_banner"`, and name it "Black Banner".
  - Verify in game with `/give @s banner`.
- **trapped_chest (medium)**: only 14 px differ from the Chest gen's top (the latch tint). The two cannot be told apart.
  - Fix: add a corner badge (a red tripwire hook or dust mark, like the silverfish badge).
- **frosted_ice (medium)**: frosted_ice_0 is almost identical to the Ice gen's top (mean colour distance 4.7/255).
  - Fix: `ART.frosted_ice = "terrain:frosted_ice#3|kind:glass"`, the most-cracked stage. Preview in proposal_4.png.
- **light_gray_stained_glass and its pane (medium)**: the light-gray tint is about the same as the grey slot plate (8b8b8b), so these look like the clear Glass and Glass Pane gens (distance 10.8 and 8.1).
  - Fix: kind:block on the dark panel, or darken the slot under glass that is close to the slot's grey. Both are spelled out in the JSON.
- **9 shulker boxes (minor)**: the top is the flat `shulker_top_<colour>` texture, which reads as a concrete or wool square of the same colour. light_gray_shulker_box and light_gray_concrete are both in this slice.
  - Fix: a "lid" badge (a seam line at y=9 and a darker base) for every `*_shulker_box`.

### Names (minor; vanilla Bedrock en_US names)
- **Fit in 24 characters but were rewritten**:
  - Cyan/Blue/Brown/Green/Red/Black "Glass Pane" should be "... Stained Glass Pane".
  - "Quartz Block" should be "Block of Quartz".
  - "Lapis Block" should be "Block of Lapis Lazuli".
  - "Redstone Block" should be "Block of Redstone".
  - Legacy names: "Iron Block" should be "Block of Iron", "Gold Block" "Block of Gold", "Chiseled Quartz" "Chiseled Quartz Block", and "Purpur" "Purpur Block".
- **Over the 24-character cap, so abbreviated**:
  - "Magenta / Light Blue / Light Gray Glazed Terra" (truncated).
  - "Heavy Pressure Plate".
  - "Light Gray Glass Pane" and "Purple Glass Pane".
  - "Infested Mossy / Cracked / Chiseled Bricks". Vanilla is "Infested Mossy Stone Brick" and so on (singular "Brick").
  - Fix: the lang hover name (`tile.sg:genblock_<id>.name`) has no 24-character limit, so give it the full vanilla name. Keep the short `name` only for buttons and lore.

### Drop / product
None. Every gen gives its own vanilla product at the correct count.

### Light
None. One thing to verify: enchanting_table uses 7, the Java value. Bedrock may be 12, so check in game before changing it.

### Economy (minor, lead's call)
- Diamond (r357, $765 a break), Emerald (r358) and Block of Gold (r354, $710) rank **below** the "rare items": Flower Pot $1080, Cake $1140, TNT $979, Skeleton Skull, Banner, Trapped Chest, Frosted Ice, the infested blocks and the shulker boxes. A flower pot or a cake sells for more than a diamond.
- Fix: in USG_ORDER, move "GoldBlock", "DiamondOre" and "EmeraldOre" to just before "DiamondBlock", then regenerate.

### Sound (minor, not on the checklist)
These use "metal", the fallback in make_genblocks.mjs, but vanilla differs:
- sea_lantern should be glass.
- quartz_stairs, purpur_stairs, enchanting_table and flower_pot should be stone.
- Fix: add them to `genblock_rules.mjs SOUND`.

## Systematic issues that probably affect other slices (please forward)

1. **The hardness table holds Java values where Bedrock differs.** I found end_bricks and infested_cobblestone. Other slices should check their end-stone-brick shapes and any other `H` entries against Bedrock.
2. **The name rule rewrites names even when the vanilla name fits.** gen_roster.mjs makeUsg rewrites "Block of X" to "X Block" and "... Stained Glass Pane" to "... Glass Pane" every time, and the LEGACY names are not vanilla. The lang reuses the capped name.
   - Affects slice 3 (white to gray "... Glass Pane", and coal_dropper "Coal Block", which should be "Block of Coal") and slice 5 (diamond_dropper "Diamond Block" and emerald_dropper "Emerald Block", which should be "Block of Diamond" and "Block of Emerald").
3. **The banner colour is wrong in both banner gens.** wall_banner (slice 5) draws a white banner but gives 2 black ones.
4. **Glass art on the grey slot plate hides grey tints.** Check gray and white glass in slice 3. The look-alike families span several slices: Chest/Trapped Chest, Ice/Frosted Ice, and each shulker box vs the concrete of the same colour. The remaining 7 shulker boxes are in slice 5.
5. **32 gen blocks fall back to the "metal" sound** when vanilla blocks.json has no sound, including every stairs block that lacks an entry.
6. **Enchanting table light (7 vs Bedrock 12?)** is worth one in-game check.
