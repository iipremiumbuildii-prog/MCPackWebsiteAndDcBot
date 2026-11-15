// Writes tools/review/review_4.json: one entry per gen of slice 4 (slices.json[3]), ok ones included.
// Findings come from dump_4.mjs / check_4.mjs / sound_4.mjs / sheet_4.png / pairs_4*.png / diff_4.mjs.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[3];

// Shared fix texts
const NAME_FIX = (vanilla, note) =>
    `lang tile.sg:genblock_<id>.name = "${vanilla} Generator" (the block hover name has no 24-char limit); name field = "${vanilla}"${note ? " - " + note : ""}`;
const CAP = "over the 24-char gen-name cap, so keep a short `name` for buttons/lore but put the full vanilla name in the lang";
const FITS = "fits the 24-char cap: fix gen_roster.mjs makeUsg name rule (only rewrite 'Block of X' / 'Stained Glass Pane' when the vanilla name is longer than 24)";
const SHULKER_ART =
    "art/minor: the top is the flat shulker_top_<colour> particle texture and reads as a plain concrete/wool square of the same colour (light_gray_shulker_box vs light_gray_concrete are both in this slice; gray_shulker_box vs gray_concrete mean colour distance only 8/255)";
const SHULKER_FIX =
    "add a 'lid' badge in tools/genblock_lib.mjs BADGES (OUTLINE line across x=2..13 at y=9 = the lid seam, rows y=10..13 shaded x0.8 = the darker base) and use it for every *_shulker_box (genblock_rules shapeOf/ART: 'face:up|kind:block|badge:lid'), so all 16 shulker gens read as boxes";
const ECON_ORES =
    "economy/minor: Diamond (r357, $765/break) and Emerald (r358, $784) sit BELOW Flower Pot ($1080), Cake ($1140), TNT ($979), Skeleton Skull, Banner, Trapped Chest, Frosted Ice, all 6 infested blocks and the shulker boxes - a flower pot or a cake sells for more than a diamond";
const ECON_FIX =
    "tools/roster_data.mjs USG_ORDER: move \"GoldBlock\", \"DiamondOre\", \"EmeraldOre\" from the glazed-terracotta group to just before \"DiamondBlock\" (after ...each(\"ShulkerBlock\")), then node tools/gen_roster.mjs --write + sync_prices (lead's call - the ladder order is otherwise intended)";

const F = {
    light_gray_stained_glass: {
        problems: [
            "art/lookalike: light-gray tint ~= the grey slot plate (8b8b8b), so this top looks like the clear Glass gen's top (mean colour distance 10.8/255) - reads as an empty slot",
        ],
        fix: {
            "genblock_rules.mjs GEN_ART.light_gray_stained_glass": "block:light_gray_stained_glass|kind:block",
            why: "kind:block composites the glass over the dark machine panel (windowTop), so the tint shows as grey glass instead of vanishing into the grey slot - preview tools/review/proposal_4.png row 1 (distinct from Glass, but loses the slot look)",
            alt: "or in genblock_lib.mjs glassTop: when the glass's mean colour is within 0.12 luminance of SLOT (8b8b8b), darken the slot under it x0.75 before compositing (the trick spriteTop already uses for grey icons) - fixes it for any grey glass",
        },
    },
    light_gray_stained_glass_pane: {
        problems: [
            "art/lookalike: same look-alike as the block: top ~= Glass Pane gen's top (mean colour distance 8.1/255)",
            'name/minor: "Light Gray Glass Pane" - vanilla is "Light Gray Stained Glass Pane" (29 chars)',
        ],
        fix: {
            "genblock_rules.mjs GEN_ART.light_gray_stained_glass_pane": "block:light_gray_stained_glass|kind:block|badge:cross",
            name: NAME_FIX("Light Gray Stained Glass Pane", CAP),
        },
    },
    cyan_stained_glass_pane: { problems: ['name/minor: "Cyan Glass Pane" - vanilla "Cyan Stained Glass Pane" (23 chars, fits)'], fix: { name: "Cyan Stained Glass Pane", why: FITS } },
    purple_stained_glass_pane: { problems: ['name/minor: "Purple Glass Pane" - vanilla "Purple Stained Glass Pane" (25 chars)'], fix: { name: NAME_FIX("Purple Stained Glass Pane", CAP) } },
    blue_stained_glass_pane: { problems: ['name/minor: "Blue Glass Pane" - vanilla "Blue Stained Glass Pane" (23 chars, fits)'], fix: { name: "Blue Stained Glass Pane", why: FITS } },
    brown_stained_glass_pane: { problems: ['name/minor: "Brown Glass Pane" - vanilla "Brown Stained Glass Pane" (24 chars, fits)'], fix: { name: "Brown Stained Glass Pane", why: FITS } },
    green_stained_glass_pane: { problems: ['name/minor: "Green Glass Pane" - vanilla "Green Stained Glass Pane" (24 chars, fits)'], fix: { name: "Green Stained Glass Pane", why: FITS } },
    red_stained_glass_pane: { problems: ['name/minor: "Red Glass Pane" - vanilla "Red Stained Glass Pane" (22 chars, fits)'], fix: { name: "Red Stained Glass Pane", why: FITS } },
    black_stained_glass_pane: { problems: ['name/minor: "Black Glass Pane" - vanilla "Black Stained Glass Pane" (24 chars, fits)'], fix: { name: "Black Stained Glass Pane", why: FITS } },
    quartz_block: { problems: ['name/minor: "Quartz Block" - vanilla "Block of Quartz" (tile.quartz_block.name)'], fix: { name: "Block of Quartz", why: FITS + " (NAME_OVERRIDE.HopperQuartzBlock too)" } },
    chiseled_quartz: { problems: ['name/minor: "Chiseled Quartz" (legacy name) - vanilla "Chiseled Quartz Block" (21 chars)'], fix: { name: "Chiseled Quartz Block", why: "LEGACY name in tools/roster_data.mjs; the id stays chiseled_quartz" } },
    iron_dropper: { problems: ['name/minor: "Iron Block" - vanilla "Block of Iron"'], fix: { name: "Block of Iron", why: "LEGACY name (id iron_dropper stays)" } },
    heavy_weighted_pressure_plate: {
        problems: ['name/minor: "Heavy Pressure Plate" - vanilla "Heavy Weighted Pressure Plate" (29 chars)'],
        fix: { name: NAME_FIX("Heavy Weighted Pressure Plate", CAP) },
    },
    magenta_glazed_terracotta: { problems: ['name/minor: "Magenta Glazed Terra" (truncated) - vanilla "Magenta Glazed Terracotta" (25 chars)'], fix: { name: NAME_FIX("Magenta Glazed Terracotta", CAP) } },
    light_blue_glazed_terracotta: { problems: ['name/minor: "Light Blue Glazed Terra" (truncated) - vanilla "Light Blue Glazed Terracotta" (28 chars)'], fix: { name: NAME_FIX("Light Blue Glazed Terracotta", CAP) } },
    silver_glazed_terracotta: { problems: ['name/minor: "Light Gray Glazed Terra" (truncated) - vanilla "Light Gray Glazed Terracotta" (28 chars)'], fix: { name: NAME_FIX("Light Gray Glazed Terracotta", CAP) } },
    gold_dropper: {
        problems: ['name/minor: "Gold Block" - vanilla "Block of Gold"', "economy/minor: Block of Gold ($710/break) ranks below Flower Pot / Cake / TNT (see diamond)"],
        fix: { name: "Block of Gold", why: "LEGACY name (id gold_dropper stays)", economy: ECON_FIX },
    },
    lapis_block: { problems: ['name/minor: "Lapis Block" - vanilla "Block of Lapis Lazuli" (21 chars, fits)'], fix: { name: "Block of Lapis Lazuli", why: FITS } },
    redstone_block: { problems: ['name/minor: "Redstone Block" - vanilla "Block of Redstone" (17 chars, fits)'], fix: { name: "Block of Redstone", why: FITS } },
    diamond: { problems: [ECON_ORES], fix: { economy: ECON_FIX } },
    emerald: { problems: [ECON_ORES], fix: { economy: ECON_FIX } },
    end_bricks: {
        problems: ["hardness: 3 is the JAVA value; Bedrock End Stone Bricks have destroy time 0.8 (much softer than End Stone's 3 in BE)"],
        fix: { hardness: 0.8, seconds_to_destroy: 0.8, where: "tools/roster_data.mjs H.end_bricks: 3 -> 0.8, regenerate (hf stays 1, so no price change)" },
    },
    purpur: { problems: ['name/minor: "Purpur" (legacy name) - vanilla "Purpur Block" (tile.purpur_block.default.name)'], fix: { name: "Purpur Block", why: "LEGACY name (id purpur stays)" } },
    standing_banner: {
        problems: [
            "art: the top is a WHITE banner, but the gen gives new ItemStack('minecraft:banner') = data 0 = a BLACK Banner in Bedrock (banner data 0 = black, 15 = white; the catalog note says the same) - the picture shows a different item than the one received",
            'name/minor: "Banner" - what the player receives is named "Black Banner"',
        ],
        fix: {
            "genblock_rules.mjs ART.standing_banner": "block:black_wool|shape:banner",
            "genblock_rules.mjs ART.wall_banner": "block:black_wool|shape:wall_banner (slice 5, same item)",
            name: "Black Banner",
            alt: "or give a WHITE banner (data 15) - the Script API ItemStack cannot set data, so that would need a /give command path; the art change is the simple fix",
        },
    },
    trapped_chest: {
        problems: ["art/lookalike: top differs from the Chest gen's top in only 14 of 256 px (the latch tint), mean colour distance 3.5/255 - the two gens cannot be told apart"],
        fix: { "genblock_rules.mjs ART.trapped_chest": "terrain:trapped_chest_inventory_front|kind:block|badge:trap", badge: "add BADGES.trap in genblock_lib.mjs like the silverfish one: a small OUTLINE box in the bottom-right corner with a redstone-red (#b3261e/#ff3030) tripwire-hook or dust mark" },
    },
    frosted_ice: {
        problems: ["art/lookalike: top (frosted_ice_0, the first stage) is almost identical to the Ice gen's top (mean colour distance 4.7/255)"],
        fix: { "genblock_rules.mjs ART.frosted_ice": "terrain:frosted_ice#3|kind:glass", why: "frosted_ice_3 is the most-cracked of the 4 vanilla frosted stages and clearly different from plain ice" },
    },
    infested_cobblestone: {
        problems: ["hardness: 1 is the JAVA value; in Bedrock all six infested blocks were the one legacy block monster_egg with a single destroy time of 0.75"],
        fix: { hardness: 0.75, seconds_to_destroy: 0.75, where: "tools/roster_data.mjs H.infested_cobblestone: 1 -> 0.75, regenerate" },
    },
    infested_mossy_stone_bricks: { problems: ['name/minor: "Infested Mossy Bricks" - vanilla "Infested Mossy Stone Brick" (26 chars; Bedrock lang is singular "Brick")'], fix: { name: NAME_FIX("Infested Mossy Stone Brick", CAP) } },
    infested_cracked_stone_bricks: { problems: ['name/minor: "Infested Cracked Bricks" - vanilla "Infested Cracked Stone Brick" (28 chars)'], fix: { name: NAME_FIX("Infested Cracked Stone Brick", CAP) } },
    infested_chiseled_stone_bricks: { problems: ['name/minor: "Infested Chiseled Bricks" - vanilla "Infested Chiseled Stone Brick" (29 chars)'], fix: { name: NAME_FIX("Infested Chiseled Stone Brick", CAP) } },
};
for (const c of ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray"]) {
    F[`${c}_shulker_box`] = { problems: [SHULKER_ART], fix: { art: SHULKER_FIX } };
}
// Sounds: not on the checklist, but wrong vs vanilla (the "metal" fallback in make_genblocks.mjs).
const SOUNDS = { sea_lantern: "glass", quartz_stairs: "stone", purpur_stairs: "stone", enchanting_table: "stone", flower_pot: "stone" };
for (const [id, s] of Object.entries(SOUNDS)) {
    F[id] ??= { problems: [], fix: {} };
    F[id].problems.push(`sound/minor: RP/blocks.json sound "metal" (make_genblocks fallback) - vanilla ${id} sounds "${s}"`);
    F[id].fix.sound = `genblock_rules.mjs SOUND.${id} = "${s}"`;
}
// Notes that are not problems.
const NOTES = {
    enchanting_table: "light 7 = Java value; Bedrock may be 12 - verify in game before changing (not flagged)",
    black_concrete: "top is very dark (mean lum 16) but that is vanilla black concrete - ok",
    quartz_double_slab: "gives 2 Quartz Slabs (shared item with quartz_slab x1) - intended rule",
    quartz_slab: "shares minecraft:quartz_slab with quartz_double_slab (x2) - intended rule",
    purpur_slab: "shares minecraft:purpur_slab with purpur_double_slab (x2) - intended rule",
    diamond: "top shows diamond ore while the product is the gem - fine (ore gen)",
    emerald: "top shows emerald ore while the product is the gem - fine (ore gen)",
    infested_stone: "top = stone + silverfish badge, distinct from the Stone gen - ok",
};

const out = ids.map((id) => {
    const f = F[id];
    const e = { id, ok: !f || f.problems.length === 0, problems: f?.problems ?? [], fix: f?.fix ?? null };
    const sev = (p) => (/\/minor:/.test(p) ? 1 : /\/lookalike:/.test(p) ? 2 : 3);
    e.severity = ["none", "minor", "medium", "major"][Math.max(0, ...e.problems.map(sev))];
    if (NOTES[id]) e.note = NOTES[id];
    return e;
});
const extra = Object.keys(F).filter((id) => !ids.includes(id));
if (extra.length) throw new Error(`findings for ids not in slice: ${extra.join(", ")}`);
writeFileSync(new URL("tools/review/review_4.json", root), JSON.stringify(out, null, 1) + "\n");
const count = (s) => out.filter((e) => e.severity === s).length;
console.log(`${out.length} gens: ${count("none")} ok, ${count("major")} major, ${count("medium")} medium, ${count("minor")} minor-only`);
for (const s of ["major", "medium"]) console.log(`${s}: ${out.filter((e) => e.severity === s).map((e) => e.id).join(", ")}`);
