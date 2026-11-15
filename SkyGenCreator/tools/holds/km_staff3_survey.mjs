// tools/holds/km_staff3_survey.mjs - exploratory: for every attachable in a pack, the root bone of its geometry
// (name, pivot, binding) and the root bone's first/third-person hold numbers, to see which frame convention a
// pack's author worked in (grip at the root pivot vs grip ~24 px up the bound frame).
// Run: node tools/holds/km_staff3_survey.mjs [packRPdir ...]   (defaults: the original Ken Maho RP, our RP)
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(ROOT, "../kenmaho/RP"), path.join(ROOT, "RP")];
const strip = (s) => s.replace(/^﻿/, "").replace(/\/\/[^\n"]*$/gm, "");
const read = (f) => { try { return JSON.parse(strip(readFileSync(f, "utf8"))); } catch { return null; } };
const walk = (d) => !existsSync(d) ? [] : readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".json") ? [path.join(d, e.name)] : []);

for (const rp of dirs) {
    console.log(`== ${rp}`);
    const geos = new Map();
    for (const f of walk(path.join(rp, "models"))) {
        const j = read(f);
        if (!j) continue;
        for (const g of j["minecraft:geometry"] ?? []) geos.set(g.description?.identifier, g);
        for (const [k, g] of Object.entries(j)) if (k.startsWith("geometry.")) geos.set(k.split(":")[0], g);
    }
    const anims = new Map();
    for (const f of walk(path.join(rp, "animations"))) {
        const j = read(f);
        for (const [k, a] of Object.entries(j?.animations ?? {})) anims.set(k, a);
    }
    for (const f of walk(path.join(rp, "attachables"))) {
        const d = read(f)?.["minecraft:attachable"]?.description;
        if (!d) continue;
        const g = geos.get(d.geometry?.default);
        if (!g) continue;
        const root = (g.bones ?? []).find((b) => !b.parent);
        if (!root) continue;
        const rows = [];
        for (const [short, full] of Object.entries(d.animations ?? {})) {
            const a = anims.get(full);
            const bone = a?.bones?.[root.name] ?? a?.bones?.[root.name.toLowerCase()];
            if (!bone || typeof bone !== "object") continue;
            const v = (x) => (Array.isArray(x) ? JSON.stringify(x) : x && typeof x === "object" ? "keyed" : String(x ?? "-"));
            rows.push(`${short}: pos ${v(bone.position)} rot ${v(bone.rotation)}${bone.scale !== undefined ? ` scale ${v(bone.scale)}` : ""}`);
        }
        if (!rows.length) continue;
        console.log(`${d.identifier.padEnd(28)} root "${root.name}" pivot ${JSON.stringify(root.pivot ?? [0, 0, 0])} ${root.binding ? "BOUND" : "name"}`);
        for (const r of rows) console.log(`    ${r}`);
    }
}
