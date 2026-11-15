// tools/holds/sorc_scythe_live.mjs - read-only: is what the game loads (the installed development RP) the same
// JSON as the staging files? Prints per-file equality and the first differences.
//   node tools/holds/sorc_scythe_live.mjs [rel ...]
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./bbox.mjs";

const LIVE = "C:/Users/Jordan/AppData/Roaming/Minecraft Bedrock/Users/Shared/games/com.mojang/development_resource_packs/SkyGenCreator_RP";
const files = process.argv.slice(2).length
    ? process.argv.slice(2)
    : [
          "attachables/sorc_scythe.json",
          "animations/sorc/sorc_scythe.animation.json",
          "models/entity/sorc/sorc_scythe.geo.json",
          "attachables/crusader_battleaxe.attachable.json",
          "animations/attachables/crusader_battleaxe.animation.json",
          "models/entity/attachable/crusader_battleaxe.geo.json",
      ];
const strip = (s) => s.replace(/^\uFEFF/, "");
function diff(a, b, at, out) {
    if (out.length > 12) return;
    if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || a === null || b === null || typeof a !== "object") {
        if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${at}: live ${JSON.stringify(a)?.slice(0, 160)} | staging ${JSON.stringify(b)?.slice(0, 160)}`);
        return;
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], `${at}/${k}`, out);
}
for (const rel of files) {
    const l = path.join(LIVE, rel), s = path.join(ROOT, "RP", rel);
    if (!existsSync(l)) { console.log(`${rel}: NOT INSTALLED`); continue; }
    const L = JSON.parse(strip(readFileSync(l, "utf8"))), S = JSON.parse(strip(readFileSync(s, "utf8")));
    const out = [];
    diff(L, S, "", out);
    console.log(`${rel}: ${out.length ? "DIFFERS" : "same JSON"}`);
    for (const o of out) console.log("   ", o);
}
