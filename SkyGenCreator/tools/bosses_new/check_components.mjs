// Scratch check: every component and every field of it that the new boss entities use
// (BP/entities/bosses_new) also appears in some 1.26.51 vanilla behavior-pack entity (vanilla
// entities.brarchive, every vanilla_* version folder). A name no vanilla entity uses is printed as
// UNSEEN - not always wrong (a documented component vanilla does not happen to use), but worth a look.
//   node tools/bosses_new/check_components.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readArchive } from "../brarchive.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const BPS = "C:/XboxGames/Minecraft for Windows_1/Content/data/behavior_packs";
const loose = (t) => JSON.parse(t.replace(/^\uFEFF/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));

const seen = new Map(); // component -> Set(field)
function note(comps) {
    for (const [name, body] of Object.entries(comps ?? {})) {
        if (!seen.has(name)) seen.set(name, new Set());
        const fields = seen.get(name);
        const walk = (o) => {
            if (!o || typeof o !== "object") return;
            if (Array.isArray(o)) return o.forEach(walk);
            for (const [k, v] of Object.entries(o)) {
                fields.add(k);
                walk(v);
            }
        };
        walk(body);
    }
}
for (const pack of readdirSync(BPS).filter((d) => d.startsWith("vanilla") || d.startsWith("experimental"))) {
    const arc = path.join(BPS, pack, "__brarchive", "entities.brarchive");
    if (!existsSync(arc)) continue;
    for (const [, buf] of readArchive(arc)) {
        let j;
        try {
            j = loose(buf.toString("utf8"));
        } catch {
            continue;
        }
        const e = j["minecraft:entity"];
        if (!e) continue;
        note(e.components);
        for (const g of Object.values(e.component_groups ?? {})) note(g);
    }
}
console.log(`vanilla: ${seen.size} component names`);
let unseen = 0;
const dir = path.join(ROOT, "BP/entities/bosses_new");
for (const f of readdirSync(dir)) {
    const e = loose(readFileSync(path.join(dir, f), "utf8"))["minecraft:entity"];
    const mine = new Map();
    const collect = (comps) => {
        for (const [name, body] of Object.entries(comps ?? {})) {
            const fields = new Set();
            const walk = (o) => {
                if (!o || typeof o !== "object") return;
                if (Array.isArray(o)) return o.forEach(walk);
                for (const [k, v] of Object.entries(o)) {
                    fields.add(k);
                    walk(v);
                }
            };
            walk(body);
            mine.set(name, new Set([...(mine.get(name) ?? []), ...fields]));
        }
    };
    collect(e.components);
    for (const g of Object.values(e.component_groups ?? {})) collect(g);
    for (const [name, fields] of mine) {
        if (!seen.has(name)) {
            unseen++;
            console.log(`UNSEEN component  ${f}: ${name}`);
            continue;
        }
        for (const k of fields) {
            if (!seen.get(name).has(k)) {
                unseen++;
                console.log(`UNSEEN field      ${f}: ${name}.${k}`);
            }
        }
    }
}
console.log(`${unseen} unseen`);
