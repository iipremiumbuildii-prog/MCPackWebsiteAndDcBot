// Scratch check for cinema/: which candidate start-sound ids exist in the game's own
// sound_definitions.json (1.26.51 vanilla RP, read from the brarchive bundle).
//   node tools/cine_check_sounds.mjs
import { readArchive } from "./brarchive.mjs";

const RP = "C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5101.0_x64__8wekyb3d8bbwe/data/resource_packs/vanilla/__brarchive/sounds.brarchive";
const CANDIDATES = [
    "random.levelup",
    "random.orb",
    "note.pling",
    "note.harp",
    "note.chime",
    "beacon.activate",
    "random.totem",
    "mob.enderdragon.growl",
    "ambient.weather.thunder",
    "portal.travel",
    "portal.trigger",
    "block.bell.hit",
    "random.toast",
    "mob.wither.spawn",
    "raid.horn",
    "block.end_portal.spawn",
    "item.trident.thunder",
    "respawn_anchor.set_spawn",
    "random.pop",
    "random.click",
];

const body = readArchive(RP).get("sound_definitions.json");
const json = JSON.parse(body.toString("utf8"));
const defs = json.sound_definitions ?? json;
for (const id of CANDIDATES) console.log(`${id in defs ? "yes" : "NO "}  ${id}`);
