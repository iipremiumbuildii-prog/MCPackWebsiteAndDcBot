// tools/holds/km_staff2_survey.mjs - exploratory: how the original Ken Maho add-on (scratchpad/kenmaho, a published
// pack whose holds work in game) frames its held models. For every attachable: root bone name / pivot / binding,
// the model's rest extents, and the root-bone first/third person hold numbers. Used to work out the hand frame of a
// "rightitem"-named root WITHOUT a binding (the km staffs) versus a bound root (crusader set).
// Run: node tools/holds/km_staff2_survey.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT, points, aabb, fmt } from "./bbox.mjs";

const KM = path.join(ROOT, "..", "kenmaho", "RP");
const strip = (s) => s.replace(/^﻿/, "").replace(/\/\/[^\n"]*$/gm, "");
const rj = (p) => { try { return JSON.parse(strip(readFileSync(p, "utf8"))); } catch { return null; } };
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".json") ? [path.join(d, e.name)] : [])) : []);

const geos = new Map();
for (const f of walk(path.join(KM, "models"))) for (const g of rj(f)?.["minecraft:geometry"] ?? []) geos.set(g.description?.identifier, g);
const anims = new Map();
for (const f of walk(path.join(KM, "animations"))) for (const [k, v] of Object.entries(rj(f)?.animations ?? {})) anims.set(k, v);

const short = (v) => JSON.stringify(v ?? null).replace(/"/g, "").slice(0, 60);
for (const f of walk(path.join(KM, "attachables"))) {
    const d = rj(f)?.["minecraft:attachable"]?.description;
    if (!d) continue;
    const gid = typeof d.geometry?.default === "string" ? d.geometry.default : Object.values(d.geometry ?? {})[0];
    const g = geos.get(gid);
    console.log(`\n${path.basename(f)}  ${d.identifier}  geo ${gid}${g ? "" : " (MISSING)"}`);
    if (!g) continue;
    for (const r of g.bones.filter((b) => !b.parent)) console.log(`  root "${r.name}" pivot ${short(r.pivot)} binding ${r.binding ? "yes" : "no"}`);
    const bb = aabb(points(g).pts);
    console.log(`  rest lo ${fmt(bb.lo)} hi ${fmt(bb.hi)}`);
    for (const [slot, an] of Object.entries(d.animations ?? {})) {
        const a = anims.get(an);
        if (!a || /controller/.test(an)) continue;
        const roots = g.bones.filter((b) => !b.parent).map((b) => b.name.toLowerCase());
        for (const [bn, t] of Object.entries(a.bones ?? {})) {
            if (!roots.includes(bn.toLowerCase())) continue;
            console.log(`  ${slot.padEnd(20)} ${bn}: rot ${short(t.rotation)} pos ${short(t.position)}${t.scale !== undefined ? ` scale ${short(t.scale)}` : ""}`);
        }
    }
}
