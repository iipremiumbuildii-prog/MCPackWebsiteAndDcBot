// tools/review/build_review_5.mjs - writes tools/review/review_5.json: one verdict per gen of review slice 5 (index 4),
// from the findings below (made with gather_5 / sheet_5 / compare_5 / try_art_5 / near_5 / econ_5 / drift_5).
//   node tools/review/build_review_5.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ids = JSON.parse(readFileSync(ROOT + "tools/review/slices.json", "utf8"))[4];

const SHULKER_FIX =
    "tools/genblock_rules.mjs: draw every *_shulker_box as an object on the slot plate instead of the flat shulker_top_<colour> square - " +
    "a new SHAPES.shulker = (x, y) => x >= 2 && x <= 13 && y >= 3 && y <= 13 (genblock_lib.mjs) cut from the block's own top texture, plus a lid seam " +
    "(row y = 9, x 2..13, shaded x0.45, e.g. a new BADGES.lid), i.e. ART[`${colour}_shulker_box`] = `block:${colour}_shulker_box|shape:shulker|badge:lid` for all 16 colours " +
    "(9 of them are in slice 4). Prototype: tools/review/try_art_5.mjs -> try_art_5.png column 3 (reads as a box, no longer as concrete).";
const shulker = (colour, look) => ({
    ok: false,
    problems: [`art: the top is the flat shulker_top_${colour} square filling the window - at 16x16 it is the same flat colour square as ${look} (tools/review/near_5.mjs), so this gen cannot be told from that one`],
    fix: SHULKER_FIX,
});

/** id -> verdict (ids not listed are ok). notes = checked and accepted, for the lead to know. */
const V = {
    purpur_double_slab: { notes: ["drop: 2 x minecraft:purpur_slab = vanilla (a double slab breaks into 2 slabs); shares its item with the purpur_slab gen by the documented count-2 rule", "economy: its egg costs $2,010,000 like cyan_shulker_box right above it (u only x1.002 over light_gray_shulker_box because 2 x the slab price lands there) - harmless"] },
    cyan_shulker_box: shulker("cyan", "cyan_concrete (pixel diff 5.5, blur 3.2) and cyan_wool (6.1 / 4.3)"),
    purple_shulker_box: shulker("purple", "purple_concrete (pixel diff 6.8, blur 3.9)"),
    blue_shulker_box: shulker("blue", "blue_concrete (pixel diff 5.8, blur 2.5)"),
    brown_shulker_box: shulker("brown", "brown_wool (pixel diff 6.0, blur 3.4) and brown_concrete (7.0 / 6.6)"),
    green_shulker_box: shulker("green", "green_wool (pixel diff 5.9, blur 3.4) and green_concrete (6.4 / 6.2)"),
    red_shulker_box: shulker("red", "red_concrete (pixel diff 4.8, blur 2.2)"),
    black_shulker_box: shulker("black", "black_concrete_powder (pixel diff 5.1, blur 2.3), black_wool (6.7 / 4.4) and coal_dropper"),
    diamond_dropper: { notes: ["name 'Diamond Block' follows the house style ('X Block' for vanilla 'Block of X', like Coal/Iron/Gold Block); catalog name 'Block of Diamond'"] },
    emerald_dropper: { notes: ["name 'Emerald Block': house style (vanilla 'Block of Emerald')"] },
    air: { notes: ["agreed stand-in: glass bottle, top = empty bottle icon, hardness 0, no tool, no light"] },
    wall_banner: {
        notes: [
            "drop: 2 x minecraft:banner, shared with standing_banner by the count-2 rule (no other vanilla item exists)",
            "VERIFY IN GAME: gens/genloot.js makes new ItemStack('minecraft:banner') - in Bedrock the banner's colour is its aux value and aux 0 is (I believe) the BLACK banner, while the top draws a white banner (block:white_wool). If a black banner drops, draw both banner gens' tops from black_wool (ART.standing_banner / ART.wall_banner = 'block:black_wool|shape:...'). Same for standing_banner in slice 4.",
        ],
    },
    fire: { notes: ["agreed stand-in: fire charge; light 15 = vanilla fire; hardness 0"] },
    structure_void: { notes: ["gives the creative-only structure_void item (catalog item); hardness 0 stand-in"] },
    mob_spawner: { notes: ["hardness 5 + pickaxe required = vanilla; gives the (creative-only) spawner item as the catalog says"] },
    dragon_egg: {
        ok: false,
        problems: ["art: the flat, nearly black dragon_egg texture fills the window - at 16x16 it reads as a black block: near_5 pixel diff 3.6 / blur 2.1 against black_concrete, 3.8 blur against coal_dropper, 4.1 against obsidian"],
        fix: "tools/genblock_rules.mjs ART.dragon_egg = 'block:dragon_egg|shape:egg' with a new SHAPES.egg (an egg silhouette on the slot plate, e.g. the mask in tools/review/try_art_5.mjs: y 2..13, half-width 4.6..5.4). Prototype: try_art_5.png row 4 column 2.",
    },
    beacon: { notes: ["top = beacon_core glow; light 15; hardness 3, any tool = vanilla"] },
    ender_chest: { notes: ["hardness 22.5, pickaxe required, light 7 = vanilla; the gen gives the chest itself (vanilla gives 8 obsidian without Silk Touch - the gen rule 'own product' wins)"] },
    flowing_water: { notes: ["agreed stand-in: water bucket, 50 / diamond pickaxe; shares the bucket with the water gen (water gives 2) by the count-2 rule; top differs from water's (flowing vs still texture, pixel diff 9)"] },
    flowing_lava: { notes: ["agreed stand-in: lava bucket, 50 / diamond pickaxe, light 15; shares the bucket with lava (lava gives 2)"] },
    end_portal_frame: { notes: ["top was pixel-identical to end_gateway's after the 11:11 regeneration - the fault is end_gateway's, see there"] },
    portal: { notes: ["agreed stand-in: crying obsidian (shared with the legacy crying_obsidian gen - accepted); light 11 = vanilla"] },
    end_portal: { notes: ["agreed stand-in: ender eye; light 15; top = end_portal starfield"] },
    end_gateway: {
        ok: false,
        problems: [
            "art: the top is now PIXEL-IDENTICAL to end_portal_frame's (both terrain:endframe_top). make_genblocks.mjs was re-run at 11:11 with type.block = minecraft:end_portal_frame (tools/gen_roster.mjs gives the gateway its frame block because minecraft:end_gateway is not in vanilla-data 1.26.51), and ART.end_gateway ('item:ender_pearl|kind:sprite') is keyed by BLOCK, so it no longer applies. Before 11:11 the top was the ender pearl.",
            "light: light_emission is now 1 (end_portal_frame's LIGHT entry); a vanilla End Gateway emits 15 - LIGHT.end_gateway = 15 exists but is keyed by block too",
        ],
        fix: {
            "tools/genblock_rules.mjs GEN_ART.end_gateway": "item:ender_pearl|kind:sprite",
            "tools/genblock_rules.mjs": "add export const GEN_LIGHT = { end_gateway: 15 } (light by gen id)",
            "tools/make_genblocks.mjs blockJson": "const light = GEN_LIGHT[type.id] ?? LIGHT[block]; if (light) components['minecraft:light_emission'] = light;",
            then: "re-run make_genblocks.mjs + verify_genblocks.mjs; tool tags stay diamond pickaxe (end_portal_frame and end_gateway are both tier-4 stand-ins)",
        },
    },
    water: {
        ok: false,
        problems: [
            "economy: value per second jumps x1.487 over end_gateway (u 5382 vs 3618) while the egg costs only x1.026 ($4.31M vs $4.20M): own payback 801 s against ~1160 s for every rung around it. Cause: water gives 2 buckets (flowing_water already prices the bucket at $14,800 at rung 410). The model's 'u rises by G = 2.5% a rung' breaks here.",
        ],
        fix: "tools/gen_roster.mjs step 3 (egg prices, line ~220): when a gen's u jumps more than ~10% over the rung below, price it from its own value: eggPrice = niceEgg((g.u / ladder[r-1].u > 1.1 ? g.u / G : ladder[r-1].u) * B(r)) -> water ~$6.25M (evolve end_gateway->water ~$2.26M), lava unchanged $6.43M (evolve water->lava max(1.1 x 0.18M, 20% x 6.43M) = ~$1.29M). Trade-off: water then costs ~29 min of end_gateway mining (outside the owner's 10-20 min band). The alternative is to accept it: water stays the ladder's best deal. Lead/owner decision - no other vanilla item can stand in for water.",
        notes: ["agreed stand-in: 2 water buckets, 50 / diamond pickaxe, no light"],
    },
    lava: {
        ok: false,
        problems: ["economy: the last evolve of the ladder is its worst deal - the Lava egg costs x1.492 the Water egg ($6.43M vs $4.31M) for x1.027 more value per second (2 x $15,200 vs 2 x $14,800). Same cause as water: the count-2 bucket rule."],
        fix: "fixed together with water (see water): pricing water from its own value makes water $6.25M -> lava $6.43M a normal x1.03 step. Nothing to change on lava itself.",
        notes: ["agreed stand-in: 2 lava buckets, light 15, 50 / diamond pickaxe"],
    },
    // --- legacy ---
    dried_kelp: {
        ok: false,
        problems: ["name: 'Dried Kelp Generator' gives minecraft:dried_kelp_block ('Dried Kelp Block'); 'Dried Kelp' is a different vanilla item (minecraft:dried_kelp, the food)"],
        fix: { name: "Dried Kelp Block", where: "tools/roster_data.mjs LEGACY row dried_kelp, then gen_roster.mjs --write + make_genblocks.mjs (lang)" },
    },
    copper: { notes: ["drop: raw copper 2-5 with the ore Fortune rule, copper ore 3 / stone pickaxe = vanilla"] },
    nether_gold: { notes: ["drop: gold nugget 2-6 with the ore Fortune rule, nether gold ore 3 / any pickaxe = vanilla"] },
    moss_block: { notes: ["name 'Moss' = house style (the ' Block' is dropped); no other vanilla item is called Moss"] },
    dripstone: { notes: ["name 'Dripstone' = house style for Dripstone Block (optional: 'Dripstone Block', since Pointed Dripstone exists)"] },
    amethyst: { notes: ["name 'Amethyst' = house style for Block of Amethyst (optional: 'Amethyst Block' - players call the shard 'amethyst')"] },
    blackstone_bricks: { notes: ["name 'Blackstone Bricks' = shortened 'Polished Blackstone Bricks' (26 chars > the 24 a gen name may have)"] },
    honeycomb_block: {
        ok: false,
        problems: ["name: 'Honeycomb Generator' gives minecraft:honeycomb_block ('Honeycomb Block'); 'Honeycomb' is a different vanilla item (minecraft:honeycomb)"],
        fix: { name: "Honeycomb Block", where: "tools/roster_data.mjs LEGACY row honeycomb_block, then gen_roster.mjs --write + make_genblocks.mjs" },
    },
    waxed_copper: { notes: ["gives WAXED copper (vanilla 'Waxed Block of Copper'); the name omits 'Waxed' like the other 6 waxed legacy copper gens - optional: 'Waxed Copper Block' (18 chars)"] },
    lodestone: {
        ok: false,
        problems: ["art: the top is lodestone_top, a plain grey square with a darker centre that reads like any grey stone; the lodestone is known by its side (lodestone_side, the ringed emblem)"],
        fix: { "tools/genblock_rules.mjs FACE.lodestone": "north" },
    },
    exposed_copper: { notes: ["gives Waxed Exposed Copper; optional name 'Waxed Exposed Copper' (20)"] },
    smooth_quartz: {
        ok: false,
        problems: ["art: the top is PIXEL-IDENTICAL to the quartz_block gen's (slice 4): vanilla draws smooth quartz with quartz_block_bottom, which has the same pixels as quartz_block_top, so a Smooth Quartz gen and a Quartz Block gen cannot be told apart (also within ~3 of quartz_bricks / quartz_pillar)"],
        fix: "give the legacy gen a mark, as infested blocks get the silverfish badge: tools/genblock_rules.mjs GEN_ART.smooth_quartz = 'terrain:smooth_quartz|kind:block|badge:polish' with a new genblock_lib.mjs BADGES.polish (e.g. a 1px white polished-glint L at x 3..6 / y 3 and x 3 / y 3..6) - or the lead accepts the pair as vanilla-identical and relies on the name",
    },
    crying_obsidian: { notes: ["shares crying obsidian with the Nether Portal gen - accepted; light 10, 50 / diamond = vanilla; next = portal (same item, same value)"] },
    weathered_copper: { notes: ["gives Waxed Weathered Copper; optional name 'Waxed Weathered Copper' (22)"] },
    netherite: { notes: ["name 'Ancient Debris' matches the product; hardness 30 / diamond = vanilla; next infested_stone: same value per second (u 1242 vs 1250 - value per break differs only by the hardness factor, by design)"] },
    oxidized_copper: { notes: ["gives Waxed Oxidized Copper; optional name 'Waxed Oxidized Copper' (21)"] },
    oxidized_cut_copper: {
        ok: false,
        problems: ["name: 'Cut Oxidized Copper' is not the vanilla word order - vanilla is 'Oxidized Cut Copper' (tile.oxidized_cut_copper; the product is Waxed Oxidized Cut Copper, 25 chars, one over the 24-char limit)"],
        fix: { name: "Oxidized Cut Copper", where: "tools/roster_data.mjs LEGACY row oxidized_cut_copper, then gen_roster.mjs --write + make_genblocks.mjs" },
    },
    copper_grate: {
        ok: false,
        problems: ["name: 'Copper Grate' hides the oxidation stage - the gen gives minecraft:waxed_oxidized_copper_grate (the green, fully oxidized grate, and its top shows it), not a plain copper grate"],
        fix: { name: "Oxidized Copper Grate", where: "tools/roster_data.mjs LEGACY row copper_grate (21 chars; 'Waxed Oxidized Copper Grate' is 27, over the limit)" },
    },
    tinted_glass: {
        ok: false,
        problems: ["art: drawn as 'glass' on the grey slot it reads as black stained glass - near_5 pixel diff 3.8 / blur 3.8 against the black_stained_glass gen (the vanilla texture's own warm grey-purple frame is lost)"],
        fix: "tools/genblock_rules.mjs ART.tinted_glass = 'block:tinted_glass|kind:block' (the texture opaque in the machine window, not alpha-boosted on the slot plate) - prototype try_art_5.png row 6 column 2 (low priority)",
    },
    resin: { notes: ["name 'Resin' = house style for 'Block of Resin' (the resin item is 'Resin Clump'); optional 'Resin Block'. Hardness 0 = vanilla (breaks instantly)"] },
    resin_bricks: {
        ok: false,
        problems: ["name: 'Chiseled Resin' - the gen gives minecraft:chiseled_resin_bricks, vanilla name 'Chiseled Resin Bricks' (21 chars, fits)"],
        fix: { name: "Chiseled Resin Bricks", where: "tools/roster_data.mjs LEGACY row resin_bricks, then gen_roster.mjs --write + make_genblocks.mjs" },
    },
    chiseled_copper: {
        ok: false,
        problems: ["name: 'Chiseled Copper' hides the oxidation stage - the gen gives minecraft:waxed_oxidized_chiseled_copper (fully oxidized, green, as its top shows)"],
        fix: { name: "Oxidized Chiseled Copper", where: "tools/roster_data.mjs LEGACY row chiseled_copper (24 chars = the limit)" },
    },
    conduit: { notes: ["top = the conduit's open eye (conduit_open crop); light 15, hardness 3, pickaxe but drops by hand = vanilla"] },
    heavy_core: { notes: ["hardness 10, pickaxe, drops by hand = vanilla; top = a crop of the heavy core's side"] },
    netherite_block: { notes: ["hardness 50 / diamond = vanilla; next water: same value per second (u 5364 vs 5382)"] },
};

const out = ids.map((id) => {
    const v = V[id] ?? {};
    const ok = v.ok ?? true;
    const r = { id, ok, problems: v.problems ?? [], fix: ok ? null : v.fix };
    if (v.notes) r.notes = v.notes;
    return r;
});
const unknown = Object.keys(V).filter((k) => !ids.includes(k));
if (unknown.length) throw new Error(`not in slice 5: ${unknown.join(", ")}`);
writeFileSync(ROOT + "tools/review/review_5.json", JSON.stringify(out, null, 1) + "\n");
console.log(`${out.length} gens: ${out.filter((r) => r.ok).length} ok, ${out.filter((r) => !r.ok).length} with problems`);
