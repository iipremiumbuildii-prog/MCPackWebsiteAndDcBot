// Review slice 3 (slices.json[2]): writes tools/review/review_3.json from the data dump (dump_3.json, made by
// dump_3.mjs), the automatic art checks (sheet_3.mjs / near_3.mjs output, summarised below) and the manual
// verdicts in FINDINGS. Every gen of the slice gets an entry; ok = no problem found.
//   node tools/review/dump_3.mjs 2 && node tools/review/make_review_3.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { GEN_BLOCKS } from "../../BP/scripts/gens/genblocks.js";

const root = new URL("../../", import.meta.url);
const dump = JSON.parse(readFileSync(new URL("tools/review/dump_3.json", root), "utf8"));

// Problems found by hand (kind tag first). fix = exact values + the vanilla fact behind them.
const FINDINGS = {
    piston: {
        problems: [
            "[hardness] hardness / seconds_to_destroy is 0.5, vanilla Bedrock is 1.5: Bedrock 1.20.30 (Preview 1.20.20.21) raised piston hardness and blast resistance from 0.5 to 1.5 (minecraft.wiki Piston history; Java did the same in 1.16). The game here is 1.26.51, so roster_data.mjs's 'Bedrock where it differs from Java, e.g. piston 0.5' is out of date.",
        ],
        fix: {
            "tools/roster_data.mjs H.piston": 1.5,
            "defaults_usg.js hardness": 1.5,
            "BP/blocks/genblocks/piston.json minecraft:destructible_by_mining.seconds_to_destroy": 1.5,
            how: "set H.piston = 1.5 (and fix the comment above STAND_IN_HARDNESS), rerun tools/gen_roster.mjs --write and tools/make_genblocks.mjs. hf = max(1, 0.11 x 1.5) stays 1, so valuePerBreak, price and sell price do not move.",
        },
    },
    sticky_piston: {
        problems: ["[hardness] hardness / seconds_to_destroy is 0.5, vanilla Bedrock is 1.5 (same 1.20.30 change as the piston; the sticky piston shares the piston's values)."],
        fix: {
            "tools/roster_data.mjs H.sticky_piston": 1.5,
            "defaults_usg.js hardness": 1.5,
            "BP/blocks/genblocks/sticky_piston.json minecraft:destructible_by_mining.seconds_to_destroy": 1.5,
            how: "same regeneration as piston; economy unchanged (hf stays 1).",
        },
    },
    daylight_detector: {
        problems: [
            "[name/minor] 'Daylight Sensor' is the old Bedrock name: Bedrock renamed it 'Daylight Detector' in 1.21.30 (Preview 1.21.30.22, to match Java). The installed 1.26.51 vanilla en_US.lang says tile.daylight_detector.name=Daylight Detector, and the USG catalog name is 'Daylight Detector' too. It comes from NAME_OVERRIDE.DaylightSensor in tools/roster_data.mjs.",
        ],
        fix: {
            name: "Daylight Detector",
            "RP/texts/en_US.lang tile.sg:genblock_daylight_detector.name": "Daylight Detector Generator",
            how: "NAME_OVERRIDE.DaylightSensor = 'Daylight Detector' (or drop the entry: the catalog name already is that), regenerate roster + genblocks lang. 17 chars, within the 24-char lore cap.",
        },
    },
    daylight_detector_inverted: {
        problems: [
            "[name/minor] 'Inverted Daylight Sensor' keeps the old word 'Sensor'; vanilla 1.26.51 is 'Daylight Detector Inverted' (26 chars, over the 24-char cap that core/genitem.js's lore line forces: 16 chars of prefix + name + ' Generator' must fit 50). If daylight_detector becomes 'Daylight Detector', this one should follow.",
        ],
        fix: {
            name: "Inv. Daylight Detector",
            "RP/texts/en_US.lang tile.sg:genblock_daylight_detector_inverted.name": "Inv. Daylight Detector Generator",
            how: "NAME_OVERRIDE.InvertedDaylightSensor = 'Inv. Daylight Detector' (22 chars). Owner's call - only needed if the non-inverted one is renamed.",
        },
    },
    unpowered_comparator: {
        problems: [
            "[name/minor] Bedrock 1.26 calls the item 'Comparator' (vanilla en_US.lang item.comparator.name=Comparator; minecraft.wiki: renamed from 'Redstone Comparator' in the 26.x previews). Java and the USG pack say 'Redstone Comparator', so this is an owner's-choice item, not a bug.",
        ],
        fix: {
            name: "Comparator",
            how: "only if the owner wants the current Bedrock wording: NAME_OVERRIDE.RedstoneComparator = 'Comparator' + regenerate. Otherwise keep 'Redstone Comparator' and mark as intended.",
        },
    },
    gold: {
        problems: [
            "[name/minor] legacy name 'Gold' is neither the block ('Gold Ore', vanilla tile.gold_ore.name and the USG catalog name) nor the drop ('Raw Gold'); it also reads like the Gold Block gen (gold_dropper). NAME_OVERRIDE wins over the legacy name, so it can change without touching the id.",
        ],
        fix: { name: "Gold Ore", how: "NAME_OVERRIDE.GoldOre = 'Gold Ore' in tools/roster_data.mjs, regenerate (lang: 'Gold Ore Generator')." },
    },
    lapis: {
        problems: [
            "[name/minor] legacy name 'Lapis' - vanilla block is 'Lapis Lazuli Ore' (tile.lapis_ore.name, USG catalog name), the drop 'Lapis Lazuli'.",
            "[economy/minor] productAmount 6 = floor(6.5): the Auto Miner (gens/levels.js productOf -> accrual) banks 6 per break while a hand break averages 6.5 (4-9) and valuePerBreak/genshop price it at 6.5 - the Auto Miner earns 7.7% less than the gen is priced at.",
        ],
        fix: {
            name: "Lapis Lazuli Ore",
            how: "NAME_OVERRIDE.LapisLazuliOre = 'Lapis Lazuli Ore' (16 chars). Auto Miner: bank the drop rule's mean ((min+max)/2 from gens/drops.js, as eco/genshop.js already does) with a fractional carry instead of floor(productAmount); do not just round productAmount up (7 would overpay).",
        },
    },
    redstone: {
        problems: [
            "[name/minor] legacy name 'Redstone' - vanilla block is 'Redstone Ore' (tile.redstone_ore.name, USG catalog name). With the 'Redstone Dust' gen (redstone_wire) giving the very same item, 'Redstone Generator' vs 'Redstone Dust Generator' is confusing.",
            "[economy/minor] productAmount 4 = floor(4.5): the Auto Miner banks 4 per break while a hand break gives 4-5 (avg 4.5, what valuePerBreak 84.825 = 4.5 x 18.85 prices) - 11% short.",
        ],
        fix: {
            name: "Redstone Ore",
            how: "NAME_OVERRIDE.RedstoneOre = 'Redstone Ore'; Auto Miner fix as for lapis (bank the mean 4.5 with a fractional carry).",
        },
    },
    quartz: {
        problems: [
            "[name/minor] legacy name 'Quartz' - vanilla block is 'Nether Quartz Ore' (tile.quartz_ore.name, USG catalog name), the drop 'Nether Quartz' (item.quartz.name); 'Quartz' also reads like the Quartz Block gen.",
        ],
        fix: { name: "Nether Quartz Ore", how: "NAME_OVERRIDE.NetherQuartzOre = 'Nether Quartz Ore' (17 chars), regenerate." },
    },
    nether_brick_fence: {
        problems: [
            "[art/minor] the fence silhouette fills nearly the whole 14x14 window and nether brick is almost as dark as the shape outline (#1c1919), so at real 16x16 size the top reads as a plain dark square with 4-5 grey dots, not a fence (same template as oak_fence, which reads fine because oak is light). Same weakness for dark_oak_fence (slice 1).",
        ],
        fix: "tools/genblock_lib.mjs shape 'fence': for dark materials (mean luminance < ~0.25) outline the silhouette in a light tone (e.g. #8b8b8b slot grey lightened, or the material's lightest pixel x1.6) instead of OUTLINE, or thin the rails/posts so more slot grey shows; regenerate nether_brick_fence (and dark_oak_fence) with tools/make_genblocks.mjs.",
    },
    nether_brick_double_slab: {
        problems: [
            "[art/minor] the top is the nether_bricks top plus a 1px seam that is dark-on-dark: mean per-pixel difference to nether_bricks is only 2.0/255 (the least-different pair in the slice), so the two gens look identical at 16x16. The oak/dark oak double slabs show their seam fine because the wood is light.",
        ],
        fix: "tools/genblock_lib.mjs 'double_slab': draw the seam as a contrasting pair (dark line + a 1px highlight under it, e.g. the material's lightest colour) or lighten it for dark materials, then regenerate nether_brick_double_slab (check purpur/quartz/other dark double slabs in slices 4-5 the same way).",
    },
};

// Deliberate choices, recorded so nobody re-flags them (not problems).
const NOTES = {
    redstone_wire: "Shares minecraft:redstone with the Redstone (ore) gen - redstone dust is the only item a redstone_wire block has, so no unique product exists; count 1 here vs the ore's 4-5 keeps the ladder in order.",
    trip_wire: "Product string = what vanilla tripwire drops (tripwire has no item). Name 'Tripwire' = tile.tripWire.name.",
    web: "Top matches vanilla cobweb pixel for pixel (checked in ASCII) - it is the vanilla texture's own density that makes it busy. Shears-only matches vanilla (sword/fist gives string, which this gen does not make).",
    glowstone: "Gives the Glowstone block (the catalog item), not 2-4 dust - by the one-product rule. Light 15 correct.",
    magma: "Light 3 correct (vanilla magma block).",
    redstone_torch: "Light 7 correct (vanilla redstone torch).",
    nether_wart: "Gives 1 nether wart per break like the other crop gens (vanilla ripe wart gives 2-4); counts are only held to vanilla for ores.",
    light_blue_concrete_powder: "'Lt Blue Concrete Powder' is forced: vanilla 'Light Blue Concrete Powder' is 26 chars, over the 24-char lore cap.",
    light_gray_concrete_powder: "'Lt Gray Concrete Powder' is forced: vanilla 'Light Gray Concrete Powder' is 26 chars.",
    light_weighted_pressure_plate: "'Light Pressure Plate' is forced: vanilla 'Light Weighted Pressure Plate' is 29 chars.",
    coal_dropper: "'Coal Block' vs vanilla 'Block of Coal': deliberate gen_roster rule ('Block of X' -> 'X Block') and the legacy name; 'Block of Coal' (13 chars) would fit if the owner wants the vanilla wording.",
    nether_brick_slab: "Catalog command placed a quartz slab in the original pack (Java data value); mapped by name to the nether brick slab - correct.",
    cyan_concrete_powder: "Original pack used data 8 (light gray); mapped by name to cyan - correct.",
    daylight_detector_inverted: "Gives 2 daylight detectors: the inverted block has no item of its own (vanilla drops a normal daylight detector), and a gen that can only make another gen's item gives x2 by the roster rule. Top uses the inverted (blue) texture, distinct from daylight_detector.",
    unpowered_repeater: "'Redstone Repeater' = item.repeater.name.",
    dropper: "Top = dropper front face; differs from the dispenser top only by the mouth, exactly as in vanilla.",
    dispenser: "Top = dispenser front face (see dropper).",
    gold: "Top shows the ore block (like every ore gen), product raw gold 1 + ore Fortune, iron pickaxe, hardness 3 - all vanilla.",
};
const PANE_NOTE = (vanilla) =>
    `Name uses the roster's ' Stained Glass Pane' -> ' Glass Pane' rule; vanilla is '${vanilla}'${vanilla.length <= 24 ? ` (${vanilla.length} chars - would fit the 24-char cap)` : ` (${vanilla.length} chars, over the cap)`}.`;

const out = [];
for (const r of dump) {
    const f = FINDINGS[r.id];
    const problems = [...(f?.problems ?? [])];
    // automatic consistency checks (all passed at review time; kept so a rerun catches drift)
    if (!r.top) problems.push("[art] top texture missing");
    if (GEN_BLOCKS[r.id] !== `sg:genblock_${r.id}`) problems.push(`[wiring] GEN_BLOCKS[${r.id}] = ${GEN_BLOCKS[r.id]}`);
    if (r.lang !== `${r.name} Generator`) problems.push(`[name] lang '${r.lang}' != '${r.name} Generator'`);
    if (r.blk?.secs !== r.hardness) problems.push(`[hardness] block seconds_to_destroy ${r.blk?.secs} != defaults hardness ${r.hardness}`);
    if (!r.drop || r.drop.item !== r.product) problems.push(`[drop] drops.js item ${r.drop?.item} != product ${r.product}`);
    const entry = { id: r.id, ok: problems.length === 0, problems };
    if (f?.fix) entry.fix = f.fix;
    let note = NOTES[r.id];
    if (/_stained_glass_pane$/.test(r.id)) note = PANE_NOTE(r.cat?.name ?? "");
    if (note) entry.note = note;
    entry.checked = {
        name: r.name,
        product: `${r.drop.item} ${r.drop.min}-${r.drop.max}${r.drop.fortune ? " fortune:" + r.drop.fortune : ""}`,
        tool: r.required !== "-" ? `${r.required} (needed)` : r.toolFor !== "-" ? `${r.toolFor} (fastest, drops by hand)` : "any",
        hardness: r.hardness,
        light: r.blk?.light ?? 0,
        rarity: `${r.rarity} #${r.rung}`,
        price: r.price,
    };
    out.push(entry);
}
writeFileSync(new URL("tools/review/review_3.json", root), JSON.stringify(out, null, 1) + "\n");
const bad = out.filter((e) => !e.ok);
console.log(`${out.length} gens, ${out.length - bad.length} ok, ${bad.length} with problems: ${bad.map((e) => e.id).join(", ")}`);
