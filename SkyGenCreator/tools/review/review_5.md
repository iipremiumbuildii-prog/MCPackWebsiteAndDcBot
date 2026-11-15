# Review slice 5 (index 4): 94 gens, the top of the ladder (rungs 392-424) and the 61 legacy gens

**Result: 74 ok, 20 with problems.** Per-gen verdicts are in `review_5.json`: every gen has `ok`, `problems` and `fix`, and accepted special cases also have `notes`.
The state reviewed is the one on disk at 11:16, after the genblocks were regenerated at 11:11.

## What was checked, and passed for all 94
- Block JSON: `sg:genblock_<id>` exists. `seconds_to_destroy` equals the vanilla hardness, or the agreed stand-in (50 for unbreakable blocks and liquids, 0 for air, fire and structure void). Tool and tier tags equal `toolFor(block)`. The texture keys are in `terrain_texture.json`, and the sound entry and the `GEN_BLOCKS` map entry are both present.
- The `tile.sg:genblock_<id>.name` line equals `<name> Generator`.
- The top PNG is 16x16, opaque, and has no magenta.
- Drops: `GEN_DROPS.item` equals the product, and the count equals `productAmount`. Ore Fortune applies only to the two ore minerals: copper ore gives raw copper 2-5, and nether gold ore gives gold nuggets 2-6, both matching vanilla. Every product has a sell price above 0.
- Tools and hardness checked against vanilla (Bedrock), with no mismatch:
  - obsidian, crying obsidian and the netherite block: 50, diamond pickaxe
  - ancient debris: 30, diamond pickaxe
  - diamond and emerald blocks: 5, iron pickaxe
  - raw gold block: 5, iron pickaxe; raw iron and raw copper blocks: 5, stone pickaxe
  - copper blocks: 3, stone pickaxe
  - ender chest: 22.5, pickaxe
  - heavy core: 10, drops by hand; conduit: 3, drops by hand
  - lodestone: 3.5; resin block: 0; the other legacy blocks match too
- Light: beacon, conduit, fire, lava and flowing lava 15; portal 11; crying obsidian 10; ender chest 7; dragon egg and end portal frame 1. **End gateway is the one exception** (see below).
- Legacy gens: every `next` is a sold gen with the same rarity. Value per second (u = value per break / max(1, 0.11 x hardness)) is x1.000 to x1.022 of the legacy gen's, and ladderPrice is 0.97 of next's price. The big ratios in value per break (ancient debris, chiseled copper, conduit, heavy core) are only the hardness factor; u matches.
- The USG catalog maps all 33 sold gens by name. The agreed stand-ins are in place: air gives a glass bottle, fire a fire charge, water and lava buckets, end portal an ender eye, end gateway an ender pearl, and the nether portal crying obsidian.
- The 8 old `sg:gen_<id>` egg items in this slice have their item icons on disk.

## Problems by kind
**art (12)**
- **end_gateway: HIGH, a live regression.** The top is pixel-identical to end_portal_frame's (`terrain:endframe_top`).
  - Cause: `type.block` is the stand-in `minecraft:end_portal_frame`, and `ART.end_gateway` is keyed by block, so it is never used. Before 11:11 the top was the ender pearl.
  - Fix: set `GEN_ART.end_gateway = "item:ender_pearl|kind:sprite"`.
- **7 shulker boxes (cyan, purple, blue, brown, green, red, black).** The flat `shulker_top_<colour>` square looks the same as the concrete or wool of that colour at 16x16. `near_5.mjs` measures a pixel difference of 4.8-6.8 against them.
  - Fix: draw each box on the slot plate with a new `SHAPES.shulker` and a lid-seam badge. A prototype is in `try_art_5.png`, column 3.
- **dragon_egg.** It reads as a black block (pixel difference 3.6 against black concrete). Fix: an egg silhouette, `shape:egg` (prototype row 4).
- **smooth_quartz.** It is pixel-identical to the quartz_block gen (slice 4), because vanilla uses the same pixels for both. Fix: give the legacy gen a small badge, as infested blocks have, or the lead accepts the pair.
- **lodestone.** The top is a plain grey square. Fix: set `FACE.lodestone = "north"` to show the ringed side.
- **tinted_glass (low).** It looks like black stained glass (pixel difference 3.8). Fix: `ART.tinted_glass = "block:tinted_glass|kind:block"`.

**light (1)**
- end_gateway emits 1, because it takes end_portal_frame's LIGHT entry. The vanilla End Gateway emits 15.
- Fix: add `GEN_LIGHT = { end_gateway: 15 }` and use `GEN_LIGHT[type.id] ?? LIGHT[block]` in `make_genblocks.mjs` blockJson.

**name (6, all legacy; edit the `tools/roster_data.mjs` LEGACY rows, then run `gen_roster --write` and `make_genblocks`)**

| Gen | Current name | New name | Reason |
|---|---|---|---|
| dried_kelp | "Dried Kelp" | "Dried Kelp Block" | "Dried Kelp" is the food item `minecraft:dried_kelp` |
| honeycomb_block | "Honeycomb" | "Honeycomb Block" | `minecraft:honeycomb` is a different item |
| oxidized_cut_copper | "Cut Oxidized Copper" | "Oxidized Cut Copper" | vanilla word order |
| copper_grate | "Copper Grate" | "Oxidized Copper Grate" | the product is the oxidized grate |
| chiseled_copper | "Chiseled Copper" | "Oxidized Chiseled Copper" | 24 characters, exactly the limit |
| resin_bricks | "Chiseled Resin" | "Chiseled Resin Bricks" | vanilla name |

- Not flagged: all 7 waxed-copper legacy gens give WAXED blocks, but no name says "Waxed". This is consistent across the 7, so it is optional; "Waxed Copper Block", "Waxed Exposed Copper" and similar fit within 24 characters for 4 of them.

**economy (2, a decision for the lead)**
- water's value per second jumps x1.487 over end_gateway, while its egg costs only x1.026 more. Its own payback is 801 s, against about 1160 s for every other rung.
- lava, the final evolve, costs x1.492 more than water for x1.027 more value.
- Cause: the count-2 bucket rule. flowing_water and flowing_lava already set the bucket prices at rungs 410 and 411.
- Suggested fix in `gen_roster.mjs` (egg price line ~220): when u jumps more than 10%, price the gen from its own u.
  - Result: water about $6.25M, lava unchanged at $6.43M, evolve water to lava about $1.29M.
  - Trade-off: water would then cost about 29 minutes of end_gateway mining, outside the owner's 10-20 minute band.
  - The alternative is to accept the jump. No other vanilla item can stand in for water.

**drop / tool / hardness / legacy: none.**

## To verify in game
- **wall_banner and standing_banner (slice 4):** `new ItemStack("minecraft:banner")`. In Bedrock the banner colour is its aux value, and aux 0 is (as I recall) the BLACK banner, while both tops draw a white banner. If black banners drop, draw the banner tops from `black_wool`.
- **Gameplay note, not a bug:** products such as bedrock, barrier and end_portal_frame cannot be broken in survival once placed. Command and structure blocks cannot be placed by non-operators.

## Systematic: probably affects other slices, please forward
1. **Art and light are looked up by `type.block`.** Any gen whose block is a stand-in or shared silently takes the other block's picture and light on the next `make_genblocks` run.
   - Roster-wide (`sweep_5.mjs`), only two pairs share a block: end_portal_frame / end_gateway (broken now), and deadbush / dead_shrub (covered by GEN_ART).
   - Suggestion: `make_genblocks` or `verify_genblocks` should fail when two gen tops are pixel-identical. `gather_5.mjs` hashes every top and would have caught this.
2. **Shulker boxes look like concrete.** All 16 colours are affected; the other 9 are in slice 4. Same fix.
3. **Look-alike tops roster-wide** (`node tools/review/near_5.mjs 7 4`; lower numbers are closer):

   | Pair | Pixel difference |
   |---|---|
   | quartz_block / smooth_quartz | 0 (identical) |
   | nether_bricks / nether_brick_double_slab | 0.8 |
   | dark_oak_planks / dark_oak_double_slab | 1.3 |
   | chest / trapped_chest | 1.9 |
   | oak_slab / jungle_slab | 2.1 |
   | fence_gate / jungle_fence_gate | 2.2 |
   | dropper / dispenser | 2.3 |
   | ice / frosted_ice | 2.3 |
   | quartz_block / quartz_bricks | 3.1 |
   | wooden_button / stone_button | 3.3 |

   Each slice's reviewer should judge their own pairs.
4. **The house style drops " Block"** (blockrules genNameFor). That creates a name collision only when the shortened name is another vanilla item's name. The roster-wide sweep found only Honeycomb and Dried Kelp, both in this slice.
5. **The count-2 duplicate rule makes uneven steps** wherever the doubled value lands:
   - water / lava (above)
   - purpur_double_slab and cyan_shulker_box share one egg price, $2.01M
   - fire's u is only x1.004 over wall_banner

   These are cosmetic except water and lava.
6. **`drift_5.mjs` reports 0 of 486** gen blocks that a `make_genblocks` re-run would change. The files on disk match the current rules, so the end_gateway fault is in the rules, not in stale output.

## Files (all in tools/review/, read-only tools; nothing outside this folder was changed)
`gather_5.mjs` builds `data_5.json` (every field plus automatic checks). `sheet_5.mjs` renders `sheet_5_1..4.png`, where each gen shows our top, the vanilla top, the vanilla side and the product icon, all at 6x, plus `sheet_5_small.png`. The other tools are `compare_5.mjs`, `view_tex_5.mjs`, `try_art_5.mjs` (renders the prototype fixes into `try_art_5.png`), `near_5.mjs`, `econ_5.mjs`, `drift_5.mjs` and `sweep_5.mjs`. `build_review_5.mjs` writes `review_5.json`.
