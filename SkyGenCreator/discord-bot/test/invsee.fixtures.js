// A sample inventory as the game sends it (an "inv.data" event in BP/scripts/discord/invsee.js's compact
// format), for the /invsee tests and the sample picture. (Not a test file itself.)

import { validateEvent } from "../src/bridge/protocol.js";

export const TAKEN = 1_790_000_000_000;

export const SAMPLE_EVENT = Object.freeze({
  id: "ev-sample-1",
  type: "inv.data",
  at: TAKEN,
  cmdId: "00000000-0000-4000-8000-000000000001",
  name: "l0oJORDANo0l",
  pid: "-4294967295",
  live: false,
  taken: TAKEN,
  inv: [
    { s: 0, t: "diamond_sword", nm: "Excalibur", e: [["sharpness", 5], ["unbreaking", 3], ["looting", 3]], d: [380, 1561] },
    { s: 1, t: "netherite_pickaxe", e: [["efficiency", 5], ["fortune", 3]], sg: [["fortune", 50]], d: [1200, 2031] },
    { s: 2, t: "bow", e: [["power", 5]] },
    { s: 3, t: "cooked_beef", n: 48 },
    { s: 4, t: "golden_apple", n: 12 },
    { s: 5, t: "ender_pearl", n: 16 },
    { s: 6, t: "torch", n: 64 },
    { s: 7, t: "oak_planks", n: 64 },
    { s: 8, t: "sg:menu" },
    { s: 9, t: "grass_block", n: 32 },
    { s: 10, t: "stone", n: 64 },
    { s: 11, t: "oak_log", n: 40 },
    { s: 12, t: "diamond_block", n: 9 },
    { s: 13, t: "crafting_table" },
    { s: 14, t: "furnace", n: 2 },
    { s: 15, t: "chest", n: 3 },
    { s: 16, t: "oak_stairs", n: 20 },
    { s: 17, t: "stone_slab", n: 18 },
    { s: 18, t: "sg:genblock_diamond", nm: "Diamond Generator", n: 2 },
    { s: 19, t: "sg:genblock_coal", nm: "Coal Generator", n: 5 },
    { s: 20, t: "diamond", n: 37 },
    { s: 21, t: "iron_ingot", n: 64 },
    { s: 22, t: "redstone", n: 25 },
    { s: 23, t: "oak_fence", n: 8 },
    { s: 24, t: "poppy", n: 3 },
    { s: 25, t: "enchanted_book" },
    { s: 26, t: "experience_bottle", n: 30 },
    { s: 27, t: "glass", n: 32 },
    { s: 28, t: "oak_leaves", n: 16 },
    { s: 29, t: "water_bucket" },
    { s: 30, t: "cow_spawn_egg", n: 2 },
    { s: 31, t: "lime_dye", n: 7 },
    { s: 32, t: "music_disc_cat" },
    { s: 33, t: "sg:mystery_relic" },
    { s: 34, t: "cobblestone_wall", n: 12 },
    { s: 35, t: "totem_of_undying" },
  ],
  eq: [
    { s: "head", t: "diamond_helmet", e: [["protection", 4]], d: [40, 363] },
    { s: "chest", t: "netherite_chestplate", e: [["protection", 4], ["unbreaking", 3]] },
    { s: "legs", t: "iron_leggings", d: [150, 225] },
    { s: "feet", t: "leather_boots" },
    { s: "offhand", t: "shield" },
  ],
  ec: [
    { s: 0, t: "netherite_ingot", n: 4 },
    { s: 1, t: "emerald_block", n: 12 },
    { s: 2, t: "shulker_box" },
    { s: 3, t: "elytra", e: [["unbreaking", 3], ["mending", 1]] },
    { s: 4, t: "trident", e: [["loyalty", 3]] },
    ...Array.from({ length: 9 }, (_, i) => ({ s: 18 + i, t: "sg:locked_slot" })),
  ],
});

/** The sample as the bot sees it after validation (what /invsee renders). */
export function sampleData(overrides = {}) {
  const ev = validateEvent({ ...structuredClone(SAMPLE_EVENT), ...overrides }, TAKEN);
  const { id, type, at, ...data } = ev;
  return data;
}
