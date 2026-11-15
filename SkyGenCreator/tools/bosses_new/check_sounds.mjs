// Scratch check: every sound the new bosses name (RP client entities' sound_effects, animation
// sound_effects, RP/sounds.json entity events) exists in the game's own sound_definitions.json
// (1.26.51 vanilla RP) or in the pack's RP/sounds/sound_definitions.json. Also prints vanilla
// sounds.json entity entries used as templates.   node tools/bosses_new/check_sounds.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readArchive } from "../brarchive.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const VAN = "C:/XboxGames/Minecraft for Windows_1/Content/data/resource_packs/vanilla";
const body = readArchive(`${VAN}/__brarchive/sounds.brarchive`).get("sound_definitions.json");
const vdefs = JSON.parse(body.toString("utf8"));
const defs = new Set(Object.keys(vdefs.sound_definitions ?? vdefs));
const own = JSON.parse(readFileSync(path.join(ROOT, "RP/sounds/sound_definitions.json"), "utf8")).sound_definitions;
for (const k of Object.keys(own)) defs.add(k);
const loose = (t) => JSON.parse(t.replace(/^\uFEFF/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));

const names = new Map(); // sound name -> where
const add = (n, where) => names.set(n, where);
const files = [
    ...readdirSync(path.join(ROOT, "RP/entity/bosses_new")).map((f) => `RP/entity/bosses_new/${f}`),
    ...readdirSync(path.join(ROOT, "RP/animations/bosses_new")).map((f) => `RP/animations/bosses_new/${f}`),
];
for (const f of files) {
    const j = loose(readFileSync(path.join(ROOT, f), "utf8"));
    const se = j["minecraft:client_entity"]?.description?.sound_effects ?? {};
    for (const [k, v] of Object.entries(se)) add(v, `${f} (${k})`);
}
const sj = path.join(ROOT, "RP/sounds.json");
if (existsSync(sj)) {
    const j = loose(readFileSync(sj, "utf8"));
    for (const [id, e] of Object.entries(j.entity_sounds?.entities ?? {})) {
        for (const [ev, v] of Object.entries(e.events ?? {})) add(typeof v === "string" ? v : v.sound, `sounds.json ${id}.${ev}`);
    }
}
let bad = 0;
for (const [n, where] of names) {
    const ok = defs.has(n);
    if (!ok) bad++;
    console.log(`${ok ? "yes" : "NO "}  ${n}  <- ${where}`);
}
const vs = loose(readFileSync(`${VAN}/sounds.json`, "utf8"));
for (const id of process.argv.slice(2)) console.log(id, JSON.stringify(vs.entity_sounds?.entities?.[id]));
console.log(`${bad} missing`);
