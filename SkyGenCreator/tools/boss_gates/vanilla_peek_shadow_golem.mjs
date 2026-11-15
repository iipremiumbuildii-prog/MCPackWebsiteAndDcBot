// tools/boss_gates/vanilla_peek_shadow_golem.mjs - dev helper for the Shadow Golem gate's BP entity: for each
// component name given, lists which vanilla layers (scratchpad/wraith_diag/ent/vanilla_*) use it, with the file's
// format_version and one sample value, so the gate only uses shapes the game itself uses at its format_version.
// Usage: node tools/boss_gates/vanilla_peek_shadow_golem.mjs minecraft:pushable minecraft:is_collidable ...
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENT = fileURLToPath(new URL("../../../wraith_diag/ent/", import.meta.url));
if (!existsSync(ENT)) throw new Error(`no vanilla dump at ${ENT}`);
const ver = function (n) {
    return n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number);
};
const layers = readdirSync(ENT).sort(function (a, b) {
    const x = ver(a);
    const y = ver(b);
    for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
});
function find(obj, name, out) {
    if (!obj || typeof obj !== "object") return out;
    for (const [k, v] of Object.entries(obj)) {
        if (k === name) out.push(v);
        else find(v, name, out);
    }
    return out;
}
for (const name of process.argv.slice(2)) {
    console.log(`== ${name}`);
    let last = "";
    for (const layer of layers) {
        const users = [];
        let sample;
        for (const f of readdirSync(path.join(ENT, layer))) {
            let j;
            try {
                j = JSON.parse(readFileSync(path.join(ENT, layer, f), "utf8").replace(/^﻿/, ""));
            } catch {
                continue;
            }
            const hits = find(j["minecraft:entity"], name, []);
            if (!hits.length) continue;
            users.push(`${f.replace(".json", "")}@${j.format_version}`);
            sample ??= JSON.stringify(hits[0]).slice(0, 140);
        }
        const line = `${users.length} users ${users.slice(0, 5).join(" ")} | ${sample ?? ""}`;
        if (line !== last) console.log(`  ${layer}: ${line}`);
        last = line;
    }
}
