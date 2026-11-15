// Scratch check for cinema/: which candidate particle identifiers exist in the 1.26.51 vanilla RP.
//   node tools/cine_check_particles.mjs
import { readArchive } from "./brarchive.mjs";

const RP = "C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5101.0_x64__8wekyb3d8bbwe/data/resource_packs/vanilla/__brarchive/particles.brarchive";
const CANDIDATES = [
    "minecraft:endrod",
    "minecraft:villager_happy",
    "minecraft:basic_flame_particle",
    "minecraft:blue_flame_particle",
    "minecraft:note_particle",
    "minecraft:heart_particle",
    "minecraft:critical_hit_emitter",
    "minecraft:balloon_gas_particle",
    "minecraft:redstone_wire_dust_particle",
    "minecraft:electric_spark_particle",
    "minecraft:wax_particle",
    "minecraft:soul_particle",
];

const ids = new Set();
for (const body of readArchive(RP).values()) {
    // Entries are a binary "MCB" encoding now, not JSON: pull every namespaced id out of the bytes.
    for (const m of body.toString("latin1").matchAll(/minecraft:[a-z0-9_]+/g)) ids.add(m[0]);
}
console.log(`${ids.size} particle ids in the archive`);
for (const id of CANDIDATES) console.log(`${ids.has(id) ? "yes" : "NO "}  ${id}`);
