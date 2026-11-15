// tools/review/fixart_light.mjs - light audit (read-only): every gen block's light_emission against the
// minecraft.wiki "Light" table (fetched 2026-09-25; enchanting table 7 in Bedrock since 1.17.30, was 12).
//   node tools/review/fixart_light.mjs [--blocks <dir of gen block JSON>]
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const at = process.argv.indexOf("--blocks");
const DIR = at > 0 ? process.argv[at + 1] : ROOT + "BP/blocks/genblocks";
// the vanilla block's own light, in the state a placed block has (by the Bedrock block id)
const WIKI = {
    beacon: 15, conduit: 15, end_gateway: 15, end_portal: 15, fire: 15, ochre_froglight: 15, verdant_froglight: 15,
    pearlescent_froglight: 15, glowstone: 15, lit_pumpkin: 15, lantern: 15, lava: 15, flowing_lava: 15, campfire: 15,
    lit_redstone_lamp: 15, sea_lantern: 15, shroomlight: 15, copper_lantern: 15, light_block: 15, light_block_15: 15,
    cave_vines_with_berries: 14, copper_torch: 14, end_rod: 14, torch: 14, underwater_torch: 14,
    lit_furnace: 13, lit_blast_furnace: 13, lit_smoker: 13, portal: 11,
    crying_obsidian: 10, soul_campfire: 10, soul_fire: 10, soul_lantern: 10, soul_torch: 10,
    lit_redstone_ore: 9, lit_deepslate_redstone_ore: 9,
    enchanting_table: 7, ender_chest: 7, glow_lichen: 7, redstone_torch: 7,
    sculk_catalyst: 6, vault: 6, amethyst_cluster: 5, large_amethyst_bud: 4, trial_spawner: 4, magma: 3,
    medium_amethyst_bud: 2, firefly_bush: 2, brewing_stand: 1, brown_mushroom: 1, calibrated_sculk_sensor: 1,
    dragon_egg: 1, end_portal_frame: 1, sculk_sensor: 1, small_amethyst_bud: 1,
};
// gens whose block is a stand-in: the light of what they stand for, by gen id
const BY_GEN = { end_gateway: 15 };
const bare = (id) => String(id).replace(/^minecraft:/, "");
let bad = 0;
const lit = [];
for (const t of DEFAULT_GEN_TYPES) {
    const f = `${DIR}/${t.id}.json`;
    if (!existsSync(f)) continue;
    const have = JSON.parse(readFileSync(f, "utf8"))["minecraft:block"].components["minecraft:light_emission"] ?? 0;
    const want = BY_GEN[t.id] ?? WIKI[bare(t.block)] ?? 0;
    if (have) lit.push(`${t.id}=${have}`);
    if (have !== want) {
        bad++;
        console.log(`MISMATCH ${t.id} (block ${bare(t.block)}): light ${have}, vanilla ${want}`);
    }
}
console.log(`lit gen blocks: ${lit.join(", ")}`);
console.log(`${bad} mismatch(es)`);
